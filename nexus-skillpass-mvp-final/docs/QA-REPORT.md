# Reporte de QA

Fecha de ejecución: 2 de octubre de 2026 · Rama `claude/aindev-nexus-skillpass-mvp-khihxn` · Node.js 22.22 · Chromium (Playwright 1.63).

Todas las cifras de este documento provienen de ejecuciones reales en esta entrega; nada se marcó como aprobado sin correrlo.

## 1. Resumen

| Puerta | Comando | Resultado |
|---|---|---|
| Lint | `npm run lint` | ✔ 0 errores · 0 warnings |
| Tipos | `npm run typecheck` | ✔ sin errores (TypeScript estricto + tipos de rutas generados) |
| Unitarias + base de datos (PGlite) | `npm test` | ✔ **269/269** (18 nov 2026, con las regresiones de seguridad H-1…H-6, las reglas de la retroalimentación del 15 oct, la vinculación universitaria verificada, el doble factor, el límite de intentos compartido, el antivirus, la aceptación de textos legales, los avisos por correo y las credenciales Open Badges 3.0); ✔ **353/353** el 8 dic, con el CAPTCHA y el centro de ayuda; ✔ **359/359** el 12 dic, con la limpieza del ensayo general |
| Base de datos en PostgreSQL 16 real | `npm run test:pg` | ✔ **108/108** (18 nov 2026, con `20261118000001`); ✔ **148/148** el 12 dic, ya con Storage y la limpieza del ensayo general en la corrida |
| Base de datos en PostgreSQL 17.11 (imagen de Supabase) | `TEST_DATABASE_URL=… npm run test:pg` | ✔ **39/39** (corrida del 2 oct; las 12 migraciones se aplicaron después en el Supabase de la demo, PG 17) |
| Build de producción | `npm run build` | ✔ compila sin errores ni warnings de tipos; 33 rutas dinámicas + 5 recursos estáticos (íconos, OG, robots, sitemap) |
| E2E · DEMO local (dev) | `npm run test:e2e` | ✔ **15/15** (+3 omitidas: requieren Supabase) |
| E2E · DEMO local (build de producción, modo CI) | `CI=1 npm run test:e2e` | ✔ **15/15** (+3 omitidas); 8 oct, con la prueba de descarga pública: ✔ **16/16** (+3 omitidas); 15 oct, con la retroalimentación (`feedback.spec.ts`) y las pantallas de registro: ✔ **22/22** (+3 omitidas); 3 nov, con la vinculación universitaria (`university-membership.spec.ts`) y la ruta del doble factor (`mfa.spec.ts`): ✔ **25/25** (+3 omitidas); otra vez el 3 nov con el límite de intentos compartido (en la DEMO local usa el límite por instancia): ✔ **25/25** (+3 omitidas); 4 nov, con el antivirus (en la DEMO local no hay escáner y los archivos se guardan como antes): ✔ **25/25** (+3 omitidas). El escáner se probó a mano con ClamAV 1.5 real y el archivo EICAR: detectado solo y dentro de un .zip, archivo limpio aceptado, token incorrecto 401, archivo de más de 10 MB 413, `clamd` caído 503, y el script de arranque del contenedor termina si `clamd` se detiene. La imagen Docker no se construyó en este entorno (no hay Docker). 13 nov, con los textos legales (`legal.spec.ts`: páginas, pie, traducción, casilla del registro): ✔ **29/29** (+3 omitidas). El bloqueo de cuentas reales no se puede recorrer en la DEMO, así que se probó aparte en un navegador contra un Supabase simulado (Auth y PostgREST falsos delante de las migraciones reales): una cuenta existente no pasa del aviso «Antes de continuar» hasta aceptar, la aceptación queda registrada una vez, también se pide antes del onboarding, y el registro con la casilla deja la aceptación guardada con la cuenta nueva (3 de 3). 14 nov, con los avisos por correo (en la DEMO no se envía nada: la prueba comprueba que están apagados): ✔ **30/30** (+3 omitidas). El envío se probó aparte, de punta a punta, en un navegador contra el mismo Supabase simulado y un proveedor de correo simulado (6 de 6): una invitación escrita en «Mi organización» llega a la dirección invitada al terminar esa misma acción; los avisos de una cuenta salen juntos, en su idioma, en un solo correo; un envío rechazado vuelve a la cola, espera y sale después una sola vez; la tarea programada exige su secreto; la persona cambia el idioma o apaga los avisos desde Notificaciones y deja de recibirlos; y una cuenta nueva guarda el idioma en que se registró. No se envió ningún correo real: falta la llave del proveedor. 18 nov, con las credenciales Open Badges 3.0 (`open-badges.spec.ts`: la estudiante descarga su credencial firmada, el DID del emisor y la lista de estado responden, LinkedIn recibe la página de verificación y cada competencia apunta a su ficha en `/competencies`): ✔ **31/31** (+3 omitidas). Las credenciales se probaron además fuera del navegador (`tests/unit/open-badges.test.ts`): la firma reproduce byte a byte los vectores de prueba oficiales del W3C para `eddsa-rdfc-2022`; una implementación independiente (Digital Bazaar, la que usan las billeteras del Digital Credentials Consortium) verifica la firma y la lista de estado, y detecta la revocación, cualquier cambio y una llave ajena; la credencial cumple las propiedades obligatorias y los vocabularios del modelo de datos oficial de 1EdTech, y los contextos JSON-LD empaquetados coinciden con las copias oficiales. En vivo (18 nov), con las llaves ya en Vercel: una credencial descargada de la demo pública como la estudiante DEMO la verificó la misma implementación independiente, resolviendo el `did:web` publicado y la lista de estado servida por la demo (firma válida, estado consultado, no revocada). No se probó con el validador de 1EdTech (vc.1ed.tech) porque este entorno no llega a sus servidores. El flujo TOTP se prueba con un cliente de Supabase simulado (`tests/unit/mfa.test.ts`): no hay servidor de Supabase Auth en este entorno. 8 dic, con el CAPTCHA (`captcha.spec.ts`) y el centro de ayuda (`help.spec.ts`): ✔ **59/59** (+3 omitidas). |
| E2E · DEMO local (build de producción) con las pantallas de confirmación (8 oct 2026) | `CI=1 npm run test:e2e` | ✔ **18/18** (+3 omitidas: requieren Supabase) |
| Registro contra el Supabase **de producción** (app local, 8 oct 2026) | Playwright con direcciones de prueba `delivered+…@resend.dev` | ✔ registro → `/signup/check-email` con el correo (sobrevive a recargas); reenvío con cuenta regresiva de 60 s; login sin confirmar → misma pantalla con aviso; enlace `token_hash` (generado con la Admin API) abierto en un navegador limpio → sesión y `/onboarding`; segundo uso del enlace → `/login` con explicación; contraseña incorrecta → error genérico. Cuentas de prueba borradas al terminar. |
| Recuperación de contraseña **en producción** (sitio desplegado, 3 dic 2026) | Playwright con una cuenta de prueba `delivered+…@resend.dev` creada y borrada por la Admin API | ✔ inicio de sesión con la contraseña original; «¿Olvidaste tu contraseña?» → mensaje genérico y envío real registrado por Supabase (`recovery_sent_at`); enlace `token_hash` de recuperación abierto en otro navegador (vista de teléfono) → «Nueva contraseña» → contraseña cambiada y sesión iniciada; la sesión abierta antes del cambio queda cerrada (Supabase la revoca); la contraseña anterior se rechaza y la nueva entra. |
| E2E · Supabase real (stack local: Auth, PostgREST, Storage, Kong) | `E2E_BASE_URL=… E2E_SUPABASE=1 npx playwright test` | ✔ **17/17** (+1 omitida: sólo DEMO local) |
| E2E · despliegue Vercel + Supabase en la nube (7 oct 2026) | `E2E_BASE_URL=https://skillpass-demo.vercel.app E2E_SUPABASE=1 npx playwright test` (sin `auth-supabase`) | ✔ **14/14**: FLOW 01–10 + seguridad, demo guiada, incidentes y móvil (+1 omitida: sólo DEMO local). Ver [DEPLOYMENT §8](DEPLOYMENT.md#8-despliegue-actual--demo-pública) |
| E2E · demo en la nube tras las correcciones de seguridad (8 oct 2026) | ídem, sólo especificaciones de lectura: `security guided-demo mobile` | ✔ **13/13** (+1 omitida: sólo DEMO local), incluida la descarga anónima de evidencia publicada con la política de Storage H-5 activa. FLOW 01–10 se verificó en la DEMO local con las 12 migraciones (no se repitió en la nube para no dejar datos de prueba). |
| Migraciones en Supabase | `supabase start` (CLI 2.119, PG 17) | ✔ las 5 migraciones aplican sin errores |
| Seed en Supabase | `npm run seed -- --supabase --confirm-demo-project` | ✔ 16 cuentas vía Admin API, seed SQL, 3 archivos a Storage |
| Sondeo directo de la API (PostgREST) | `curl` con llave anónima y JWT de estudiante | ✔ ver §5 |
| CI en GitHub Actions | `.github/workflows/skillpass-quality.yml` | ✔ lint, tipos, pruebas, PostgreSQL 16, build y E2E pasan en los runners de GitHub ([ejecuciones](https://github.com/guilleloera988/NEXUS/actions/workflows/skillpass-quality.yml)) |

## 2. Pruebas unitarias y de base de datos (`npm test`)

| Archivo | Pruebas | Cobertura |
|---|---|---|
| `tests/database.test.ts` | 52 | RLS en 24 tablas; sin escrituras directas aun con *default privileges*; funciones expuestas a `anon`; roles por registro/invitación; FLOW 01–08 y 10 a nivel SQL; revocación; aislamiento entre organizaciones, compañeros, universidad; talent pool; admin; inmutabilidad; regresiones H-1…H-6 de la revisión de seguridad (fallan sin las migraciones de corrección); retroalimentación del 15 oct: evidencia con tarea y entregable, sitio web de empresa, cada requisito para abrir un reto (incl. blancos Unicode y retos guardados antes de la regla) y el espejo TS = SQL (fallan sin `20261015000001`). |
| `tests/unit/rate-limit.test.ts` | 9 | Límite de intentos compartido con un cliente de Supabase simulado: sólo viajan digests y la compuerta (ni correo ni IP), conteo y lectura sin contar, llaves distintas por regla y ventana, respaldo en memoria si la base rechaza o responde algo raro (y pausa de un minuto), sin secreto o con uno corto, el script del operador imprime el SHA-256 correcto, redes IPv6 por /64. |
| `tests/unit/legal.test.ts` | 11 | Aviso de privacidad y Términos: sólo publicados con los cuatro datos de la entidad; versión con fecha real; mismos apartados en español e inglés, completos y con los datos de la entidad; a quién se le pide aceptar (nunca a la DEMO, ni sin textos, ni sin la migración); el registro exige la casilla y envía versión e idioma; aceptar después registra la versión y sigue a una ruta segura. |
| `tests/unit/scanner.test.ts` | 9 | Antivirus en la subida con `fetch` y Storage simulados: configuración (https, token ≥ 32), certificación con la compuerta, falla cerrada si el escáner no responde o responde sin veredicto, un archivo infectado nunca se guarda y queda en la bitácora, sin escáner se guarda sin revisar, script del operador. |
| `tests/scanner-service.test.ts` | 6 | El frente HTTP de `scanner/` contra un `clamd` simulado: salud, token, INSTREAM por trozos, veredictos, cuerpos vacíos o grandes, `clamd` caído y recuperado. |
| `tests/rehearsal-cleanup.test.ts` | 6 | Limpieza del ensayo general ([ENSAYO-GENERAL §13](ENSAYO-GENERAL.md#13-limpieza)): recorre el ensayo con las RPCs de la app (registro, verificación, invitación, enlace de registro, reto, aprobación y rechazo universitarios, postulación, evidencia con su archivo en Storage, horas, validación, credencial, constancia, incidente atendido, revocación, cierre y baja de la estudiante); el ensayo en seco no cambia nada; se niega sin cambiar nada ante una organización que no se llama «ENSAYO …», una inexistente, una cuenta participante sin listar, una postulación real, una cuenta admin, una con registros fuera del ensayo o archivos aún en Storage; al aplicar, cada tabla de `public`, `auth` y `storage` queda idéntica, fila por fila, salvo una entrada en la bitácora sin correos; las protecciones de inmutabilidad quedan encendidas; la línea de comandos sólo acepta ids y correos. |
| `tests/storage.test.ts` | 9 | Bucket privado, lectura anónima sólo de evidencia publicada en credencial vigente y sólo al firmar la URL (13 operaciones de Storage negadas, sin listado), dueño/compañero/supervisor, subida sólo a carpeta propia y reto activo, borrado sólo de archivos no revisados. |
| `tests/unit/safety.test.ts` | 26 | *Open redirect*, CSV injection, *magic numbers*, nombres de archivo. |
| `tests/unit/schemas.test.ts` | 14 | Trabajo justo, fechas, enums, URLs https, VATH, rúbrica, rol admin, contraseñas, onboarding con campos vacíos, tarea obligatoria en la evidencia. |
| `tests/unit/challenge-readiness.test.ts` | 9 | Requisitos para abrir un reto: orden fijo igual al de la migración, ubicación salvo remoto, blancos (incl. Unicode), qué transiciones abren el reto, etiquetas es/en. |
| `tests/unit/error-text.test.ts` | 2 | Mensajes con el campo que reporta la base y texto general cuando la base no lo dice. |
| `tests/unit/i18n.test.ts` | 8 | Paridad es/en, placeholders, mensajes vacíos, cada error SQL y notificación con traducción, 9 pasos de la guía, ningún texto «AI Match». |
| `tests/unit/server-guards.test.ts` | 4 | Firma/expiración/manipulación de la cookie DEMO; mapeo de errores sin filtrar mensajes de PostgreSQL. |
| `tests/unit/format.test.ts` | 5 | Fechas sin desfase de zona, horas fraccionarias, tiempos relativos, iniciales, tamaños. |
| `tests/unit/captcha.test.ts` | 6 | CAPTCHA con un cliente de Supabase simulado: apagado no pide ni manda token; una *Site Key* mal formada se ignora; encendido, los cinco formularios (inicio de sesión, registro, reenvío, recuperación y confirmación antes de eliminar la cuenta) pasan el token a Supabase Auth; sin token, vacío o demasiado largo no llegan a Supabase pero el intento cuenta; el rechazo de Supabase (`captcha_failed`) se dice como tal, sin culpar a la contraseña ni contarlo contra la cuenta; las demás respuestas no cambian. |
| `tests/unit/csp.test.ts` | 4 | CSP: sólo scripts con el *nonce*; Turnstile (`script-src` y `frame-src`) sólo con el CAPTCHA encendido; `eval` sólo en desarrollo; *nonce* nuevo e impredecible en cada respuesta. |

## 3. Pruebas E2E (Playwright)

| Spec | Pruebas | Qué valida |
|---|---|---|
| `critical-flow.spec.ts` | 1 (10 pasos) | **FLOW 01–10 por la UI real**: la empresa crea y publica un reto con todos los datos que exige la publicación (persiste tras recargar) → el estudiante aplica y la empresa asigna → workspace → subida de PDF → VATH y envío → el supervisor revisa horas, evidencia y descarga el archivo → valida con rúbrica y emite credencial → SkillPass actualizado → verificación pública sin sesión → **QR decodificado con jsQR** abre la URL correcta → la analítica universitaria (CSV) refleja exactamente las horas nuevas. Sin errores de consola ni respuestas HTTP ≥ 400. |
| `security.spec.ts` | 10 | Rutas privadas → login con `next` seguro; `next` externo ignorado; descargas/exportaciones anónimas bloqueadas; estudiante sin acceso a admin/CSV; universidad sin archivos; compañero sin validación ajena; verificación pública y búsqueda por código; cabeceras de seguridad; `/api/health` sin secretos; enlaces DEMO verificables por terceros. |
| `guided-demo.spec.ts` | 1 | Los 9 pasos de la demo guiada con cambio de persona y rutas esperadas. |
| `incidents.spec.ts` | 1 | El estudiante reporta un problema desde su SkillPass y el admin lo resuelve en Talent OS. |
| `mobile.spec.ts` | 2 | Pixel 7: páginas públicas y pantallas principales sin scroll horizontal; menú móvil. |
| `feedback.spec.ts` | 4 | Retroalimentación del 15 oct: evidencia sin tarea/entregable no se guarda (navegador, servidor y base; la tarea llena el entregable), una sola barra de desplazamiento en «Subir nueva versión», borrador incompleto que no se puede publicar (lista y botones deshabilitados) y sitio web obligatorio para empresas. Sólo DEMO local. |
| `auth-screens.spec.ts` | 2 | Pantalla «Revisa tu correo» (pasos, sin reenvío si no se conoce el correo, aviso de cuenta sin confirmar) y enlace de correo inválido → `/login` con explicación, sin seguir un `next` externo. |
| `auth-supabase.spec.ts` | 3 | (Sólo Supabase) registro de estudiante → onboarding → cerrar sesión → iniciar sesión; empresa nueva queda pendiente y no puede publicar; error genérico con credenciales incorrectas. |
| `captcha.spec.ts` | 7 | Sin *Site Key*, ni rastro de Turnstile (CSP, página, `/api/health` → `captcha: off`). Con ella (un segundo servidor del mismo build, sólo en modo CI), contra un Turnstile simulado servido en su dirección real, así que la CSP real decide si carga, y un Supabase Auth simulado que, como el real, rechaza un token ausente o ya usado: el botón espera la verificación; inicio de sesión, recuperación, registro y reenvío llevan cada uno su token hasta Supabase; tras cada intento se pide uno nuevo; un formulario enviado sin token o con uno gastado recibe el mensaje correcto; si Turnstile no carga o falla, el formulario lo dice y espera. Quitar `frame-src` de la CSP hace fallar la prueba (comprobado). |

## 4. Defectos encontrados y corregidos en esta fase

| # | Defecto | Cómo se encontró | Corrección |
|---|---|---|---|
| 1 | Política de Storage impedía al estudiante ver/borrar su archivo antes de existir la fila de evidencia (rollback fallido en Supabase). | Prueba de políticas de Storage | Condición «carpeta propia» en la política de lectura. |
| 2 | Campos opcionales de zod fallaban si la clave no venía en el payload. | Pruebas unitarias de esquemas | `.optional()` antes de `.transform()`. |
| 3 | Onboarding de empresa/universidad con sitio web vacío lanzaba excepción (`new URL('')` dentro de un *refine*). | E2E contra Supabase real (registro nuevo) | *Refine* sin excepciones + pruebas de regresión. |
| 4 | Redirecciones desde rutas de servidor cambiaban de host (`localhost` vs `127.0.0.1`) y perdían la cookie; la guía no aparecía en el paso 8. | E2E de demo guiada | Redirecciones relativas. |
| 5 | Nombres de archivo con rutas generaban extensiones extrañas. | Unitarias | Se usa sólo el último segmento. |
| 6 | Guardas de redirección incompletas (tabs/saltos de línea). | Revisión + unitarias | `safeNextPath` único. |
| 7 | Avisos de React por `setState` en efectos (lint). | ESLint | Patrones de estado derivado / `useSyncExternalStore`. |
| 8 | Pluralización «1 credenciales», habilidades declaradas duplicadas como verificadas, fechas partidas en tablas. | Revisión visual de capturas | Ajustes de UI e i18n. |

## 5. Sondeo de la API de Supabase (PostgREST real)

| Petición | Esperado | Obtenido |
|---|---|---|
| `anon` → `GET /rest/v1/profiles` | denegado | `42501 permission denied for table profiles` |
| `anon` → `rpc/sp_admin_list` | denegado | `42501 permission denied for function` |
| `anon` → `rpc/sp_public_credential` | datos públicos acotados | ✔ titular, proyecto, competencias |
| estudiante → `GET /rest/v1/vath_entries` | sólo propias | ✔ 12 filas, 1 estudiante (ella misma) |
| estudiante → `PATCH /rest/v1/profiles` (`role=admin`) | denegado | `42501 permission denied` |
| estudiante → `POST /rest/v1/credentials` | denegado | `42501 permission denied` |

## 6. Revisión visual

Se revisaron capturas de escritorio (1440 px) y móvil (Pixel 7) de: landing, demo, tableros de los 5 roles, explorar retos, detalle de reto, formulario de reto, workspace (todas las pestañas), validación, SkillPass, verificación pública con QR, perfil, talento, organización, notificaciones y las 11 secciones de Talent OS.

## 7. No probado / limitaciones de QA

- Proyecto Supabase **en la nube** (se probó con el stack oficial local; el comportamiento es el mismo, pero faltan SMTP real, dominios y límites del plan).
- Confirmación por correo en el stack local (lo desactiva por defecto); en producción se probaron registro, confirmación y recuperación (ver §1).
- `Dockerfile`: no se construyó en este entorno (el proxy TLS impide `npm ci` dentro del contenedor); los comandos que ejecuta (`npm ci`, `npm run build`, `next start`) sí se probaron fuera de Docker.
- Navegadores distintos de Chromium y lectores de pantalla reales (se validaron roles/etiquetas ARIA por selectores accesibles).
- Pruebas de carga.
