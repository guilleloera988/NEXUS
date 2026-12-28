# Deployment

Objetivo: **`https://skillpass.aindev.com.mx`** en Vercel + Supabase.

> Estado (8 oct 2026): **producción** en **https://skillpass.aindev.com.mx** (Vercel `skillpass-prod` + Supabase `aapwypujznnkxkjdbmsu`, `NEXUS_DEMO_MODE=off`, sin datos demo; ver §9). La **demo pública** sigue en **https://skillpass-demo.vercel.app** (Vercel `skillpass-demo` + Supabase `pezqzunbvtfvwwnfybxy`, datos ficticios; ver §8). Ningún secreto está en el repositorio. Desde el 5 dic la base de la demo tiene las mismas migraciones que producción: 26 (§8).

## 1. Topología recomendada

| Entorno | Hosting | Datos | `NEXUS_DEMO_MODE` |
|---|---|---|---|
| **Producción** `skillpass.aindev.com.mx` | Vercel (proyecto con *Root Directory* = `nexus-skillpass-mvp-final`) | Proyecto Supabase **productivo** (sin datos demo) | `off` |
| **Demo interactiva** (p. ej. `demo.skillpass.aindev.com.mx`) — opción A | Vercel (segundo proyecto, mismo repo) | Proyecto Supabase **exclusivo de demo**, sembrado con `npm run seed -- --supabase` | `supabase` |
| **Demo interactiva** — opción B (escenario aislado por visitante) | Servidor Node con disco persistente (VPS, Railway, Fly.io, Render) usando el `Dockerfile` | PGlite local por visitante | `local` |

La DEMO `local` **no** funciona en funciones serverless (no hay disco persistente compartido); por eso en Vercel se fuerza a `off` si se configura `local`.

## 2. Supabase (producción)

1. Crear el proyecto (región cercana, p. ej. `us-east-1` o `sa-east-1`), plan con backups diarios.
2. Aplicar migraciones desde tu máquina:
   ```bash
   cd nexus-skillpass-mvp-final
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push            # aplica supabase/migrations en orden
   ```
3. **Auth → Providers → Email**: habilitado; *Confirm email* activado; longitud mínima de contraseña 10; protección de contraseñas filtradas (si el plan lo permite).
4. **Auth → URL configuration**: *Site URL* = `https://skillpass.aindev.com.mx`; *Redirect URLs* = `https://skillpass.aindev.com.mx/auth/callback`.
5. **Auth → Emails**: usar las plantillas de `supabase/templates/` (confirmación y recuperación, con la marca SkillPass). Sus enlaces van a `/auth/callback?token_hash=…&type=…`, que valida el token en el servidor, así que funcionan aunque el correo se abra en otro dispositivo; el enlace por defecto de Supabase (`{{ .ConfirmationURL }}`, flujo PKCE) sólo inicia sesión en el navegador donde se hizo el registro. Configurar SMTP propio (p. ej. Resend, SES) para no depender del límite del SMTP de Supabase.
6. **Storage**: la migración crea el bucket privado `evidence` (10 MB, lista MIME) y sus políticas. Verificar en el panel que el bucket es *private*.
7. Crear el primer **admin AINDEV** (no existe por registro): registrar la cuenta normalmente y, desde el SQL editor del panel, ejecutar
   ```sql
   update public.profiles set role = 'admin', onboarding_completed = true where id = (select id from auth.users where email = '<correo>');
   ```
8. **No** cargar `seed.sql` en producción (sólo contiene datos ficticios de demo). Las competencias base sí son útiles: copiar el bloque `insert into public.competencies` de `seed.sql` si se desea el catálogo inicial.

## 3. Vercel

