# Ensayo general en producción (A4)

Recorrido completo de SkillPass **en producción** (`https://skillpass.aindev.com.mx`) con cuentas de prueba y
correos reales, rol por rol, antes de invitar a la primera universidad. Es la lista de *go/no-go* del piloto: si
todo lo obligatorio pasa (§12), se puede abrir. Al terminar, la limpieza (§13) borra lo que el ensayo dejó, en
una sola sentencia y sin tocar nada más.

Los nombres entre comillas son los de las pantallas del rediseño de diciembre de 2026 ([UX-FLOWS](UX-FLOWS.md)); la corrida de
§16 se hizo con las anteriores.

| | |
|---|---|
| Duración | 2½–3 h. Los pasos de correo dependen de la espera de 15 min entre avisos (§10.1). |
| Personas | Dos (recomendado): una lleva **U**, **T** y **T2**; otra **E** y **S**; **A** es la cuenta admin de AINDEV. También puede hacerlo una sola persona con varios perfiles de navegador y un teléfono. |
| Cuándo | Con los interruptores que se quieran probar ya encendidos (§0.1) y, de preferencia, con Supabase y Vercel en plan de pago (A2). Antes de que entren usuarios reales: mientras dura, el reto y el estudiante de prueba son visibles para cualquier cuenta verificada. |
| Dónde | Sólo en producción. Nunca en la demo (`demo.skillpass.aindev.com.mx`): es un proyecto compartido y ahí sólo se hacen pruebas de lectura. |
| Qué queda | Nada del ensayo tras §13, salvo registros operativos: errores agrupados en Administración → Errores, y los logs de Vercel, Supabase Auth y Resend. |

Marcas: **[U]** universidad · **[E]** empresa · **[S]** supervisor · **[T]** estudiante · **[T2]** segundo
estudiante · **[A]** admin AINDEV. Los pasos con **[correo]**, **[captcha]**, **[antivirus]**, **[legal]** u
**[open badge]** se omiten si ese interruptor está apagado. Cada «✓» es una comprobación: anota el resultado en
la bitácora (§14).

## 0. Preparación (la víspera, 30 min)

### 0.1 Interruptores

Abrir `https://skillpass.aindev.com.mx/api/health`:

