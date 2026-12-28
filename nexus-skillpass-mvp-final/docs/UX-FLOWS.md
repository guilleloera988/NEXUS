# Flujos de experiencia (UX)

Qué ve y qué hace cada persona, en qué ruta, y qué revisa la base de datos. Describe el rediseño de diciembre de 2026.

## Las reglas del rediseño

1. **Un siguiente paso.** Cada inicio empieza con una sola cosa por hacer y su botón (`src/lib/next-step.ts`). Lo demás viene después.
2. **Un formulario por tarea.** «Registrar avance» junta lo que antes eran tres (tarea, evidencia y horas).
3. **Lo opcional, plegado.** Lo que casi nadie necesita está en «Más detalles», «Más opciones» o «Filtros».
4. **Una palabra por cosa.** «Horas verificadas» en las pantallas; la sigla VATH queda en las credenciales, las preguntas frecuentes, los textos legales y los archivos Open Badge. Siempre «postularse», «reto», «avance» y «validación».
5. **Lo que no se deshace fácil, se pregunta**, y se dice qué pasará.
6. **Primero el teléfono.** Barra inferior con cuatro destinos y «Menú», botones de al menos 44 px y compartir por WhatsApp.

La imagen sigue la del sitio de AINDEV: negro, blanco y oro (metálico, como el logo de SkillPass, en lo comprobado y en la acción principal), títulos en Saira, textos en Golos, panal y hexágonos, y movimientos cortos que se apagan si el dispositivo pide menos movimiento. Está en `src/app/globals.css` y `src/components/ui/`.

## Mapa de pantallas por rol

| Rol | Navegación | Barra inferior en el teléfono |
|---|---|---|
| Estudiante | Inicio · Explorar retos · Mis retos · Mi SkillPass · Mi perfil | Inicio · Explorar · Mis retos · SkillPass |
| Empresa | Inicio · Mis retos · Validaciones · Talento verificado · Mi organización | Inicio · Retos · Validar · Talento |
| Supervisor | Inicio · Validaciones · Retos · Talento verificado · Mi organización | Inicio · Validar · Retos · Talento |
| Universidad | Inicio · Avance del grupo · Retos · Mi organización | Inicio · Avance · Retos · Universidad |
| Admin AINDEV | Resumen · Usuarios · Organizaciones · Retos · Validaciones · Credenciales · Competencias · Talento verificado · Incidentes · Errores · Bitácora de auditoría | Inicio · Empresas · Retos · Validar |

«Notificaciones» y «Ayuda» van aparte, al pie del menú. El menú de usuario lleva a la cuenta, la ayuda, el idioma y «Cerrar sesión».

Público: `/` (portada), `/demo`, `/login`, `/signup`, `/verify`, `/verify/[código]`, `/skillpass/[slug]`, `/retos/[id]`, `/join/[código]`, `/competencies`, `/help`.

## Portada

`/` habla con quien llega: arriba, «Soy: Estudiante · Empresa · Universidad» cambia el título, el ejemplo, los pasos, las preguntas y el botón principal (`/?soy=empresa`, `/?soy=universidad`; cada una es un enlace que se puede compartir). Sigue con cuatro pasos, por qué importa (56 % de los jóvenes que buscan trabajo dice que lo que más le falta es experiencia y 20 % de las empresas contrataría sin ella; la fuente está enlazada), qué ve quien recibe una credencial, un campo para **comprobar un código** y las preguntas de ese rol.

Al final, empresas y universidades tienen **«Hablar con una persona»**: abre la dirección de `SALES_CONTACT_URL` (WhatsApp o una agenda) o, si no hay, un correo a soporte con los datos por llenar.

## Registro y acceso

- **Registro** (`/signup`): tipo de cuenta Estudiante / Empresa / Universidad. Supervisor sólo por invitación de una organización verificada: la persona invitada elige «Empresa» (o «Universidad» si la invitó una institución), usa el correo de la invitación y la **acepta** o rechaza al entrar. Admin, nunca.
- **Confirmación**: `/signup/check-email` dice a qué correo se envió, qué hacer y permite reenviarlo. El enlace vale una hora, una vez, en cualquier dispositivo. Entrar con el correo sin confirmar vuelve a esa pantalla; un enlace vencido lleva a `/login` con la explicación.
- **Recuperar contraseña** (`/forgot-password`): la respuesta es la misma exista o no la cuenta, y dice qué revisar si no llega.
- **Doble factor** (`/mfa`): lo piden las cuentas de admin y supervisor. La primera vez se configura una app de autenticación; después sólo se escribe el código. Quien revise una validación sin ese paso ve «Verificar ahora» en lugar del formulario. La demo no lo pide.

