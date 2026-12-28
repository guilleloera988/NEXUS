# Guía de demo

Guion para presentar SkillPass a universidades, empresas, evaluadores e inversionistas en **3 a 8 minutos**. Todos los datos son ficticios y están marcados como DEMO.

## Preparación

| Entorno | Cómo |
|---|---|
| Local | `npm ci && npm run dev` → `http://127.0.0.1:3000/demo` (la primera entrada construye la plantilla ~5–8 s; después ~1–3 s). |
| Servidor de demo | URL pública configurada según [DEPLOYMENT.md](DEPLOYMENT.md). |

- Usa **«Iniciar demo guiada»**: en local crea un escenario nuevo y aislado para ti. En la demo pública el escenario se comparte: si vas a presentar, entra tú primero y evita que varias personas hagan la guía a la vez.
- La barra dorada de arriba permite **cambiar de persona** («Ver como»: Estudiante, Empresa, Supervisor, Universidad, Admin AINDEV) sin perder el escenario.
- «Salir», en esa barra, borra la cookie; el escenario expira solo (`NEXUS_DEMO_TTL_HOURS`).
- Idioma: `EN`/`ES` en las páginas públicas, o en el menú de usuario.
- Para una audiencia concreta, abre la portada en su versión: `/?soy=empresa` o `/?soy=universidad`.

## Personas ficticias

| Persona | Rol | Qué mostrar |
|---|---|---|
| María Torres | Estudiante (Ingeniería en Sistemas, Demo University) | Su siguiente paso, su panal de competencias, un reto en curso con avances sin enviar y una credencial. |
| Laura Ríos | Empresa (Nova Manufacturing, verificada) | Crear un reto desde un ejemplo, elegir candidatos, talento verificado. |
| Carlos Méndez | Supervisor (Nova Manufacturing) | Revisar un avance en una pantalla y emitir la credencial. |
| Dra. Elena Vázquez | Universidad (Demo University) | A quién dar seguimiento, el avance del grupo y la descarga para Excel. |
| Equipo AINDEV (DEMO) | Admin | Verificar organizaciones, resultados de los retos, credenciales, bitácora. |

Credencial precargada para verificación: **`SKP-2026-4A7C-91D2`**.

## Demo guiada (7 pasos)

La guía es una franja bajo la barra dorada: no tapa la pantalla y dice qué hacer en cada paso. Los nombres entre comillas son los de los botones.

| # | Paso | Persona · Pantalla | Qué decir / hacer |
|---|---|---|---|
| 1 | Conoce a María | María · Inicio | Arriba, lo único que le toca hacer ahora. A la derecha, su **panal**: en oro, lo que una empresa ya confirmó; en gris, lo que ella declara. |
| 2 | Conoce el reto | María · *Automatización del proceso comercial* | Problema real, entregables, compensación, **propiedad intelectual** y confidencialidad: todo a la vista antes de postularse. La compatibilidad son reglas fijas, **no IA**. |
| 3 | Registra un avance | María · Mis retos → Avances | «Registrar avance»: qué hizo, cuánto tardó y qué lo respalda (un enlace `https://…` basta). Elige **«Guardar y enviar»**. |
| 4 | Revísalo como la empresa | Carlos · Validaciones | Abre el avance de María. Todo viene marcado como correcto: se cambia sólo lo que no lo sea. Evalúa del 1 al 5 lo que se vio, elige «Sí: terminar y emitir su credencial» y pulsa **«Confirmar y emitir»**. |
| 5 | Mira su SkillPass | María · Mi SkillPass | La credencial nueva ya está. «Compartir» la manda por WhatsApp, LinkedIn o con un enlace. Muestra también **Privacidad**: nada es público si ella no lo decide. |
| 6 | Compruébala | Página pública | Se abre sin iniciar sesión; escanea el **QR** con el teléfono. Dice «no es una certificación oficial». |
| 7 | Mira al grupo completo | Elena · Inicio | Quién avanza, quién se detuvo y qué espera respuesta: las cifras cambiaron con lo que acabas de hacer. En «Avance del grupo», la meta de horas y «Descargar para Excel». |