| Campo | Esperado | Si no |
|---|---|---|
| `status`, `database` | `ok` | No ensayar: revisar [DEPLOYMENT §10](DEPLOYMENT.md#10-monitoreo-caídas-y-errores). |
| `supabase` / `demoMode` | `true` / `off` | No ensayar. |
| `openBadges` | `on` | Se omite **[open badge]**. |
| `email` | `on` (además de la compuerta en la base, [DEPLOYMENT §3.1](DEPLOYMENT.md#31-avisos-por-correo)) | Se omite **[correo]**. Los correos de confirmación de cuenta salen igual: los manda Supabase Auth. |
| `captcha` | `on` (y la llave secreta en Supabase, [§3.4](DEPLOYMENT.md#34-captcha-cloudflare-turnstile)) | Se omite **[captcha]**. |
| `antivirus` | `on` | Se omite **[antivirus]**. |

Textos legales (A1): con las variables `LEGAL_*` puestas, `/legal/privacy` y `/legal/terms` responden y el
registro pide aceptarlos (**[legal]**). Sin ellas no existen y el registro no los pide.

### 0.2 Personas, cuentas y dispositivos

Usar un buzón propio con alias `+` (Gmail y Google Workspace los admiten): cada alias es una cuenta distinta de
SkillPass y todo llega a la misma bandeja. Todos los alias llevan `+ensayo` para encontrarlos y borrarlos
después. Las direcciones reales se anotan en la bitácora, **nunca** en el repositorio.

| Marca | Cuenta (tipo) | Nombre | Correo | Dónde |
|---|---|---|---|---|
| U | Universidad | Ensayo Universidad | `buzon+ensayo-uni@…` | Navegador 1 |
| E | Empresa | Ensayo Empresa | `buzon+ensayo-empresa@…` | Navegador 2 |
| S | Empresa → supervisor por invitación | Ensayo Supervisor | `buzon+ensayo-supervisor@…` | Navegador 3 + app de autenticación en un teléfono |
| T | Estudiante | Ensayo Estudiante | `buzon+ensayo-estudiante@…` | **Teléfono** (prueba móvil) |
| T2 | Estudiante | Ensayo Estudiante Dos | `buzon+ensayo-estudiante2@…` | Ventana privada |
| A | Admin AINDEV (ya existe, con doble factor) | — | la cuenta admin | Navegador 4 + su app de autenticación |

Un perfil de navegador por cuenta (perfiles de Chrome, contenedores de Firefox o ventanas privadas): dos cuentas
en el mismo perfil comparten la sesión y se pisan. Los nombres de las organizaciones **deben empezar con
«ENSAYO»**: la limpieza se niega a borrar cualquier otra.

### 0.3 Material

- `ensayo.pdf`: un PDF de una página, de menos de 4 MB (`MAX_UPLOAD_MB`), que diga «Ensayo general: no es una entrega real».
- **[antivirus]** El archivo de prueba EICAR (inofensivo, todos los antivirus lo detectan), descargado de eicar.org como `.txt`.
- Un segundo teléfono o una computadora para escanear los códigos QR.
- Esta guía y la bitácora (§14) a la mano, con la hora de inicio.

### 0.4 Foto inicial de la base

Antes de empezar, en Supabase → SQL Editor (proyecto `skillpass-prod`) o pidiéndoselo a Claude por la API de
administración (sólo lectura). Guardar el resultado en la bitácora:

```sql
select (select count(*) from auth.users) as usuarios,
       (select count(*) from public.organizations) as organizaciones,
       (select count(*) from public.challenges) as retos,
       (select count(*) from public.credentials) as credenciales,
       (select count(*) from public.hour_certificates) as constancias,
       (select count(*) from public.evidence) as evidencias,
       (select count(*) from public.incidents) as incidentes,
       (select count(*) from public.audit_logs) as bitacora,
       (select count(*) from storage.objects where bucket_id = 'evidence') as archivos;
```

## 1. Universidad y empresa se registran (20 min)

1. **[U]** `/signup` («Crea tu cuenta») → «Tipo de cuenta»: «Universidad» → «Nombre completo» `Ensayo Universidad`,
   su correo y una contraseña de 10+ caracteres → **[legal]** marcar la aceptación → **[captcha]** esperar a que
   «Verificación de seguridad» se resuelva sola → «Crear cuenta».
   - ✓ Llega a «Revisa tu correo» con su dirección escrita.
2. **[U]** Abrir el correo de SkillPass (`noreply@aindev.com.mx`) **en otro dispositivo** (el teléfono) → «Confirmar mi cuenta».
   - ✓ El correo llega en menos de 2 min y no en Spam (anotar el tiempo).
   - ✓ El enlace abre SkillPass con la sesión iniciada en «Completa tu perfil».
3. **[U]** Onboarding: «Nombre de la institución» `ENSAYO Universidad AINDEV`, «Programas / carreras»
   `Ingeniería en Sistemas`, «Sitio web (https)» `https://aindev.com.mx`, «Tu puesto» `Coordinación de vinculación`
   → «Guardar y continuar».
   - ✓ «Inicio» dice «Tu institución está pendiente de verificación por AINDEV…».
   - ✓ «Mi organización» → «Invita a tus estudiantes»: «Podrás crear el enlace cuando AINDEV verifique tu institución.»
4. **[E]** Igual, con «Empresa», `Ensayo Empresa` y su correo. Onboarding: «Nombre de la empresa»
   `ENSAYO Empresa AINDEV`, «Industria» Tecnología, «Tu puesto» `Dirección de proyectos`; en «Sitio web»
   escribir primero `aindev.com.mx` y luego `https://aindev.com.mx` → «Guardar y continuar».
   - ✓ Sin `https://` el formulario no deja guardar.
   - ✓ «Inicio»: «Estamos verificando tu empresa», con «Preparar un reto».
5. **[A]** Iniciar sesión → «Escribe el código de tu app» (doble factor) → «Resumen» →
   «Organizaciones por verificar» → «Verificar» en las dos organizaciones ENSAYO; pregunta «¿Verificar a …?» y dice qué podrán hacer.
   - ✓ Sin el código de 6 dígitos no se entra a Administración.
   - ✓ U y E ven en la campana «La verificación de … cambió a: Verificada.»; **[correo]** y les llega por correo
     (revisar el correo **antes** de abrir la campana: un aviso leído en la plataforma ya no se envía).
   - ✓ «Bitácora de auditoría» muestra las dos verificaciones («Verificación: Pendiente de verificación → Verificada»).

## 2. Equipo, enlace de registro y meta (20 min)

1. **[E]** «Mi organización» → «Equipo» → «Invitar a alguien» → «Correo» el de S, «Rol» «Supervisor» → «Invitar».
   - ✓ «Invitación registrada…» y aparece en el equipo como «Invitación como supervisor».
   - ✓ **[correo]** A S le llega «Invitación a ENSAYO Empresa AINDEV en SkillPass» con el botón «Crear mi cuenta».
2. **[S]** Desde ese correo, «Crear mi cuenta» → registrarse como **«Empresa»** (lo indica la nota «¿Te invitaron
   como supervisor…?») con `Ensayo Supervisor` y **el mismo correo invitado** → confirmar el correo.
3. **[S]** El onboarding muestra «Tienes una invitación»: «Ensayo Empresa te invitó como Supervisor» → «Aceptar y unirme».
   - ✓ «Listo: ya formas parte del equipo.» y pide sólo nombre y «Puesto» → «Guardar y continuar».
4. **[S]** SkillPass pide la «Verificación en dos pasos» → «Configurar» → escanear el código con la app de
   autenticación → «Código de 6 dígitos» → «Verificar».
   - ✓ Entra a «Inicio»: «No tienes nada por revisar».
   - ✓ E ve en la campana «Ensayo Supervisor aceptó tu invitación a ENSAYO Empresa AINDEV.»
   - ✓ Cerrar sesión y volver a entrar: pide el código (no repite la configuración).
5. **[U]** «Mi organización» → «Invita a tus estudiantes» → «Crear enlace»: queda listo en el momento, con
   30 días de vigencia. En «Ajustes del enlace»: «Vigencia desde hoy» 7 días, **sin** marcar «Aprobar
   automáticamente…» → «Guardar».
   - ✓ Aparecen el enlace, su QR, «Compartir por WhatsApp», «Tú apruebas a quien no use un correo institucional.» y «Válido hasta el …» (la fecha cambia al guardar).
   - ✓ «Copiar enlace» y mandárselo a T (correo o WhatsApp a sí mismo) y a T2.
6. **[U]** «Avance del grupo» → «Meta de horas por estudiante» → «Horas por estudiante» `10` → «Guardar».
   - ✓ «Meta guardada.»

## 3. Reto (E, 20 min)

1. **[E]** «Crear reto» → paso 1, «El reto»: elegir el ejemplo «Mejorar un proceso» (llena el texto, los entregables, las
   competencias y las horas) y cambiar «Nombre del reto» a `ENSAYO · Reto de prueba` → «Guardar borrador».
   - ✓ Abre el reto en «Borrador»; «Estado del reto» → «Para publicarlo falta:» lista lo pendiente y no deja abrir la convocatoria.
2. **[E]** «Editar» → en «El reto»: «Industria» Tecnología y, en «Más opciones», al menos un área que T vaya a elegir como
   interés (sin áreas, la compatibilidad da siempre 0 de 15 en intereses) → «Siguiente». En «El trabajo»: dejar un solo
   entregable `Informe de prueba`, con fecha igual a la de fin; competencias «Automatización de procesos» y «Resolución de
   problemas» (nivel 3); en «Horas estimadas por participante» escribir primero `80` y luego `4` → «Siguiente». En «Fechas y
   condiciones»: «Fecha de inicio» hoy, «Duración (semanas)» 2 (la fecha de fin se calcula sola), «Modalidad» Remoto,
   «Máximo de participantes» 1, «Supervisor del reto» Ensayo Supervisor, «Compensación» «Sin compensación», «Forma de
   trabajo», «Propiedad intelectual» «Por definir en acuerdo específico», «Confidencialidad» «Información pública»,
   «Permisos de publicación» «El estudiante puede publicar evidencia aprobada» → «Guardar cambios».
   - ✓ Con 80 horas y sin compensación aparece «Trabajo justo…» y no deja guardar.
   - ✓ Si falta un dato, el formulario regresa al paso donde está y lo señala.
3. **[E]** En el reto, «Estado del reto» → «Abrir la convocatoria».
   - ✓ Estado «Convocatoria abierta», sin faltantes.

## 4. Estudiantes por el enlace (T en el teléfono, T2; 20 min)

1. **[T]** Abrir el enlace → «Únete a ENSAYO Universidad AINDEV en SkillPass» con «Tu universidad confirmará tu
   vinculación…» → «Crear mi cuenta de estudiante».
   - ✓ El registro muestra «Te registrarás como estudiante de ENSAYO Universidad AINDEV.»
2. **[T]** `Ensayo Estudiante`, su correo → «Crear cuenta» → confirmar el correo **en otro dispositivo** (el enlace
   de la universidad viaja con la cuenta, no con el navegador).
   - ✓ «Completa tu perfil» dice «Te registraste con el enlace de ENSAYO Universidad AINDEV: al terminar tu perfil le
     llegará tu solicitud…» y esa universidad ya está elegida.
3. **[T]** «Completa tu perfil», paso 1: carrera `Ingeniería en Sistemas` y semestre → «Siguiente». Paso 2: 3+ áreas de
   interés y, en «Lo que sabes hacer», Automatización de procesos, Resolución de problemas y Python. En «Agregar más
   (opcional)»: disponibilidad, biografía breve y marcar «Quiero aparecer en “Talento verificado” para empresas
   verificadas.» → «Guardar y continuar».
   - ✓ En «Inicio» y en «Mi perfil» se lee «Solicitud enviada a ENSAYO Universidad AINDEV. Mientras la revisa, no cuentas en sus reportes…».
   - ✓ Todo se usa bien en el teléfono: sin desbordes ni botones tapados.
4. **[T2]** Lo mismo (pasos 1–3) en una ventana privada, como `Ensayo Estudiante Dos`.
5. **[U]** «Inicio» → «2 estudiantes quieren vincularse» → «Solicitudes de estudiantes» → «Aprobar» a T y «Rechazar» a T2.
   - ✓ **[correo]** Antes de aprobar, a U le llegó «Ensayo Estudiante pidió vincularse a tu institución.» (el aviso
     de T2 llega agrupado en el siguiente correo, §10.1).
   - ✓ «Estudiante vinculado.» / «Solicitud rechazada.»; T2 queda en «Rechazados o retirados (1)».
   - ✓ T ve «ENSAYO Universidad AINDEV confirmó tu vinculación.» y T2 «… no aprobó tu vinculación.» (**[correo]** también por correo).
   - ✓ «Avance del grupo»: «Vinculados» 1; T2 no aparece en los reportes.

## 5. Postulación y selección (T, E; 15 min)

1. **[T]** «Explorar retos» → «ENSAYO · Reto de prueba» → revisar la compatibilidad → «Postularme» →
   «¿Por qué quieres participar?» (20+ caracteres) → «Enviar postulación».
   - ✓ «Postulación enviada. Te avisamos por correo cuando la empresa decida.»
   - ✓ E y S ven «Ensayo Estudiante se postuló a «ENSAYO · Reto de prueba».» (**[correo]** también por correo).
2. **[E]** «Inicio» → «Ensayo Estudiante quiere participar» → «Ver candidatos» → «Por qué esta compatibilidad» → «Preseleccionar» → «Aceptar y asignar».
   - ✓ El desglose suma competencias, intereses, carrera y disponibilidad, y explica cada parte.
   - ✓ T ve «Tu postulación a … sigue en pie: estás en la preselección.» y «Te aceptaron en el reto …».
   - ✓ Pestaña «Historial de decisiones»: las dos decisiones, con quién y cuándo.
3. **[E]** «Estado del reto» → «Empezar el trabajo».

## 6. Trabajo en el reto (T en el teléfono, 20 min)

1. **[T]** «Inicio» → «Registra lo que hiciste» → «Registrar avance»: en «¿En qué trabajaste?», «Otra tarea…»
   `Redactar el informe de prueba`; qué hizo; «Horas» 2; «Fecha» de hoy; en «¿Qué lo respalda?», «Foto o archivo»
   `ensayo.pdf`; en «Más detalles (opcional)»: entregable, competencias y «Permitir mostrarla en mi SkillPass público
   cuando sea aprobada» → «Guardar borrador».
   - ✓ Propone la fecha de hoy (también de noche) y no deja elegir una futura; lo demás sigue escrito si algo se rechaza.
   - ✓ «Avance guardado. Envíalo a validación cuando quieras.» (el aviso aparece abajo, sobre la página) y, en «Avances»,
     quedan sus 2 horas y su evidencia; «Abrir archivo» muestra el PDF.
   - ✓ Una foto de más de 4 MB (casi cualquiera de un teléfono) se reduce sola y se dice cuánto; otro archivo así de grande se rechaza al elegirlo, con su peso y qué hacer, sin perder lo escrito.
   - ✓ **[antivirus]** Registrar otro avance con el archivo EICAR: se rechaza, no queda nada a medias y la actividad del
     reto dice «intentó subir un archivo con virus (el antivirus lo bloqueó)».
2. **[T]** Pestaña «Tareas»: la tarea ya está. «Terminar» y «Reabrir» la cambian de columna.
3. **[T]** «Inicio» dice «Envía tus avances»: «Enviar a validación» → «Enviar».
   - ✓ El texto dice que Ensayo Supervisor recibirá 1 registro de horas (2 h) y 1 evidencia → «Enviado a validación.»
   - ✓ S ve «Ensayo Estudiante envió 2 h a validación en «ENSAYO · Reto de prueba».» (**[correo]** también por correo).
4. **[T2, U] Acceso ajeno.** Copiar la dirección de «Abrir archivo» de T (`/api/evidence/<id>/file`) y abrirla con
   la sesión de T2 y con la de U.
   - ✓ Las dos reciben 404: la evidencia privada sólo la ven T, su empresa y su supervisor.

## 7. Validación y credencial (E, S; 15 min)

1. **[E]** «Validaciones» → «Revisar» el avance de T (sin resolverlo).
   - ✓ La empresa también puede validar, pero su cuenta no tiene doble factor: avisa «Para completar validaciones
     y emitir credenciales necesitas la verificación en dos pasos.» con «Verificar ahora» (no hace falta configurarlo).
2. **[S]** «Inicio» → «Revisa el avance de Ensayo Estudiante» → «Revisar».
3. **[S]** «1. Su trabajo»: abrir el archivo y dejar «Aprobar»; «2. Sus horas»: dejar «Correctas»; «3. Sus competencias»:
   Automatización de procesos 4, Resolución de problemas 3; «4. Para terminar»: un comentario y, en «¿Ya terminó el
   reto?», «Sí: terminar y emitir su credencial» → «Confirmar y emitir».
   - ✓ «Listo: el estudiante ya recibió tu respuesta.» y «Lo que se decidió».
   - ✓ T ve «Tu validación en … terminó: Aprobada.» y «Se emitió tu credencial SKP-… por …» (**[correo]** los dos juntos en un correo).
   - ✓ Anotar el código `SKP-…` en la bitácora.

## 8. Credencial, SkillPass y constancia (T, 25 min)

1. **[T]** En el reto: «Tu experiencia en este reto está verificada» → «Ver credencial».
2. **[T]** «Mi SkillPass» → la credencial → «Ver en línea».
   - ✓ `/verify/SKP-…` dice «Credencial válida», con nombre, proyecto, 2 h y las dos competencias.
   - ✓ La misma dirección en una ventana privada (sin sesión) muestra lo mismo.
   - ✓ El QR, escaneado con otro teléfono, abre `https://skillpass.aindev.com.mx/verify/SKP-…`.
3. **[T]** «Descargar PDF»: esa credencial sola, en una hoja, con su fondo negro y el QR legible.
4. **[T] [open badge]** «Compartir» → «Open Badge 3.0» descarga un `.json`; subirlo a un verificador de 1EdTech (p. ej.
   `verifierplus.org`).
   - ✓ La firma es válida y el emisor es `did:web:skillpass.aindev.com.mx`.
5. **[T]** «Compartir» → «WhatsApp» abre el mensaje ya escrito, con el enlace; «Agregar a LinkedIn» abre el formulario de LinkedIn ya lleno con el nombre, la organización, la fecha
   y el ID de la credencial; cancelar sin guardar.
6. **[T]** «Publicar mi página»: pregunta «¿Publicar tu página?» y dice qué se verá → publicarla → abrir «Ver mi página» en una ventana privada.
   - ✓ Muestra la credencial, las competencias verificadas y la evidencia aprobada; nunca el correo ni las horas por actividad.
   - ✓ El enlace de la evidencia (marcada como pública en §6.1) abre el PDF sin sesión.
7. **[T]** «Mi SkillPass» → «Constancia de horas» → «Emitir constancia».
   - ✓ Dice 2 horas, la universidad y «Meta de horas de ENSAYO Universidad AINDEV: 10» con el 20 % de avance.
   - ✓ «Descargar PDF» (una hoja); su `/verify/CST-…` en una ventana privada dice «Constancia vigente». Anotar el código.

## 9. Universidad y empresa ven los resultados (U, E; 15 min)

1. **[U]** «Inicio»: 1 estudiante, 2 horas verificadas, las competencias observadas y la empresa → «Descargar para Excel».
   - ✓ El archivo abre en Excel con encabezados y valores en español, acentos correctos y sin datos de T2.
2. **[U]** «Avance del grupo»: «Con constancia» 1; la tabla muestra a T con 2 h, 20 % de la meta, 1 credencial y su
   constancia → «Descargar para Excel».
3. **[E]** «Inicio»: 1 credencial emitida y 2 horas verificadas; «Ya trabajaron contigo» muestra a Ensayo Estudiante.
   «Talento verificado»: aparece con «Comprobado por una empresa» → abrir su perfil.

## 10. Comprobaciones transversales (todos, 20 min)

### 10.1 Correos

**[correo]** Cada persona recibe como máximo un correo cada 15 minutos: lo que se acumula llega junto en el
siguiente («Tienes N avisos nuevos en SkillPass»), y lo que ya se leyó en la plataforma no se envía. Para
comprobarlos, revisar el correo antes de abrir la campana. Lo esperado:

| Quién | Correo | Paso |
|---|---|---|
| U, E, S, T, T2 | Confirmación de la cuenta («Confirmar mi cuenta»). Siempre, aun sin **[correo]** | 1, 2, 4 |
| S | «Invitación a ENSAYO Empresa AINDEV en SkillPass» | 2.1 |
| U, E | La verificación de su organización | 1.5 |
| U | Las solicitudes de vinculación (la segunda, agrupada) | 4 |
| T / T2 | Vinculación confirmada / no aprobada | 4.5 |
| E, S | La postulación de Ensayo Estudiante | 5.1 |
| T | Preselección; la asignación llega agrupada después | 5.2 |
| S | Las horas enviadas a validación | 6.3 |
| T | Validación terminada y credencial emitida (juntas) | 7.3 |
| T | Credencial revocada | 11.1 |

- ✓ Ninguno en Spam; los enlaces de cada correo abren la página correcta; el pie dice cómo desactivarlos.
- ✓ «Notificaciones» → «Marcar todas como leídas» deja el contador en cero.

### 10.2 Resto

- ✓ Cambiar el idioma desde el menú de usuario («Switch to English»): las páginas del recorrido quedan en inglés; volver con «Cambiar a español».
- ✓ `/help` desde cada cuenta muestra «Tu cuenta» con la guía de su rol.
- ✓ **[T]** «Mi SkillPass» → «Privacidad» → «Reportar un problema» → «Categoría» Problema técnico, una descripción → «Enviar»:
  «Reporte enviado. AINDEV lo revisará.»
- ✓ **[A]** «Incidentes»: aparece el reporte → «Resuelto» con una «Resolución» → «Actualizar».
- ✓ **[A]** «Errores»: ningún error nuevo durante el ensayo. Si hay, anotar la «Ref» y la ruta de cada
  uno: es el hallazgo más valioso del ensayo.
- ✓ **[A]** «Bitácora de auditoría»: están las acciones del recorrido, con su actor.

## 11. Revocación, cierre y baja (A, E, T; 15 min)

1. **[A]** «Credenciales» → la credencial ENSAYO → «Revocar» → «Motivo de la revocación»
   `Ensayo general: datos de prueba.` → «Revocar credencial».
   - ✓ `/verify/SKP-…` dice «Credencial revocada» y `/verify/CST-…` «Constancia desactualizada».
   - ✓ T ve «La credencial SKP-… fue revocada.» (**[correo]** también por correo).
   - ✓ **[open badge]** El verificador de 1EdTech marca revocado el mismo `.json` (puede tardar unos minutos por caché).
2. **[E]** «Estado del reto» → «Terminar el reto».
3. **[T]** «Mi perfil» → «Tus datos y tu cuenta» → «Ver y descargar mis datos».
   - ✓ La página muestra, en palabras, su perfil, reto, evidencia, horas, validación, credencial y constancia.
   - ✓ «Descargar PDF» guarda lo mismo y «Descargar archivo JSON» baja el archivo para otros sistemas.
4. **[T]** «Eliminar mi cuenta»: leer las consecuencias (la evidencia entregada se conserva con su reto) →
   «Tu contraseña» → «Entiendo que no se puede deshacer.» → **[captcha]** → «Eliminar mi cuenta definitivamente».
   - ✓ «Tu cuenta fue eliminada»; volver a entrar con su correo y contraseña ya no funciona.
   - ✓ `/verify/SKP-…` dice «Credencial no encontrada» y `/verify/CST-…` «Constancia revocada», sin ningún dato suyo.

## 12. Criterios de *go/no-go*

**Go** (se puede invitar a la primera universidad) si se cumple todo esto:

- Cada rol terminó su parte sin bloqueos ni pantallas de error.
- Los correos de confirmación llegaron en menos de 5 minutos y fuera de Spam; **[correo]** los avisos de §10.1 llegaron.
- La verificación pública funciona sin sesión y por QR desde otro teléfono; **[open badge]** la firma valida y la revocación se refleja.
- El acceso ajeno a la evidencia privada (§6.5) devuelve 404.
- Administración → «Errores» no tiene errores sin explicar.
- La limpieza (§13) terminó y la revisión final salió en ceros.

**No-go** (corregir y repetir la parte afectada) si una persona no puede completar su parte, si un dato privado
se ve desde una cuenta ajena, si una verificación pública muestra algo incorrecto, o si los correos de
confirmación no llegan. Los detalles de texto o diseño se anotan y no detienen el piloto.

## 13. Limpieza

Hacerla el mismo día. `scripts/rehearsal-cleanup.mjs` genera el SQL: una función temporal y una sola llamada, así
que se borra todo o nada. Sin `--apply` sólo informa lo que borraría. Se niega, sin cambiar nada, si una
organización no se llama «ENSAYO …», si alguien que participó (por ejemplo, un estudiante real que aplicó al reto)
no está en la lista, si una cuenta de la lista es admin o tiene registros fuera del ensayo, o si quedan archivos
de evidencia en Storage. Las protecciones de inmutabilidad (bitácora, decisiones, credenciales, constancias) se
apagan sólo dentro de esa sentencia, y la bitácora conserva una entrada `rehearsal_cleanup` con los nombres de las
organizaciones y los conteos, sin correos. Lo prueba `tests/rehearsal-cleanup.test.ts`: tras recorrer el ensayo y
limpiar, cada tabla queda idéntica, fila por fila, salvo esa entrada (en PGlite y en PostgreSQL 16).

1. **Identificadores** (SQL Editor):
   ```sql
   select id, name, kind from public.organizations where name ~* '^ensayo' order by name;
   ```
2. **Ensayo en seco**, desde la carpeta de la app:
   ```bash
   node scripts/rehearsal-cleanup.mjs --org <id universidad> --org <id empresa> \
     --email <correo U> --email <correo E> --email <correo S> --email <correo T> --email <correo T2> > ensayo-limpieza.sql
   ```
   Pegar `ensayo-limpieza.sql` en el SQL Editor y ejecutarlo, o pedirle a Claude que lo corra por la API de
   administración. El resultado es un JSON:
   - `organizations` (2) y `accounts` (5; T con `deleted_from_app: true`, porque se dio de baja en §11);
   - `emails_without_account` sólo con el correo de T (su cuenta ya no tiene correo; se encuentra por sus registros);
   - `challenges` (1), `credentials` (1, `revoked`) y `counts`;
   - `files_in_storage`: los archivos que hay que borrar en el paso 3.

   Si se niega porque falta alguien en la lista, el mensaje dice quién: agregar su correo sólo si es una cuenta del
   ensayo. Si es una persona real, no seguir y decidir el caso aparte.
3. **Archivos:** Supabase → Storage → `evidence` → la carpeta con el id de T que lista `files_in_storage` → borrar
   sus archivos. La base no puede borrarlos: Supabase sólo los borra por su API o desde el panel.
4. **Aplicar:** repetir el paso 2 con `--apply` al final, revisar que diga `APPLY` y ejecutarlo. El SQL Editor
   advierte que hay operaciones destructivas: confirmar. Si Claude lo corre, necesita tu OK explícito para este paso.
   - ✓ El JSON dice `"mode": "applied"` y repite los conteos.
5. **Revisión final** (debe dar ceros):
   ```sql
   select (select count(*) from public.organizations where name ~* '^ensayo') as organizaciones,
          (select count(*) from public.challenges where title ~* '^ensayo') as retos,
          (select count(*) from auth.users where email ilike '%+ensayo%') as cuentas,
          (select count(*) from public.profiles where full_name ~* '^ensayo') as perfiles,
          (select count(*) from public.email_outbox where to_email ilike '%+ensayo%') as correos_en_cola;
   ```
   Repetir la foto de §0.4: debe coincidir, salvo lo que hayan hecho usuarios reales entretanto y una entrada más
   en `bitacora` (la de la limpieza).
6. Borrar la entrada «SkillPass» de S en su app de autenticación, `ensayo-limpieza.sql`, los archivos descargados
   (datos, PDFs, `.json`) y, si se quiere, los correos del ensayo.

Si el ensayo se cortó antes de crear las organizaciones, no hay nada que limpiar con el script: cada cuenta de
prueba se borra sola con «Eliminar mi cuenta» (sin historial desaparece por completo) o desde Supabase →
Authentication → Users.

## 14. Bitácora

Copiar fuera del repositorio (documento u hoja de cálculo) y llenarla durante el ensayo.

| Fase | Resultado (✓ / ✗ / omitido) | Hora | Notas |
|---|---|---|---|
| 0. Interruptores y foto inicial | | | |
| 1. Registro y verificación | | | |
| 2. Equipo, enlace y meta | | | |
| 3. Reto | | | |
| 4. Estudiantes por el enlace | | | |
| 5. Postulación y selección | | | |
| 6. Trabajo en el reto | | | |
| 7. Validación y credencial | | | |
| 8. Credencial, SkillPass y constancia | | | |
| 9. Resultados de universidad y empresa | | | |
| 10. Correos y comprobaciones transversales | | | |
| 11. Revocación, cierre y baja | | | |
| 13. Limpieza | | | |

Hallazgos: uno por renglón, con el paso, qué se esperaba, qué pasó, la «Ref» si hubo pantalla de error, y si
**bloquea**, se **corrige antes de abrir** o puede esperar.

## 15. Si algo falla

| Síntoma | Qué hacer |
|---|---|
| No llega el correo de confirmación | Esperar 2 min y revisar Spam/Promociones; «Reenviar el correo de confirmación» (cada 60 s). Límites: 30 correos/hora en Supabase Auth y 100/día en Resend (panel de Resend → Logs). |
| «Ese enlace ya no es válido» | El enlace vence en 1 h y sirve una vez: iniciar sesión con la contraseña, que ofrece uno nuevo. |
| S no ve la invitación | Se registró con otro correo o como «Estudiante» (los estudiantes no pueden unirse a organizaciones). Darla de baja y registrarse de nuevo como «Empresa» con el correo invitado. |
| El código de 6 dígitos no entra | La hora del teléfono debe ser automática; el código cambia cada 30 s. |
| No deja publicar el reto | «Estado del reto» dice qué falta; la organización debe estar verificada y el supervisor ser de su equipo. |
| T no puede postularse | Perfil incompleto, el reto no está en «Convocatoria abierta» o ya no hay lugares. |
| No sube la evidencia | Más de 4 MB (las fotos se reducen solas), o tipo no admitido. |
| «No pudimos conectar con SkillPass…» | Se perdió la conexión al enviar: lo escrito sigue ahí. Revisar la red y enviar otra vez. |
| «SkillPass se actualizó mientras tenías esta página abierta…» | Hubo un despliegue: copiar lo escrito, recargar y enviar. |
| «No tienes borradores pendientes de enviar.» o «Vincula evidencia al registro: …» | Sólo se envía lo que está en borrador, y cada registro de horas necesita una evidencia vinculada: editar el registro y marcarla. |
| Open Badge o LinkedIn desactivados | La verificación pública de esa credencial debe estar activa (en su tarjeta, «Volver a mostrarla»). |
| No llegan los avisos por correo | `/api/health` con `email: on` y la compuerta guardada; la espera de 15 min; si se leyó en la plataforma, no se envía. Lo pendiente sale con la siguiente acción de cualquiera o con el envío diario. |
| Una pantalla de error con «Ref» | Anotar la «Ref» y buscarla en Administración → «Errores». |
| La limpieza se niega | Leer el mensaje: dice qué organización, persona o archivo la detiene. No cambió nada. |

## 16. Corrida del 22–23 de diciembre de 2026

Primera corrida completa en producción, con correos reales y las cinco cuentas de §0.2 (fases 1 a 11; una sola
persona operó todas las cuentas, con el teléfono emulado). Interruptores: `openBadges` y `email` encendidos;
captcha, antivirus y textos legales apagados, así que sus pasos se omitieron. Los pasos de admin se corrieron desde
la base en nombre de la cuenta admin; el 23 de diciembre la persona a cargo configuró su código de 6 dígitos,
entró con él y verificó desde Talent OS las empresas que esperaban.

**Resultado:** todas las fases terminaron, sin pantallas de error ni errores nuevos en Talent OS; los 16 correos
esperados llegaron a la bandeja principal; la credencial se verificó sin sesión, por QR y con una implementación
independiente de Open Badges (también revocada); la evidencia privada devolvió 404 a las cuentas ajenas. Al revisar
además cada pantalla, por rol, en teléfono y escritorio y en los dos idiomas, salieron 39 hallazgos (el número H17
no se usó; H33 y H34 son de la segunda pasada; H35, H36 y H38 a H40 salieron de una persona que lo recorrió como
estudiante, al final en su teléfono; H37 salió al repetir las pruebas).
Todos se corrigieron antes de abrir:

| # | Hallazgo | Corrección |
|---|---|---|
| H1 | Un formulario rechazado se vaciaba: había que escribir todo otra vez. | Los formularios conservan lo escrito (`useFormAction`); sin conexión o tras un despliegue lo explican en vez de cambiar la página por una de error. |
| H2 | Desde las 6 p. m. la fecha propuesta para las horas era la de mañana, y se aceptaba. | El formulario usa el día del dispositivo; la base, el día en México (`sp_save_vath`). |
| H3 | Varias confirmaciones no se veían: el formulario desaparecía junto con su mensaje. | Área de avisos sobre la página, que sobrevive al cuadro o renglón que la causó. |
| H4 | **El enlace de registro de la universidad se olvidaba** al confirmar el correo, sin avisar. | El enlace viaja con la cuenta: «Completa tu perfil» lo muestra, trae la universidad elegida y al guardar une al estudiante. |
| H5, H18, H29 | Tablas y tarjetas más anchas que el teléfono, y la prueba que debía detectarlo no podía. | Las tablas se desplazan en su propio recuadro; contraste y regiones para lectores de pantalla; la prueba mide bien y recorre todas las pantallas de cada rol. |
| H6, H7 | Texto cortado en cuadros de diálogo e insignias pegadas. | Los cuadros parten de su propio estilo de texto. |
| H8, H14, H30 | «1 estudiantes», textos en el otro idioma y un ejemplo confuso. | Singular y plural en los dos idiomas; textos corregidos. |
| H9 | El PDF de la credencial y de la constancia salía en varias hojas y sin fondo. | Una hoja cada uno, con su fondo; «Mi SkillPass» imprime sólo la credencial elegida. |
| H10 | Una credencial emitida antes del fin previsto decía que el trabajo terminó en una fecha futura. | El periodo termina, a más tardar, el día en que se emite (`sp_build_credential_snapshot`). |
| H11 | Los CSV de la universidad salían en inglés técnico. | Encabezados y valores en el idioma de quien los descarga. |
| H12 | El permiso de «Talento verificado» decía que se mostraba menos de lo que se muestra. | El texto enumera lo que ven las empresas verificadas. |
| H13, H19, H28 | Avance en 0 % con la experiencia ya verificada, estados sin traducir y «verificada» tras una revocación. | Cada pantalla dice el estado real. |
| H15, H16, H20–H23 | Pestaña activa fuera de la vista, avisos que no se marcaban como leídos, horas ilegibles en el teléfono, catálogo vacío sin explicación, etiquetas encimadas y contadores fuera de su tarjeta. | Ajustes de cada pantalla; las horas se ven como lista en el teléfono. |
| H24 | El tablero del piloto contaba constancias que ya no estaban en firme. | Cuenta sólo las vigentes y marca «Desactualizada» (`sp_university_pilot`). |
| H25 | **La constancia de una cuenta eliminada seguía mostrando sus datos** a quien tuviera el código. | Ya sólo dice que se revocó (`sp_public_hour_certificate`, [SECURITY H-7](SECURITY.md#6-supabase-advisors-y-revisión-de-seguridad-78-oct-2026)). |
| H26 | Una lista volvía a su valor anterior después de guardar. | Conserva lo guardado. |
| H27 | Un archivo de más de 4.5 MB, como muchas fotos de teléfono, llevaba a una pantalla de error. | Las fotos se reducen solas en el teléfono (una de 14 MB queda en menos de 1 MB, derecha y sin su ubicación); los demás archivos se explican al elegirlos, antes de enviarlos. |
| H31 | La credencial descargable redondeaba las horas (80.25 → 80.3). | Dos decimales, como en la plataforma. |
| H32 | Los botones de un solo clic callaban cuando el servidor se negaba (p. ej. quitar a quien supervisa un reto abierto), y borrar o quitar no preguntaba. | Dicen siempre cómo les fue, y lo que no se puede deshacer pregunta antes (`QuickForm`, `ConfirmForm`). |
| H33 | Quien terminaba su registro no veía en ningún lado que su universidad aún no la confirmaba, salvo al editar su perfil. | «Inicio» y «Mi perfil» lo dicen mientras la solicitud está pendiente, y si se rechaza. |
| H34 | En un formulario largo, el mensaje de error quedaba bajo el botón, fuera de la vista del teléfono. | La pantalla se desplaza hasta el mensaje. |
| H35 | «Descargar mis datos» sólo entregaba un JSON, que una persona no puede leer. | «Ver y descargar mis datos» abre una página con todo en palabras, que se guarda como PDF; el JSON queda como opción para otros sistemas. |
| H36 | «Revisa el campo: motivación.» no decía cuál campo era (en pantalla se llama «¿Por qué quieres participar?») ni qué le faltaba. | El mensaje sale junto al campo, con el nombre que se ve en pantalla y lo que pide («Escribe al menos 20 caracteres…»), en todos los formularios; lo muy corto lo detiene el propio navegador. |
| H37 | Sólo en la demo: si la conexión se caía mientras cargaba la guía, una pantalla de error reemplazaba a la página. | La página sigue, sin la guía. |
| H38 | **En el teléfono, el menú se abría recortado a la altura del encabezado**: no se podía ir de una página a otra. Estaba así desde el principio; la prueba no lo notaba porque le bastaba con poder tocar un enlace. | El menú se dibuja fuera del encabezado, cuyo desenfoque lo encerraba, y ocupa toda la pantalla. La prueba lo mide con cada tipo de cuenta. |
| H39 | La credencial decía que la persona empezó el día previsto para el proyecto, aunque hubiera entrado después: a quien se une a la mitad le acreditaba meses en los que no estuvo. | El periodo empieza el día en que la aceptaron, o el de sus primeras horas verificadas si son de antes (`sp_build_credential_snapshot`). Las ya emitidas no cambian. |
| H40 | En «Resumen», el aviso de borradores se titulaba «Enviar a validación» y su enlace decía lo mismo que el botón que envía: una persona dio por enviado un trabajo que seguía en borrador. | El aviso dice «Tienes trabajo sin enviar» y el enlace, «Ir a la pestaña Validación». |

La base de datos cambió con las migraciones `20261223000001_rehearsal_findings.sql` y `20261223000002_credential_period.sql`
([DATABASE](DATABASE.md#migraciones)).

**Segunda pasada (23 dic, con las correcciones desplegadas).** Una estudiante nueva entró por el enlace de la
universidad en una computadora y confirmó su correo en otro dispositivo, que nunca vio el enlace: «Completa tu perfil»
trajo la universidad y al guardar le llegó la solicitud. Después, desde un teléfono emulado y a las 10 de la noche:
postulación, una foto de 6 MB, un envío sin conexión, evidencia, 2.25 horas con la fecha de hoy, validación con segundo
factor, credencial, PDFs de una hoja, constancia, tablero, CSV en español y revocación. Todo salió como se esperaba,
sin errores en el navegador ni avisos de la CSP; los avisos por correo llegaron agrupados, también el de la revocación. La constancia de la cuenta eliminada en la primera pasada ya sólo dice
que se revocó.

**Tercera pasada (23 dic), una persona como estudiante.** Se registró con el enlace de la universidad de ensayo, se
postuló, agregó una imagen y 4 horas, y las envió a validación; las aprobó la cuenta de supervisor de ensayo. Vio su
credencial en su teléfono: el QR, leído de una captura de su pantalla, lleva a la verificación pública, que dice
«Credencial válida».

**Limpieza (23 dic).** Con §13: corrida en seco, borrado de los 4 archivos de Storage y `--apply`. Se fueron las 2
organizaciones de ensayo, 8 cuentas (una ya eliminada desde la app), 2 retos, 4 credenciales, 2 constancias y 1
incidente. Lo demás quedó igual, las protecciones de inmutabilidad volvieron a encenderse y la bitácora guarda la entrada
`rehearsal_cleanup`. El captcha se encendió después, así que ninguna pasada lo recorrió.
