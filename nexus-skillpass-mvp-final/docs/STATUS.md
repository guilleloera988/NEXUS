# Estado del producto

Leyenda: **COMPLETE** (funcional, persistente, probado) · **PARTIAL** (funcional con huecos señalados) · **DEMO ONLY** (sólo con datos/entorno demo) · **ROADMAP** (no implementado a propósito) · **BLOCKED** (requiere algo externo).

## Matriz por módulo

| # | Módulo | Estado | Notas |
|---|---|---|---|
| 1 | Autenticación (registro, login, recuperación, callback) | **COMPLETE** | Supabase Auth; registro/onboarding/logout/login probados E2E contra Supabase real. Tras el registro, pantalla «Revisa tu correo» con reenvío; enlaces de correo con `token_hash` válidos en cualquier dispositivo (probado el 8 oct contra el Supabase de producción). Recuperación de contraseña probada de punta a punta en producción el 3 dic (OI-09). |
| 2 | Onboarding por tipo de cuenta | **COMPLETE** | Estudiante, empresa, universidad y personal invitado. La empresa debe indicar su sitio web (https); la universidad puede omitirlo (retroalimentación del 15 oct). |
| 3 | Inicio del estudiante | **COMPLETE** | Un siguiente paso, su camino a la credencial, sus retos y su panal de competencias. |
| 4 | Perfil de talento (declarado vs verificado) | **COMPLETE** | |
| 5 | Retos industriales (campos, estados, ciclo de vida) | **COMPLETE** | 7 estados con transiciones en BD; trabajo justo; IP/confidencialidad/publicación. El borrador se guarda incompleto; sólo se publica completo (retroalimentación del 15 oct). |
| 6 | Descubrimiento con Skills Match por reglas | **COMPLETE** | Explicado en UI; no se presenta como IA. |
| 7 | Matching / asignación con historial | **COMPLETE** | Preselección, aceptación, rechazo con nota, cupo, historial auditado. |
| 8 | Espacio del reto (Resumen, Avances, Tareas, Resultados) | **COMPLETE** | «Registrar avance» junta tarea, evidencia y horas en un formulario. |
| 9 | Evidencias (archivo/enlace, estados, versiones, visibilidad) | **COMPLETE** | Storage probado con Supabase real. Sin antivirus (ver SECURITY). Cada evidencia nombra su tarea y, si el reto tiene entregables, su entregable (retroalimentación del 15 oct). |
| 10 | VATH (declaradas vs verificadas, reglas) | **COMPLETE** | |
| 11 | Validación del supervisor + auditoría | **COMPLETE** | Decisiones append-only, comentarios obligatorios. |
| 12 | Rúbrica de competencias 1–5 | **COMPLETE** | Verificada ⇔ nivel ≥ 3 por supervisor autorizado. |
| 13 | SkillPass (`/my-skillpass`, `/skillpass/[slug]`) | **COMPLETE** | Privacidad opt-in; impresión a PDF desde el navegador. |
| 14 | Verificación pública `/verify/[código]` con QR real | **COMPLETE** | QR decodificado en E2E; revocación reflejada. |
| 15 | Explorador de talento verificado | **COMPLETE** | Opt-in, sólo empresas verificadas, sin ranking opaco. |
| 16 | Inicio de la empresa | **COMPLETE** | Lo que sigue, sus retos y quién la está esperando. |
| 17 | Inicio y avance del grupo de la universidad, con descarga para Excel | **COMPLETE** | Agregados reales; nunca evidencias ni registros de horas uno por uno. |
| 18 | Administración de AINDEV | **COMPLETE** | 11 secciones con búsqueda, filtros, paginación y acciones. |
| — | Demo `/demo` + guía de 7 pasos | **COMPLETE** · DEMO ONLY | Datos ficticios marcados; escenario aislado por visitante (local) o proyecto Supabase de demo. |
| — | Landing, i18n es/en, accesibilidad, responsive | **COMPLETE** | |
| — | Notificaciones en la app | **COMPLETE** | Y por correo las que no deben perderse (B5, encendidas en producción desde el 12 dic). |
| — | Incidentes (reporte y gestión) | **PARTIAL** | Reporte desde la app y gestión en admin; sin notificaciones por correo ni SLA. |
| — | Seed (`npm run seed`) local y Supabase | **COMPLETE** | Supabase probado contra el stack local oficial. |
| — | Pruebas (lint, tipos, unitarias, BD, E2E) y CI | **COMPLETE** | CI en `.github/workflows/skillpass-quality.yml`. |
| — | Deployment Vercel + Supabase | **COMPLETE** | Producción en https://skillpass.aindev.com.mx (Vercel `skillpass-prod` + Supabase `aapwypujznnkxkjdbmsu`, `NEXUS_DEMO_MODE=off`, 34 migraciones (la 34.ª, `20261228000001`, aplicada el 28 dic; detalle en DEPLOYMENT §9), sin datos demo). Demo en https://skillpass-demo.vercel.app. Ver DEPLOYMENT §8–9. Ambos en planes gratuitos: pasar a Pro antes de abrir a usuarios reales. |
| — | Dominio `skillpass.aindev.com.mx` + SSL | **COMPLETE** | CNAME a Vercel (HostGator); certificado de Vercel con renovación automática; asignado al proyecto de producción el 8 oct; Auth de producción con *Site URL* y *Redirect URL* del dominio. |
| — | Correo transaccional propio (SMTP) | **COMPLETE** | Resend con dominio `aindev.com.mx` verificado (DKIM/SPF en HostGator), remitente `noreply@aindev.com.mx`; envío real probado el 8 oct. Plan gratuito: 100 correos/día. |
| — | Aviso de privacidad, términos, acuerdos de IP | **BLOCKED** | Decisión legal de AINDEV. |
| — | Docker para la demo aislada | **PARTIAL** | `Dockerfile` incluido; no construido en este entorno (proxy TLS). |
| — | IA (extracción de skills, matching, resúmenes) | **ROADMAP** | Ver ROADMAP.md; nunca convertirá una habilidad en verificada. |
| — | Credenciales Open Badges 3.0 (W3C Verifiable Credentials) | **DONE** (sin certificar) | Mejora C9, activa desde el 18 nov: descarga firmada, DID del emisor, lista de revocación y marco de competencias público. Falta la certificación 1EdTech. |
| — | Academy, Marketplace, gobierno, Venture Studio, blockchain | **ROADMAP** | |