## Variantes según audiencia

- **Universidad (5 min):** `/?soy=universidad`, pasos 1, 5, 6 y 7, y privacidad (la universidad no ve evidencias ni registros de horas uno por uno).
- **Empresa (5 min):** `/?soy=empresa`. Como Laura, «Crear reto», elige un ejemplo y recorre los tres pasos: queda completo para publicarse. Muestra la alerta de trabajo justo con «Sin compensación» y más de 60 horas. El borrador *Documentación de eventos kaizen* enseña lo contrario: «Para publicarlo falta:» dice qué le falta. Después, los candidatos con su compatibilidad explicada, Talento verificado y, como Carlos, una validación.
- **Inversionistas (3 min):** el problema en la portada (56 % de los jóvenes dice que lo que más le falta es experiencia; 20 % de las empresas contrataría sin ella) → pasos 3, 4 y 6 → 7.
- **Un reto encuentra a su gente:** como Laura, abre «Rediseño de la encuesta de satisfacción» y pulsa «Abrir la convocatoria»: dice a cuántos estudiantes se avisó. Como María, el aviso está en «Notificaciones» y abre el reto con su compatibilidad explicada. Como admin, «Resultados» → «Convocatorias» muestra cuántos se postularon.
- **De la credencial al trabajo:** abre la credencial de María, pulsa «Quiero entrevistar a María» y «Probarlo como empresa». Al volver como María, su inicio dice quién quiere entrevistarla. Como admin, verifica a Agroindustrias del Centro: su solicitud, que estaba esperando, le llega en ese momento. «Resultados» → «Entrevistas» muestra cuántas terminaron en trabajo.
- **Vender el siguiente reto:** como Laura, en un reto en curso, «Terminar el reto» avisa quién no tiene credencial y pregunta cómo le fue. Como admin, `/admin/outcomes` («Resultados») muestra cada respuesta como un caso listo para copiar.
- **Evaluación técnica:** como admin, `/admin/audit` (bitácora inmutable) y `/admin/credentials` (revocar con motivo y ver el efecto en `/verify/<código>`); una cuenta de otra organización no puede abrir validaciones ajenas; la credencial se descarga como Open Badge 3.0 firmado.

## Mensajes clave (y lo que **no** se dice)

- ✔ «Experiencia aplicada verificada por una persona autorizada, con evidencia y bitácora.»
- ✔ «Horas de trabajo real, confirmadas una por una; no son calificación ni crédito académico.» (VATH es su nombre en las credenciales.)
- ✔ «El estudiante decide qué es público.»
- ✘ No decir que hay IA (el matching es por reglas).
- ✘ No presentar los datos DEMO como clientes, convenios o tracción reales.
- ✘ No prometer empleo ni equivalencia con certificaciones oficiales.

## Solución de problemas

| Síntoma | Solución |
|---|---|
| «El escenario DEMO expiró» | Volver a `/demo` e iniciar uno nuevo. |
| La primera entrada tarda | Es la construcción de la plantilla; `npm run seed` la precalienta. |
| Quiero empezar de cero | Local: «Salir», en la barra dorada, y «Iniciar demo guiada» (crea un escenario nuevo), o `npm run demo:reset`. Demo pública: es una sola para todos y se reinicia al entrar por `/demo` cuando alguien ya terminó la guía o cambió el día ([DEPLOYMENT §8](DEPLOYMENT.md#8-despliegue-actual--demo-pública)). |
| La guía se ocultó | «Mostrar guía», en la barra dorada. |
| El avance no se guarda | El campo que falta queda señalado: qué hizo, horas, fecha y algo que lo respalde. |
| «Publicar» está deshabilitado | Falta algo para publicar: el formulario dice qué y lleva a ese paso. El borrador sí se guarda incompleto. |
