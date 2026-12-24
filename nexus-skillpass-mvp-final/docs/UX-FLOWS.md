# Flujos de experiencia (UX)

Qué ve y qué hace cada persona, en qué ruta, y qué revisa la base de datos. Describe el rediseño de diciembre de 2026.

## Las reglas del rediseño

1. **Un siguiente paso.** Cada inicio empieza con una sola cosa por hacer y su botón (`src/lib/next-step.ts`). Lo demás viene después.
2. **Un formulario por tarea.** «Registrar avance» junta lo que antes eran tres (tarea, evidencia y horas).
3. **Lo opcional, plegado.** Lo que casi nadie necesita está en «Más detalles», «Más opciones» o «Filtros».
4. **Una palabra por cosa.** «Horas verificadas» en las pantallas; la sigla VATH queda en las credenciales, las preguntas frecuentes, los textos legales y los archivos Open Badge. Siempre «postularse», «reto», «avance» y «validación».
5. **Lo que no se deshace fácil, se pregunta**, y se dice qué pasará.
6. **Primero el teléfono.** Barra inferior con cuatro destinos y «Menú», botones de al menos 44 px y compartir por WhatsApp.

La imagen sigue la del sitio de AINDEV: negro, blanco y oro, títulos en Saira, textos en Golos, panal y hexágonos, y movimientos cortos que se apagan si el dispositivo pide menos movimiento. Está en `src/app/globals.css` y `src/components/ui/`.

## Mapa de pantallas por rol

| Rol | Navegación | Barra inferior en el teléfono |
|---|---|---|
| Estudiante | Inicio · Explorar retos · Mis retos · Mi SkillPass · Mi perfil | Inicio · Explorar · Mis retos · SkillPass |
| Empresa | Inicio · Mis retos · Validaciones · Talento verificado · Mi organización | Inicio · Retos · Validar · Talento |
| Supervisor | Inicio · Validaciones · Retos · Talento verificado · Mi organización | Inicio · Validar · Retos · Talento |
| Universidad | Inicio · Avance del grupo · Retos · Mi organización | Inicio · Avance · Retos · Universidad |
| Admin AINDEV | Resumen · Usuarios · Organizaciones · Retos · Validaciones · Credenciales · Competencias · Talento verificado · Incidentes · Errores · Bitácora de auditoría | Inicio · Empresas · Retos · Validar |

«Notificaciones» y «Ayuda» van aparte, al pie del menú. El menú de usuario lleva a la cuenta, la ayuda, el idioma y «Cerrar sesión».

Público: `/` (portada), `/demo`, `/login`, `/signup`, `/verify`, `/verify/[código]`, `/skillpass/[slug]`, `/competencies`, `/help`.

## Portada

`/` habla con quien llega: arriba, «Soy: Estudiante · Empresa · Universidad» cambia el título, el ejemplo, los pasos, las preguntas y el botón principal (`/?soy=empresa`, `/?soy=universidad`; cada una es un enlace que se puede compartir). Sigue con cuatro pasos, por qué importa (56 % de los jóvenes que buscan trabajo dice que lo que más le falta es experiencia y 20 % de las empresas contrataría sin ella; la fuente está enlazada), qué ve quien recibe una credencial, un campo para **comprobar un código** y las preguntas de ese rol.

## Registro y acceso

- **Registro** (`/signup`): tipo de cuenta Estudiante / Empresa / Universidad. Supervisor sólo por invitación de una organización verificada: la persona invitada elige «Empresa» (o «Universidad» si la invitó una institución), usa el correo de la invitación y la **acepta** o rechaza al entrar. Admin, nunca.
- **Confirmación**: `/signup/check-email` dice a qué correo se envió, qué hacer y permite reenviarlo. El enlace vale una hora, una vez, en cualquier dispositivo. Entrar con el correo sin confirmar vuelve a esa pantalla; un enlace vencido lleva a `/login` con la explicación.
- **Recuperar contraseña** (`/forgot-password`): la respuesta es la misma exista o no la cuenta, y dice qué revisar si no llega.
- **Doble factor** (`/mfa`): lo piden las cuentas de admin y supervisor. La primera vez se configura una app de autenticación; después sólo se escribe el código. Quien revise una validación sin ese paso ve «Verificar ahora» en lugar del formulario. La demo no lo pide.