## Primeros datos (`/onboarding`)

- **Estudiante, dos pasos**: «Sobre ti» (universidad, carrera, semestre) y «Lo que sabes y lo que te interesa» (habilidades e intereses, hasta 6). Biografía, titular, ciudad, disponibilidad y Talento verificado están en «Agregar más (opcional)». Si algo falta, el formulario regresa al paso donde está.
- **Empresa y universidad**: la organización queda «Pendiente de verificación» hasta que AINDEV la revise. La empresa indica su **sitio web** completo, con `https://` y sin `@`, su **ciudad** y su **industria**, que es lo que le pediría su primer reto para publicarse; la universidad puede omitirlos.
- **Personal invitado**: ve su invitación y nada más; registrar otra organización queda plegado. Al aceptarla, nombre y puesto.
- **Quien llegó por un reto compartido** (`/retos/[id]`): al terminar su perfil regresa a ese reto para postularse.

## Estudiante

**Inicio** (`/dashboard`): «Tu siguiente paso» con su camino *Perfil → Reto → Avances → Credencial*; sus retos; los retos que van con su perfil; y **«Tu panal»**: cada celda en oro es una competencia que una empresa confirmó, con su nivel, y las grises son las que declaró.

| Situación | Lo que dice «Tu siguiente paso» |
|---|---|
| Sin carrera o con menos de tres habilidades (la biografía es opcional) | Completa tu perfil |
| Sin postulaciones | Elige tu primer reto |
| Postulación abierta | La empresa está revisando tu postulación |
| El supervisor pidió cambios | {Supervisor} te pidió un cambio, con su comentario y «Corregir y enviar» |
| En un reto que aún no empieza | Tu reto empieza el…, y desde cuándo puede registrar horas |
| En un reto, sin nada por enviar | Registra lo que hiciste |
| Con avances guardados | Envía tus avances |
| Con avances enviados | Tu supervisor está revisando tus avances |
| Con credencial, página privada | Publica tu SkillPass |
| Con credencial, página pública | Comparte tu SkillPass |

**Explorar retos** (`/challenges`): tarjetas ordenadas por compatibilidad (de 0 a 100, en un hexágono), con duración, horas, modalidad y compensación. Buscar y filtrar está plegado y aparece cuando hay suficientes retos.

**El reto** (`/challenges/[id]`): problema, objetivo, entregables con sus fechas, competencias y condiciones (compensación, propiedad intelectual, confidencialidad, publicación). A un lado, qué tan compatible es y por qué: son reglas fijas, no inteligencia artificial. «Postularme» pide un texto de 20 a 2,000 caracteres. «Compartir por WhatsApp» manda su página pública, `/retos/[id]`; un reto confidencial no se comparte.

**El espacio del reto** (`/workspace/[id]`), cuatro pestañas:

- **Resumen**: lo que sigue, entregables, cifras, equipo y actividad. Cada estudiante ve sus propias validaciones y sólo la evidencia ya enviada de sus compañeros.
- **Avances**: sus horas y las evidencias del equipo. Arriba, lo que falta por enviar.
- **Tareas**: Por hacer / En progreso / Hecha, con «Empezar», «Terminar» y «Reabrir».
- **Resultados**: lo que respondió la empresa y las competencias evaluadas.

**Registrar avance** es un solo formulario: en qué trabajó (una tarea o «Otra tarea…»), qué hizo, horas, fecha y qué lo respalda (foto o archivo, enlace, o «Ya lo subí»). En «Más detalles»: entregable, competencias, permitir mostrarla en su página y terminar la tarea. **Guardar y enviar** lo manda al supervisor; **Guardar borrador** lo deja para juntarlo con otros. Si un paso falla, los anteriores se deshacen para no dejar registros a medias (`logProgress`, en `src/actions/workspace.ts`).

**Corregir**: cuando el supervisor pide cambios, el inicio, el Resumen y Avances lo dicen primero, con su comentario. «Corregir y enviar» abre la nueva versión con lo que ya había escrito y la manda en el mismo paso.

