# Seguridad y privacidad

Modelo de amenazas, controles implementados, resultados de la revisión y riesgos residuales.

## 1. Activos y actores

| Activo | Riesgo principal |
|---|---|
| Credenciales SkillPass (VATH, competencias) | Falsificación, alteración posterior, verificación de credenciales revocadas. |
| Evidencia (archivos, enlaces) | Fuga de información confidencial de empresas; archivos maliciosos. |
| Datos personales de estudiantes | Exposición a terceros sin consentimiento; perfilamiento. |
| Roles y organizaciones | Escalamiento de privilegios (convertirse en supervisor/admin, publicar sin verificación). |
| Secretos (service-role, DB URL, firma DEMO) | Exposición en el cliente o en git. |

Actores: visitante anónimo, estudiante, compañero de equipo, empresa/supervisor de otra organización, personal universitario, admin AINDEV, atacante con una cuenta válida.

## 2. Controles

### 2.1 Base de datos (fuente de verdad)

- **RLS en las 24 tablas** y grants de sólo `SELECT` a `anon`/`authenticated`; incluso con *default privileges* de Supabase no hay `INSERT/UPDATE/DELETE` directos (probado).
- **Mutaciones sólo por RPC** `SECURITY DEFINER` con `search_path` fijo que validan: identidad (`sp_actor`), rol, pertenencia a la organización, supervisor asignado, estado del reto/asignación, límites y formato.
- **Roles**: el alta sólo acepta `student`, `company`, `university` desde metadatos; `supervisor` sólo por invitación de una organización verificada, registrándose como «Empresa» con el correo invitado; `admin` jamás desde la app. Las invitaciones no revelan si una cuenta existe, no cambian el rol de un miembro y sólo un dueño (o el admin) quita a otro dueño. Un usuario no puede cambiar su propio rol; el admin no puede degradarse ni modificar otro admin.
- **Integridad**: decisiones de validación, evaluaciones y bitácora de sólo inserción; VATH decididas y evidencia aprobada inmutables; snapshot y linaje de credenciales inmutables incluso para el dueño de la base (probado).
- **Verificación humana**: una competencia sólo es «verificada» con una evaluación ≥ 3 de un supervisor autorizado; ninguna automatización puede marcarla.
- **Funciones**: se revoca `EXECUTE` de todas las `sp_%` y se reotorga sólo la lista blanca; `anon` sólo ejecuta las 4 funciones públicas y las 3 que usa el servidor de la app sin sesión (`sp_rate_limit`, `sp_email_claim`, `sp_email_done`), que sólo responden a quien presenta su compuerta (probado).
- **Público acotado**: las RPCs anónimas sólo devuelven datos opt-in (SkillPass público, credenciales con verificación habilitada, evidencia marcada pública en retos que lo permiten) y enmascaran proyectos confidenciales (reto, empresa, supervisor, modalidad y fechas exactas). Los archivos públicos sólo se pueden firmar por ruta exacta; el bucket no se puede listar.

### 2.2 Aplicación