## Primeros datos (`/onboarding`)

- **Estudiante, dos pasos**: «Sobre ti» (universidad, carrera, semestre) y «Lo que sabes y lo que te interesa» (habilidades e intereses, hasta 6). Biografía, titular, ciudad, disponibilidad y Talento verificado están en «Agregar más (opcional)». Si algo falta, el formulario regresa al paso donde está.
- **Empresa y universidad**: la organización queda «Pendiente de verificación» hasta que AINDEV la revise. La empresa indica su **sitio web** completo, con `https://` y sin `@`; la universidad puede omitirlo.
- **Personal invitado**: nombre y puesto.

## Estudiante

**Inicio** (`/dashboard`): «Tu siguiente paso» con su camino *Perfil → Reto → Avances → Credencial*; sus retos; los retos que van con su perfil; y **«Tu panal»**: cada celda en oro es una competencia que una empresa confirmó, con su nivel, y las grises son las que declaró.

| Situación | Lo que dice «Tu siguiente paso» |
|---|---|
| Perfil incompleto | Completa tu perfil |
| Sin postulaciones | Elige tu primer reto |
| Postulación abierta | La empresa está revisando tu postulación |
| En un reto, sin nada por enviar | Registra lo que hiciste |
| Con avances guardados | Envía tus avances |
| Con avances enviados | Tu supervisor está revisando tus avances |
| Con credencial, página privada | Publica tu SkillPass |
| Con credencial, página pública | Comparte tu SkillPass |

**Explorar retos** (`/challenges`): tarjetas ordenadas por compatibilidad (de 0 a 100, en un hexágono), con duración, horas, modalidad y compensación. Buscar y filtrar está plegado y aparece cuando hay suficientes retos.

**El reto** (`/challenges/[id]`): problema, objetivo, entregables con sus fechas, competencias y condiciones (compensación, propiedad intelectual, confidencialidad, publicación). A un lado, qué tan compatible es y por qué: son reglas fijas, no inteligencia artificial. «Postularme» pide un texto de 20 a 2,000 caracteres. «Compartir por WhatsApp» manda el enlace.

**El espacio del reto** (`/workspace/[id]`), cuatro pestañas:

- **Resumen**: lo que sigue, entregables, cifras, equipo y actividad. Cada estudiante ve sus propias validaciones y sólo la evidencia ya enviada de sus compañeros.
- **Avances**: sus horas y las evidencias del equipo. Arriba, lo que falta por enviar.
- **Tareas**: Por hacer / En progreso / Hecha, con «Empezar», «Terminar» y «Reabrir».
- **Resultados**: lo que respondió la empresa y las competencias evaluadas.

**Registrar avance** es un solo formulario: en qué trabajó (una tarea o «Otra tarea…»), qué hizo, horas, fecha y qué lo respalda (foto o archivo, enlace, o «Ya lo subí»). En «Más detalles»: entregable, competencias, permitir mostrarla en su página y terminar la tarea. **Guardar y enviar** lo manda al supervisor; **Guardar borrador** lo deja para juntarlo con otros. Si un paso falla, los anteriores se deshacen para no dejar registros a medias (`logProgress`, en `src/actions/workspace.ts`).

Reglas de las horas: con evidencia, hasta 16 por día, sin fechas futuras ni duplicados, desde 14 días antes del inicio del reto. De los archivos: PDF, imágenes, Office, CSV, TXT o ZIP, revisados por su contenido; una foto de más de 4 MB se reduce sola en el dispositivo.

**Mi SkillPass** (`/my-skillpass`): arriba, su página (pública o privada), sus totales, su panal y «Compartir por WhatsApp». Publicarla pregunta antes y dice qué se verá. Pestañas:

- **Credenciales**: la tarjeta con QR y tres acciones: **Compartir** (WhatsApp, LinkedIn, copiar enlace, archivo Open Badge), **Descargar PDF** (sólo esa credencial, en una hoja) y **Ver en línea**. «Ocultar» desactiva su verificación pública. Las horas de un reto en curso se ven en «En camino a tu próxima credencial».
- **Competencias**: verificadas, en desarrollo y las que declara.
- **Privacidad**: publicar la página, mostrar universidad y carrera, aparecer en Talento verificado.

**Constancia de horas** (`/my-skillpass/constancia`): muestra lo que dirá y se emite con un botón.

**Mi perfil** (`/profile`): cómo se presenta, lo que sabe hacer, sus intereses y «Tus datos y tu cuenta» (para todos los roles): «Ver y descargar mis datos» y «Eliminar mi cuenta», que antes de pedir la contraseña dice qué pasará o qué lo impide. También se ve el estado de la vinculación con su universidad.

## Empresa

**Inicio**: «Lo que sigue» (avances por revisar, candidatos, primer reto o «Todo al día»), cuatro cifras, sus retos, quién la está esperando y quién ya trabajó con ella. Una empresa que empieza ve además «Primeros pasos» hasta crear su primer reto.

**Crear un reto** (`/challenges/new`), en tres pasos: **El reto → El trabajo → Fechas y condiciones**. Puede empezar con uno de seis ejemplos completos (tablero de ventas, mejorar un proceso, escuchar a los clientes, redes y contenido, ordenar el inventario, automatizar una tarea; `src/lib/challenge-templates.ts`), que llenan qué hará el estudiante, competencias, entregables y horas.