Reglas de las horas: con evidencia, hasta 16 por día, sin fechas futuras ni duplicados, desde 14 días antes del inicio del reto. De los archivos: PDF, imágenes, Office, CSV, TXT o ZIP, revisados por su contenido; una foto de más de 4 MB se reduce sola en el dispositivo.

**Mi SkillPass** (`/my-skillpass`): arriba, su página (pública o privada), sus totales, su panal y «Compartir por WhatsApp». Publicarla pregunta antes y dice qué se verá. Pestañas:

- **Credenciales**: la tarjeta con QR y tres acciones: **Compartir** (WhatsApp, LinkedIn, copiar enlace, archivo Open Badge), **Descargar PDF** (sólo esa credencial, en una hoja) y **Ver en línea**. «Ocultar» desactiva su verificación pública. Las horas de un reto en curso se ven en «En camino a tu próxima credencial».
- **Competencias**: verificadas, en desarrollo y las que declara.
- **Privacidad**: publicar la página, mostrar universidad y carrera, aparecer en Talento verificado.

**Constancia de horas** (`/my-skillpass/constancia`): muestra lo que dirá y se emite con un botón.

**Mi perfil** (`/profile`): cómo se presenta, lo que sabe hacer, sus intereses y «Tus datos y tu cuenta» (para todos los roles): «Ver y descargar mis datos» y «Eliminar mi cuenta», que antes de pedir la contraseña dice qué pasará o qué lo impide. También se ve el estado de la vinculación con su universidad.

## Empresa

**Inicio**: «Lo que sigue», cuatro cifras, sus retos, quién la está esperando y quién ya trabajó con ella. «Lo que sigue» la lleva de principio a fin: empresa en verificación (y su borrador guardado) → publicar el reto → candidatos → ya hay equipo → avances por revisar → todos tienen su credencial, terminar el reto → contar cómo le fue → todo al día. Una empresa que empieza ve además «Primeros pasos», con los que ya dio marcados, y ninguna fila de ceros hasta publicar.

**Crear un reto** (`/challenges/new`), en tres pasos: **El reto → El trabajo → Fechas y condiciones**. Puede empezar con uno de seis ejemplos completos (tablero de ventas, mejorar un proceso, escuchar a los clientes, redes y contenido, ordenar el inventario, automatizar una tarea; `src/lib/challenge-templates.ts`), que llenan qué hará el estudiante, competencias, entregables y horas.