1. *Add New Project* → importar `guilleloera988/NEXUS` → **Root Directory**: `nexus-skillpass-mvp-final` → Framework: Next.js (detección automática; *Build Command* `npm run build`, *Install* `npm ci`). Node.js 22.
2. Variables de entorno (Production y Preview):

   | Variable | Valor |
   |---|---|
   | `NEXT_PUBLIC_APP_URL` | `https://skillpass.aindev.com.mx` (en Preview, la URL del preview o se deja vacía para usar el host) |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` o `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | llave pública del proyecto |
   | `NEXUS_DEMO_MODE` | `off` (producción) · `supabase` (proyecto de demo) |
   | `NEXUS_DEMO_PASSWORD` | sólo en el proyecto de demo |
   | `DEMO_URL` | sólo en producción (`NEXUS_DEMO_MODE=off`): origen https de la demo pública; `/demo` redirige ahí |
   | `SALES_CONTACT_URL` | Opcional. A dónde lleva «Hablar con una persona» en la portada de empresas y universidades: una dirección https, como un enlace de WhatsApp (`https://wa.me/52…`) o una agenda. Sin ella abre un correo a soporte con los datos por llenar. |
   | `MAX_UPLOAD_MB` | `4` |
   | `LEGAL_ENTITY_NAME`, `LEGAL_ENTITY_ADDRESS`, `LEGAL_CONTACT_EMAIL`, `LEGAL_JURISDICTION` | Razón social, domicilio, buzón de privacidad y jurisdicción. Con las cuatro se publican el Aviso de privacidad y los Términos (páginas, casilla en el registro, aceptación al entrar); sin alguna no existen. Sólo tras la revisión legal ([LEGAL](LEGAL.md)). |
   | `SCANNER_URL`, `SCANNER_TOKEN`, `SCAN_GATE_SECRET` | Escáner antivirus (`scanner/`, desplegado en Fly.io según `scanner/README.md`), el token que comparte con la app y la llave de la compuerta (sólo en Vercel); ≥ 32 caracteres, sólo Production. `/api/health` informa `antivirus`: `off` (sin escáner), `ok`, `unauthorized` (token distinto) o `unavailable`. Después, `SCAN_GATE_SECRET=… node scripts/scan-gate.mjs` imprime el SQL que guarda la compuerta y enciende `scan_required`. Sin `SCANNER_URL`/`SCANNER_TOKEN` los archivos se guardan sin revisar. |
   | `RESEND_API_KEY`, `EMAIL_GATE_SECRET` | Avisos por correo ([§3.1](#31-avisos-por-correo)): llave de API de Resend (*Sending access*) y llave de la compuerta (≥ 32 caracteres aleatorios), ambas *Sensitive* y sólo Production. Sin alguna de las dos no se envía nada. `/api/health` informa `email`: `on` u `off`. |
   | `EMAIL_FROM` | Opcional. Remitente de los avisos; por omisión `SkillPass <noreply@aindev.com.mx>`. Debe ser una dirección del dominio verificado en Resend. |
   | `CRON_SECRET` | Recomendada con los avisos por correo: valor aleatorio (≥ 16 caracteres). Vercel lo envía al llamar a las tareas programadas y `/api/cron/email` rechaza a cualquier otro. Sin ella la ruta queda abierta, limitada a 4 llamadas por minuto (sólo puede enviar lo que ya estaba pendiente). |
   | `CREDENTIAL_SIGNING_KEY` | Credenciales Open Badges 3.0 ([§3.2](#32-credenciales-open-badges-30)): llave Ed25519 que las firma, en formato Multikey (`z3u2…`), generada con `node scripts/credential-key.mjs`. *Sensitive*, sólo Production; la demo usa otra llave. Sin ella no se ofrece la descarga. `/api/health` informa `openBadges`: `on` u `off`. |
   | `CREDENTIAL_PREVIOUS_KEYS` | Opcional. Llaves **públicas** (`z6Mk…`) anteriores, separadas por comas, para que las credenciales firmadas antes de una rotación sigan verificando. |
   | `LINKEDIN_ORGANIZATION_ID` | Opcional. Número de la página de empresa de AINDEV en LinkedIn: «Agregar a LinkedIn» enlaza la credencial a esa página en vez de escribir el nombre. |
   | `RATE_LIMIT_SECRET` | ≥ 32 caracteres aleatorios (`openssl rand -hex 32`), sólo Production. Después de aplicar `20261104000001`, guardar su compuerta en la base con el SQL que imprime `RATE_LIMIT_SECRET=… node scripts/rate-limit-gate.mjs` (y repetirlo si el secreto cambia). Sin ella el límite de intentos es por instancia. |
   | `TURNSTILE_SITE_KEY` | CAPTCHA ([§3.4](#34-captcha-cloudflare-turnstile)): *Site Key* de un widget de Cloudflare Turnstile, sólo Production. Es pública (va en la página). Con ella, iniciar sesión, registrarse, reenviar la confirmación, recuperar la contraseña y confirmar la contraseña antes de eliminar la cuenta piden la verificación y mandan su token a Supabase Auth. La *Secret Key* nunca va en Vercel: sólo en Supabase. `/api/health` informa `captcha`: `on` u `off`. |

   **Nunca** configurar `SUPABASE_SERVICE_ROLE_KEY` ni `SUPABASE_DB_URL` en Vercel.
3. Las variables `NEXT_PUBLIC_*` se fijan en build: tras cambiarlas, volver a desplegar.
4. Desplegar y comprobar `https://<deployment>.vercel.app/api/health` → `{"status":"ok","supabase":true,...}`.

### 3.1 Avisos por correo

La app envía por correo los avisos que una persona no debe perderse y las invitaciones a quien aún no tiene
cuenta (migración `20261114000001`, `src/lib/server/email.ts`). En producción está **encendido desde el 12 dic**. En una
instalación nueva está apagado mientras falte cualquiera de estos pasos, y la plataforma funciona igual sin ellos:

1. **Resend:** el dominio del remitente verificado (el mismo que ya usa Supabase Auth para sus correos) y una
   llave de API con permiso *Sending access*. Plan: los avisos comparten la cuota con los correos de
   confirmación ([STATUS](STATUS.md), OI-14).
2. **Base de datos:** aplicar `20261114000001_email_outbox.sql`. Sola no hace nada: sin compuerta no se pone
   nada en cola. En producción está aplicada desde el 14 nov ([§9](#9-despliegue-actual--producción)).
3. **Vercel (Production):** `RESEND_API_KEY`, `EMAIL_GATE_SECRET` (`openssl rand -hex 32`) y, recomendada,
   `CRON_SECRET`; volver a desplegar. `/api/health` debe decir `"email":"on"`.
4. **Compuerta:** `EMAIL_GATE_SECRET=… node scripts/email-gate.mjs` imprime el SQL que guarda en la base el
   SHA-256 de la compuerta (nunca el secreto). Desde ese momento los avisos e invitaciones nuevos se ponen en
   cola y salen por correo. Repetirlo si el secreto cambia. Para apagar:
   `delete from public.platform_settings where key = 'email_gate';`

Cómo funciona: cada acción que termina bien envía, ya con la respuesta entregada, lo que haya pendiente (hasta
5 destinatarios por vez). Una persona recibe como máximo un correo cada 15 minutos (`EMAIL_COOLDOWN_SECONDS`,
por omisión 900): lo que se acumule mientras tanto llega junto en el siguiente. No se envía lo que la persona
ya leyó en la plataforma, ni a cuentas DEMO, ni a direcciones sin confirmar, ni a quien apagó los avisos. Un
envío rechazado se reintenta a los 2, 4, 8 y 16 minutos y se abandona al quinto intento; los avisos con más de
3 días ya no se envían. Para lo que haya quedado sin enviar, `vercel.json` llama además a `/api/cron/email` cada
15 minutos (`schedules` de Vercel: en el plan Hobby es lo más seguido que se permite y cada llamada cae en algún
momento de su ventana de 15 minutos), así que lo acumulado durante la espera de una persona sale, a más tardar,
unos 30 minutos después. Hasta el 23 dic era una tarea diaria (`crons`, lo único que el plan Hobby permite con
ellas) y en el ensayo general los últimos avisos de la noche llegaron hasta la mañana siguiente.

Los avisos de retos (`challenge_match`) pueden esperar: van después de todo lo demás, como máximo uno al día por
persona y 30 al día entre todos, para no quitarle correos del plan gratuito (100 al día) a las confirmaciones de
cuenta. Lo que no cabe sale al día siguiente, hasta tres días. Un aviso no sale si la convocatoria ya cerró, la
persona ya se postuló o los apagó. Con un plan mayor se sube el tope sin desplegar:
`insert into public.platform_settings (key, value) values ('challenge_match_emails', '1000') on conflict (key) do update set value = excluded.value, updated_at = now();`

Revisión rápida en la base (SQL Editor): `select status, error, count(*) from public.email_outbox group by 1, 2;`

### 3.2 Credenciales Open Badges 3.0

Cada credencial activa con verificación pública se descarga desde «Mi SkillPass» firmada en el estándar
Open Badges 3.0 de 1EdTech (W3C Verifiable Credentials 2.0, prueba `eddsa-rdfc-2022`; `src/lib/credentials/`).
Cualquiera puede comprobarla sin preguntarle a SkillPass:

- la firma, con la llave pública del emisor, publicada como `did:web:<dominio>` en `/.well-known/did.json`;
- la revocación, con una lista de estado (W3C Bitstring Status List) en `/credentials/status/<código>`, que
  responde mientras la verificación pública de la credencial esté activa;
- cada competencia verificada enlaza su descripción en el marco público `/competencies`.

Para encenderlo:

1. Generar la llave en una computadora con Node: `node scripts/credential-key.mjs`. Imprime
   `CREDENTIAL_SIGNING_KEY=z3u2…` (secreta: sólo va a Vercel) y la llave pública `z6Mk…`.
2. Vercel, Production, *Sensitive*: `CREDENTIAL_SIGNING_KEY`, y volver a desplegar. La demo lleva **otra**
   llave en su propio proyecto, para que una credencial DEMO nunca pase por real.
3. Comprobar `/api/health` → `"openBadges":"on"` y que `/.well-known/did.json` muestre la llave pública.
4. Aplicar `20261118000001_public_competency_framework.sql`. Sin ella, `/competencies` muestra el catálogo de la
   semilla.
5. Descargar una credencial y validarla en el validador público de 1EdTech (https://vc.1ed.tech) y en
   VerifierPlus (https://verifierplus.org).

Estado (18 nov): pasos 1 a 4 hechos en producción y en la demo. Una credencial descargada de la demo pública como
la estudiante DEMO se verificó con la implementación independiente de las pruebas (firma y estado: válida, no
revocada). Falta el paso 5, desde un navegador fuera de este entorno.

Rotar la llave: generar una nueva, pasar la pública anterior a `CREDENTIAL_PREVIOUS_KEYS`
(`CREDENTIAL_SIGNING_KEY=<anterior> node scripts/credential-key.mjs --public`) y poner la nueva en
`CREDENTIAL_SIGNING_KEY`. Si una llave se filtra, quitarla de ambas: lo firmado con ella deja de verificar y los
estudiantes descargan sus credenciales de nuevo.

Certificación 1EdTech (nivel *Issuer Only*): requiere ser miembro de 1EdTech; se emite una credencial al
destinatario `conformance@imsglobal.org` (una cuenta de prueba con ese correo, creada por el administrador) y se
graba un video de cómo el estudiante la descarga.

### 3.3 Enlace de registro por universidad

Cada universidad verificada tiene, en «Mi organización», un enlace para sus estudiantes (`/join/<código>`) con su
código QR (migración `20261203000001`):

- Quien lo abre ve qué universidad es y cómo funciona la vinculación, y se registra como estudiante (el tipo de
  cuenta ya viene fijado) o inicia sesión. Al confirmar su correo vuelve al enlace, se une con un botón y sigue al
  onboarding con su universidad ya elegida.
- La vinculación queda confirmada al instante si el enlace tiene **aprobación automática** o si el estudiante usa
  un correo de los dominios institucionales; si no, queda como solicitud que el personal aprueba en su panel. Un
  rechazo o retiro anterior se respeta: el enlace no lo revierte.
- Sólo las personas responsables (dueño o gestor) o AINDEV crean el enlace, eligen su vigencia (7, 30 o 90 días
  a partir de hoy), activan la aprobación automática, lo cambian (el anterior deja de funcionar al instante) o lo
  desactivan; el resto del personal sólo lo ve para compartirlo. La tarjeta dice cuántos estudiantes se han unido
  con un enlace de la universidad.
- La aprobación automática conviene sólo cuando el enlace se comparte con los estudiantes (correo del grupo, aula
  virtual, clase), no en público: quien tenga el enlace queda vinculado. Si se filtra, basta con cambiarlo; el
  personal puede retirar a quien no corresponda.
- En producción está activo desde el 3 dic (§9) y en la demo pública desde el 5 dic (§8): ahí la Dra. Elena
  Vázquez ve la tarjeta de Demo University en «Mi organización».

### 3.4 CAPTCHA (Cloudflare Turnstile)

En producción está **encendido desde el 23 dic** (widget «SkillPass» de Turnstile). Cada intento de iniciar sesión,
registrarse, reenviar la confirmación, recuperar la contraseña o confirmar la contraseña antes de eliminar la
cuenta lleva un token de Turnstile de un solo uso, que Supabase Auth verifica con Cloudflare. Quien prueba
contraseñas llamando a Supabase directamente, sin pasar por los límites de la app, tiene que resolver la
verificación en cada intento. Detalle en [SECURITY §2.2](SECURITY.md#22-aplicación).

Para encenderlo, en este orden (con el CAPTCHA activo en Supabase y la app sin *Site Key*, nadie puede iniciar
sesión):

1. **Cloudflare** (cuenta gratuita; no hace falta tocar el DNS): *Turnstile → Add widget*, modo *Managed*, con los
   dominios `skillpass.aindev.com.mx` y `skillpass-prod.vercel.app`. Cloudflare da una *Site Key* (pública) y una
   *Secret Key* (secreta).
2. **Vercel** (producción): `TURNSTILE_SITE_KEY` con la *Site Key*, sólo Production, y volver a desplegar.
   Comprobar `/api/health` → `"captcha": "on"`, abrir `/login` (aparece «Verificación de seguridad» y el botón se
   habilita cuando termina) e iniciar sesión con una cuenta real. Supabase todavía no exige el token: si algo falla,
   basta con quitar la variable y volver a desplegar.
3. **Supabase** (producción): *Authentication → Attack Protection* (en versiones anteriores del panel, *Bot and
   Abuse Protection*) → *Enable CAPTCHA protection*, proveedor *Cloudflare Turnstile*, y pegar ahí la *Secret
   Key*. Es el único lugar donde va: ni en Vercel, ni en el repositorio, ni en el chat.
4. **Comprobar** en seguida: iniciar sesión con una cuenta real (debe entrar) y pedir un enlace de recuperación;
   una llamada directa a `/auth/v1/token?grant_type=password` sin token debe responder `captcha_failed`. Si el
   inicio de sesión falla, desactivar el CAPTCHA en Supabase y revisar antes de volver a intentarlo.
5. Con el CAPTCHA activo, el límite propio de Supabase para iniciar sesión (`rate_limit_token_refresh`) se deja en
   900 por 5 min (en producción, desde el 23 dic), sin subirlo y bajarlo en cada sesión grupal (§9).

Para apagarlo, al revés: primero desactivarlo en Supabase (y regresar ese límite a 150) y después quitar
`TURNSTILE_SITE_KEY` y volver a desplegar.

- La demo pública no lleva CAPTCHA: su proyecto de Supabase no lo exige y la entrada como persona demo inicia
  sesión desde el servidor, sin token. No activarlo en el Supabase de la demo.
- Quien bloquee `challenges.cloudflare.com` (algunos bloqueadores de contenido lo hacen) ve «No se pudo cargar la
  verificación de seguridad…» y el botón queda deshabilitado hasta que lo permita.
- Un *preview* de Vercel que use la base de producción no podrá iniciar sesión con el CAPTCHA activo, salvo que
  también tenga la *Site Key* y su dominio esté en el widget.

## 4. Dominio, DNS y SSL (requiere autorización)

1. En Vercel → *Settings → Domains* → agregar `skillpass.aindev.com.mx`.
2. En el DNS de `aindev.com.mx` crear **un** registro (no modificar otros):
   ```
   skillpass   CNAME   cname.vercel-dns.com.
   ```
   (Si el proveedor no permite CNAME en ese nombre, usar el registro A que indique Vercel.)
3. Vercel emite y renueva el certificado TLS (Let's Encrypt) automáticamente; HSTS ya se envía desde la app.
4. Actualizar *Site URL* y *Redirect URLs* de Supabase si cambia el dominio.

## 5. Demo interactiva

### Opción A — Supabase de demo (Vercel)

```bash
# en tu máquina, con un proyecto Supabase NUEVO y vacío dedicado a la demo
export NEXT_PUBLIC_SUPABASE_URL=https://<demo-ref>.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=<service-role del proyecto demo>      # sólo en tu terminal
export SUPABASE_DB_URL=postgresql://postgres:<password>@db.<demo-ref>.supabase.co:5432/postgres
export NEXUS_DEMO_PASSWORD=<valor largo y aleatorio>
npm run seed -- --supabase --confirm-demo-project --apply-migrations
```

Luego, en el proyecto de Vercel de la demo: `NEXUS_DEMO_MODE=supabase` y el mismo `NEXUS_DEMO_PASSWORD`. Todos los visitantes comparten el estado: instala también el reinicio automático ([§8](#8-despliegue-actual--demo-pública)), `node scripts/demo-restart.mjs | psql "$SUPABASE_DB_URL"`.

### Opción B — escenario aislado por visitante (Docker)

```bash
docker build -t skillpass .
docker run -p 3000:3000 -v skillpass-demo:/app/.demo-data \
  -e NEXT_PUBLIC_APP_URL=https://demo.skillpass.aindev.com.mx \
  -e NEXUS_DEMO_MODE=local -e NEXUS_DEMO_SECRET=<32+ caracteres aleatorios> \
  -e NEXUS_DEMO_MAX_SESSIONS=40 skillpass
```

Cada escenario ocupa ~42 MB de disco; `NEXUS_DEMO_MAX_SESSIONS × 42 MB` debe caber en el volumen. `NEXT_PUBLIC_APP_URL` se pasa también como *build arg* para que los QR usen el dominio correcto.

## 6. Checklist de verificación post-deploy

- [ ] `/api/health` responde `ok` y `supabase: true`.
- [ ] Registro de estudiante → pantalla «Revisa tu correo» (`/signup/check-email`) → enlace del correo, abierto en otro dispositivo → `/auth/callback` → onboarding → tablero.
- [ ] Registro de empresa: el onboarding exige sitio web `https://`; la organización queda «Pendiente de verificación» y el admin la verifica en `/admin/organizations`.
- [ ] La empresa guarda un borrador incompleto (el panel «Ciclo de vida» lista «Para publicar, completa:» y no deja publicarlo), lo completa y lo publica; un estudiante aplica; la empresa acepta.
- [ ] Subida de evidencia (PDF, con su tarea y su entregable; sin tarea no se guarda) visible para el supervisor y **no** para una cuenta ajena (`/api/evidence/<id>/file` → 404).
- [ ] Validación con emisión de credencial; `/verify/<código>` abre en una ventana privada; el QR apunta a `https://skillpass.aindev.com.mx/verify/<código>`.
- [ ] Cabeceras: `curl -sI https://skillpass.aindev.com.mx | grep -i -E "content-security|strict-transport|x-content-type"`.
- [ ] Los primeros días de cada rol, con cuentas reales, los prueba CI contra un sustituto local de Supabase que corre las migraciones de verdad (`e2e/first-days.spec.ts`). Aquí basta con repetir el registro y el inicio de sesión a mano, por el CAPTCHA.
- [ ] Revisar *Advisors* de seguridad y rendimiento en el panel de Supabase.

Antes de abrir el piloto, el recorrido completo con cuentas y correos reales, rol por rol, y su limpieza: [ENSAYO-GENERAL](ENSAYO-GENERAL.md).

## 7. Operación

- **Backups**: diarios en Supabase (PITR en planes superiores). Exportar el bucket `evidence` periódicamente si se requiere retención propia.
- **Monitoreo**: monitor externo de caídas cada 3 minutos (Better Stack) con una revisión de respaldo en GitHub Actions, y registro de errores en Administración ([§10](#10-monitoreo-caídas-y-errores)); además, Vercel Logs y los logs de Postgres y Auth en Supabase. Los errores de servidor también se escriben en los logs con el prefijo `[skillpass]`, sin datos personales.
- **Rotación de secretos**: rotar la llave pública/`service_role` desde Supabase si se expone; `NEXUS_DEMO_SECRET` invalida las cookies DEMO al cambiar.
- **Migraciones nuevas**: agregar archivos `supabase/migrations/<timestamp>_<nombre>.sql`; probar con `npm test` y `npm run test:pg`; aplicar con `supabase db push`.

## 8. Despliegue actual — demo pública

| | |
|---|---|
| URL | **https://skillpass-demo.vercel.app**. Del 7 al 8 oct también respondió en `skillpass.aindev.com.mx`; ese dominio pasó a producción (§9) y `NEXT_PUBLIC_APP_URL` volvió a `https://skillpass-demo.vercel.app` (QR y enlaces de la demo usan este host). |
| Vercel | Proyecto `skillpass-demo` (equipo `aindev-tech`), *Root Directory* `nexus-skillpass-mvp-final`, Node.js 22.x, *Install* `npm ci`. Rama de producción: `claude/aindev-nexus-skillpass-mvp-khihxn` (`main` aún no contiene la app). *Deployment Protection*: Standard (la URL de producción `.vercel.app` es pública; los *previews* piden sesión de Vercel). |
| Variables | `NEXT_PUBLIC_APP_URL=https://skillpass-demo.vercel.app` (sólo Production; en Preview se usa el host), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXUS_DEMO_MODE=supabase`, `NEXUS_DEMO_PASSWORD` (tipo *sensitive*), `MAX_UPLOAD_MB=4`, `CREDENTIAL_SIGNING_KEY` (*Sensitive*, desde el 18 nov; llave **propia de la demo**, emisor `did:web:demo.skillpass.aindev.com.mx`, llave pública `z6MkhhaeipVaqQbf8wqaZWQTUZKHhnW9CuHz4QK7gA9f4Krt`), `RATE_LIMIT_SECRET` (*Sensitive*, sólo Production, desde el 5 dic; **propio de la demo**, distinto del de producción; su compuerta está en `platform_settings` de la base de la demo). Sin `service_role` ni URL de base de datos. |
| Dominio | **https://demo.skillpass.aindev.com.mx** (desde el 4 nov; `CNAME demo.skillpass → cname.vercel-dns.com.` en el DNS de HostGator, agregado por AINDEV; certificado TLS de Vercel con renovación automática). `NEXT_PUBLIC_APP_URL` de la demo apunta ahí (enlaces y QR) y `skillpass.aindev.com.mx/demo` redirige ahí. `https://skillpass-demo.vercel.app` sigue funcionando. |
| Supabase | Proyecto `pezqzunbvtfvwwnfybxy` (us-east-1, PostgreSQL 17), **exclusivo de la demo**. Plan Free: se pausa tras 7 días sin actividad (estaba pausado el 24 oct y se reactivó el 2 nov). Para evitarlo, `vercel.json` programa un cron diario de Vercel (14:00 UTC) que abre `/verify/SKP-2026-4A7C-91D2`, una página que consulta la base; en producción la misma petición responde «Credencial no encontrada» y también mantiene activa su base. |
| Auth | *Site URL* `https://skillpass-demo.vercel.app`; *Redirect URLs* `https://skillpass-demo.vercel.app/auth/callback` y `https://skillpass-demo-*-aindev-tech.vercel.app/**` (previews). Debe conservar *Site URL* `https://skillpass-demo.vercel.app` (el dominio propio ahora es de producción). Confirmación de correo activada; contraseña mínima 10. Protección de contraseñas filtradas: requiere plan Pro (no activada). SMTP: el integrado de Supabase (límite bajo de correos/hora). Límite para iniciar sesión (*Rate limit for token refreshes*, que incluye contraseña): 900 por 5 min por IP desde el 5 dic (antes 150, el valor por omisión), porque todas las entradas a la demo llegan desde la IP del servidor ([SECURITY §2.2](SECURITY.md#22-aplicación)). |

Cómo se cargó (equivalente a `npm run seed -- --supabase --confirm-demo-project --apply-migrations`, pero por la Management API, sin conexión directa a Postgres ni `service_role` en la máquina del operador):

1. Las 5 migraciones se aplicaron en una sola transacción con `POST /v1/projects/<ref>/database/query` y se registraron en `supabase_migrations.schema_migrations`, así que `supabase db push` las reconoce como aplicadas.
2. Las 16 cuentas de `supabase/seed/demo-auth-users.sql` se crearon por SQL en `auth.users` + `auth.identities` (correo confirmado, mismos UUID y metadatos, contraseña = `NEXUS_DEMO_PASSWORD` con bcrypt); el *trigger* `sp_on_auth_user_created` creó los perfiles.
3. `supabase/seed.sql` por la misma API. Conteos idénticos a la plantilla local: 16 usuarios, 5 organizaciones, 8 retos, 11 evidencias, 18 VATH, 5 credenciales, 0 perfiles no-demo.
4. Los 3 archivos de `supabase/seed/files` se subieron a `evidence` con la sesión de su estudiante (llave pública + contraseña demo). El de un reto ya completado (`…/40000000-…-0002/b71d09-dashboard-inventario.png`) lo rechaza `evidence_insert_own`; se subió con una política temporal limitada a esa ruta y a ese usuario, eliminada en el mismo paso.

Migraciones posteriores aplicadas en la demo (7–8 oct 2026, misma vía y registradas en `supabase_migrations`): `20261007000001_rls_initplan.sql`, `20261007000002_fk_indexes.sql` y las correcciones de seguridad `20261007000003`…`20261007000007` (SECURITY §6). Comprobado tras aplicarlas: el listado anónimo del bucket devuelve `[]`, la descarga de la evidencia publicada en `SKP-2026-4A7C-91D2` sigue funcionando (redirección a URL firmada → 200) y la evidencia no pública devuelve 404. En un servidor con la DEMO local (opción B), correr `npm run demo:reset` tras desplegar migraciones nuevas: los escenarios existentes conservan las funciones anteriores hasta que expiran.

Puesta al día (5 dic 2026). Del 8 oct al 5 dic la demo no recibió migraciones: el token de Supabase del entorno de despliegue sólo cubría `skillpass-prod` (la demo siempre estuvo en la misma organización). Con un token que cubre los dos proyectos, la demo recibió en **una sola transacción** las 12 que le faltaban, de `20261008000001` a `20261203000003`, por la misma API:

- Antes: la huella del esquema de la demo (funciones, tablas, columnas, restricciones, índices, políticas, *triggers* y vistas) era idéntica a la de una copia con las 12 migraciones del 8 oct y el seed del 7 oct, y los 12 textos registrados eran los del repositorio (sin el salto de línea final).
- El script exigía esas 12 versiones y esa huella; aplicaba las 12 migraciones tal cual, cada una con su fila en `supabase_migrations.schema_migrations`, y ponía el sitio web `.example` de las tres empresas demo (el seed lo tiene desde el 15 oct; las empresas lo necesitan desde `20261015000001`). Al final exigía una huella **idéntica a la de producción**, los mismos conteos de datos, `mfa_required` y `scan_required` en `false`, los 8 estudiantes demo vinculados por `seed` y una autoprueba revertida (enlace de registro, baja de una cuenta sin historial, cuenta demo que no se puede eliminar). Se probó antes en un PostgreSQL 16 desechable: una segunda ejecución y una base alterada abortan sin escribir.
- Resultado: 24 migraciones, esquema idéntico al de producción, conteos sin cambios, sin restos de la autoprueba y Security Advisor igual al de producción (sin errores). En la demo en vivo, la universidad ve su tarjeta de enlace de registro, «Mi perfil» ofrece «Tus datos y tu cuenta» y las empresas ya tienen sitio web. `security`, `guided-demo` y `mobile` con `E2E_SUPABASE=1`: 13 correctas, 2 omitidas y 1 que no pudo abrir `demo.skillpass.aindev.com.mx` porque la red del entorno de pruebas bloquea ese dominio; el mismo recorrido por `skillpass-demo.vercel.app` descarga la evidencia publicada (200).
- Desde ahora, cada migración nueva se aplica también en la demo, con las mismas comprobaciones.
- 5 dic, `20261205000001` (constancia de horas y tablero del piloto, C10): el mismo script que en producción (§9), aplicado justo después. Aquí la autoprueba hizo el recorrido completo como María Torres y la Dra. Elena Vázquez (vista previa, emitir la constancia, verificarla vigente, tablero con la constancia contada, meta de 40 horas) y lo revirtió. Resultado: 25 migraciones, 33 tablas con RLS, ninguna constancia ni meta guardada, Security Advisor sin errores. En la demo en vivo (sin escribir nada): el tablero de la universidad, su CSV (6 estudiantes) y la vista previa de María (34 h) cargan sin errores ni violaciones de CSP.
- 5 dic, `20261205000002` (registro de errores y verificación de salud, B6): el mismo script que en producción (§9), aplicado justo después. La autoprueba registró y agrupó un error, avisó al admin demo, lo mostró y lo resolvió como admin, y lo revirtió todo. Resultado: 26 migraciones, 35 tablas con RLS, registro vacío, Security Advisor sin errores. En vivo: `/api/health` responde `"database": "ok"`, y un error de prueba enviado a `/api/client-errors` quedó guardado por la compuerta del servidor y avisó al admin demo; se borró enseguida.
- 12 dic, `20261212000001` (riesgos residuales R-2, R-4 y R-6): el mismo script que en producción (§9), aplicado justo después, con la misma autoprueba revertida. Resultado: 27 migraciones, sin restos de la autoprueba, Security Advisor sin errores (los mismos cuatro avisos esperados que en producción). En vivo (22 dic, versión `d783393`): Laura ve «Cambiar rol» para Carlos (rol actual Supervisor, dos opciones) y no para sí misma; María ve la evidencia de Diego como «Enviada» y sin comentario del revisor, y la suya aprobada con su comentario; sin errores ni violaciones de CSP. Nada se guardó: la demo es compartida.
- 23 dic, `20261223000001` (hallazgos del ensayo general): el mismo script que en producción (§9), aplicado justo después, con la misma autoprueba revertida. Resultado: 28 migraciones, los mismos conteos de datos, funciones idénticas a las de producción, Security Advisor sin errores ni avisos nuevos.
- 23 dic, `20261223000002` (periodo de la credencial, H39): el mismo script que en producción (§9), aplicado justo antes. Resultado: 29 migraciones, los mismos conteos y credenciales, la función idéntica a la de producción, Security Advisor sin errores ni avisos nuevos.
- 25 dic, `20261225000001` (página pública de un reto): el mismo script que en producción (§9), aplicado justo antes. Resultado: 30 migraciones; los mismos datos, tablas, políticas y funciones, más la nueva. Leída como visitante: los dos retos públicos abiertos responden lo que un estudiante lee antes de postularse; los que ya empezaron o terminaron, sólo que la convocatoria cerró; el borrador y el confidencial, nada.
- 25 dic, `20261225000002` y `20261225000003` (cierre con resultado): los mismos scripts que en producción (§9), aplicados justo antes. La primera fue en la misma transacción que la función de reinicio nueva: `challenge_outcomes` depende de `challenges`, y el reinicio anterior habría fallado al vaciarla. Resultado: 32 migraciones; los mismos datos, tablas, políticas, permisos y funciones, más lo nuevo; el reinicio, idéntico al que imprime `scripts/demo-restart.mjs`. Entre la base nueva y el despliegue se recorrieron las cinco personas en vivo con la versión anterior de la app: sin errores.
- 25 dic, `20261225000004` (entrevistas): el mismo script que en producción (§9), aplicado justo antes y junto con la función de reinicio nueva, que vacía también `interview_requests`. Resultado: 33 migraciones; los mismos datos, tablas, políticas, permisos y funciones, más lo nuevo. En una transacción que se deshizo, como cada persona: lo que ve un visitante, que un supervisor no puede pedirla, la solicitud de Laura, que el correo de María no llega hasta que acepta, el resultado y lo que lee AINDEV. Después se recorrieron las cinco personas en vivo con la versión anterior: sin errores.
- 28 dic, `20261228000001` (avisos de retos): el mismo procedimiento, con la función de reinicio nueva, que vacía también `challenge_matches`. Resultado: 34 migraciones; los mismos datos, tablas, políticas, permisos y funciones, más lo nuevo. En una transacción que se deshizo: Laura abre una convocatoria y lee que se avisó a 3, María recibe el aviso y se postula, Laura lee que ya se postuló una persona, AINDEV ve los totales, y ni María, ni otra empresa, ni Laura con el cálculo directo pueden saber más. Las cinco personas en vivo con la versión anterior: sin errores.

Límite de intentos compartido (5 dic 2026, [STATUS OI-04](STATUS.md#problemas-abiertos)): la demo tiene su propio `RATE_LIMIT_SECRET` (*Sensitive*, sólo Production, distinto del de producción), generado y enviado a la API de Vercel sin mostrarse en ningún momento. Su compuerta, el SHA-256 que imprime `scripts/rate-limit-gate.mjs`, se guardó en `platform_settings` de la demo en una transacción que exigía antes la migración `20261104000001`, una `sp_rate_limit` idéntica a la de producción y que no hubiera compuerta, y después que los otros ajustes siguieran iguales. Luego se volvió a desplegar la demo para que tomara la variable. Comprobado en vivo: entrar como María en `skillpass-demo.vercel.app` creó el primer contador en `rate_limit_hits` (de 0 a 1 fila, sólo su digest), algo que `sp_rate_limit` no permite si el secreto y la compuerta no coinciden; la entrada siguió funcionando sin errores.

Limpieza de datos de prueba (8 oct 2026): se borraron las 31 filas que dejó la corrida de E2E del 7 oct (reto «E2E MUYC0NAT», su aplicación, evidencia, VATH, validación, la credencial `SKP-2026-FC08-7CCE`, un incidente, 7 notificaciones y 11 entradas de bitácora) en una sola transacción con conteos verificados, desactivando momentáneamente los *triggers* de inmutabilidad, y el PDF de prueba se borró de Storage con la sesión de su dueña. Todas las tablas volvieron a los conteos del seed. Las corridas E2E posteriores contra la demo sólo usaron especificaciones de lectura (seguridad, demo guiada, móvil).

Reinicio (desde el rediseño de diciembre de 2026): la demo pública es un solo escenario que comparten todos. Sin reiniciarla, sus fechas envejecen (en diciembre seguía en octubre) y, cuando alguien termina la guía, la siguiente persona ya no puede recorrerla: María ya tiene su credencial. La función `sp_demo_restart` ([`supabase/demo/restart.sql`](../supabase/demo/restart.sql)) la deja como recién cargada, con fechas de hoy. La app la llama cuando alguien entra por `/demo`, y sólo actúa si la guía ya se terminó, o si el escenario es de otro día y nadie lo usó en los últimos 15 minutos.

- **No es una migración** y nunca se instala en producción. Se niega si encuentra un solo perfil que no sea ficticio, no la puede llamar un visitante sin sesión, y nadie puede forzarla desde la app.
- Instalarla, o actualizarla tras cambiar el seed: `node scripts/demo-restart.mjs` imprime el SQL (la función con `supabase/seed.sql` adentro); se corre en el proyecto de la demo y después `select public.sp_demo_restart('{"force":true}')`.
- `tests/demo-restart.test.ts` comprueba que, tras recorrer la guía y cambiar perfiles, roles y catálogo, la base queda igual que una nueva, y que cada tabla se vacía o se conserva a propósito. Una demo sin la función sigue funcionando como antes.
- **Instalada el 24 dic 2026**, por la Management API y en una transacción con comprobaciones: 16 perfiles, todos ficticios; 29 migraciones; los conteos del seed; y, sin cambios, los ajustes de la plataforma, el registro de errores, las cuentas y los archivos. Antes se ensayó ahí mismo, revertido, con un recorrido completo de la guía. Se guardó una copia de los datos que había.
- La primera versión funcionaba directo en la base y fallaba desde el sitio con un 400: Supabase carga `safeupdate` en todo lo que llega por la API, y rechaza un `update` o `delete` sin `where`. Se vio al entrar a la demo en vivo. Ya está corregida, una prueba revisa cada sentencia, y si vuelve a fallar queda en Administración → Errores. Comprobado en vivo: con el reinicio marcado como del día anterior, entrar como María dejó la demo como nueva.

Re-sembrar: el seed es idempotente, pero no borra lo que crean los visitantes o los E2E; de eso se encarga el reinicio. Para rotar la contraseña demo, actualizar `encrypted_password` de las cuentas `@demo.skillpass.invalid` (o correr el script con `SUPABASE_SERVICE_ROLE_KEY`) y la variable `NEXUS_DEMO_PASSWORD` en Vercel, y volver a desplegar.

Verificación (7 oct 2026) contra `https://skillpass-demo.vercel.app`, con `E2E_BASE_URL=https://skillpass-demo.vercel.app`:

- `/api/health` → `{"status":"ok","supabase":true,"demoMode":"supabase"}`; cabeceras CSP, HSTS, `nosniff` y `X-Frame-Options: DENY` presentes.
- `e2e/critical-flow.spec.ts` (**FLOW 01–10**): ✔ 1/1, los 10 pasos, sin errores de consola ni HTTP ≥ 400.
- `security`, `guided-demo`, `incidents`, `mobile` (con `E2E_SUPABASE=1`): ✔ 13/13 (+1 omitida: enlaces `?demo=` sólo existen en la DEMO local).
- `auth-supabase.spec.ts` no se ejecutó: exige la confirmación de correo desactivada y enviaría correos reales.

## 9. Despliegue actual — producción

Avisos de retos ([STATUS](STATUS.md#hay-un-reto-que-va-contigo-28-dic-2026)): publicados el 28 dic 2026, con el visto bueno del responsable de producto. Antes del despliegue se aplicó `20261228000001_challenge_matches.sql` en las dos bases; la app anterior funciona igual con ella. La comprobación en vivo está en la descripción del pull request.

Entrevistas ([STATUS](STATUS.md#quiero-entrevistar-a--25-dic-2026)): publicadas el 25 dic 2026, con el visto bueno del responsable de producto. Antes del despliegue se aplicó `20261225000004_interview_requests.sql` en las dos bases; la app anterior funciona igual con ella. La comprobación en vivo está en la descripción del pull request.

Si Vercel no despliega después de un *push* (pasó el 25 dic con `4cf12bd`: GitHub no logró avisarle), se crea el despliegue por su API con la misma rama y el mismo *commit*, en los dos proyectos: `POST /v13/deployments` con `target: production` y `gitSource` (`github`, el repositorio, `ref` y `sha`).

Cierre con resultado ([STATUS](STATUS.md#cierre-con-resultado-25-dic-2026)): publicado el 25 dic 2026, con el visto bueno del responsable de producto. Antes del despliegue se aplicaron `20261225000002_challenge_outcome.sql` y `20261225000003_outcome_personal_data.sql` en las dos bases; la app anterior funciona igual con ellas, así que el orden no deja a nadie sin servicio. La comprobación en vivo está en la descripción del pull request.

Revisión a fondo de diciembre ([STATUS](STATUS.md#revisión-a-fondo-de-diciembre-de-2026-los-primeros-días-y-los-enlaces)): publicada el 25 dic 2026 (`786c8a4`; `36b4a15`, las imágenes de los enlaces; `5c0f074`, el oro metálico), con el visto bueno del responsable de producto. Antes del despliegue se aplicó `20261225000001_public_challenge.sql` en las dos bases, y las plantillas de confirmación y de contraseña de `supabase/templates/` se guardaron en Auth de producción (con los mismos enlaces y vigencia que las anteriores). Comprobado en vivo, sin escribir nada: `/api/health` en orden en los dos sitios; en producción, ocho páginas públicas en teléfono y en computadora, sin errores ni desplazamiento horizontal; en la demo, las cinco personas y 17 pantallas, la página de cada reto (abierto, cerrado, borrador y confidencial) y las imágenes de una credencial y de dos retos. Sin comprobar: iniciar sesión en producción (el CAPTCHA lo impide desde el entorno de trabajo) y cómo dibujan las imágenes WhatsApp y LinkedIn.

Rediseño de diciembre ([STATUS](STATUS.md#rediseño-de-diciembre-de-2026)): publicado el 24 dic 2026 (`1d3ab08`), con el visto bueno del responsable de producto y sin migraciones. Comprobado en vivo, sin escribir nada: `/api/health` en orden (`captcha`, `email` y `openBadges` encendidos), y once páginas públicas en teléfono y escritorio sin errores ni desplazamiento horizontal. En la demo, las cinco personas y 17 pantallas, igual.

| | |
|---|---|
| URL | **https://skillpass.aindev.com.mx** (CNAME `skillpass → cname.vercel-dns.com` en el DNS de HostGator; certificado TLS de Vercel con renovación automática) y `https://skillpass-prod.vercel.app` |
| Vercel | Proyecto `skillpass-prod` (equipo `aindev-tech`), *Root Directory* `nexus-skillpass-mvp-final`, Node.js 22.x, *Install* `npm ci`, región de funciones `iad1`, rama de producción `claude/aindev-nexus-skillpass-mvp-khihxn`, *Deployment Protection* Standard. |
| Variables | `NEXT_PUBLIC_APP_URL=https://skillpass.aindev.com.mx` (Production), `NEXT_PUBLIC_SUPABASE_URL=https://aapwypujznnkxkjdbmsu.supabase.co`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXUS_DEMO_MODE=off`, `MAX_UPLOAD_MB=4`, `DEMO_URL=https://demo.skillpass.aindev.com.mx` (desde el 4 nov: `/demo` redirige a la demo pública), `RATE_LIMIT_SECRET` (*Sensitive*, sólo Production, desde el 3 nov; su compuerta está en `platform_settings`), `SCAN_GATE_SECRET` (*Sensitive*; el antivirus sigue apagado), `TURNSTILE_SITE_KEY` (pública, sólo Production, desde el 23 dic; §3.4), `CREDENTIAL_SIGNING_KEY` (*Sensitive*, sólo Production, desde el 18 nov: credenciales Open Badges 3.0 activas; emisor `did:web:skillpass.aindev.com.mx`, llave pública `z6MkwMf98e39QYeckZ1HfjiCQvoDqVKPbk4j92WQDd96kDQW`). Las dos llaves de firma se generaron en la sesión de trabajo y se enviaron directo a la API de Vercel: nunca se mostraron ni quedaron en disco, y Vercel no deja leerlas. Sin `service_role`, sin URL de base de datos, sin contraseña demo. |
| Supabase | Proyecto `aapwypujznnkxkjdbmsu` «skillpass-prod» (us-east-1, PostgreSQL 17.11), plan Free al 8 oct (se pausa tras 7 días sin actividad y no tiene respaldos diarios: pasar a Pro antes de abrir a usuarios reales). |
| Base de datos | Las 12 migraciones (`20261002000001`…`20261007000007`) aplicadas en una sola transacción por la Management API y registradas en `supabase_migrations.schema_migrations`; la 13.ª, `20261008000001_talent_credentials_scope.sql` (H-6), el 8 oct por la misma vía con un script que comprueba antes que estén exactamente las 12 anteriores y después la política, los dueños y los permisos (14 comprobaciones correctas). La 14.ª, `20261015000001_feedback_required_fields.sql` (retroalimentación del 15 oct), el 15 oct por la misma vía, después de desplegar el código que la acompaña (el *push* a la rama de producción despliega la app primero; la app funciona con la base sin migrar, al revés no): una sola transacción con `lock_timeout` que comprueba antes que estén exactamente las 13 anteriores, que la función auxiliar no exista y que las seis funciones que reemplaza sigan iguales a su definición de `20261002000003` (md5 de `prosrc`), y después dueños, permisos, `SECURITY DEFINER`, `search_path` y los cuerpos nuevos; luego, en una transacción de sólo lectura, 14 de 14 comprobaciones correctas (`public.sp_challenge_publish_missing` sin `EXECUTE` para `PUBLIC`, `anon` ni `authenticated`). Las empresas ya registradas sin sitio web tendrán que escribirlo al guardar su organización. La 15.ª, `20261103000001_university_membership.sql` (vinculación universitaria verificada), y la 16.ª, `20261103000002_mfa_privileged_actions.sql` (doble factor), el 3 nov por la misma vía, en ese orden, después de desplegar la app (que funciona sin ellas): cada script comprobó antes las versiones registradas y los cuerpos de las funciones que reemplaza, y después cuerpos, dueños, permisos, RLS de las tablas nuevas y que ningún perfil conservara una universidad sin verificar; verificación de solo lectura correcta en ambas, `mfa_required = true` y *Security Advisor* sin errores (los avisos nuevos son las RPCs `SECURITY DEFINER` esperadas y dos tablas internas sin políticas a propósito). La 17.ª, `20261104000001_shared_rate_limit.sql` (límite de intentos compartido), el 3 nov por la misma vía, después de desplegar la app: comprobó antes las 16 versiones, que no existieran la tabla, la función ni la compuerta y que `sp_raise` siguiera igual; después cuerpo, dueño, `SECURITY DEFINER`, permisos (sólo `EXECUTE` para `anon`/`authenticated`) y RLS, más una autoprueba dentro de la transacción con una compuerta desechable; al final guardó la compuerta real (el SHA-256, no el secreto). Verificación de solo lectura 8 de 8; luego `RATE_LIMIT_SECRET` en Vercel y redespliegue; un inicio de sesión fallido de prueba creó los dos contadores esperados. *Security Advisor*: sin errores; avisos nuevos esperados (`sp_rate_limit` ejecutable por `anon`/`authenticated` por diseño, protegida por la compuerta, y `rate_limit_hits` sin políticas a propósito). La 18.ª, `20261105000001_evidence_antivirus.sql` (antivirus), el 4 nov por la misma vía, con el requisito **apagado**: comprobó antes las 17 versiones, que no existiera nada del antivirus y que las cuatro funciones que reemplaza y la política `evidence_select_visible` de Storage siguieran iguales (md5); después cuerpos, dueños, permisos y *flags* (las reemplazadas conservan los suyos), columnas, *constraints*, la política nueva, `scan_required = false` y ninguna compuerta, más una autoprueba con una compuerta desechable. Verificación de solo lectura 15 de 15; *Security Advisor* sin errores (avisos nuevos esperados: `sp_log_blocked_upload`, protegida por la compuerta, y `sp_scan_required`, que sólo dice si el requisito está encendido). En producción no había archivos de evidencia. La 19.ª, `20261113000001_legal_acceptance.sql` (aceptación de textos legales), el 13 nov por la misma vía: comprobó antes las 18 versiones, que no existiera nada de lo nuevo, que `auth.users` sólo tuviera el trigger conocido y que `sp_is_admin`, `sp_actor` y `sp_raise` siguieran iguales; después cuerpos, dueños, permisos, RLS y política de `legal_acceptances`, y que los dos triggers de `auth.users` queden activos y en orden. Verificación de solo lectura 10 de 10. Además, tres altas simuladas dentro de una transacción revertida confirmaron en el esquema real de Auth que el registro de cuentas sigue funcionando y que la aceptación del formulario queda guardada (sin dejar rastro). *Security Advisor* sin errores (aviso nuevo esperado: `sp_accept_legal`). Los textos siguen sin publicar: faltan las variables `LEGAL_*`. La 20.ª, `20261114000001_email_outbox.sql` (avisos por correo), el 14 nov por la misma vía, después de desplegar la app (que funciona sin ella) y **sin guardar la compuerta**, así que no se pone nada en cola ni se envía nada: comprobó antes las 19 versiones, que no existiera nada del correo, que `notifications` no tuviera triggers e `invitations` sólo el conocido, y que `sp_actor` y `sp_raise` siguieran iguales; después cuerpos, dueños, *flags* y permisos de las ocho funciones, RLS y permisos de las dos tablas y los dos triggers nuevos. Dentro de la misma transacción, una autoprueba con una compuerta desechable puso en cola un aviso para una cuenta real confirmada y una invitación de una organización real, los entregó sólo a quien presentó la compuerta, registró el resultado y **se revirtió entera** (no quedó ningún aviso, invitación ni fila en la cola). Verificación de solo lectura 17 de 17; *Security Advisor* sin errores (avisos nuevos esperados: `sp_email_claim` y `sp_email_done`, ejecutables por `anon`/`authenticated` por diseño y protegidas por la compuerta, `sp_set_email_settings`, y `email_outbox` sin políticas a propósito). Para encender los avisos faltan los pasos 3 y 4 de [§3.1](#31-avisos-por-correo). La 21.ª, `20261118000001_public_competency_framework.sql` (catálogo público para el marco de competencias de Open Badges), el 18 nov por la misma vía: comprobó antes las 20 versiones y que la función no existiera; después cuerpo, dueño, *flags*, permisos y la lista completa de funciones ejecutables por `anon`, más una autoprueba de lectura (23 competencias, sólo campos del catálogo). Verificación de solo lectura 6 de 6; *Security Advisor* sin errores (aviso nuevo esperado: `sp_public_competencies`, ejecutable por `anon`/`authenticated` por diseño). La 22.ª, `20261203000001_university_join_link.sql` (enlace de registro por universidad), el 3 dic por la misma vía: comprobó antes las 21 versiones, que no existieran la tabla, el índice ni las funciones nuevas, que la restricción de `profiles.university_verified_via` fuera la conocida y que las 12 funciones de las que depende siguieran iguales (md5); después cuerpos, dueños, *flags* y permisos de las cinco funciones, la tabla cerrada a la API (RLS, sin políticas ni permisos), la restricción con `join_link`, el índice y la lista completa de funciones ejecutables por `anon`. Dentro de la misma transacción, una autoprueba creó una universidad verificada, su responsable y un estudiante temporales, generó un enlace con aprobación automática, lo leyó como la página pública y unió al estudiante con él (vinculado al instante por `join_link`, con el uso en la bitácora), y **se revirtió entera** (no quedó ninguna cuenta, organización ni enlace). Verificación de solo lectura 11 de 11; *Security Advisor* sin errores (avisos nuevos esperados: `sp_public_join_link`, ejecutable por `anon` por diseño, las RPCs del enlace para `authenticated` y `university_join_links` sin políticas a propósito). La 23.ª, `20261203000002_residual_risks.sql` (riesgos residuales R-1, R-3 y R-5), el 3 dic por la misma vía, después de desplegar la app (que funciona sin ella): comprobó antes las 22 versiones, que las cuatro funciones que reemplaza fueran las conocidas y que las nuevas no existieran; después permisos (las tres RPCs sólo para `authenticated`, los *helpers* para nadie), los dos triggers, el estado `declined` de las invitaciones, que el alta ya no una a nadie, dueño y `SECURITY DEFINER`, y el registro de la versión (10 de 10). El mismo script se ensayó antes en un PostgreSQL 16 local con las 22 migraciones (y se negó a correr dos veces). No había invitaciones en producción. *Security Advisor* sin errores (avisos nuevos esperados: las tres RPCs para `authenticated`). Prueba en el sitio con una cuenta de empresa temporal (borrada): onboarding sin invitaciones, sin errores ni violaciones de CSP. La 24.ª, `20261203000003_account_data.sql` («Descargar mis datos» y «Eliminar mi cuenta»), el 3 dic por la misma vía, después de desplegar la app: comprobó antes las 23 versiones, la llave `profiles_id_fkey`, que `sp_actor` y `sp_me` fueran las conocidas y que no existieran la columna ni el trigger; después permisos (tres RPCs sólo para `authenticated`, funciones internas para nadie), la llave quitada, el trigger `sp_on_auth_user_deleted` en `auth.users`, `sp_actor`/`sp_me` que ignoran perfiles eliminados, ningún perfil marcado como eliminado y el registro de la versión (10 de 10); ensayada antes en un PostgreSQL 16 local. *Security Advisor* sin errores (avisos nuevos esperados: las tres RPCs para `authenticated`). Prueba en el sitio con una cuenta de estudiante temporal: la descarga devolvió su JSON (24 secciones, con su correo), una contraseña equivocada se rechazó y con la correcta la cuenta se borró (sin historial: usuario de Auth y perfil desaparecen, bitácora `account_deleted`) y el inicio de sesión mostró «Tu cuenta fue eliminada». La 25.ª, `20261205000001_hours_certificate_and_pilot.sql` (constancia de horas y tablero del piloto, C10), el 5 dic por la misma vía, después de desplegar la app (las páginas nuevas funcionan sin ella): ensayada antes en PostgreSQL 16 sobre copias sin datos y con el seed demo, cuyas huellas coincidían con producción y la demo; comprobó antes las 24 versiones, que `sp_export_my_data` y `sp_forget_account` eran exactamente las de la 24.ª (MD5 del cuerpo), que nada nuevo existía y las 32 tablas con RLS; después, 11 comprobaciones (registro, RLS en 33 tablas, una sola política de lectura y sólo `SELECT` para `authenticated` en `hour_certificates`, su *trigger*, permisos de las 5 RPCs, lista exacta de funciones para `anon` con `sp_public_hour_certificate` como única nueva, auxiliares cerradas, `SECURITY DEFINER` con `search_path` fijo, exportación y baja que incluyen las constancias, sin filas nuevas), conteos de datos idénticos y una autoprueba (en producción, un código inexistente no devuelve nada). Security Advisor: sin errores; los avisos nuevos son los esperados por diseño (SECURITY §6). Verificado en vivo por `skillpass-prod.vercel.app` (la red de este entorno de trabajo bloquea el dominio propio; es el mismo despliegue): un código `CST-` inexistente muestra «no encontrada», el CSV del tablero responde 401 sin sesión y 403 a un estudiante, `/pilot` manda al inicio de sesión o al panel según quién entre, y un estudiante temporal sin credenciales ve «Aún no tienes horas que certificar» sin botón de emitir; sin errores ni violaciones de CSP. El estudiante temporal se borró (bitácora `account_deleted`; quedan 8 usuarios). La 26.ª, `20261205000002_error_log.sql` (registro de errores y verificación de salud, B6, [§10](#10-monitoreo-caídas-y-errores)), el 5 dic por la misma vía, después de desplegar la app (que funciona sin ella: `/api/health` toma la función faltante como base que responde y el registro se pausa): ensayada antes en PostgreSQL 16 sobre tres copias (sin datos, con el seed demo y con el seed demo exigiendo doble factor, como producción), cuyas huellas coincidían con producción y la demo; comprobó antes las 25 versiones, que `sp_queue_notification_email` era exactamente la de `20261114000001` (MD5 del cuerpo), que nada nuevo existía y las 33 tablas con RLS; después, 8 comprobaciones (registro, RLS en 35 tablas, tablas sin permisos ni políticas para la API, lista exacta de funciones para `anon` con `sp_health` y `sp_report_app_error` como nuevas, permisos de las RPCs de admin, `SECURITY DEFINER` con `search_path` fijo, el *trigger* de correo con `app_error`, sin filas), conteos de datos idénticos y una autoprueba revertida (la compuerta rechaza un token falso; un error se registra, se agrupa y avisa al admin; la vista de admin con doble factor lo muestra y lo resuelve). Security Advisor: sin errores; los avisos nuevos son los esperados por diseño (dos tablas con RLS y sin políticas, porque sólo se leen por RPC, y funciones `SECURITY DEFINER`). Verificado en vivo por `skillpass-prod.vercel.app`: `/api/health` → `"database": "ok"`; un error de prueba del navegador enviado a `/api/client-errors` quedó guardado por la compuerta del servidor sin el correo que llevaba, sin la consulta de la URL y con el navegador como «Chrome 131 · Windows», y le llegó el aviso al admin; un origen ajeno recibe 403 y `/admin/errors` sin sesión lleva al inicio de sesión. El error de prueba y su aviso se borraron. La 27.ª, `20261212000001_residual_risks_r2_r4_r6.sql` (riesgos residuales R-2, R-4 y R-6, [SECURITY §6](SECURITY.md#6-supabase-advisors-y-revisión-de-seguridad-78-oct-2026)), el 12 dic por la misma vía, antes de desplegar la app: ensayada en PostgreSQL 16 sobre una copia sin datos y otra con el seed demo, con las mismas huellas que producción y la demo; el resultado fue idéntico a una base creada con las 27 migraciones (funciones, permisos y políticas) y una segunda corrida se rechazó. Comprobó antes las 26 versiones, las huellas (MD5) de las cinco funciones que reemplaza (`sp_workspace`, `sp_evidence_file`, `sp_can_view_challenge`, `sp_talent`, `sp_queue_notification_email`), las dos políticas que cambia y las 35 tablas con RLS; después, 7 comprobaciones (registro, RLS, la misma lista de funciones para `anon`, las nuevas sólo para usuarios con sesión y `sp_can_open_evidence` para nadie, `SECURITY DEFINER` con `search_path` fijo y `sp_workspace` como *invoker*, las políticas nuevas de evidencia y de Storage, el aviso por correo del cambio de rol) y los mismos conteos de datos. La autoprueba creó dentro de la transacción una empresa con responsable y gestor, un reto con dos estudiantes y tres evidencias, y comprobó el cambio de rol (con aviso, bitácora y la cuenta siguiendo al rol; rechazados el propio rol y el gestor sobre el responsable), que un compañero no lee la fila ni la revisión pero ve el trabajo como enviado y abre su archivo, que autor y revisor sí ven la revisión, y que un reto confidencial en curso desaparece para quien no participa; luego lo revirtió todo. Security Advisor: sin errores; los cuatro avisos nuevos son las funciones nuevas que usan los usuarios con sesión, esperados por diseño. En producción, TOTP está habilitado en Supabase Auth (`mfa_totp_enroll_enabled`, `mfa_totp_verify_enabled`). Sólo el catálogo de 23 competencias de `seed.sql` (dato de referencia); **ningún** usuario, organización, reto ni credencial demo. Comprobado: 35 tablas con RLS, 0 permisos de escritura para `anon`/`authenticated`, bucket `evidence` **privado** (10 MB, 4 políticas), trigger de alta presente. *Security Advisor* (revisado de nuevo el 15 oct, tras la 14.ª): sin errores; avisos `*_security_definer_function_executable` esperados por diseño (SECURITY §6), ninguno por la función auxiliar nueva. La 28.ª, `20261223000001_rehearsal_findings.sql` (hallazgos del ensayo general, [ENSAYO-GENERAL §16](ENSAYO-GENERAL.md#16-corrida-del-2223-de-diciembre-de-2026)), el 23 dic por la misma vía, antes de desplegar la app: ensayada en PostgreSQL 16 sobre una copia sin datos y otra con el seed demo; una segunda corrida y una base con una función distinta se rechazaron sin escribir. Comprobó antes las 27 versiones, las huellas (MD5) de las cuatro funciones que reemplaza (`sp_save_vath`, `sp_build_credential_snapshot`, `sp_public_hour_certificate`, `sp_university_pilot`) y las 35 tablas con RLS; después, 7 comprobaciones (registro, RLS, la misma lista de funciones para `anon`, la nueva `sp_certificate_is_current` para nadie, dueño y permisos sin cambios, `SECURITY DEFINER` con `search_path` fijo, ninguna regla que use el día en UTC) y los mismos conteos de datos. La autoprueba creó dentro de la transacción una empresa, una universidad y una estudiante, y comprobó las horas de hoy y de mañana, el periodo de la credencial, el tablero con una constancia vigente y luego desactualizada, y que la constancia de una cuenta eliminada no dice nada de la persona; luego lo revirtió todo. Security Advisor: sin errores ni avisos nuevos. La 29.ª, `20261223000002_credential_period.sql` (periodo de la credencial, H39), el 23 dic por la misma vía, después de ensayarla y deshacerla en las dos bases. Comprobó antes las 28 versiones y la huella de la función que reemplaza; después, sobre las participaciones existentes y sin insertar datos de prueba, que sólo cambian las dos fechas y que cumplen la regla, el mismo dueño y permisos, los mismos conteos y las credenciales emitidas intactas. Security Advisor: sin errores ni avisos nuevos. La 30.ª, `20261225000001_public_challenge.sql` (página pública de un reto), el 25 dic por la misma vía, antes de desplegar y después de aplicarla en la demo: en una transacción comprobó que la última versión fuera la 29.ª y que la función no existiera, que sólo `anon` y `authenticated` puedan llamarla (nunca `PUBLIC`) y que no responda por un reto inexistente; después, el cuerpo idéntico al del repositorio y los mismos datos, tablas, políticas y funciones. Security Advisor: sin errores; la función se suma a las RPCs `SECURITY DEFINER` esperadas. La 31.ª, `20261225000002_challenge_outcome.sql` (cierre con resultado), y la 32.ª, `20261225000003_outcome_personal_data.sql` (esa respuesta como dato personal), el 25 dic por la misma vía, ensayadas en copias de las dos bases y aplicadas después de la demo. Cada transacción comprobó antes la última versión y la huella de cada función que reemplaza (seis en total), y después que la tabla nueva tenga RLS y ningún permiso para la API, y quién puede llamar cada función; al terminar, los mismos datos, tablas, políticas, permisos y demás funciones, y cada función nueva idéntica a la del repositorio. Security Advisor: sin errores; se suman a los avisos esperados cuatro RPCs `SECURITY DEFINER` y una tabla con RLS y sin políticas, que es a propósito. La 33.ª, `20261225000004_interview_requests.sql` (entrevistas), el 25 dic por la misma vía, ensayada en copias de las dos bases y aplicada después de la demo. La transacción comprobó antes la última versión y la huella de las cinco funciones que reemplaza, y después el RLS y los permisos de la tabla, que la preferencia nueva quedara encendida para todos, quién puede llamar cada función y que no responda por una credencial inexistente; al terminar, los mismos datos, tablas, políticas, permisos y demás funciones, y las 16 nuevas o cambiadas idénticas al repositorio. Security Advisor: sin errores; se suman siete RPCs (una también para `anon`, la del botón) y otra tabla con RLS y sin políticas. La 34.ª, `20261228000001_challenge_matches.sql` (avisos de retos), el 28 dic por la misma vía, ensayada en copias de las dos bases y aplicada después de la demo. La transacción comprobó antes la última versión y la huella de las siete funciones que reemplaza, y después el RLS y los permisos de la tabla, que la preferencia nueva quedara encendida para todos, que nadie hubiera recibido un aviso y quién puede llamar cada función; al terminar, los mismos datos, tablas, políticas, permisos y demás funciones, y las 11 nuevas o cambiadas idénticas al repositorio. Security Advisor: sin errores; se suman dos RPCs y otra tabla con RLS y sin políticas. |
| Auth | *Site URL* `https://skillpass.aindev.com.mx`; *Redirect URLs* `https://skillpass.aindev.com.mx/auth/callback`; confirmación de correo activada; contraseña mínima 10; SMTP propio **Resend** (`smtp.resend.com:587`, usuario `resend`, dominio `aindev.com.mx` verificado con DKIM `resend._domainkey` y los CNAME `send`/`rsend` en HostGator; remitente `noreply@aindev.com.mx`, «SkillPass»; plan gratuito: 100 correos/día y 3,000/mes), 30 correos/hora en Supabase. Titan (`smtp.titan.email`) se descartó: rechazaba los envíos desde Supabase en los puertos 465 y 587 aunque la cuenta funciona en el webmail. Prueba real (8 oct): correo de recuperación enviado (HTTP 200); plantillas en español para confirmación, recuperación y cambio de correo. Confirmación y recuperación usan los archivos de `supabase/templates/` (enlace `token_hash`, válido en cualquier dispositivo; vence en 1 h). Tras registrarse, la app lleva a `/signup/check-email` (correo usado, pasos, reenvío con espera de 60 s); un inicio de sesión con correo sin confirmar lleva a la misma pantalla, y un enlace vencido o ya usado, a `/login` con explicación. Límite para iniciar sesión (*Rate limit for token refreshes*, que incluye contraseña): 900 por 5 min por IP desde el 23 dic, cuando se encendió el CAPTCHA (Turnstile, exigido por Supabase; §3.4); antes, 150, el valor por omisión, y se subía sólo durante cada sesión grupal ([SECURITY §2.2](SECURITY.md#22-aplicación)). Se cambia en el panel de Supabase (Authentication → Rate Limits) o con la API de administración (`PATCH /v1/projects/{ref}/config/auth`, campo `rate_limit_token_refresh`). |

Verificación (8 oct 2026): `/api/health` → `{"status":"ok","supabase":true,"demoMode":"off"}`; `/`, `/login`, `/signup`, `/verify` → 200; `/dashboard` sin sesión → 307 a `/login?next=%2Fdashboard`; `/demo` indica que la demo no está habilitada; `/verify/SKP-2026-4A7C-91D2` → «Credencial no encontrada» (no hay datos demo); cabeceras CSP, HSTS, `nosniff` y `X-Frame-Options: DENY` presentes; el alias `skillpass.aindev.com.mx` apunta al despliegue de producción.

### Primer administrador

No existe cuenta admin por registro (por diseño). Para crear la primera:

1. Registrarse en `https://skillpass.aindev.com.mx/signup` como **Estudiante** con el correo institucional y confirmar el correo.
2. En Supabase → **SQL Editor** del proyecto `aapwypujznnkxkjdbmsu`:
   ```sql
   update public.profiles
      set role = 'admin', onboarding_completed = true
    where id = (select id from auth.users where email = '<correo>');
   ```
3. Cerrar sesión y volver a entrar: la página de inicio se titula **Administración**.

Primer admin creado el 8 oct (la cuenta de AINDEV). Como el SMTP aún fallaba, se activó `mailer_autoconfirm` durante ~2 minutos para ese registro y se volvió a desactivar; en ese lapso no se creó ninguna otra cuenta. Desde ahí se verifican organizaciones y se gestionan roles; los demás admins se crean igual (paso 2), nunca desde la app.

## 10. Monitoreo: caídas y errores

**Caídas.** Dos vigilancias, las dos fuera de Vercel y de Supabase, así que avisan aunque la plataforma entera esté caída.

**Monitor principal: [Better Stack](https://uptime.betterstack.com)** (plan gratuito, en la cuenta de AINDEV). Tres monitores, cada uno revisado cada 3 minutos desde cuatro regiones (Estados Unidos, Europa, Asia y Australia):

| Monitor | URL | Está bien si |
|---|---|---|
| SkillPass producción: salud y base de datos | `https://skillpass.aindev.com.mx/api/health` | responde 200 y el texto incluye `"database":"ok"` |
| SkillPass producción: página de inicio | `https://skillpass.aindev.com.mx/` | responde 200 y el texto incluye `SkillPass` |
| SkillPass demo: salud y base de datos | `https://skillpass-demo.vercel.app/api/health` | responde 200 y el texto incluye `"database":"ok"` |

- Cada revisión tiene 15 s de límite y valida el certificado. Un sitio cuenta como caído cuando sigue fallando 3 minutos después del primer fallo, y como recuperado tras 3 minutos respondiendo bien.
- Avisa por correo a quien esté de guardia en la cuenta de Better Stack (por omisión, su dueño). El incidente se ve, se reconoce y se comenta en el panel de Better Stack. Para avisar a más personas: invitarlas al equipo en Better Stack y ponerlas de guardia (*on-call*).
- Los monitores se cambian en el panel o con su API (`https://uptime.betterstack.com/api/v2/monitors`). El token de la API no está en el repositorio ni en Vercel: vive como secreto en el entorno de Claude Code que opera la plataforma. Si se filtra, se revoca en Better Stack y se crea otro.
- El plan gratuito no avisa cuando el certificado está por vencer: de eso se encarga la revisión de respaldo.

**Respaldo: GitHub Actions.** El workflow `.github/workflows/skillpass-uptime.yml` corre `scripts/uptime.mjs`. Está programado cada 15 minutos, pero GitHub arranca tarde las ejecuciones programadas y se salta muchas: en diciembre de 2026 corrió unas dos veces al día. Por eso es el respaldo y no el monitor principal:

- Revisa **producción** (`https://skillpass.aindev.com.mx`) y la **demo pública** (`https://skillpass-demo.vercel.app`). `/api/health` debe responder 200 con `"status": "ok"` y `"database": "ok"` (la ruta llama a `sp_health` en la base, con 4 s de límite, y responde 503 si la base no contesta) y `/` debe mostrar la página; cada una en menos de 15 s. Si algo falla, lo intenta dos veces más (20 y 40 s después) antes de darlo por caído.
- Revisa el certificado TLS del dominio propio: con menos de 14 días de vigencia, avisa.
- Cada problema abre **un issue con la etiqueta `uptime`** que menciona al dueño del repositorio, y GitHub le manda un correo. Mientras el problema dura, el issue se actualiza sin volver a notificar; cuando se resuelve, recibe un comentario con lo que duró y se cierra solo. Para avisar a otras personas: variable del repositorio `UPTIME_NOTIFY` (Settings → Secrets and variables → Actions → Variables) con sus usuarios de GitHub separados por comas.
- Correrlo a mano: Actions → «SkillPass uptime» → *Run workflow*. En local, sin tocar GitHub: `node scripts/uptime.mjs --dry-run`.
- El repositorio es público y los issues también: sólo dicen si el sitio responde y en cuánto tiempo, nunca detalles internos.
- En un repositorio público, GitHub pausa las ejecuciones programadas tras 60 días sin actividad (se reactivan en la misma pantalla de Actions).

Qué revisar ante una caída (también va en cada issue del respaldo):

1. [Estado de Vercel](https://www.vercel-status.com) y el último despliegue del proyecto (un despliegue fallido no reemplaza al que estaba funcionando).
2. Si `/api/health` dice `"database": "error"`: [estado de Supabase](https://status.supabase.com) y si el proyecto está pausado (el plan gratuito lo pausa tras 7 días sin uso; se reanuda desde el panel).
3. Si sólo falla el dominio propio: el CNAME `skillpass → cname.vercel-dns.com` en HostGator y Vercel → Settings → Domains.

**Errores.** La app registra cada falla inesperada en su base (migración `20261205000002`):

- **Del servidor**: lo que Next.js atrapa al renderizar páginas, en rutas de API, acciones y el proxy (`src/instrumentation.ts`); las llamadas a la base que fallan sin ser una respuesta del dominio (por ejemplo, una función que falta porque no se aplicó una migración), las acciones y rutas que responden 500, y los correos de cuenta (registro, confirmación y recuperación) que Supabase Auth no pudo enviar porque falló el proveedor o se acabó el límite de envíos.
- **Del navegador**: errores no atrapados y promesas rechazadas que vienen de los archivos de la app, y lo que atrapa una página de error sin referencia del servidor. Llegan por `/api/client-errors` (sólo del mismo sitio, hasta 30 reportes por red cada 10 minutos). Se ignora el ruido que no es de SkillPass: extensiones del navegador, conexiones perdidas, peticiones canceladas y archivos de una versión anterior.
- Se **agrupan** por huella (dónde pasó, tipo de error y mensaje sin ids, números ni valores entre comillas) y se guardan **sin datos personales**: correos, tokens, consultas de las URL, valores de filas y el nombre que lleva la dirección de un SkillPass público se borran antes de enviar. Como mucho 60 grupos nuevos por hora (los demás se cuentan en uno solo); los grupos que no se ven en 90 días y los conteos por hora de más de 30 días se borran solos.
- AINDEV los ve en **Administración → Errores** (`/admin/errors`): abiertos y resueltos, búsqueda (también por la «ref» que muestra la página de error), ocurrencias por hora de las últimas 24 h y, por grupo, cuántas veces pasó, la ruta, la pila sin datos personales, la versión y el navegador. Marcar como resuelto o reabrir queda en la bitácora; un grupo resuelto que vuelve a ocurrir se reabre solo. El resumen del admin avisa cuántos hay abiertos.
- Un grupo nuevo, o uno que vuelve, notifica a los admins en la campana (y por correo cuando los avisos por correo estén encendidos, [§3.1](#31-avisos-por-correo)), como mucho una vez cada 30 minutos.
- Escribe con la misma compuerta que el límite de intentos (`RATE_LIMIT_SECRET` en Vercel, `platform_settings.rate_limit_gate` en la base), que producción y la demo ya tienen. Sin ella, los errores sólo quedan en los logs de Vercel. En la demo local cada escenario guarda los suyos.

## 11. Soporte

El canal de soporte es el buzón **soporte@aindev.com.mx** (`src/lib/support.ts`). La plataforma se lo da a cualquiera que necesite ayuda, así que debe existir y alguien de AINDEV debe leerlo. El correo de `aindev.com.mx` lo maneja Titan, contratado en HostGator. El 25 dic esta dirección y `privacidad@` rebotaban («User unknown»); el responsable de producto las creó y desde el 28 dic Titan las acepta.

- **Dónde aparece**: en el centro de ayuda `/help` (guías por rol, preguntas frecuentes y cómo escribirnos), en «Ayuda» de la navegación y en «Ayuda y soporte» del menú de usuario, en el pie de las páginas públicas, en el inicio de sesión («¿Problemas para entrar?»), en «Revisa tu correo», en la verificación en dos pasos («¿Perdiste el acceso a tu app?»), en la página de error y en la de página no encontrada. Desde la página de error el asunto del correo lleva la «ref», que se busca en Administración → Errores ([§10](#10-monitoreo-caídas-y-errores)).
- **Correos**: los avisos por correo ([§3.1](#31-avisos-por-correo)) llevan `Reply-To: soporte@aindev.com.mx` y la línea «¿Dudas? Responde a este correo o escríbenos a …». Las plantillas de confirmación de cuenta y de recuperación de contraseña (`supabase/templates/`) también lo mencionan; en Supabase se cambian en Authentication → Emails o por la Management API (`mailer_templates_confirmation_content` y `mailer_templates_recovery_content`).
- **Qué pide la ayuda**: el tipo de cuenta y la organización, qué intentaba hacer y en qué página, la «ref» si vio una página de error y una captura; y avisa que SkillPass nunca pide contraseñas ni códigos de verificación. Conviene responder siempre al correo de la cuenta.
- **Casos frecuentes**: quien perdió su app de autenticación → borrar su factor en Supabase → Authentication → Users ([SECURITY §3](SECURITY.md#3-privacidad)); una organización «Pendiente de verificación» → Administración → Organizaciones; datos incorrectos, conducta indebida o privacidad → se reportan con «Reportar un problema» y se atienden en Administración → Incidentes.
- **Cambiar la dirección**: `SUPPORT_EMAIL` en `src/lib/support.ts` y las dos plantillas; desplegar y volver a aplicar las plantillas en Supabase.
- **Despliegue (8 dic 2026)**: las plantillas nuevas se aplicaron en producción por la Management API después de comprobar que las que tenía eran exactamente las anteriores del repositorio; los asuntos y la *Site URL* no cambiaron. La demo pública conserva las plantillas genéricas de Supabase (otro formato de enlace) y no se tocaron. Verificado en vivo por `skillpass-prod.vercel.app`: `/help` con las cuatro guías, las preguntas y el correo de soporte; «¿Problemas para entrar?» en el inicio de sesión; `/help` en el sitemap; y, con un estudiante temporal (borrado al terminar), «Ayuda» en la navegación y en el menú y su guía primero, abierta y marcada «Tu cuenta», sin errores ni violaciones de CSP. En la demo, `/help` responde.