## Criterios GO del prompt

| Criterio | Estado |
|---|---|
| Proyecto ejecuta | ✔ `npm run dev` / `npm start` |
| Build pasa | ✔ |
| Autenticación funciona | ✔ (Supabase real local + DEMO) |
| Roles funcionan | ✔ 5 roles, probado en BD y E2E |
| RLS configurado | ✔ 24/24 tablas, sondeado vía PostgREST |
| Challenge flow | ✔ FLOW 01–02 |
| Evidence | ✔ FLOW 03 (PGlite y Supabase Storage) |
| VATH | ✔ FLOW 04 |
| Validation | ✔ FLOW 05–06 |
| SkillPass | ✔ FLOW 07 |
| Verificación pública | ✔ FLOW 08 |
| QR | ✔ FLOW 09 (decodificado) |
| Demo | ✔ guía de 7 pasos |
| Dashboards principales | ✔ 5 roles |
| Responsive mínimo | ✔ prueba móvil |
| Sin errores críticos en consola | ✔ E2E falla ante cualquier error de consola o HTTP ≥ 400 |
| Sin botones principales muertos | ✔ recorridos E2E y revisión visual |
| README actualizado | ✔ |

## Revisión a fondo de diciembre de 2026: los primeros días y los enlaces

**Publicada el 25 dic** en producción y en la demo, con el visto bueno del responsable de producto ([DEPLOYMENT §9](DEPLOYMENT.md#9-despliegue-actual--producción)). Se recorrió cada rol con cuentas nuevas sobre una base vacía, algo que la demo no deja ver porque sus personajes ya van a la mitad. Hallazgos y arreglos:

| Qué pasaba | Ahora |
|---|---|
| Quien no escribía una biografía, que es opcional, leía «Completa tu perfil» para siempre: aceptado en un reto, nunca veía «Registrar avance». | El perfil está completo con carrera y tres habilidades, y el trabajo en curso va primero. |
| Cuando el supervisor pedía cambios, el inicio del estudiante no lo decía: volvía a pedirle horas. | Es su siguiente paso, con el comentario y «Corregir y enviar» en un solo formulario. |
| Un reto compartido por WhatsApp llevaba a iniciar sesión, sin decir de qué se trataba. | Página pública del reto (`/retos/<id>`) y registro que termina en «Postularme». |
| Cualquier enlace compartido mostraba la misma imagen, en inglés y con el diseño anterior. LinkedIn, además, no podía leer las credenciales (`robots.txt`). | Cada credencial, página, reto, invitación y portada tiene su propia imagen y texto en español. |
| Aceptado antes de la fecha de inicio, el formulario rechazaba cualquier fecha. | Dice cuándo empieza y desde cuándo cuentan las horas; la empresa puede adelantar la fecha desde ahí. |
| Una universidad recién registrada veía una pantalla casi vacía; una empresa con su borrador guardado leía «Todo al día». | Las dos tienen un siguiente paso en cada momento, hasta cerrar el reto, y sus primeros pasos ya dados aparecen marcados. |
| Una empresa podía registrarse sin industria ni ciudad y no podía publicar su primer reto. | Se piden al registrarse. |
| Empresas y universidades no tenían a quién escribirle desde la portada. | «Hablar con una persona» (`SALES_CONTACT_URL`; sin ella, correo a soporte). |
| Los correos de confirmar cuenta y de contraseña seguían con el diseño anterior. | Todos los correos comparten el mismo marco. |
| Al entrar a la plataforma, la pantalla quedaba vacía unos 300 ms (más en una red lenta) mientras llegaba el menú. | Aparece de inmediato la forma de la pantalla: columna negra, emblema y bloques. |

El rediseño había dejado el dorado liso. Por petición del responsable de producto (25 dic) vuelve a ser **metal**, tomado del logo: satinado, con la luz desde la izquierda y filo biselado. Lo llevan las celdas del panal, el botón principal, las bandas, las cifras grandes sobre negro, las imágenes para compartir y el filo de la credencial, que una luz cruza una vez al aparecer. Las líneas, las marcas, las gráficas y el texto pequeño siguen lisos para leerse bien ([ARCHITECTURE §6](ARCHITECTURE.md#6-ui-accesibilidad-e-i18n)).

Al publicar apareció un fallo que en local no se podía ver: las imágenes de cada credencial, página, reto e invitación respondían 500, porque una función publicada sólo lleva los archivos que su compilación anotó y faltaban las tipografías y el emblema. Corregido el mismo día (`36b4a15`); `e2e/shared-links.spec.ts` revisa ahora lo que lleva cada una.

## Hay un reto que va contigo (28 dic 2026)

**Publicado el 28 dic** en producción y en la demo, con el visto bueno del responsable de producto ([DEPLOYMENT §9](DEPLOYMENT.md#9-despliegue-actual--producción)). En producción no hay ninguna convocatoria abierta: el primer aviso sale con la primera. Es la tercera innovación de la propuesta de negocio. Hasta ahora un estudiante tenía que volver a entrar para encontrar un reto, y una empresa publicaba y esperaba. Ahora, al abrirse la convocatoria, SkillPass avisa a quienes van con ella.

- **A quien de verdad va.** 50 puntos o más de compatibilidad («Eres compatible») y al menos la mitad de las competencias que pide. No a quien dijo que no está disponible, ya se postuló o apagó los avisos. Una vez por reto, primero a quien mejor va y hasta 20 personas por lugar, para que la empresa no reciba quinientas postulaciones.
- **La empresa lo ve al momento.** «Avisamos a 12 estudiantes que van con este reto. Ya se postularon 3.» Nunca quiénes son. Si no va con nadie, lo dice y propone compartir el enlace.
- **El estudiante sabe por qué.** El correo dice cuánto dura, dónde es, si se paga y cuántas de las competencias que pide ya tiene. Su inicio nombra el reto que más le va en vez de mandarlo a una lista. Se apaga en Mi SkillPass → Privacidad.
- **No le quita correos a nadie.** El plan actual de Resend permite 100 al día y de ahí salen también las confirmaciones de cuenta: estos avisos van al final, uno al día por persona y 30 al día en total ([DEPLOYMENT §3.1](DEPLOYMENT.md#31-avisos-por-correo)).
- **AINDEV sabe qué falta.** «Resultados» → «Convocatorias» dice cuántos avisos salieron, cuántos se postularon y cuántos fueron aceptados. De una convocatoria que no va con nadie, qué competencias pide: es a quién hay que buscar.

Corregido de paso: con más de doce convocatorias abiertas, «Retos que van contigo» podía dejar fuera la mejor.

## Quiero entrevistar a … (25 dic 2026)

**Publicado el 25 dic** en producción y en la demo, con el visto bueno del responsable de producto ([DEPLOYMENT §9](DEPLOYMENT.md#9-despliegue-actual--producción)). En producción aún no hay credenciales: el botón sólo aparece en Talento verificado, a las 3 empresas verificadas y con los 3 estudiantes que ya están ahí. Antes de la primera credencial, y antes de cobrar por esto, falta la respuesta del abogado sobre las agencias de colocación ([LEGAL](LEGAL.md), punto 14). Es la segunda innovación de la propuesta de negocio: cada credencial compartida lleva un botón para pedir una entrevista, y AINDEV sabe cuántas terminan en trabajo. También trae empresas nuevas: quien recibe una credencial y no tiene cuenta se registra desde ahí. Cómo funciona: [UX-FLOWS](UX-FLOWS.md#entrevistas).

- **Protege al estudiante.** Sólo le escriben empresas que AINDEV verificó. Decide si acepta, y hasta entonces no ven su correo. Puede apagarlo en Mi SkillPass → Privacidad.
- **No se pierde a nadie.** La empresa que se registra desde una credencial vuelve a ella al terminar y deja su solicitud escrita; sale sola el día que AINDEV la verifica.
- **AINDEV se entera.** Antes, nadie avisaba cuando se registraba una empresa o una universidad: había que entrar a mirar. Ahora llega un aviso (también por correo) que abre en ella, y dice a cuántos estudiantes quiere entrevistar.
- **Se mide.** «Resultados» tiene una pestaña de entrevistas: pedidas, aceptadas, sin respuesta y cuántas personas se incorporaron.

## Cierre con resultado (25 dic 2026)

**Publicado el 25 dic** en producción y en la demo, con el visto bueno del responsable de producto ([DEPLOYMENT §9](DEPLOYMENT.md#9-despliegue-actual--producción)). Es la primera innovación de la propuesta de negocio: al terminar un reto, la empresa dice en tres toques si le sirvió, si contrataría a alguien del equipo y si haría otro. De ahí salen los casos para vender el siguiente. Cómo funciona y quién lee qué: [UX-FLOWS](UX-FLOWS.md#empresa).

Al construirlo aparecieron cuatro fallas anteriores, ya corregidas:

| Qué pasaba | Ahora |
|---|---|
| «Terminar el reto» cerraba con un toque, sin preguntar y sin vuelta atrás. A quien no tenía su credencial ya no se le podía emitir. | Pregunta antes y dice quién falta. |
| Un estudiante leía «Envía tus avances» de un reto ya terminado, y al enviarlos recibía un error. | Su inicio pasa a lo que sigue, y el reto le explica que terminó y con quién hablar. |
| Su universidad lo veía detenido («sin horas nuevas en 14 días») para siempre. | Cuenta como quien ya terminó un reto. |
| «Mi SkillPass» decía que la credencial salía cuando la empresa cerraba el reto. | Dice lo que pasa: la emite el supervisor al revisar la última entrega. |

Antes de publicar, la última revisión encontró dos huecos de privacidad: la respuesta, que lleva el nombre de quien la dio, no salía en «Ver y descargar mis datos», y el permiso para citarla seguía vigente después de eliminar la cuenta. Los dos están corregidos (`20261225000003`). Queda para el abogado cómo decirlo en el aviso ([LEGAL](LEGAL.md), punto 13).

## Rediseño de diciembre de 2026

**Publicado el 24 dic** en producción y en la demo. A petición del responsable de producto: revisar todo el sitio (flujo, diseño, transiciones, textos, simetría y congruencia), acercarlo al sitio de AINDEV y hacerlo más simple para estudiantes, empresas y universidades. Cómo quedó cada pantalla: [UX-FLOWS](UX-FLOWS.md).

| Antes | Ahora |
|---|---|
| Cada inicio mostraba muchas tarjetas del mismo peso. | Un siguiente paso por rol, con su botón; lo demás, después. |
| Para reportar trabajo: crear una tarea, subir la evidencia, registrar las horas y enviarlas, en cuatro pestañas. | «Registrar avance»: un formulario que se guarda y se envía. |
| Un reto se escribía desde cero, en una página larga. | Tres pasos y seis ejemplos completos para empezar. |
| La revisión del supervisor no decía que todo venía ya marcado, y emitir la credencial era una casilla al final. | Avisa que todo viene marcado como correcto y sólo se cambia lo que no lo sea; «¿Ya terminó el reto?» decide si se emite la credencial. |
| La portada hablaba igual a todos. | Una versión para cada quien: estudiante, empresa y universidad. |
| Las competencias eran una lista. | Un panal: en oro lo que confirmó una empresa, en gris lo que se declara. |
| Compartir era copiar un enlace. | WhatsApp, LinkedIn, enlace, PDF y Open Badge en un solo lugar. |
| VATH, workspace, aplicación, Talent OS, analítica, embudo. | Horas verificadas, espacio del reto, postulación, Administración, reportes, «Hasta dónde han llegado». |
| En el teléfono, todo tras un menú. | Barra inferior con cuatro destinos. |

No cambia la base de datos (sigue en 29 migraciones), ni las reglas de seguridad, ni las direcciones de las credenciales ya emitidas. Los retos de la demo tienen ahora nombre en español. La demo pública, que es una sola para todos, se reinicia sola: antes sus fechas se quedaban en el pasado y, cuando alguien terminaba la guía, la siguiente persona ya no podía hacerla ([DEPLOYMENT §8](DEPLOYMENT.md#8-despliegue-actual--demo-pública)).

## Retroalimentación del 15 oct 2026

Observaciones del responsable de producto (documento «Retroalimentación de SkillPass», con capturas) y cómo se resolvió cada una. Pruebas: E2E de las cuatro en `e2e/feedback.spec.ts` (más FLOW 01 y 03 de `critical-flow.spec.ts` y el registro de empresa de `auth-supabase.spec.ts`), de base de datos de las reglas 2–4 (PGlite y PostgreSQL 16) y unitarias de `task_id` y de `src/lib/challenge-readiness.ts`.

| # | Observación | Resolución |
|---|---|---|
| 1 | Al subir una versión nueva de una evidencia, el diálogo mostraba dos barras de desplazamiento que hacían lo mismo (una desaparecía al intentar guardar sin archivo). | El contenedor con scroll del diálogo (`Dialog`, `src/components/ui/interactive.tsx`) ahora es `relative`: las casillas ocultas de los chips de competencias ya no hacen crecer el `<dialog>`, así que sólo se desplaza el contenido, con una barra. Sin cambios en la base de datos. |
| 2 | Una evidencia se guardaba con sólo título y archivo; debía exigir la tarea relacionada. | «Tarea relacionada» siempre obligatoria y «Entregable relacionado» obligatorio cuando el reto tiene entregables; ambas listas empiezan en «Selecciona…». Al elegir la tarea se llena su entregable. Si el reto aún no tiene tareas, el diálogo pide crear una y enlaza a la pestaña Tareas. También lo exigen zod (`task_id`) y `sp_add_evidence` / `sp_update_evidence` (`sp:field_required`). |
| 3 | Se podía crear una cuenta de empresa sin sitio web. | Sitio web (https) obligatorio para empresas en el onboarding y en «Mi organización»; lo revisan también la acción `completeOnboarding`, `sp_complete_onboarding` y `sp_update_organization` (`sp:field_required`; `sp:invalid_field` si no empieza con `https://` o contiene `@`); el navegador ya rechaza `http://` y explica la regla bajo el campo. Para universidades sigue siendo opcional. Las 3 empresas del seed tienen sitio `https://….example`. |
| 4 | Se podía subir un reto con sólo título, problema y objetivo; debía pedir dirección, requerimientos y normas antes de publicarse. | El borrador se sigue guardando incompleto, pero para pasar a Publicado o Convocatoria abierta necesita resumen, descripción, industria, ubicación (salvo modalidad remota), condiciones de participación, al menos una competencia y un entregable, supervisor y fechas. El formulario marca esos campos «(necesario para publicar)» y deshabilita «Publicar y abrir convocatoria» mientras falte algo; el panel «Ciclo de vida» lista lo que falta («Para publicar, completa:» o «Para abrir la convocatoria, completa:») y deshabilita esas transiciones. `sp_set_challenge_status` lo exige al abrir el reto (de borrador a Publicado, o a Convocatoria abierta desde cualquier estado; `sp:challenge_incomplete` con el primer faltante) y `sp_save_challenge` impide dejar incompleto un reto que ya no es borrador. Detalle: [DATABASE](DATABASE.md#reglas-para-publicar-un-reto). |

**Despliegue.** Las reglas 2–4 también viven en la base de datos, en la migración `20261015000001_feedback_required_fields.sql`. El código se desplegó primero (el *push* a la rama de producción despliega la app, y la app funciona con la base sin migrar: el formulario y las acciones del servidor ya aplican las reglas; los mensajes de una base antigua sin campo se muestran con el texto general). La migración se **aplicó en producción el 15 oct** (`skillpass-prod`, Supabase `aapwypujznnkxkjdbmsu`) por la Management API, en una sola transacción que comprobó antes que estuvieran exactamente las 13 migraciones anteriores y las seis funciones sin cambios, y después permisos, dueños y cuerpos: 14 de 14 comprobaciones de verificación correctas y ningún aviso nuevo en el *Security Advisor* (detalle en DEPLOYMENT §9). En el proyecto de demo no se puede aplicar desde este entorno (igual que H-6, OI-11): hay que hacerlo desde el SQL editor del panel de Supabase, después de `20261008000001`. Las filas ya guardadas no se revisan hasta que cambian: una empresa sin sitio web tendrá que escribirlo la próxima vez que guarde «Mi organización» (en producción hay una), un borrador incompleto sigue siendo borrador hasta completarlo y un reto publicado incompleto tendrá que completarse al editarlo.

## Piloto con universidades (nov 2026)

Pendientes técnicos para abrir SkillPass a una universidad, sus estudiantes y empresas reales, en el orden acordado:

| # | Pendiente | Estado |
|---|---|---|
| 1 | Comprobar que el estudiante pertenece a la universidad: vinculación inmediata con correo institucional; si no, aprobación del personal de la universidad | **Hecho y en producción** (3 nov, `20261103000001`; revisión adversarial y sus correcciones, pruebas de BD y E2E). |
| 2 | Doble factor (MFA) obligatorio para admin y supervisores | **Hecho y en producción** (3 nov, `20261103000002`, pantalla `/mfa`). El admin configura su app de autenticación al volver a entrar. |
| 3 | Límite de intentos compartido y CAPTCHA en registro e inicio de sesión (OI-04) | **Hecho y en producción.** Límite compartido (3 nov, `20261104000001`, [SECURITY §2.2](SECURITY.md#22-aplicación); en la demo pública desde el 5 dic): por red y por cuenta en inicio de sesión, registro, reenvío, recuperación, doble factor, subidas y demo; comprobado con un inicio de sesión fallido real (dos contadores, sólo digests). CAPTCHA (Cloudflare Turnstile) construido el 8 dic y **encendido en producción el 23 dic** (la demo no lo lleva): inicio de sesión, registro, reenvío, recuperación y la confirmación antes de eliminar la cuenta mandan su token a Supabase Auth; probado con pruebas unitarias y E2E (un Turnstile simulado bajo la CSP real y un Supabase simulado que gasta cada token). En producción se comprobó que una llamada directa a Supabase sin token, o con uno inventado, se rechaza, y que una persona inicia sesión con la verificación obligatoria ([DEPLOYMENT §3.4](DEPLOYMENT.md#34-captcha-cloudflare-turnstile)). |
| 4 | Antivirus para archivos subidos (OI-05) | **En curso.** Hecho en el código (`20261105000001`, `scanner/`; probado con ClamAV real y el archivo EICAR, también dentro de un .zip): cada archivo pasa por ClamAV antes de guardarse, los infectados se rechazan y quedan en la bitácora, y los que nunca se revisaron quedan en cuarentena. Migración **aplicada en producción** el 4 nov con el requisito apagado (la plataforma funciona igual). Falta desplegar el escáner en Fly.io (cuenta de AINDEV, `scanner/README.md`), configurarlo en Vercel y encender el requisito. |
| 5 | Monitoreo de errores y avisos por correo | **Hecho.** Avisos por correo (`20261114000001`, mejora B5 de la tabla siguiente) encendidos en producción desde el 12 dic. Monitoreo de errores y caídas en producción desde el 5 dic (B6). |
| 6 | Prueba completa de recuperación de contraseña (OI-09) | **Hecho** (3 dic, en producción: [QA-REPORT](QA-REPORT.md)). |

Del lado del negocio, sin bloquear lo anterior: planes de pago de Supabase y Vercel (OI-01).

### Para operar un piloto real

Además de lo anterior, lo que falta para dar de alta a una universidad, sus estudiantes y empresas:

| | Mejora | Estado |
|---|---|---|
| A1 | Aviso de privacidad y Términos, con registro de aceptación (OI-06) | **Construido, sin publicar** ([LEGAL](LEGAL.md)): textos en borrador para revisión legal; migración `20261113000001` aplicada en producción el 13 nov. Se publican al configurar las variables `LEGAL_*`. |
| A2 | Planes de pago: Supabase Pro, Vercel Pro, Resend Pro (OI-01, OI-14) | Pendiente (AINDEV) |
| A3 | Encender antivirus y CAPTCHA (pendientes 3 y 4) | CAPTCHA **encendido en producción** el 23 dic. Falta el antivirus (AINDEV: escáner en Fly.io); su código ya está listo. |
| A4 | Ensayo general en producción con cuentas y correos reales | **Hecho** (22–23 dic, [ENSAYO-GENERAL §16](ENSAYO-GENERAL.md#16-corrida-del-2223-de-diciembre-de-2026)): de la alta de la universidad a la credencial, la constancia, la revocación y la baja, con correos reales y las cinco cuentas de prueba. Todas las fases terminaron, sin pantallas de error. Al revisar además cada pantalla por rol, en teléfono y escritorio, salieron 39 hallazgos (los más serios: en el teléfono el menú se abría recortado, el enlace de registro de la universidad se olvidaba al confirmar el correo, los formularios rechazados se vaciaban y la constancia de una cuenta eliminada seguía mostrando sus datos), todos corregidos y desplegados el 23 dic (migraciones `20261223000001` y `20261223000002`) y comprobados ahí mismo con una segunda pasada; en la tercera, una persona lo recorrió como estudiante y vio su credencial en su teléfono. La limpieza se hizo ese mismo día (`scripts/rehearsal-cleanup.mjs`: una sola sentencia, sólo organizaciones «ENSAYO …», se niega ante cualquier cuenta o archivo ajeno). Sin recorrer en el ensayo: antivirus y textos legales (apagados, A1 y A3), y el captcha, que se encendió después. |
| B5 | Avisos por correo | **Hecho y encendido en producción** desde el 12 dic ([DEPLOYMENT §3.1](DEPLOYMENT.md#31-avisos-por-correo)): la base pone en cola un correo por cada aviso que la persona no debe perderse (postulaciones, asignaciones, validaciones, credenciales, vinculación universitaria, cambios en su organización) y por cada invitación a alguien que aún no tiene cuenta; la app los envía por Resend al terminar la acción que los causó, en el idioma de la persona, agrupados (un correo, no veinte) y con reintentos. Cada quien puede apagarlos o cambiar su idioma en Notificaciones. Probado de punta a punta contra un Supabase y un proveedor simulados. Migración `20261114000001` aplicada en producción el 14 nov; la llave del proveedor y la compuerta, desde el 12 dic. En el ensayo del 22–23 dic llegaron todos los esperados, agrupados y a la bandeja principal, pero los tres últimos de un estudiante tardaron 11 horas: esperaban la tarea diaria de respaldo. Desde el 23 dic esa tarea corre cada 15 minutos. |
| B6 | Monitoreo de errores y caídas | **Hecho y en producción** (5 dic, `20261205000002`; también en la demo; [DEPLOYMENT §10](DEPLOYMENT.md#10-monitoreo-caídas-y-errores)). **Caídas**: un monitor externo (Better Stack, plan gratuito; desde el 12 dic) revisa cada 3 minutos, desde cuatro regiones, que producción y la demo respondan y que su base conteste (`/api/health`), y avisa por correo. Una revisión de respaldo en GitHub Actions (fuera de Vercel y Supabase) vigila lo mismo y que el certificado del dominio no esté por vencer; tras tres intentos fallidos abre un issue `uptime` que le llega por correo al dueño del repositorio y se cierra solo, con lo que duró, cuando el sitio vuelve. GitHub la corre unas dos veces al día aunque está programada cada 15 minutos. **Errores**: las fallas del servidor (páginas, API, acciones, base de datos) y del navegador se guardan agrupadas y sin datos personales en **Talent OS → Errores**, con ocurrencias por hora, pila, versión y navegador; un error nuevo avisa a los admins (y por correo cuando se enciendan). Probado: 8 pruebas de base de datos, 26 unitarias, E2E del recorrido completo y en teléfono. |
| B7 | Guía por rol y canal de soporte | **Hecho y en producción** (8 dic; también en la demo; [DEPLOYMENT §11](DEPLOYMENT.md#11-soporte)). **Guías por rol**: centro de ayuda `/help`, público y en español e inglés, con una guía para estudiantes, empresas, supervisores y universidades (pasos con enlace a la página donde se hace cada uno y lo que conviene saber); la del rol de quien entra aparece primero y abierta. Los tableros de empresa, supervisor y universidad muestran sus primeros pasos hasta que se ocultan, y el del estudiante enlaza a su guía. 15 preguntas frecuentes: cuenta y acceso, SkillPass y credenciales, privacidad y datos, empresas y universidades. **Soporte**: soporte@aindev.com.mx en la ayuda, la navegación, el menú de usuario, el pie, el inicio de sesión, «Revisa tu correo», la verificación en dos pasos y las páginas de error (con la «ref» en el asunto); los avisos por correo responden a soporte, y las plantillas de confirmación y de recuperación lo mencionan. Probado: 5 pruebas unitarias (cada enlace de la ayuda lleva a una página que existe) y 5 E2E, también en teléfono. |
| B8 | Enlace de registro por universidad | **Hecho** ([DEPLOYMENT §3.3](DEPLOYMENT.md#33-enlace-de-registro-por-universidad)). Cada universidad verificada tiene un enlace `/join/<código>` con su QR en «Mi organización». Quien lo abre se registra como estudiante (o inicia sesión) y se une a esa universidad en un paso: al instante si la universidad activó la aprobación automática o si usa un correo institucional; si no, queda como solicitud que la universidad aprueba. Un rechazo previo se respeta. Las personas responsables crean el enlace, eligen su vigencia (7, 30 o 90 días), lo cambian (el anterior deja de servir) o lo desactivan, y ven cuántos estudiantes se unieron con él. Probado de punta a punta, del registro al onboarding, contra un Supabase simulado. Migración `20261203000001` **aplicada en producción** el 3 dic ([DEPLOYMENT §9](DEPLOYMENT.md#9-despliegue-actual--producción)): cada universidad verificada ya ve su enlace. En la demo pública desde el 5 dic. |
| C9 | Credencial descargable y botón «Agregar a LinkedIn» | **Construido** ([DEPLOYMENT §3.2](DEPLOYMENT.md#32-credenciales-open-badges-30)). Cada credencial activa con verificación pública se descarga firmada en **Open Badges 3.0** (1EdTech; W3C Verifiable Credentials; prueba `eddsa-rdfc-2022`), con la identidad pública del emisor (`did:web`), una lista de revocación (W3C Bitstring Status List) y sus competencias enlazadas al marco público `/competencies`. La firma reproduce los vectores de prueba oficiales del W3C y la verifica una implementación independiente. «Agregar a LinkedIn» ya funciona (no necesita la llave). El PDF es el botón «Descargar / imprimir PDF» de la credencial. **Activo en producción y en la demo desde el 18 nov** (llaves de firma en Vercel, `20261118000001` aplicada); una credencial real de la demo se descargó y verificó con la implementación independiente. Falta validarla en el validador público de 1EdTech. |
| C10 | Constancia de horas por estudiante y tablero del piloto para la universidad | **Hecho y en producción** (5 dic, `20261205000001`; también en la demo). **Constancia**: en «Mi SkillPass → Constancia de horas» el estudiante ve qué dirá y la emite; queda en `/verify/CST-…` con QR, lista para imprimir o guardar como PDF. Reúne sus credenciales vigentes con verificación pública (horas, periodo, competencias verificadas y código de cada una), su carrera, semestre y universidad verificada, y el avance contra la meta de horas de la universidad. Queda congelada al emitirla; quien la abre ve si sigue en firme («Constancia vigente»), si alguna credencial ya no lo está («Constancia desactualizada») o si se revocó. **Tablero del piloto** (`/pilot`, universidad): embudo de vinculado a constancia, lo que requiere atención (solicitudes, validaciones esperando a la empresa y su antigüedad, horas por revisar, estudiantes sin postular o sin horas nuevas en 14 días), meta de horas por estudiante (la fijan las personas responsables), últimas 12 semanas y estado por estudiante con su constancia; exportable en CSV. Probado: 7 pruebas de base de datos, E2E de punta a punta y en teléfono. |
| C11 | Descargar los propios datos y eliminar la cuenta | **Hecho y en producción** (3 dic, `20261203000003`; en la demo desde el 5 dic). En «Mi perfil», tarjeta «Tus datos y tu cuenta»: «Ver y descargar mis datos» (una página legible con todo lo que SkillPass guarda de la persona, que se guarda como PDF, y el mismo contenido en JSON) y «Eliminar mi cuenta» (pide la contraseña; explica antes qué pasa). Una cuenta sin historial se borra entera; con historial se anonimiza: «Cuenta eliminada», datos personales, habilidades, avisos y preferencias borrados, participaciones y postulaciones abiertas retiradas (la empresa recibe aviso), credenciales revocadas y no verificables, borradores borrados; lo validado se queda con su reto. No pueden eliminarse solas las cuentas demo y admin, la única responsable de un equipo, quien supervisa un reto sin terminar ni la única persona de una organización con retos sin terminar. Borrar el usuario desde el panel de Supabase hace lo mismo. Probado en producción el 3 dic con una cuenta temporal (descarga y baja). Falta la revisión legal de lo que se conserva ([LEGAL](LEGAL.md), punto 9). |

Después: certificación 1EdTech de Open Badges 3.0 (nivel *Issuer Only*; requiere membresía), CLR 2.0 para el SkillPass completo y alineación de las competencias con ESCO. El anclaje en blockchain no hace falta para verificar las credenciales: Open Badges 3.0 ya permite comprobarlas sin depender de SkillPass.

## Problemas abiertos

| ID | Severidad | Descripción | Próximo paso |
|---|---|---|---|
| OI-01 | Media | Producción desplegada (8 oct) pero en planes gratuitos: Supabase Free se pausa tras 7 días sin uso y no tiene respaldos diarios; Vercel Hobby no admite uso comercial. La base de la demo estaba pausada el 24 oct (la verificación pública daba error 500) y se reactivó el 2 nov; desde entonces un cron diario de Vercel (`vercel.json`) abre una página de verificación que consulta la base, en la demo y en producción, para que no vuelvan a pausarse por inactividad. | Pasar Supabase `skillpass-prod` y el equipo de Vercel a Pro antes de abrir a usuarios reales. |
| OI-02 | Resuelto (8 oct) | URLs de Auth de producción apuntan a `https://skillpass.aindev.com.mx` (y la demo conserva las suyas). | — |
| OI-03 | Resuelto (3 dic) | CSP con *nonce* por petición y `'strict-dynamic'`, sin `'unsafe-inline'` en scripts ([SECURITY §2.4](SECURITY.md#24-cabeceras-http)). | — |
| OI-04 | Resuelto (23 dic) | Límite de intentos compartido activo en producción desde el 3 nov y en la demo pública desde el 5 dic (`20261104000001`; cada proyecto con su propio `RATE_LIMIT_SECRET` en Vercel y su compuerta en la base). CAPTCHA encendido en producción el 23 dic ([DEPLOYMENT §3.4](DEPLOYMENT.md#34-captcha-cloudflare-turnstile)). La demo admite 120 entradas por minuto por red y Supabase, 900 inicios de sesión por 5 min en los dos proyectos: en producción eran 150 mientras no hubo CAPTCHA, y se subían sólo durante las sesiones grupales. | — |
| OI-05 | Media | Antivirus listo en el código pero sin escáner desplegado: en producción los archivos aún se guardan sin revisar. | Desplegar `scanner/` en Fly.io y activarlo (`scanner/README.md`). |
| OI-06 | Media | Aviso de privacidad y Términos redactados en borrador y construidos en la plataforma (registro de aceptación incluido, migración aplicada en producción), pero sin publicar. | Revisión legal y datos de la entidad; después configurar `LEGAL_*` en Vercel ([LEGAL](LEGAL.md)). |
| OI-07 | Baja | La DEMO local usa ~42 MB de disco por escenario. | Ajustar límites o implementar snapshot comprimido. |
| OI-08 | Baja | `Dockerfile` no construido en este entorno. | Construir en CI o en la máquina del operador. |
| OI-09 | Resuelto (3 dic) | Recuperación de contraseña recorrida de punta a punta en producción con una cuenta de prueba (borrada al terminar). | — |
| OI-10 | Resuelto | Hallazgos de seguridad H-1…H-5 corregidos (`20261007000003`…`07`) con pruebas de regresión y aplicados en la demo. | — |
| OI-11 | Resuelto (12 dic) | H-6 corregido (`20261008000001`, con prueba de regresión) y aplicado en producción el 8 oct y en la demo el 5 dic. Los seis riesgos residuales también: R-1, R-3 y R-5 el 3 dic (`20261203000002`) y R-2, R-4 y R-6 el 12 dic (`20261212000001`), en producción y en la demo, con pruebas de regresión. | — |
| OI-12 | Resuelto (5 dic) | La migración `20261015000001` (retroalimentación del 15 oct) está aplicada en producción (15 oct) y en la demo (5 dic, OI-13); las empresas demo tienen ya su sitio web. | — |
| OI-14 | Media | Capacidad de correo para el piloto: Resend en plan gratuito (100 correos/día, 3,000/mes, que comparten los avisos por correo; los de retos, con un tope de 30 al día) y Supabase Auth con 30 correos/hora para todo el proyecto. Si un grupo de más de 30 estudiantes se registra en la misma hora, o más de 100 en un día, los siguientes no reciben su confirmación (la app muestra «Se enviaron demasiados correos…»). | Antes de dar de alta a un grupo: Resend Pro (o equivalente) y subir `rate_limit_email_sent` en Supabase Auth a lo que permita ese plan. |
| OI-13 | Resuelto (5 dic) | La base de la demo pública (`pezqzunbvtfvwwnfybxy`) no recibía migraciones desde el 8 oct: el token de Supabase del entorno de despliegue sólo cubría producción. Con un token que cubre los dos proyectos, recibió el 5 dic las 12 que le faltaban (`20261008000001` a `20261203000003`) en una transacción con comprobaciones: esquema idéntico al de producción, datos demo intactos, Security Advisor sin errores ([DEPLOYMENT §8](DEPLOYMENT.md#8-despliegue-actual--demo-pública)). La demo ya muestra el enlace de registro, las invitaciones con respuesta explícita y «Tus datos y tu cuenta». | — |
