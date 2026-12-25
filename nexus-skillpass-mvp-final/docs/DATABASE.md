# Base de datos

PostgreSQL (Supabase en producción; PGlite en la DEMO local y en pruebas; PostgreSQL 16 real en `npm run test:pg` y CI).

## Migraciones

| Archivo | Contenido |
|---|---|
| `20261002000001_core_schema.sql` | 24 tablas con *checks*, índices, `updated_at`, triggers de integridad y la vista `student_verified_competencies`. |
| `20261002000002_security_rls.sql` | Funciones auxiliares de autorización, RLS en todas las tablas, políticas `SELECT` y grants explícitos (sólo lectura para `anon`/`authenticated`). |
| `20261002000003_workflow_rpcs.sql` | RPCs de mutación (`SECURITY DEFINER`), helpers de validación, auditoría, notificaciones, Skills Match, snapshot de credenciales y trigger de alta de usuarios. |
| `20261002000004_read_rpcs.sql` | RPCs de lectura (`SECURITY INVOKER`, RLS decide), RPCs públicas acotadas y grants finales de funciones. |
| `20261002000005_storage.sql` | Bucket privado `evidence` y sus políticas (se omite automáticamente si no existe el esquema `storage`). |
| `20261007000001_rls_initplan.sql` | Reescribe 13 políticas `SELECT` para evaluar `auth.uid()`, `sp_is_admin()`, `sp_my_university_id()` y `sp_auth_email()` una vez por consulta (`(select …)` → *InitPlan*) en lugar de por fila. Mismas reglas de acceso. |
| `20261007000002_fk_indexes.sql` | 12 índices para llaves foráneas que sí se consultan o se recorren al borrar (evidencia, VATH, tareas, validaciones, credenciales, incidentes). Las otras 28 que señala el *advisor* son columnas de auditoría que nunca se filtran. |
| `20261007000003_invitation_hardening.sql` | Invitaciones (H-1): invitar exige organización verificada y sólo registra una invitación pendiente (respuesta única, `already_member`, nunca cambia roles); sólo un dueño o el admin quita a un dueño; al registrarse o iniciar sesión sólo aplican invitaciones de organizaciones verificadas y del tipo de cuenta elegido. |
| `20261007000004_match_score_scope.sql` | `sp_match_score` sólo para el propio estudiante, el admin o revisores del reto respecto de postulantes no retirados (H-2). |
| `20261007000005_confidential_credential_mask.sql` | Credenciales confidenciales: sin supervisor, fechas ni modalidad en la vista pública; el resumen público no cuenta sus validadores (H-3). |
| `20261007000006_activity_feed_visibility.sql` | `sp_activity_feed` filtra cada evento con la regla de la fila que describe (H-4). |
| `20261007000007_storage_public_sign_only.sql` | La lectura pública de Storage sólo aplica a la firma de URL; el bucket no se puede listar (H-5). |
| `20261008000001_talent_credentials_scope.sql` | Las empresas del talent pool ya no leen la fila cruda de credenciales: `credentials_select` admite al titular, a los revisores del reto, al admin y a la universidad; `sp_talent_profile` usa `sp_visible_credentials_json` (enmascarada) y `sp_talent` pasa a `SECURITY DEFINER` sin revelar retos confidenciales ajenos (H-6). |
| `20261015000001_feedback_required_fields.sql` | Campos obligatorios de la retroalimentación del 15 oct 2026 ([STATUS](STATUS.md#retroalimentación-del-15-oct-2026)): la evidencia nombra su tarea y, si el reto tiene entregables, su entregable (`sp_add_evidence`, `sp_update_evidence`); una empresa tiene sitio web https al crearse en el onboarding y cada vez que guarda su perfil (`sp_complete_onboarding`, `sp_update_organization`); un reto sólo pasa de borrador a Publicado o Convocatoria abierta si está completo (`sp_set_challenge_status`) y, fuera de borrador, no se puede editar a un estado incompleto (`sp_save_challenge`). Agrega el helper interno `sp_challenge_publish_missing`. Las filas ya guardadas no se revisan hasta que cambian. |
| `20261103000001_university_membership.sql` | Vinculación universitaria verificada ([STATUS](STATUS.md#piloto-con-universidades-nov-2026)): `profiles.university_id` guarda sólo la universidad **verificada** (`university_verified_via`); la elección del estudiante queda como solicitud en `university_requests` (sólo la lee el propio estudiante) hasta que su correo confirmado pertenece a un dominio de la universidad (`organizations.student_email_domains`) o el personal de la universidad la aprueba. Un rechazo o un retiro se recuerda en `university_refusals` (sin acceso desde la API). RPCs `sp_my_university`, `sp_university_requests`, `sp_decide_university_request` y `sp_set_university_domains`; helpers internos `sp_choose_university`, `sp_link_university`, `sp_university_email_match`, `sp_student_email_domain_allowed` y `sp_membership_university`. Los vínculos existentes que no son DEMO pasan a solicitud pendiente. |
| `20261103000002_mfa_privileged_actions.sql` | Doble factor para acciones privilegiadas: tabla `platform_settings` (sin acceso desde la API) con `mfa_required`, encendido en bases sin datos DEMO y apagado por el seed. Con él, `sp_is_admin()` exige una sesión `aal2` (Supabase Auth MFA/TOTP) y `sp_complete_validation` la exige a cualquier revisor (`sp:mfa_required`). Helpers internos `sp_current_aal`, `sp_mfa_required`, `sp_mfa_satisfied`, `sp_require_mfa`; RPC `sp_mfa_status` para la app. |
| `20261104000001_shared_rate_limit.sql` | Límite de intentos compartido por todas las instancias de la app ([SECURITY §2.2](SECURITY.md#22-aplicación)): tabla `rate_limit_hits` (sin acceso desde la API; llaves HMAC-SHA256 de 64 hex, sin correos ni IPs) y RPC `sp_rate_limit` (`anon`/`authenticated`) que sólo responde a quien envía la compuerta cuyo SHA-256 está en `platform_settings` (`rate_limit_gate`); sin esa fila responde `sp:rate_limit_unavailable` y la app usa el límite por instancia. Ventanas fijas de 1 a 3600 s identificadas por su inicio, así que cada llave se usa con una sola duración de ventana (la app incluye la duración en el HMAC); hasta 5 contadores por llamada, lectura sin contar (`hit: false`) y limpieza de 20 ventanas vencidas por llamada. |
| `20261105000001_evidence_antivirus.sql` | Antivirus de archivos de evidencia ([SECURITY §2.2](SECURITY.md#22-aplicación)): `evidence.scanned_at` y `scan_engine` (sólo archivos); `platform_settings` `scan_required` (apagado al crearse) y `scan_gate` (SHA-256 de la compuerta del servidor). `sp_add_evidence` registra la revisión sólo con la certificación del servidor (`scan: {gate, verdict: 'clean', engine}`) y, con el requisito encendido, rechaza archivos sin ella (`sp:file_not_scanned`). Cuarentena para archivos sin revisar mientras el requisito está encendido: `sp_evidence_file` devuelve `quarantined` a quien no es el autor, `sp_public_evidence_file` y `sp_is_public_evidence_object` los ocultan y la política `evidence_select_visible` de Storage sólo los deja leer desde la carpeta del autor. RPC `sp_log_blocked_upload` (con la compuerta) para la bitácora; helpers `sp_scan_required`, `sp_scan_gate_ok`, `sp_scan_attested`. |
| `20261113000001_legal_acceptance.sql` | Aceptación del Aviso de privacidad y los Términos ([LEGAL](LEGAL.md)): tabla `legal_acceptances` (usuario, versión con forma de fecha, origen `signup`/`prompt`, idioma, fecha; una fila por usuario y versión; lectura propia o del admin, sin escritura desde la API). RPC `sp_accept_legal` (registra la versión que envía la app; la primera aceptación se conserva) y `sp_legal_status` (si el usuario aceptó exactamente esa versión). Segundo trigger en `auth.users`, `sp_on_auth_user_created_consent`, que guarda la aceptación del formulario de registro (`raw_user_meta_data.legal_version`) y nunca bloquea un alta. Helper `sp_legal_version_ok` (fecha real, de 2026 en adelante y no futura). |
| `20261114000001_email_outbox.sql` | Avisos por correo ([DEPLOYMENT §3.1](DEPLOYMENT.md#31-avisos-por-correo)): tabla `email_settings` (elección de cada persona: encendido e idioma; lee sólo su fila, escribe por RPC) y cola `email_outbox` (sin acceso desde la API): una fila por aviso para una cuenta (`user_id`) o por invitación a una dirección sin cuenta (`to_email`), con estado `pending`/`sent`/`skipped`/`failed`, intentos, `retry_at` y motivo. Triggers `AFTER INSERT` en `notifications` (16 clases de aviso; los cambios de estado de un reto se quedan en la plataforma) y en `invitations` (tope de 50 por organización cada 24 h), que sólo ponen en cola si existe la compuerta `email_gate` en `platform_settings` y nunca hacen fallar la operación que los dispara. `sp_email_claim` y `sp_email_done` (`anon`/`authenticated`, con la compuerta) entregan al servidor de la app un lote por destinatario (dirección, nombre, idioma y avisos) y reciben el resultado: espera de 15 minutos entre correos a la misma persona, reintentos a los 2, 4, 8 y 16 minutos, abandono al quinto intento, descarte de lo ya leído, de avisos con más de 3 días, de cuentas DEMO o sin confirmar y de quien apagó los avisos; historial de 30 días. `sp_email_settings` y `sp_set_email_settings` para la persona. Helpers `sp_email_gate_ok` y `sp_email_active`. |
| `20261118000001_public_competency_framework.sql` | Marco de competencias público para Open Badges 3.0 ([DEPLOYMENT §3.2](DEPLOYMENT.md#32-credenciales-open-badges-30)): RPC `sp_public_competencies` (`anon`/`authenticated`, sólo lectura) con el catálogo completo (slug, nombres, categoría, descripciones y si sigue activa), que alimenta la página `/competencies` a la que apuntan las alineaciones de cada credencial. |
| `20261203000001_university_join_link.sql` | Enlace de registro por universidad ([DEPLOYMENT §3.3](DEPLOYMENT.md#33-enlace-de-registro-por-universidad)): tabla `university_join_links` (una por universidad: código de 22 caracteres URL-safe, aprobación automática, vencimiento; sin acceso desde la API) y nuevo valor `join_link` en `profiles.university_verified_via`. RPCs `sp_university_join_link` (miembros de la universidad o AINDEV: el enlace y cuántos estudiantes se unieron), `sp_set_university_join_link` (responsables o AINDEV, universidades verificadas: crear, cambiar ajustes, rotar el código, desactivar), `sp_public_join_link` (`anon`: universidad, dominios y si la unión es inmediata, sólo para enlaces vigentes) y `sp_join_university` (estudiantes: se vinculan al instante con aprobación automática o correo institucional, si no queda una solicitud; un rechazo se respeta). Helper interno `sp_new_join_token`. |

| `20261203000002_residual_risks.sql` | Riesgos residuales R-1, R-3 y R-5 de la revisión de seguridad ([SECURITY §6](SECURITY.md#6-supabase-advisors-y-revisión-de-seguridad-78-oct-2026)). **R-1**: el registro sólo crea el perfil (`sp_handle_new_user` ya no une a nadie) y `sp_accept_invitations` ya no acepta nada (se conserva para versiones viejas de la app); la persona ve sus invitaciones (`sp_my_invitations`: organizaciones verificadas de su tipo de cuenta, con `can_accept` falso si ya pertenece a una de ese tipo) y responde con `sp_respond_invitation` (aceptar: membresía, rol `supervisor` si la invitación es de supervisor; rechazar: estado nuevo `declined`; ambas avisan a quien invitó). `sp_invite_member` avisa dentro de la plataforma a una cuenta existente que podría aceptar. `sp_leave_organization` deja salir a un miembro con las guardas de `sp_remove_member` (`sp:leave_last_owner`, `sp:leave_supervises_challenges`). **R-3**: trigger `sp_guard_challenge_competencies` (AFTER, por fila) rechaza agregar, quitar o cambiar el nivel de una competencia mientras el reto tiene postulaciones no retiradas (`sp:competencies_locked`; el admin sí puede). **R-5**: trigger `sp_tighten_credential_publication` en `challenges.publication_policy`: si la política se vuelve más estricta (`public_allowed` < `summary_only` < `confidential`, helper `sp_publication_rank`), el *snapshot* de las credenciales ya emitidas toma esa política (nunca una más laxa), con bitácora y aviso al titular; `sp_guard_credential` admite ese único cambio del *snapshot*. Helper `sp_invitation_fits`. |
| `20261203000003_account_data.sql` | «Descargar mis datos» y «Eliminar mi cuenta» (mejora C11, [STATUS](STATUS.md#para-operar-un-piloto-real)): `profiles.deleted_at` y fin de la llave `profiles.id → auth.users` (el perfil anónimo de una cuenta con historial sobrevive a su usuario de Auth). RPCs `sp_export_my_data` (todo lo de la persona en un JSON), `sp_account_deletion_preview` (qué pasaría y qué lo impide) y `sp_delete_my_account` (`confirm: 'delete'`; borra el usuario de Auth). Trigger `sp_on_auth_user_deleted` → `sp_forget_account`: sin historial borra el perfil (con todo lo que cuelga en cascada); con historial retira participaciones, postulaciones y solicitudes de validación abiertas (aviso `participant_left` a los revisores), borra borradores, datos personales, habilidades, avisos, preferencias y solicitudes universitarias, revoca las credenciales y les quita la verificación pública, saca a la persona de sus organizaciones (y borra una que quede vacía si nada más la refiere) y deja el perfil como «Cuenta eliminada». `sp_actor` y `sp_me` ignoran perfiles eliminados. Helper `sp_account_deletion_blockers` (demo, admin, única responsable de un equipo, supervisor de retos abiertos, única persona de una organización con retos abiertos). |
| `20261205000001_hours_certificate_and_pilot.sql` | Constancia de horas verificable y tablero del piloto (mejora C10, [STATUS](STATUS.md#para-operar-un-piloto-real)). `organizations.hours_goal` (horas que la universidad espera por estudiante, 1–2000, opcional) y tabla `hour_certificates` (código `CST-AAAA-XXXX-XXXX`, estudiante, `snapshot` inmutable, `active`/`revoked`; lectura de la persona, del personal de su universidad y del admin; sin escritura desde la API; trigger `sp_guard_hour_certificate`). RPCs `sp_issue_hour_certificate` (sólo estudiantes; congela nombre, carrera, universidad verificada y su meta, total de horas y cada credencial vigente con verificación pública tal como la muestra la verificación pública, con los retos confidenciales enmascarados; si ya hay una constancia vigente idéntica devuelve esa; máximo 5 al día; auditada), `sp_my_hour_certificates` (vista previa y emitidas), `sp_public_hour_certificate` (`anon`: la constancia por su código y si sigue en firme: `valid`, `outdated` si alguna credencial que lista ya no está vigente o se ocultó, `revoked`), `sp_set_university_hours_goal` (sólo responsables de la universidad o admin; auditada) y `sp_university_pilot` (personal de una universidad verificada o admin: embudo de vinculado a constancia, meta, últimas 12 semanas, pendientes y estado por estudiante). `sp_export_my_data` incluye las constancias y `sp_forget_account` las revoca al eliminar la cuenta. |
| `20261205000002_error_log.sql` | Registro de errores y verificación de salud (mejora B6, [DEPLOYMENT §10](DEPLOYMENT.md#10-monitoreo-caídas-y-errores)). Tablas `app_errors` (un grupo por huella: fuente, ruta, tipo, mensaje, pila, ref, versión y navegador del último caso, ocurrencias, primera y última vez, resuelto por y cuándo, reabierto) y `app_error_hours` (ocurrencias por grupo y hora UTC); sin acceso desde la API. `sp_record_app_error` (interna) agrupa, cuenta, reabre lo resuelto, limita a 60 grupos nuevos por hora (el resto en un grupo «TooManyErrors»), borra lo que no se ve en 90 días y avisa a los admins (`app_error`, como mucho cada 30 min); `sp_report_app_error` (`anon`/`authenticated`) sólo la ejecuta con la compuerta del servidor (`rate_limit_gate`, la misma de `sp_rate_limit`); `sp_admin_app_errors` (resumen, ocurrencias por hora de las últimas 24 h y hasta 100 grupos, con filtro y búsqueda) y `sp_admin_resolve_app_error` (resolver uno, todos o reabrir; auditada) sólo para admins; `sp_health` (`anon`) responde `{ok: true}` para `/api/health`. `sp_queue_notification_email` agrega `app_error` a los avisos que van por correo. |
| `20261212000001_residual_risks_r2_r4_r6.sql` | Riesgos residuales R-2, R-4 y R-6 ([SECURITY §6](SECURITY.md#6-supabase-advisors-y-revisión-de-seguridad-78-oct-2026)). **R-2**: `sp_set_member_role` (responsables y gestores cambian el rol de un miembro; sólo un responsable o AINDEV toca a un responsable, nadie el suyo, nunca sin responsable; el perfil `company`/`supervisor` sigue al rol; aviso `member_role_changed`, también por correo cuando se enciendan). **R-4**: `evidence_select` ya no deja leer la fila a los compañeros; `sp_team_evidence` y `sp_team_deliverable_progress` (que llama `sp_workspace`) dan el trabajo del equipo sin su revisión; `sp_can_open_evidence` (interna) decide quién abre un archivo o enlace, y la usan `sp_evidence_file` (ahora `SECURITY DEFINER`) y `sp_can_read_evidence_object` (política `evidence_select_visible` de Storage). **R-6**: `sp_can_view_challenge` oculta un reto confidencial cerrado a quien no es de su organización, postulante, participante ni AINDEV; `sp_talent` sólo cuenta credenciales con verificación pública. |
| `20261223000001_rehearsal_findings.sql` | Lo que encontró el ensayo general en la base ([ENSAYO-GENERAL §16](ENSAYO-GENERAL.md#16-corrida-del-2223-de-diciembre-de-2026)). `sp_save_vath` compara la fecha con el día en México (el primero de sus husos en cambiar de día), no con el día en UTC, que se adelanta desde las 6 p. m. `sp_build_credential_snapshot`: el periodo de una credencial termina, a más tardar, el día en que se emite (las ya emitidas no cambian). `sp_public_hour_certificate`: de una constancia revocada (sólo pasa al eliminar la cuenta) responde código, fechas y estado, sin datos de la persona. `sp_university_pilot`: cuenta sólo constancias en firme y dice cuál está desactualizada (`current`), con la interna `sp_certificate_is_current`. |
| `20261223000002_credential_period.sql` | El periodo de una credencial es el de la persona, no el del proyecto (hallazgo H39 del ensayo general). `sp_build_credential_snapshot`: empieza el día en que la aceptaron en el reto o, si fue antes de que empezara, en su inicio previsto; unas horas verificadas de un día anterior lo adelantan a ese día. Termina como antes (el fin previsto y, a más tardar, el día en que se emite); sólo si ese fin ya había pasado cuando la persona empezó, o no hay, termina el día de sus últimas horas verificadas. Las ya emitidas no cambian. |
| `20261225000001_public_challenge.sql` | La página pública de un reto (`/retos/<id>`). Una sola función de lectura, `sp_public_challenge`, para `anon` y `authenticated`: responde lo que un estudiante lee antes de postularse, sólo de convocatorias `published` o `recruiting` de empresas verificadas con `confidentiality = 'public'`; nunca quién supervisa, quién se postuló ni quién participa. Si el trabajo ya empezó, sólo el título y la empresa. Borradores, archivados y confidenciales: nada. No cambia tablas ni datos; sin ella la app pide iniciar sesión, como antes. |

`supabase/demo-bootstrap.sql` emula lo mínimo de Supabase Auth (roles `anon`/`authenticated`, `auth.users`, `auth.uid()`) **sólo** para PGlite/pruebas. Nunca se ejecuta en Supabase.

## Modelo

```
organizations ─┬─ organization_members ── profiles (1:1 auth.users)
               ├─ invitations                 │  declared_skills ── competencies
               └─ challenges ─┬─ challenge_competencies ─┘
                              ├─ challenge_deliverables
                              ├─ applications (decisiones auditadas)
                              └─ assignments ─┬─ tasks
                                              ├─ evidence ── evidence_competencies
                                              ├─ vath_entries ── vath_entry_evidence
                                              ├─ validation_requests ─┬─ validation_request_items
                                              │                       └─ validation_decisions (append-only)
                                              ├─ competency_assessments (append-only, nivel 1–5)
                                              └─ credentials (snapshot inmutable, código SKP-AAAA-XXXX-XXXX)
profiles ── hour_certificates (snapshot inmutable, código CST-AAAA-XXXX-XXXX)
notifications · audit_logs (append-only) · incidents · app_errors ── app_error_hours
```

### Tablas principales

| Tabla | Propósito y reglas clave |
|---|---|
| `profiles` | Rol (`student`, `company`, `supervisor`, `university`, `admin`), datos de talento, privacidad (`skillpass_public`, `talent_pool_opt_in`), `slug` público, `is_demo`. |
| `organizations` | `kind` company/university/aindev, `verification_status` pending/verified/rejected (sólo admin cambia). Empresa ⇒ `website` https obligatorio al crearla y al guardar su perfil; en universidades es opcional. |
| `challenges` | Problema, objetivo, competencias, entregables, fechas, supervisor, `compensation_type`, `ip_policy`, `confidentiality`, `publication_policy`, estado con transiciones validadas. Sin compensación ⇒ ≤ 60 VATH estimadas. El borrador puede estar incompleto; para publicarlo debe estar completo (ver [Reglas para publicar un reto](#reglas-para-publicar-un-reto)). |
| `applications` / `assignments` | Aplicación con `match_score` y desglose; aceptar crea la asignación (respeta cupo). |
| `evidence` | Archivo (ruta en Storage, MIME, tamaño) o enlace https; tarea del reto obligatoria (`task_id`) y entregable obligatorio (`deliverable_id`) cuando el reto tiene entregables, ambos exigidos por las RPCs; versiones (`previous_id`), estado draft→submitted→approved/reviewed/rejected; aprobada = inmutable; `is_public` sólo si el reto lo permite. |
| `vath_entries` | `submitted_hours` (0.25–16) y `verified_hours` separadas; sin fechas futuras; evidencia obligatoria; decididas = inmutables. |
| `validation_requests` / `validation_decisions` | Paquete enviado al supervisor y cada decisión con comentario obligatorio al ajustar/rechazar/solicitar cambios. |
| `competency_assessments` | Nivel 1–5 por competencia, autor y fecha. **Verificada ⇔ nivel ≥ 3** registrado por un supervisor autorizado. |
| `credentials` | Snapshot (estudiante, reto, organización, periodo, VATH verificadas, competencias, supervisor, política de publicación), `verification_enabled` por credencial, revocación sólo admin con motivo. |
| `hour_certificates` | Constancia de horas: snapshot de las credenciales vigentes y verificables de la persona al emitirla, código `CST-AAAA-XXXX-XXXX`; sólo se puede revocar (al eliminar la cuenta). La meta de horas vive en `organizations.hours_goal`. |
| `app_errors` / `app_error_hours` | Registro de errores agrupados por huella, sin datos personales, y sus ocurrencias por hora; sólo los admins los leen (por RPC); 90 y 30 días de retención. |
| `audit_logs` | Antes/después de cada acción relevante; sólo inserción. |

## Triggers de integridad

| Trigger | Garantía |
|---|---|
| `sp_append_only` | `validation_decisions`, `competency_assessments` y `audit_logs` no admiten UPDATE/DELETE. |
| `sp_guard_vath` | Registros enviados no cambian horas/fecha/actividad; decididos no cambian estado ni horas verificadas. |
| `sp_guard_evidence` | Evidencia aprobada no se modifica ni se borra. |
| `sp_guard_credential` | Snapshot, linaje y código inmutables; sólo se permite revocar, alternar la verificación pública o volver más estricta la política de publicación del snapshot (R-5). |
| `sp_guard_hour_certificate` | Una constancia de horas no se borra ni cambia; sólo pasa de vigente a revocada. |
| `sp_guard_challenge_competencies` | Las competencias de un reto con postulaciones no retiradas no cambian (R-3). |
| `sp_on_auth_user_deleted` | Al borrar un usuario de Supabase Auth (la persona o AINDEV), `sp_forget_account` borra la cuenta si no tiene historial y la anonimiza si lo tiene. |
| `sp_tighten_credential_publication` | Una política de publicación más estricta en el reto llega a las credenciales ya emitidas (R-5). |
| `sp_on_auth_user_created` | Crea el perfil desde `auth.users`, sólo `student`/`company`/`university` por metadatos; admin nunca. No une a ninguna organización: las invitaciones se aceptan o rechazan explícitamente (`sp_respond_invitation`, R-1), y el rol supervisor llega sólo al aceptar una invitación de supervisor de una empresa verificada. |

## Row Level Security

- RLS **habilitado en las 35 tablas** (verificado por prueba). Ninguna tabla otorga `INSERT/UPDATE/DELETE` a `anon` ni `authenticated`, incluso si el proyecto tiene *default privileges* estilo Supabase (también verificado).
- Funciones auxiliares (`SECURITY DEFINER`, `search_path` fijo): `sp_current_role`, `sp_is_admin`, `sp_my_university_id`, `sp_is_org_member`, `sp_is_org_manager`, `sp_can_manage_challenge`, `sp_can_review_challenge`, `sp_is_participant`, `sp_can_view_challenge`, `sp_is_university_staff_for`, `sp_shares_challenge_with`, `sp_company_sees_student`, `sp_in_talent_pool`, `sp_can_view_profile`.

Resumen de visibilidad:

| Dato | Estudiante | Compañero de reto | Empresa / supervisor del reto | Universidad | Admin | Anónimo |
|---|---|---|---|---|---|---|
| Su perfil | ✔ | básico | si aplicó/participa o está en el talent pool | sus estudiantes (básico) | ✔ | sólo SkillPass público opt-in |
| Retos | publicados + propios | ✔ | los de su organización (incl. borradores) | publicados | ✔ | — |
| Evidencia | propia (incl. borradores) | no borradores del equipo | no borradores de su reto | **nunca** | ✔ | sólo publicada en credencial vigente |
| VATH | propias | **nunca** | de su reto | **nunca** (sólo agregados) | ✔ | — |
| Credenciales | propias | — | de su reto (talent pool: sólo vista enmascarada) | de sus estudiantes | ✔ | snapshot si `verification_enabled` |
| Auditoría | entradas donde es actor o sujeto | — | historial de sus retos/organización | — | ✔ | — |
| Constancias de horas | propias | — | — | de sus estudiantes | ✔ | por su código (snapshot y si sigue en firme) |

## RPCs

Todas reciben un único `p jsonb` y devuelven `jsonb`.

**Lectura** (`SECURITY INVOKER`): `sp_me`, `sp_lookups`, `sp_org_overview`, `sp_student_dashboard`, `sp_challenges`, `sp_challenge`, `sp_workspace`, `sp_validation_queue`, `sp_validation`, `sp_skillpass_me`, `sp_talent_profile`, `sp_company_dashboard`, `sp_university_dashboard`, `sp_admin_overview`, `sp_admin_list`, `sp_notifications`, `sp_evidence_file`. Con autorización propia (`SECURITY DEFINER`, sólo para la persona que llama): `sp_my_invitations`, `sp_export_my_data`, `sp_account_deletion_preview`, `sp_my_hour_certificates`.

**Lectura acotada** (`SECURITY DEFINER`, se autoriza sola): `sp_talent` (admin o empresa verificada; sólo estudiantes del talent pool), `sp_activity_feed`, `sp_university_pilot` (personal de una universidad verificada o admin) y `sp_admin_app_errors` (sólo admin).

**Escritura** (`SECURITY DEFINER`, autorización explícita + auditoría): `sp_delete_my_account`, `sp_respond_invitation`, `sp_leave_organization`, `sp_complete_onboarding`, `sp_update_profile`, `sp_update_privacy`, `sp_update_organization`, `sp_invite_member`, `sp_revoke_invitation`, `sp_remove_member`, `sp_save_challenge`, `sp_set_challenge_status`, `sp_apply`, `sp_withdraw_application`, `sp_decide_application`, `sp_end_assignment`, `sp_invite_to_challenge`, `sp_save_task`, `sp_set_task_status`, `sp_delete_task`, `sp_add_evidence`, `sp_update_evidence`, `sp_delete_evidence`, `sp_set_evidence_visibility`, `sp_save_vath`, `sp_delete_vath`, `sp_submit_for_validation`, `sp_complete_validation`, `sp_set_credential_verification`, `sp_revoke_credential`, `sp_admin_set_org_status`, `sp_admin_set_user_role`, `sp_admin_set_member`, `sp_admin_save_competency`, `sp_report_incident`, `sp_admin_update_incident`, `sp_mark_notifications_read`, `sp_issue_hour_certificate`, `sp_set_university_hours_goal`, `sp_admin_resolve_app_error`.

**Públicas** (`anon`): `sp_public_skillpass`, `sp_public_credential`, `sp_public_evidence_file`, `sp_is_public_evidence_object` (usada por la política de Storage), `sp_public_hour_certificate`, `sp_health`; y, sólo con la compuerta del servidor, `sp_rate_limit`, `sp_report_app_error`, `sp_email_claim` y `sp_email_done`. Devuelven sólo datos opt-in y acotados; en credenciales confidenciales se ocultan reto, organización, supervisor (nombre y cargo), modalidad y fechas exactas, y el resumen del SkillPass público no cuenta sus validadores.

Al final de la migración 4 se revoca `EXECUTE` de **todas** las funciones `sp_%` y se vuelve a otorgar sólo la lista anterior (prueba: `anon` sólo puede ejecutar las 4 públicas). Las migraciones posteriores que reemplazan una función (`create or replace`) conservan sus dueños y grants; las que crean una función nueva fijan sus permisos en la misma migración (`sp_visible_credentials_json` sólo para `authenticated`; `sp_challenge_publish_missing` para ningún rol de la API).

### Reglas para publicar un reto

Un borrador se guarda incompleto: bastan nombre, problema y objetivo (los demás campos obligatorios del formulario traen un valor por defecto). Para pasar de `draft` a `published` o `recruiting`, `sp_set_challenge_status` exige la organización verificada (`sp:organization_not_verified`); para abrir el reto (de `draft` a `published`, o a `recruiting` desde cualquier estado, incluidos `published` y `active`) exige además que esté completo (migración `20261015000001`):

| # | Requisito | Clave en `DETAIL` |
|---|---|---|
| 1 | Resumen | `summary` |
| 2 | Descripción | `description` |
| 3 | Industria | `industry` |
| 4 | Ubicación (no se pide si la modalidad es remota) | `location` |
| 5 | Condiciones de participación | `conditions` |
| 6 | Al menos una competencia | `competencies` |
| 7 | Al menos un entregable | `deliverables` |
| 8 | Supervisor | `supervisor_id` |
| 9 | Fechas de inicio y de fin | `start_date` |

Si falta algo lanza `sp:challenge_incomplete` con el primer faltante en `DETAIL` (la UI muestra «Al reto le falta: resumen (necesario para publicarlo o mantenerlo publicado).»). Un texto con sólo espacios en blanco cuenta como vacío: espacios, tabuladores y saltos de línea, y también los blancos Unicode (`\s` de JavaScript más U+0085 y U+200B), con el mismo conjunto en SQL y en `src/lib/challenge-readiness.ts`, sin depender del *locale* de la base. Cerrar la convocatoria o iniciar el reto nunca se bloquea. `sp_save_challenge` lanza el mismo error cuando un reto que ya no es borrador (publicado, en convocatoria, en curso o en revisión; completados y archivados no se editan) quedaría incompleto tras la edición.

`sp_challenge_publish_missing(challenge)` devuelve los faltantes (`text[]`) en ese orden fijo. Es interna: `SECURITY DEFINER` sin `EXECUTE` para `public`, `anon` ni `authenticated` (probado) y fuera de la lista blanca del servidor. `src/lib/challenge-readiness.ts` (`missingForPublish`) replica la lista para el formulario del reto y el panel «Ciclo de vida»; las pruebas comprueban que ambas den los mismos faltantes y en el mismo orden.

### Campos obligatorios de evidencia y organizaciones

- `sp_add_evidence` y `sp_update_evidence`: `task_id` siempre obligatorio y `deliverable_id` obligatorio cuando el reto tiene al menos un entregable (`sp:field_required`, `DETAIL` `task_id` / `deliverable_id`); ambos deben ser del mismo reto (`sp:invalid_field`). `linkEvidenceSchema` y `fileEvidenceSchema` (zod) exigen también `task_id` antes de llamar a la RPC.
- `sp_complete_onboarding` (al crear la organización de una cuenta de empresa) y `sp_update_organization` (organizaciones `company`): `website` obligatorio (`sp:field_required`, `DETAIL` `website`). Un sitio escrito debe empezar con `https://` (`sp:invalid_field`); las universidades pueden dejarlo vacío. La acción `completeOnboarding` lo revisa antes de llamar a la RPC.

### Vinculación universitaria verificada

Todo lo que ya lee `profiles.university_id` (analítica de la universidad, `sp_is_university_staff_for`, páginas públicas, talent pool, CSV) sigue igual y ahora significa «universidad verificada». La elección pasa por `sp_apply_student_profile` → `sp_choose_university`:

- La misma universidad verificada, o la misma solicitud (pendiente, rechazada o retirada): se mantiene tal cual, sin avisos nuevos.
- Otra universidad o ninguna: se deja el vínculo o la solicitud anteriores (con bitácora al dejar una universidad).
- Una universidad que rechazó o retiró al estudiante (`university_refusals`): la solicitud vuelve con ese estado, aunque el correo sea institucional. Sólo la universidad (o el admin) puede aprobarla después.
- Correo confirmado (`auth.users.email_confirmed_at`) del dominio o de un subdominio de la universidad: vínculo inmediato (`email_domain`).
- Cualquier otro caso: solicitud `pending`; se avisa a los miembros de la universidad como máximo una vez al día por estudiante.

Una universidad en re-verificación no aparece en `sp_lookups`, pero el estudiante que ya la tiene (o la pidió) la conserva al guardar su perfil: el formulario la sigue mostrando y la base de datos la acepta.

`sp_decide_university_request` (cualquier miembro de la universidad verificada, o el admin) aprueba una solicitud o a un estudiante rechazado que sigue eligiendo la universidad (`university`, o `admin` si no es miembro), rechaza una pendiente o retira a un vinculado, con notificación y bitácora; si la solicitud ya cambió, `sp:membership_request_closed`. `sp_set_university_domains` (dueño o manager, o el admin) guarda hasta 10 dominios en minúsculas; rechaza proveedores públicos, sus dominios padre (`com.mx` cubre `hotmail.com.mx`) y sufijos compartidos como `edu.mx` (`sp:domain_not_allowed`), y un dominio que se cruza con el de otra universidad salvo que lo registre el admin (`sp:domain_in_use`). Vincula al momento las solicitudes pendientes cuyo correo confirmado ya coincide, nunca las rechazadas. Bloquea la organización con `FOR NO KEY UPDATE` y cada escritor toma la fila del perfil antes que la de la solicitud, para no bloquearse entre sí.

La regla del dominio sólo vale si Supabase Auth exige confirmar el correo (en producción `mailer_autoconfirm` está desactivado; ver DEPLOYMENT §9). Un cambio de correo después de verificar no deshace el vínculo.

### Errores

Las RPCs lanzan `sp:<clave>` con el campo en `DETAIL` (p. ej. `sp:fair_work_unpaid_limit`, `sp:organization_not_verified`, `sp:invalid_transition`, `sp:field_required` con `task_id`, `sp:challenge_incomplete` con el primer faltante). El servidor los mapea a `errors.<clave>` del diccionario; una prueba verifica que cada clave lanzada en SQL tenga traducción en ambos idiomas.

## Skills Match (reglas, sin IA)

`sp_match_score(student, challenge)` → 0–100 con desglose. Sólo responde al propio estudiante (en retos que puede ver), al admin y a los revisores del reto respecto de estudiantes que aplicaron y no se retiraron; en otro caso devuelve `null`:

- Competencias (60): por cada competencia requerida, 100 % si está verificada, 60 % si sólo está declarada.
- Intereses (15): intersección entre intereses del estudiante y áreas del reto.
- Carrera (10): coincidencia con carreras sugeridas (o reto abierto a todas).
- Disponibilidad (15): horas semanales estimadas vs disponibilidad declarada.

## Seed DEMO

`supabase/seed.sql` (idempotente, fechas relativas a `current_date`): 60 competencias, 5 organizaciones ficticias + AINDEV (las 3 empresas con sitio web `https://….example`), 16 personas ficticias, 8 retos en todos los estados (el borrador «Documentación de eventos kaizen» aún no cumple los requisitos para publicar), aplicaciones, asignaciones, tareas, 11 evidencias (3 con archivo en `supabase/seed/files`), 18 registros VATH, validaciones, evaluaciones y 5 credenciales (p. ej. `SKP-2026-4A7C-91D2`). Todo con `is_demo = true` y nombres con «(DEMO)» o dominios `.invalid`.

## Pruebas de base de datos

`tests/database.test.ts` (145) y `tests/storage.test.ts` (10) cubren: RLS/grants, vinculación universitaria, doble factor, límite de intentos compartido, antivirus y cuarentena, aceptación de textos legales, roles e invitaciones, regresiones H-1…H-6 y riesgos residuales R-1…R-6 de la revisión de seguridad, campos obligatorios de la retroalimentación del 15 oct (evidencia con tarea y entregable, sitio web de empresa, reto completo para publicar, y que `src/lib/challenge-readiness.ts` coincide con la base), FLOW 01–08 y 10, revocación, aislamiento entre organizaciones/compañeros/universidad, Talent pool, admin, inmutabilidad, políticas de Storage, constancia de horas y tablero del piloto, registro de errores y verificación de salud. `tests/rehearsal-cleanup.test.ts` (6) recorre el ensayo general de producción con las mismas RPCs de la app y lo limpia con `scripts/rehearsal-cleanup.mjs` ([ENSAYO-GENERAL §13](ENSAYO-GENERAL.md#13-limpieza)): cada tabla queda idéntica, fila por fila, salvo una entrada en la bitácora; las negativas no cambian nada y las protecciones de inmutabilidad quedan encendidas. Corren en PGlite (`npm test`) y en PostgreSQL 16 real (`npm run test:pg`).