- «Guardar borrador» funciona desde el primer paso, con nombre, problema y objetivo.
- «Publicar» aparece al final, si la empresa está verificada. Si falta algo, el formulario lo dice con las mismas palabras de sus campos y regresa a ese paso.
- Publicar exige: qué va a hacer el estudiante, industria, ubicación (salvo los remotos), forma de trabajo, al menos una competencia y un entregable, supervisor y fechas. Si el resumen queda vacío se usa el objetivo. La base de datos aplica la misma regla ([DATABASE](DATABASE.md#reglas-para-publicar-un-reto)).
- Trabajo justo: sin compensación, 60 horas como máximo.

**La página del reto** tiene Resumen, Candidatos, Equipo e Historial de decisiones. **Estado del reto** dice en qué va y ofrece lo que se puede hacer después con verbos: «Abrir la convocatoria», «Empezar el trabajo», «Pasar a evaluación final», «Terminar el reto», «Archivar». En un borrador, «Para publicarlo falta:» lista lo pendiente. En **Candidatos**, cada quien llega con su compatibilidad explicada: «Preseleccionar», «Aceptar y asignar» o «No seleccionar».

**Talento verificado** (`/talent`): estudiantes que aceptaron aparecer, en orden alfabético, separando lo comprobado por una empresa de lo que declaran. Sólo para empresas verificadas. Sin puntajes ni datos sensibles. Desde un perfil se le invita a un reto.

**Mi organización** (`/organization`): primero el equipo (invitar, «Cambiar rol», quitar, «Salir del equipo»), después los datos públicos. Sólo un responsable nombra o cambia a otro responsable, y nadie cambia su propio rol.

## Supervisor

**Validaciones** (`/validations`): lo pendiente arriba y «Ya revisadas» abajo. Cada avance (`/validations/[id]`) se resuelve en una pantalla:

1. **Su trabajo**: abre la evidencia. Todo viene marcado como correcto; sólo se cambia lo que no lo sea.
2. **Sus horas**: «Correctas», «Ajustar» (a menos) o «Rechazar». Ajustar, rechazar o pedir cambios exige explicar por qué.
3. **Sus competencias**: del 1 al 5, sólo lo que vio. Desde el 3 quedan verificadas.
4. **Para terminar**: un comentario y «¿Ya terminó el reto?». Con «Todavía no» confirma el avance; con «Sí: terminar y emitir su credencial» la emite (requiere horas confirmadas y al menos una competencia evaluada).

Cada decisión queda en una bitácora que no se edita.

## Universidad

**Inicio**: «Lo que sigue» (solicitudes por aprobar, invitar al grupo, quién dejó de registrar horas, qué espera a la empresa), cuatro cifras, a qué conviene darle seguimiento, solicitudes de estudiantes y reportes (horas por carrera, competencias, tendencia, empresas). «Descargar para Excel» baja el detalle.

**Avance del grupo** (`/pilot`): hasta dónde ha llegado el grupo (del registro a la constancia), horas por semana, meta de horas y la tabla de estudiantes con su estado, sus horas, sus credenciales, «Sin horas nuevas en 14 días» y su constancia.

**Mi organización**: primero **Invita a tus estudiantes** (enlace, QR y WhatsApp; aprobación automática opcional), después el equipo, los correos institucionales que vinculan al instante y los datos públicos.

Todo se calcula con registros reales y sólo con estudiantes de vinculación verificada. La universidad nunca ve evidencias ni registros de horas uno por uno.

## Administración (AINDEV)

**Resumen**: primero lo que espera a AINDEV (organizaciones por verificar, incidentes, errores), después las cifras y la bitácora reciente. Verificar, rechazar o quitar la verificación pregunta antes y dice qué pasará.

`/admin/[sección]`: búsqueda, estados, páginas y acciones (cambiar rol, revocar una credencial con motivo, editar competencias, atender incidentes). La bitácora se lee en palabras («Estado: Borrador → Convocatoria abierta»). `/admin/errors` agrupa las fallas, las busca por la «ref» que vio la persona y las marca como resueltas.

## Páginas públicas

- **Credencial** (`/verify/[código]`): primero el veredicto (válida, revocada o no encontrada), luego la credencial y una frase que cuenta qué se hizo y quién lo confirmó. En las confidenciales no salen empresa, fechas ni supervisor.
- **SkillPass** (`/skillpass/[slug]`, sólo si la persona lo publica): su panal, sus cifras y sus proyectos.
- **Constancia** (`/verify/CST-…`): vigente, desactualizada o revocada, con cada credencial que la respalda.

Las tres se imprimen o se guardan como PDF en una hoja, con su fondo, su QR y sin movimiento a medias; con varios proyectos, ninguno se corta entre hojas.

## Ayuda y soporte

`/help`: guías por rol (con sesión, la propia va primero y abierta), preguntas frecuentes y cómo escribir a soporte@aindev.com.mx. Un enlace como `/help#company` o `/help#faq-vath` abre esa parte. Se llega desde el menú, el pie público, el inicio de sesión y las páginas de error. «Reportar un problema» está en el espacio del reto y en Mi SkillPass → Privacidad.

## Estados vacíos, errores y avisos

- Cada pantalla vacía explica qué aparecerá ahí y ofrece el siguiente paso.
- Los errores salen junto al campo, con el nombre que se lee en pantalla, y la pantalla se desplaza hasta ahí.
- **Nada de lo escrito se pierde**: un formulario rechazado se queda como estaba. Sin conexión, tras una actualización o con un archivo demasiado grande, el mensaje lo explica.
- Cuando el formulario o el renglón desaparece con la respuesta, la confirmación sale abajo, sobre la página.
- **Antes de borrar, quitar, publicar o verificar** se pregunta y se dice qué pasará.
- Las notificaciones (`/notifications`) también llegan por correo, salvo a quien los desactive.

## Accesibilidad y teléfono

Enlace para saltar al contenido, foco visible, etiquetas en todos los controles, diálogos nativos, contraste AA y movimiento reducido. Una revisión con axe-core (WCAG 2.2 AA) sobre 50 pantallas no encontró problemas. Las tablas anchas se desplazan dentro de su marco y las 69 pantallas revisadas caben en un teléfono de 390 px sin desplazamiento horizontal.