- Lista blanca de RPCs en el servidor; ninguna ruta acepta nombres de función del cliente.
- zod en cada Server Action (forma, tamaño, enums, URLs https sin credenciales embebidas).
- Redirecciones post-login/demo con `safeNextPath` (bloquea `//host`, `/\host`, caracteres de control, esquemas); redirecciones relativas.
- Subidas: lista blanca MIME (sin SVG/HTML), *magic numbers*, tamaño máximo (`MAX_UPLOAD_MB`), nombres saneados, rollback del archivo si falla el registro.
- **Antivirus** (`20261105000001`, `scanner/`, `src/lib/server/scanner.ts`): con `SCANNER_URL` y `SCANNER_TOKEN`, cada archivo pasa por ClamAV **antes** de guardarse. Un archivo infectado nunca llega al bucket: se rechaza (`file_infected`) y queda en la bitácora (`evidence_upload_blocked`, con firma y nombre de archivo). Si el escáner no responde, la subida se rechaza (`scanner_unavailable`): falla cerrada. El servidor certifica la revisión ante `sp_add_evidence` con una compuerta derivada de `SCAN_GATE_SECRET` (sólo en Vercel, nunca en el escáner; la base guarda sólo su SHA-256), así que nadie puede marcar un archivo como revisado desde fuera. Con `platform_settings.scan_required = true` la base rechaza archivos sin esa certificación (`file_not_scanned`), y los que nunca se revisaron (guardados antes) quedan en **cuarentena**: sólo su autor los abre (`sp_evidence_file` → 423, política `evidence_select_visible` de Storage, `sp_public_evidence_file`, `sp_is_public_evidence_object`). El escáner corre aparte (Fly.io, ~2 GB), con token propio, sin acceso a la base ni a Storage, y no guarda los archivos.
- Descargas: consulta con RLS antes de servir; URL firmada de 60 s (Supabase) o archivo DEMO con protección de *path traversal*; *inline* sólo PDF e imágenes, `Content-Security-Policy: sandbox`, `nosniff`, `Content-Disposition` seguro.
- Exportación CSV con neutralización de fórmulas (`=`, `+`, `-`, `@`, tab).
- Errores: mensajes traducidos por clave; nunca se expone el texto de PostgreSQL ni trazas.
- **Credenciales Open Badges 3.0** (`src/lib/credentials/`, `src/lib/server/open-badges.ts`): sólo el titular descarga su credencial, y sólo si está vigente y con verificación pública. La firma (`eddsa-rdfc-2022`) usa una llave Ed25519 que vive sólo en Vercel (`CREDENTIAL_SIGNING_KEY`); el servidor comprueba cada firma antes de entregarla. Los contextos JSON-LD viajan con la app (copias oficiales verificadas en pruebas), así que firmar no consulta la red, y el modo *safe* de JSON-LD rechaza cualquier campo que un contexto no defina: nada de lo que se muestra queda sin firmar. Las listas de estado son públicas y firmadas, una por credencial; dicen sólo si está revocada, y sólo mientras su verificación pública esté activa. Límite de 20 descargas por minuto por cuenta.
- **Avisos por correo** (`20261114000001`, `src/lib/server/email.ts`, `src/lib/email/render.ts`): la cola `email_outbox` no tiene acceso desde la API; sólo el servidor de la app la trabaja, con una compuerta derivada de `EMAIL_GATE_SECRET` (la base guarda su SHA-256; sin esa fila no se pone nada en cola y `sp_email_claim`/`sp_email_done` responden `sp:email_unavailable`). La app sigue sin llave de servicio. La base entrega la dirección sólo de cuentas confirmadas que no son DEMO y no apagaron los avisos. El correo repite la frase del aviso de la plataforma: todo lo que escribieron usuarios (nombres, títulos) va escapado en el HTML y sin saltos de línea en el asunto, y los enlaces sólo apuntan a rutas de la propia plataforma (`safeNextPath`). Las invitaciones a direcciones sin cuenta tienen tope de 50 por organización cada 24 h y dicen quién invita y por qué llegó el correo. La cola guarda una copia de los parámetros del aviso 30 días. Cada persona puede apagar los avisos o cambiar su idioma (`email_settings`, sólo su fila). `/api/cron/email` exige `CRON_SECRET` cuando está configurada; sin ella está limitada y sólo puede enviar lo ya pendiente.
- **Límite de intentos compartido** (`20261104000001`, `src/lib/server/rate-limit.ts`): los contadores viven en la base de datos, así que valen para todas las instancias de Vercel. Por red (IPv4, o el /64 de IPv6) con márgenes amplios, porque un grupo entero entra desde la misma IP del campus; por cuenta, más estrictos:

  | Acción | Por red | Por cuenta |
  |---|---|---|
  | Iniciar sesión | 60 intentos / 5 min | 10 contraseñas incorrectas / 15 min por correo |
  | Crear cuenta | 40 / 10 min | 3 / hora por correo |
  | Reenviar confirmación | 10 / 10 min | 3 / 15 min por correo |
  | Recuperar contraseña | 20 / 10 min | 3 / 15 min por correo (nadie puede llenar de enlaces el buzón de otra persona) |
  | Código de doble factor | — | 5 / 5 min y 20 / hora por usuario |
  | Configurar doble factor | — | 5 / 10 min por usuario |
  | Subir archivos de evidencia | — | 20 / min por usuario |
  | Entrar a la demo pública (cada cambio de persona cuenta) | 120 / min | — |
  | Entrar a la DEMO local (cada visitante nuevo crea una base) | 30 / min | — |

  Sólo el servidor de la app usa `sp_rate_limit`: envía una compuerta derivada de `RATE_LIMIT_SECRET` (la base guarda sólo su SHA-256) y las llaves como HMAC-SHA256 con ese secreto, así que nadie puede consultar ni agotar desde fuera los contadores de otra persona, y la tabla no guarda correos ni IPs. Sin el secreto o sin la compuerta (DEMO local, base sin migrar) o si la base falla, la app usa el límite en memoria por instancia y deja de consultar la base durante un minuto. Bloquear por cuenta permite que alguien deje sin acceso unos minutos a otra persona escribiendo mal su contraseña a propósito; el CAPTCHA (abajo) lo encarece. En Vercel, `x-forwarded-for` lo fija la plataforma y el cliente no puede falsearlo.

  Supabase Auth tiene su propio límite para iniciar sesión (`/auth/v1/token`, contraseña incluida; en el panel, *Rate limit for token refreshes*): 150 por 5 min por IP, con ráfagas de 30, por omisión. Como la app inicia sesión desde su servidor, Supabase ve la IP de Vercel, la misma para todos los visitantes. Cuando responde 429, la app muestra «Demasiados intentos» (no «contraseña incorrecta») y no lo cuenta contra la cuenta. En la demo pública ese límite es de 900 por 5 min desde el 5 dic, para que un grupo entero pueda entrar a la vez; en producción sigue en 150 y sólo se sube a 900 durante las sesiones grupales, hasta que haya CAPTCHA: ese límite frena a quien prueba contraseñas llamando a Supabase directamente, donde no aplican los límites de la app ([STATUS OI-04](STATUS.md#problemas-abiertos)).
- **CAPTCHA** (Cloudflare Turnstile; `src/components/captcha.tsx`, `src/lib/server/captcha.ts`): listo en la app desde el 8 dic y apagado hasta configurar `TURNSTILE_SITE_KEY` ([DEPLOYMENT §3.4](DEPLOYMENT.md#34-captcha-cloudflare-turnstile)). Lo piden los cinco formularios que llegan a Supabase Auth: iniciar sesión, registrarse, reenviar la confirmación, recuperar la contraseña y confirmar la contraseña antes de eliminar la cuenta (la entrada a la demo no). El navegador resuelve la verificación y manda su token con el formulario; la acción del servidor lo pasa a Supabase, que lo verifica con Cloudflare usando la *Secret Key*, guardada sólo en Supabase. Sin token, la app no llama a Supabase (`captcha_required`) y el intento cuenta igual para los límites de arriba. Un token sirve una vez y Supabase lo gasta aunque la contraseña sea incorrecta, así que después de cada intento el formulario pide otro y el botón espera. Si Supabase rechaza el token, la app dice que la verificación falló (`captcha_failed`): no culpa a la contraseña ni lo cuenta contra la cuenta. La CSP admite el script de Turnstile y su iframe (`challenges.cloudflare.com`) sólo mientras hay *Site Key* (§2.4). La protección real es la opción de Supabase: con ella activa, quien llame directamente a Supabase Auth para iniciar sesión con contraseña, registrarse, recuperar o reenviar necesita un token nuevo en cada intento; sin ella, nadie verifica el token. Las llamadas con llave de servicio no lo necesitan, y la app no tiene esa llave.

### 2.3 Sesiones

- Supabase Auth con cookies gestionadas por `@supabase/ssr`; `proxy.ts` refresca la sesión y protege rutas privadas (la autorización real se repite en servidor y base de datos).
- DEMO local: cookie `sp_demo` HttpOnly, `SameSite=Lax`, `Secure` detrás de HTTPS, firmada con HMAC-SHA256 y comparación en tiempo constante; expira con el TTL del escenario.
- Server Actions de Next.js validan `Origin` contra `Host` (CSRF).

### 2.4 Cabeceras HTTP

`Content-Security-Policy` por petición desde `src/proxy.ts` (`src/lib/csp.ts`): `script-src 'self' 'nonce-…' 'strict-dynamic'`, con un *nonce* aleatorio de 128 bits distinto en cada respuesta que Next.js pone en sus propios scripts, así que ningún script en línea inyectado puede ejecutarse (sin `'unsafe-inline'` en scripts desde el 3 dic; `'unsafe-eval'` sólo en desarrollo). Estilos con `'unsafe-inline'`, porque los atributos `style` de React no admiten *nonce*. Con el CAPTCHA encendido (`TURNSTILE_SITE_KEY`), y sólo entonces, se agregan `https://challenges.cloudflare.com` a `script-src` (respaldo para navegadores sin `'strict-dynamic'`; los demás confían en el script porque lo inserta el código de la app) y `frame-src https://challenges.cloudflare.com` para el iframe de Turnstile. Además: ningún otro script de terceros, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`; las descargas de archivos llevan su propia política con `sandbox`. Todas las páginas se renderizan por petición (requisito del *nonce*). Otras cabeceras: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictiva, sin `X-Powered-By`. Rutas privadas con `Cache-Control: private, no-store` y `X-Robots-Tag: noindex`.

### 2.5 Secretos

- `SCANNER_TOKEN` (≥ 32 caracteres, en Vercel y en el escáner): autentica a la app ante el escáner. `SCAN_GATE_SECRET` (≥ 32 caracteres, sólo en Vercel): deriva la compuerta del antivirus; `scripts/scan-gate.mjs` imprime el SQL que la guarda (su SHA-256) y enciende `scan_required`.
- `CREDENTIAL_SIGNING_KEY` (sólo en Vercel, *Sensitive*): la llave que firma las credenciales Open Badges 3.0. Quien la tenga puede emitir credenciales a nombre de SkillPass; su llave pública está en `/.well-known/did.json`. Procedimiento de rotación y de filtración en [DEPLOYMENT §3.2](DEPLOYMENT.md#32-credenciales-open-badges-30).
- `RESEND_API_KEY` (sólo en Vercel, *Sensitive*; permiso *Sending access*): envía los avisos por correo. `EMAIL_GATE_SECRET` (≥ 32 caracteres, sólo en Vercel): deriva la compuerta de la cola de correo; `scripts/email-gate.mjs` imprime el SQL que guarda su SHA-256. `CRON_SECRET`: lo envía Vercel a las tareas programadas.
- `RATE_LIMIT_SECRET` (≥ 32 caracteres, sólo en Vercel): firma las llaves del límite de intentos y deriva su compuerta; `scripts/rate-limit-gate.mjs` imprime el SQL que guarda la compuerta (su SHA-256) en la base. Al cambiarlo hay que volver a guardar la compuerta.
- La app sólo usa la llave **pública** de Supabase. La service-role key y la URL de base de datos se usan exclusivamente en la máquina del operador (`npm run seed -- --supabase`) y nunca se configuran en Vercel.
- `.env*` ignorado por git (excepto `.env.example` sin valores). No hay llaves reales en el repositorio.
- `/api/health` no expone configuración sensible (probado).

### 2.6 Dependencias

- Versiones exactas en `package.json` y `package-lock.json`; Vercel y CI instalan con `npm ci`.
- CI (`.github/workflows/skillpass-quality.yml`) corre `npm audit` en cada *push*: falla con avisos **altos o críticos** en las dependencias que llegan a producción y con avisos **críticos** en las herramientas de desarrollo. El mismo flujo tiene una ejecución semanal, y `.github/dependabot.yml` propone actualizaciones agrupadas contra la rama de producción; GitHub sólo lee ambas cosas de la rama predeterminada del repositorio (hoy `main`, sin la app), así que se activan cuando esa rama sea la de producción.
- Actualizaciones por avisos: Next.js 16.3.6 → 16.4.6 (crítico: denegación de servicio con Server Actions, que usan todos los formularios, y ejecuciones remotas de código en funciones que SkillPass no usa), zod 4.6.5 → 4.6.7, vitest 5.0.2 → 5.1.0 y typescript-eslint 8.73.0, con sus dependencias transitivas corregidas; y el 3 dic, cross-spawn 7.0.6 → 7.1.2 (herramienta de desarrollo; crítico sólo en Windows). `npm audit`: sin avisos.

## 3. Privacidad

- **Minimización**: no se piden atributos sensibles (edad, género, etnia, etc.). El explorador de talento no rankea con criterios opacos (orden alfabético por defecto, filtros por evidencia).
- **Consentimiento**: SkillPass público y aparición en el talent pool son opt-in; la verificación pública puede desactivarse por credencial.
- **Separación**: la universidad sólo ve agregados y datos básicos de sus estudiantes; nunca evidencia ni registros VATH individuales. Compañeros de reto no ven las horas de otros.
- **Doble factor** (`20261103000002`): en producción, el admin de AINDEV y quien complete una validación (y con ella emita una credencial) necesitan una sesión con segundo factor (TOTP de Supabase Auth, `aal2`). Lo exige la base de datos (`sp_is_admin`, `sp_complete_validation`), no sólo la interfaz; la app lleva a admins y supervisores a `/mfa` al entrar. Si alguien pierde su app, AINDEV borra su factor en el panel de Supabase (Authentication → Users) y la persona lo configura de nuevo.
- **Vinculación universitaria verificada** (`20261103000001`): elegir una universidad no da acceso a nada por sí solo. El vínculo existe cuando el correo confirmado del estudiante es de un dominio que registró la universidad o cuando su personal aprueba la solicitud; mientras tanto la universidad sólo ve nombre, correo, carrera y semestre de quien lo pidió, y nadie más ve la solicitud (tabla aparte, legible sólo por el estudiante). Un rechazo o retiro es definitivo hasta que la universidad lo revierta. No se admiten dominios de correo público, sus dominios padre ni sufijos compartidos, y una universidad no puede registrar los dominios de otra. Cada alta, rechazo, retiro o cambio de dominios queda en la bitácora. Depende de que Supabase Auth exija confirmar el correo (desactivar `mailer_autoconfirm`, aunque sea unos minutos, permitiría vincularse con un correo ajeno). Decidir solicitudes y editar dominios no exige el doble factor.
- **Enlace de registro por universidad** (`20261203000001`): el código del enlace tiene 122 bits aleatorios, sólo lo ven los miembros de la universidad y caduca (máximo 90 días). La página pública sólo dice a qué universidad pertenece un enlace vigente. Unirse exige una cuenta de estudiante con sesión; la aprobación automática la decide la universidad, y aun así un rechazo o retiro anterior se respeta. Cambiar el enlace anula el anterior al instante. Crear, cambiar o desactivar el enlace y cada uso quedan en la bitácora, sin el código.
- **Confidencialidad de empresas**: `publication_policy` (`public_allowed`, `summary_only`, `confidential`) controla qué aparece públicamente; proyectos confidenciales se muestran como «Proyecto confidencial», con validador «Responsable de la empresa (confidencial)» y sin empresa, fechas ni modalidad.
- **Propiedad intelectual**: cada reto declara `ip_policy` y detalles; nada se asume propiedad de AINDEV.
- **Aviso de privacidad y Términos** (`20261113000001`, [LEGAL](LEGAL.md)): borradores listos y **sin publicar** hasta la revisión legal. Publicados, el registro exige aceptarlos, las cuentas existentes aceptan al entrar y la base guarda quién aceptó qué versión, cuándo, cómo y en qué idioma (sin IP; filas de sólo lectura). La descarga de los propios datos y la baja de la cuenta son de autoservicio (punto siguiente).
- **Acceso y cancelación** (`20261203000003`): «Descargar mis datos» entrega un JSON con todo lo que SkillPass guarda de la persona (de la bitácora, sólo acción y fecha: sus detalles pueden nombrar a otros); límite de 10 descargas por hora. «Eliminar mi cuenta» pide la contraseña (límite de 5 intentos cada 15 minutos) y borra el usuario de Supabase Auth: ya no puede entrar y su correo queda libre. Un trigger en `auth.users` olvida la cuenta, también si AINDEV la borra desde el panel: sin historial se borra entera; con historial queda un perfil anónimo al que apunta el trabajo validado (bitácora inmutable, decisiones de sólo inserción, credenciales y evidencias revisadas), sin datos personales, con las credenciales revocadas y no verificables (su registro inmutable conserva el nombre con que se emitieron) y sin poder actuar ni leerse a sí mismo con un token sobrante (`sp_actor`, `sp_me`). Los archivos de borradores se borran de Storage con la sesión de la persona; los de evidencias revisadas se quedan con su reto. Cuentas demo y admin, la única responsable de un equipo y quien supervisa retos abiertos no pueden borrarse solas.
- **Credencial descargable** (Open Badges 3.0): la controla el estudiante y lleva lo mismo que su verificación pública (nombre, reto, organización, horas, competencias y quién validó); su correo va sólo como hash SHA-256 con sal, para que quien ya lo conozca pueda comprobar que es suyo. En retos confidenciales también se omiten reto, empresa, validador y fechas. Las listas de estado son una por credencial: SkillPass ve cuándo se consulta una credencial, igual que con la verificación por URL.
- **Constancia de horas y tablero del piloto** (`20261205000001`): la constancia la emite sólo la persona, desde sus credenciales vigentes con verificación pública, y lleva lo mismo que esas verificaciones más su carrera, semestre y universidad (los retos confidenciales siguen enmascarados: sin reto, empresa ni fechas). Quien tenga el código la consulta; la respuesta dice si sigue en firme y si cada credencial que lista lo sigue. Es inmutable (sólo se revoca), máximo 5 al día, y se revoca al eliminar la cuenta. El tablero del piloto y su CSV sólo los ven el personal de una universidad verificada y AINDEV, y sólo con los estudiantes ya vinculados a esa universidad: horas, credenciales y estado, nunca evidencia ni registros de horas individuales.
- **Registro de errores** (`20261205000002`): guarda dónde y cómo falló la plataforma, no quién la usaba. Antes de enviar se borran correos, tokens, consultas de las URL, valores de filas y el nombre que lleva la dirección de un SkillPass público; del navegador sólo se guarda familia y versión mayor (p. ej. «Chrome 131 · Android»); nunca la IP ni el usuario. Sólo los admins lo leen; 90 días de retención. Los reportes del navegador sólo se aceptan del mismo sitio y con límite por red; el tipo de error que llega a los avisos y correos de los admins sólo puede ser un identificador (`TypeError`), nunca texto libre. La revisión de caídas publica sus avisos como issues del repositorio público: sólo dicen si el sitio responde.
- **Datos DEMO**: ficticios, con dominios `.invalid` y marcados en UI, base de datos (`is_demo`) y páginas públicas.

## 4. Resultados de la revisión (esta entrega)

| Verificación | Resultado |
|---|---|
| RLS habilitado en todas las tablas; sin escrituras directas | ✔ prueba automatizada (PGlite y PostgreSQL 16) |
| `anon` sin lectura de tablas ni RPCs privadas | ✔ |
| Escalamiento de rol por metadatos o por `sp_update_profile` | ✔ bloqueado |
| Revisores de otra empresa no leen datos de Nova | ✔ |
| Compañeros no ven horas ni solicitudes de validación ajenas (UI → «Página no encontrada»), ni borradores o resultados ajenos en la actividad del workspace | ✔ BD + E2E (actividad: H-4) |
| Universidad no lee evidencia ni VATH; descarga de archivo → 404 | ✔ BD + E2E |
| Credencial revocada: sólo admin, definitiva, fuera de totales públicos | ✔ |
| Políticas de Storage (carpeta propia, reto activo, público sólo con credencial vigente y sólo firma por ruta exacta, sin listado) | ✔ prueba con esquema Storage simulado (13 operaciones) + E2E de descarga pública contra Supabase (H-5) |
| Invitaciones: sólo organizaciones verificadas, sin enumeración de cuentas, sin cambio de rol de miembros, un estudiante nunca se convierte en personal | ✔ BD (H-1) |
| Skills Match sólo para postulantes del reto del revisor, el propio estudiante o el admin | ✔ BD (H-2) |
| Credenciales confidenciales sin empresa, reto, supervisor, modalidad ni fechas en la verificación pública | ✔ BD (H-3) |
| *Open redirect* en login/demo/callback | ✔ unit + E2E |
| Inyección CSV, *sniffing* de archivos, nombres con rutas | ✔ unit |
| Cabeceras de seguridad | ✔ E2E |

Hallazgos corregidos durante la revisión:

1. **Storage**: la política de lectura exigía una fila de evidencia; en Supabase el estudiante no habría podido leer/eliminar su archivo recién subido (rollback fallido). Se añadió la condición «carpeta propia».
2. **Esquemas zod**: campos opcionales fallaban cuando la clave no venía en el payload (zod 4). Corregido con `.optional()` antes de `.transform()`.
3. **Redirecciones** construidas con `request.url` podían cambiar de host (perdiendo la cookie de sesión); ahora son relativas.
4. **Guardas de redirección** duplicadas e incompletas (no bloqueaban tabs/saltos de línea); consolidadas en `safeNextPath`.

## 5. Riesgos residuales y recomendaciones

| Riesgo | Mitigación recomendada |
|---|---|
| CAPTCHA (Cloudflare Turnstile) listo en la app desde el 8 dic pero apagado: hasta encenderlo, quien llame directamente a Supabase Auth sólo encuentra el límite propio de Supabase (el límite de intentos compartido de la app está activo en producción desde el 3 nov y en la demo pública desde el 5 dic; sin `RATE_LIMIT_SECRET` y su compuerta, como en la DEMO local, es por instancia) | Encenderlo: *Site Key* en Vercel y después la protección de Supabase Auth con la *Secret Key* ([DEPLOYMENT §3.4](DEPLOYMENT.md#34-captcha-cloudflare-turnstile)). |
| Antivirus listo en el código (`20261105000001`, `scanner/`) pero sin escáner desplegado: hasta entonces los archivos se guardan sin revisar | Desplegar `scanner/` (Fly.io), configurar `SCANNER_URL`/`SCANNER_TOKEN` en Vercel y encender `scan_required` (`scanner/README.md`). ClamAV detecta malware conocido; no sustituye a abrir archivos con cuidado. |
| Políticas de contraseña/confirmación dependen de la configuración de Supabase Auth | Configurar longitud mínima ≥ 10, confirmación de email y protección de contraseñas filtradas. |
| Modo DEMO `supabase` comparte estado entre visitantes | Usar un proyecto Supabase exclusivo de demo y re-sembrar periódicamente; nunca en el proyecto productivo. |
| DEMO local: ~42 MB de disco por escenario | Ajustar `NEXUS_DEMO_MAX_SESSIONS` y `NEXUS_DEMO_TTL_HOURS` al disco disponible. |
| Pruebas contra Supabase en la nube sólo en el proyecto de demo | Repetir migraciones, checklist y E2E en un staging del proyecto productivo antes de abrirlo (la demo ya pasó FLOW 01–10, ver DEPLOYMENT §8). |
| Aviso de privacidad y Términos en borrador, sin publicar; sin DPA con proveedores ni convenios | Revisión legal de AINDEV (LFPDPPP), definir razón social, domicilio, buzón y jurisdicción, y publicar ([LEGAL](LEGAL.md)); acuerdos con empresas y universidades aparte. |

## 6. Supabase Advisors y revisión de seguridad (7–8 oct 2026)

Revisión de los *advisors* del proyecto de demo, con cada aviso trazado al código y cada hallazgo **reproducido** con un script (PGlite con las migraciones y el seed reales; el de Storage, además, con peticiones anónimas de sólo lectura a la demo).

**Rendimiento.** `auth_rls_initplan` (11) quedó en 0 con `20261007000001_rls_initplan.sql`; `unindexed_foreign_keys` bajó de 40 a 28 con `20261007000002_fk_indexes.sql` (las 28 restantes son columnas de auditoría que nunca se filtran). Los `unused_index` (INFO) son esperables mientras la demo tenga poco tráfico.

**`SECURITY DEFINER` ejecutables por `anon`/`authenticated` (63 avisos).** Son el diseño: las tablas sólo se leen bajo RLS y toda escritura pasa por RPCs que autorizan al llamante. Clasificación tras las correcciones:

| Tipo | Funciones | Conclusión |
|---|---|---|
| RPC de mutación que se autoriza sola (`sp_actor`, rol, pertenencia, estado) | 34 | ✔ (`sp_invite_member` corregido, H-1) |
| Helpers de RLS (sólo responden sobre las relaciones del propio llamante) | 15 | ✔ deben ser ejecutables porque las políticas se evalúan como el llamante |
| Lecturas acotadas al llamante | 3 (+2 con H-6) | ✔ (`sp_activity_feed` corregido, H-4; `sp_talent` y `sp_visible_credentials_json` nuevas, H-6) |
| Superficie pública por diseño (verificación de credenciales y SkillPass) | 6 | ✔ (enmascaramiento confidencial H-3 y Storage H-5 corregidos) |
| Cálculo de compatibilidad | 1 | ✔ `sp_match_score` acotado (H-2) |

Protección de contraseñas filtradas (HaveIBeenPwned): requiere plan Pro de Supabase.

**Hallazgos corregidos.** Existían desde la versión inicial. Cada uno se reprodujo con un script antes de corregirlo; cada corrección es una migración nueva con pruebas de regresión que fallan sin ella. Una segunda revisión adversarial volvió a correr los *exploits* contra las correcciones (todos cerrados), las atacó y lo que encontró se corrigió en las mismas migraciones. Las seis están aplicadas en producción (H-6 el 8 oct, en una transacción con verificación previa y posterior: 14 comprobaciones de política, dueños y permisos, todas correctas; *Security Advisor* sin errores). En la demo están H-1…H-5; H-6 no se pudo aplicar ahí porque el proyecto de demo ya no acepta cambios desde el entorno de despliegue.

| ID | Severidad | Hallazgo | Corrección |
|---|---|---|---|
| H-1 | Media | `sp_invite_member`: un *manager* podía degradar al dueño «invitándolo» con otro rol y luego quitarlo (organización sin dueño); las respuestas permitían enumerar cuentas y su tipo; cuentas existentes se agregaban sin consentimiento; una invitación previa convertía a un futuro estudiante en personal de la organización al registrarse. | `20261007000003_invitation_hardening.sql`: invitar exige organización verificada y sólo registra una invitación pendiente (respuesta única `invited`; `already_member` para miembros actuales; nunca cambia roles). Sólo un dueño o el admin quita a un dueño (con bloqueo de la organización) y al quitar a alguien se revocan las invitaciones que creó. Al registrarse, la invitación sólo aplica si la organización está verificada y el tipo de cuenta coincide; al iniciar sesión se acepta la más reciente sólo si la persona no pertenece a otra organización de ese tipo. |
| H-2 | Media | `sp_match_score`: cualquier revisor de cualquier reto (incluso una empresa sin verificar con un borrador) podía consultar de cualquier estudiante competencias verificadas/declaradas, carrera oculta, intereses y disponibilidad. | `20261007000004_match_score_scope.sql`: sólo el propio estudiante (en retos que puede ver), el admin o los revisores del reto respecto de estudiantes que aplicaron y no se retiraron. |
| H-3 | Media | Credenciales confidenciales: la verificación pública publicaba nombre y cargo del supervisor (que nombran la empresa), y fechas exactas y modalidad que, con la industria, identificaban el reto en la lista pública. | `20261007000005_confidential_credential_mask.sql`: esos campos son `null` en credenciales confidenciales (se enmascara al leer; el *snapshot* es inmutable) y el resumen del SkillPass público no cuenta sus validadores. La UI muestra «Responsable de la empresa (confidencial)». |
| H-4 | Baja | `sp_activity_feed`: compañeros y revisores veían títulos de evidencia en borrador de un compañero y podían inferir el resultado de su validación. | `20261007000006_activity_feed_visibility.sql`: cada evento se filtra con la misma regla que la fila que describe; el contexto del llamante se evalúa una vez por consulta. |
| H-5 | Baja | La política pública de Storage también aplicaba al listado del bucket: con la llave pública se podían enumerar y descargar archivos de evidencia pública sin el código de la credencial. | `20261007000007_storage_public_sign_only.sql`: la política sólo aplica a la firma de URL (`storage.object.sign` / `sign_many`). Comprobado en vivo: el listado anónimo devuelve `[]` y la descarga pública por la app sigue funcionando. Requiere un storage-api que fije `storage.operation` (Supabase alojado lo hace). |
| H-6 | Media | La rama «talent pool» de la política `credentials_select` permitía a cualquier miembro de una empresa verificada leer la fila completa de credenciales de un estudiante del talent pool, incluido el *snapshot* con empresa, reto y supervisor de credenciales confidenciales; el filtro por reto de `sp_talent` revelaba quién completó un reto confidencial de otra empresa. | `20261008000001_talent_credentials_scope.sql`: la política ya no tiene rama de talent pool (leen la fila su titular, los revisores del reto —dueño, managers y supervisor—, el admin y la universidad del estudiante); `sp_talent_profile` recibe las credenciales ya enmascaradas de `sp_visible_credentials_json`; `sp_talent` pasa a `SECURITY DEFINER` (ya sólo atendía al admin y a empresas verificadas, y sólo lista estudiantes del talent pool), muestra sólo universidades verificadas (el admin también las pendientes) y su filtro por reto ignora credenciales confidenciales salvo para los revisores de ese reto. Efecto colateral buscado: el supervisor que emitió una credencial la ve en validaciones y en su panel aunque el estudiante no esté en el talent pool (antes dependía de esa rama). |

**Riesgos residuales** (documentados; R-1, R-3 y R-5 corregidos el 3 dic con `20261203000002`, aplicada en producción):

| ID | Severidad | Riesgo | Recomendación |
|---|---|---|---|
| R-1 | Corregido (3 dic) | Una invitación de una organización verificada se aplicaba sola al registrarse o al iniciar sesión. | `20261203000002_residual_risks.sql`: nadie entra a una organización sin aceptarlo. La invitación aparece en el onboarding y en el tablero (y como aviso si ya hay cuenta) con «Aceptar y unirme» / «Rechazar»; quien invitó recibe la respuesta. Un miembro puede salir por sí mismo («Salir» en Mi organización), salvo el único responsable o quien supervisa un reto sin terminar. |
| R-2 | Baja | Dueños y managers ya no pueden cambiar el rol de un miembro (antes se hacía, de forma insegura, re-invitándolo); sólo el admin (`sp_admin_set_member`). | RPC `sp_set_member_role` con reglas de dueño. |
| R-3 | Corregido (3 dic) | Un revisor podía editar las competencias de un reto con postulantes y recalcular la compatibilidad, como oráculo sobre las competencias verificadas del postulante. | Las competencias se congelan mientras hay postulaciones no retiradas (trigger en la base; el formulario las muestra de sólo lectura y lo explica). AINDEV puede corregirlas. |
| R-4 | Baja | Compañeros de reto ven el estado de revisión y los comentarios de la evidencia ya enviada de un compañero (`sp_workspace`), de lo que pueden inferir su resultado (la actividad ya no lo expone). | Decidir la política; si no deben verlo, ocultar estado y comentario a quien no es dueño ni revisor. |
| R-5 | Corregido (3 dic) | La política de publicación se leía sólo del *snapshot*: si la empresa volvía confidencial un reto después de emitir credenciales, éstas seguían públicas. | Una política más estricta en el reto llega en el acto al *snapshot* de las credenciales ya emitidas (nunca una más laxa), y con ella a la verificación pública, el SkillPass, el talent pool, Open Badges y los archivos públicos; el titular recibe un aviso. Una credencial Open Badges ya descargada no se puede recuperar. |
| R-6 | Baja | Un reto confidencial sigue en el catálogo de usuarios autenticados mientras está publicado, en curso o completado (título, empresa, fechas, competencias), y la vista enmascarada de la credencial conserva industria, horas, competencias y fecha de emisión. Cruzar ambos podría sugerir de qué reto viene una credencial confidencial; no se demostró. Los agregados del talent pool también cuentan credenciales con verificación pública desactivada. | Decidir si los retos confidenciales salen del catálogo al cerrar la convocatoria y si los agregados deben excluir credenciales ocultas. |