- «Guardar borrador» funciona desde el primer paso, con nombre, problema y objetivo.
- «Publicar» aparece al final, si la empresa está verificada. Si falta algo, el formulario lo dice con las mismas palabras de sus campos y regresa a ese paso.
- Publicar exige: qué va a hacer el estudiante, industria, ubicación (salvo los remotos), forma de trabajo, al menos una competencia y un entregable, supervisor y fechas. Si el resumen queda vacío se usa el objetivo. La base de datos aplica la misma regla ([DATABASE](DATABASE.md#reglas-para-publicar-un-reto)).
- Trabajo justo: sin compensación, 60 horas como máximo.

**La página del reto** tiene Resumen, Candidatos, Equipo e Historial de decisiones. **Estado del reto** dice en qué va y ofrece lo que se puede hacer después con verbos: «Abrir la convocatoria», «Empezar el trabajo», «Pasar a evaluación final», «Terminar el reto», «Archivar». Si está planeado para más adelante, dice desde cuándo se pueden registrar horas y lleva a cambiar la fecha. Con la convocatoria publicada, **Comparte tu reto** da el enlace de su página pública (WhatsApp, copiar, «Ver cómo se ve»). En un borrador, «Para publicarlo falta:» lista lo pendiente. En **Candidatos**, cada quien llega con su compatibilidad explicada: «Preseleccionar», «Aceptar y asignar» o «No seleccionar».

**Terminar un reto** no se puede deshacer, así que pregunta antes. Si falta revisar un avance, sólo lleva a revisarlo. Si alguien aún no tiene su credencial, dice quién: después ya no podría emitirse. En la misma ventana, tres preguntas opcionales de un toque: **¿Te sirvió el resultado?**, **¿Contratarías a alguien del equipo?** y **¿Harías otro reto?**, más una frase (qué cambió, o qué faltó) y el permiso para citarla. Quien no contesta ahí puede hacerlo después desde el reto; el inicio lo recuerda durante 30 días. La respuesta se puede corregir, y lleva a crear otro reto o al perfil de quien participó.

| Quién | Qué lee |
|---|---|
| La empresa (responsables, gestores y el supervisor del reto) y AINDEV | Todo. AINDEV nunca responde por una empresa. |
| Quien participó | Sólo si el resultado sirvió y, con permiso para citarla, la frase. Nunca un «no» ni si lo contratarían. |
| Los demás | Nada. |

**Talento verificado** (`/talent`): estudiantes que aceptaron aparecer, en orden alfabético, separando lo comprobado por una empresa de lo que declaran. Sólo para empresas verificadas. Sin puntajes ni datos sensibles. Desde un perfil se le invita a un reto.

**Mi organización** (`/organization`): primero el equipo (invitar, «Cambiar rol», quitar, «Salir del equipo»), después los datos públicos. Sólo un responsable nombra o cambia a otro responsable, y nadie cambia su propio rol.

## Un reto que va contigo

Cuando una empresa abre su convocatoria, SkillPass avisa a los estudiantes que van con ella ([DATABASE](DATABASE.md#skills-match-reglas-sin-ia) dice a quién).

1. **La empresa** lee antes de abrirla que se va a avisar, y al abrirla cuántos avisos salieron, en «Estado del reto». Después, cuántos de ellos se postularon. Si no va con nadie, se lo dice y le propone compartir el enlace.
2. **El estudiante** recibe «Hay un reto que va contigo» en sus notificaciones y por correo, como máximo uno al día. Abre la página del reto, donde ve su compatibilidad explicada y se postula. Si aún no está en ninguno, su siguiente paso en Inicio nombra el que más le va, con las competencias que ya tiene.
3. **AINDEV** ve cada convocatoria en `/admin/outcomes?tab=calls`: avisos, postulaciones y aceptados, y qué competencias pide la que no va con nadie.

Se apaga en Mi SkillPass → Privacidad («Avisarme de los retos que van conmigo») o desde el enlace de cada correo.

## Entrevistas

De ver el trabajo de alguien a hablar con esa persona. El botón **«Quiero entrevistar a María»** está bajo cada credencial vigente (`/verify/[código]`), en su página SkillPass y en su perfil de Talento verificado. Lleva a `/entrevista/[código]`, que dice a cada quien lo que le toca:

| Quién lo abre | Qué encuentra |
|---|---|
| Alguien sin cuenta | Por qué sólo piden las empresas verificadas, «Registrar mi empresa» y los tres pasos. Al terminar el registro vuelve ahí. En la demo, «Probarlo como empresa». |
| Quien administra una empresa | La solicitud: empleo, prácticas o proyecto, para qué puesto y un mensaje opcional. Si ya la pidió, en qué va. |
| Alguien más de la empresa | Que la piden los responsables y gestores, y el enlace para compartirles. |
| La propia persona | Cómo la encuentra una empresa y dónde cambiar quién puede pedirla. |

**`/interviews`** reúne las de cada quien. El estudiante ve quién la pide, para qué y que AINDEV verificó a la empresa; acepta (y cada quien recibe el correo del otro) o dice «No, gracias». La empresa ve en qué va cada una, escribe a quien aceptó y puede retirar la que no tenga respuesta. Los dos lados pueden decir en qué quedó con un toque, y corregirlo.

**En los inicios**: una solicitud es lo primero que ve el estudiante. La empresa ve quién aceptó (los primeros tres días) y, a las dos semanas, «¿En qué quedó la entrevista con María?». Si AINDEV aún no la verifica, que su solicitud ya está guardada.

## Supervisor

**Validaciones** (`/validations`): lo pendiente arriba y «Ya revisadas» abajo. Cada avance (`/validations/[id]`) se resuelve en una pantalla:

1. **Su trabajo**: abre la evidencia. Todo viene marcado como correcto; sólo se cambia lo que no lo sea.
2. **Sus horas**: «Correctas», «Ajustar» (a menos) o «Rechazar». Ajustar, rechazar o pedir cambios exige explicar por qué.
3. **Sus competencias**: del 1 al 5, sólo lo que vio. Desde el 3 quedan verificadas.
4. **Para terminar**: un comentario y «¿Ya terminó el reto?». Con «Todavía no» confirma el avance; con «Sí: terminar y emitir su credencial» la emite (requiere horas confirmadas y al menos una competencia evaluada).

Una evidencia corregida llega sin horas: la revisión pasa entonces de su trabajo a sus competencias. Cada decisión queda en una bitácora que no se edita.

## Universidad

**Los primeros días**: mientras AINDEV la verifica, su inicio dice qué puede ir haciendo (correos institucionales, equipo), qué verá ahí y ofrece un ejemplo con datos en la demo. Los reportes aparecen cuando el primer estudiante entra a un reto: antes serían cuatro cuadros vacíos.

**Inicio**: «Lo que sigue» (solicitudes por aprobar, invitar al grupo, quién dejó de registrar horas, qué espera a la empresa), cuatro cifras, a qué conviene darle seguimiento, solicitudes de estudiantes y reportes (horas por carrera, competencias, tendencia, empresas). «Descargar para Excel» baja el detalle.

**Avance del grupo** (`/pilot`): hasta dónde ha llegado el grupo (del registro a la constancia), horas por semana, meta de horas y la tabla de estudiantes con su estado, sus horas, sus credenciales, «Sin horas nuevas en 14 días» y su constancia.

**Mi organización**: primero **Invita a tus estudiantes** (enlace, QR y WhatsApp; aprobación automática opcional), después el equipo, los correos institucionales que vinculan al instante y los datos públicos.

Todo se calcula con registros reales y sólo con estudiantes de vinculación verificada. La universidad nunca ve evidencias ni registros de horas uno por uno.

## Administración (AINDEV)

**Resumen**: primero lo que espera a AINDEV (organizaciones por verificar, con cuántos estudiantes quiere entrevistar cada una, incidentes, errores), después las cifras y la bitácora reciente. Verificar, rechazar o quitar la verificación pregunta antes y dice qué pasará.

`/admin/[sección]`: búsqueda, estados, páginas y acciones (cambiar rol, revocar una credencial con motivo, editar competencias, atender incidentes). La bitácora se lee en palabras («Estado: Borrador → Convocatoria abierta»). **Resultados** (`/admin/outcomes`) reúne lo que dicen las empresas al terminar: cuántas respondieron, a cuántas les sirvió, cuántas contratarían y cuántas harían otro reto; cada respuesta como un caso, con «Copiar caso» si la empresa permitió citarla; y las que aún no responden. AINDEV recibe un aviso (también por correo) con cada primera respuesta. Su pestaña **Convocatorias** dice a cuántos estudiantes se avisó de cada reto y cuántos se postularon. **Entrevistas** dice cuántas se pidieron, cuántas se aceptaron y cuántas personas se incorporaron, y quién lo dijo. `/admin/errors` agrupa las fallas, las busca por la «ref» que vio la persona y las marca como resueltas.

## Páginas públicas

- **Reto** (`/retos/[id]`): lo que lee quien recibe el enlace sin tener cuenta, de una convocatoria publicada por una empresa verificada con información pública: el problema, los entregables, las condiciones y quién es la empresa; nunca quién lo supervisa ni quién participa. «Crear mi cuenta y postularme» conserva el reto hasta el final del registro, aunque el correo se confirme en otro dispositivo. Un estudiante con cuenta va directo al reto; cuando la convocatoria cierra, la página lo dice. Borradores, archivados y confidenciales piden iniciar sesión.
- **Credencial** (`/verify/[código]`): primero el veredicto (válida, revocada o no encontrada), luego la credencial y una frase que cuenta qué se hizo y quién lo confirmó. En las confidenciales no salen empresa, fechas ni supervisor.
- **SkillPass** (`/skillpass/[slug]`, sólo si la persona lo publica): su panal, sus cifras y sus proyectos.
- **Entrevista** (`/entrevista/[código]`): ver [Entrevistas](#entrevistas).
- **Constancia** (`/verify/CST-…`): vigente, desactualizada o revocada, con cada credencial que la respalda.

Las tres se imprimen o se guardan como PDF en una hoja, con su fondo, su QR y sin movimiento a medias; con varios proyectos, ninguno se corta entre hojas.

**Al compartirlas** por WhatsApp, LinkedIn o Slack, cada una (y la portada de cada público, y la invitación de una universidad) muestra su propia imagen y su propio texto: de quién es la credencial, cuántas horas, qué reto busca estudiantes. Siempre en español. Las dibuja `src/lib/server/share-image.tsx` en `/og/…`; las de una persona no se guardan en ninguna caché y dejan de salir cuando ella oculta su página.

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
