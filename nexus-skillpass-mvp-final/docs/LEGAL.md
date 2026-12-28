# Aviso de privacidad y Términos y condiciones

> **Estado (13 nov 2026): borrador para revisión legal.** Los textos están escritos y la plataforma ya sabe
> mostrarlos y registrar quién los aceptó, pero **no están publicados**: en producción no existen las páginas,
> el registro conserva su frase corta y a nadie se le pide aceptar nada hasta que AINDEV los apruebe.
> Los redactó el equipo de desarrollo a partir de lo que la plataforma hace hoy; **debe revisarlos un abogado**.

## Qué hay

| Pieza | Dónde |
|---|---|
| Aviso de privacidad (español e inglés) | `src/lib/legal/privacy.ts` → `/legal/privacy` |
| Términos y condiciones (español e inglés) | `src/lib/legal/terms.ts` → `/legal/terms` |
| Versión vigente (una fecha) y datos de la entidad | `src/lib/legal/config.ts` (`LEGAL_VERSION`, variables `LEGAL_*`) |
| Casilla obligatoria en el registro | `src/components/legal-consent.tsx`, `src/actions/auth.ts` |
| Pantalla «Antes de continuar» para cuentas que no han aceptado la versión vigente | `/legal/accept`, `src/lib/server/legal.ts` |
| Registro de aceptaciones | tabla `legal_acceptances` (migración `20261113000001`) |

El texto en español es el que vale; el inglés es una traducción de cortesía y la página lo dice.

## Cómo funciona

- **Registro.** Con los textos publicados, no se puede crear una cuenta sin marcar «He leído el Aviso de
  privacidad y acepto los Términos y condiciones». La aceptación viaja con el alta y la base la guarda junto
  con la cuenta (`source = 'signup'`), con la versión y el idioma en que se leyó.
- **Cuentas que ya existían** (o cualquier cuenta cuando cambie la versión): al entrar ven «Antes de
  continuar» y no pasan a la plataforma hasta aceptar (`source = 'prompt'`). Pueden cerrar sesión y pedir su baja.
- **Qué se guarda:** usuario, versión, cuándo, cómo (registro o pantalla) e idioma. No se guarda la IP. Las
  filas no se pueden editar ni borrar desde la app; cada persona ve sólo las suyas y AINDEV las ve todas.
- **Nunca bloquea un alta:** si por cualquier motivo no queda registrada la aceptación del registro, la
  plataforma la pide en el primer inicio de sesión.
- Las personas de la DEMO no ven nada de esto.

## Cómo se publican

1. El abogado revisa los dos textos (PDF generados desde `/legal/privacy` y `/legal/terms`) y AINDEV decide los
   puntos de abajo. Los cambios de redacción se hacen en `privacy.ts` / `terms.ts`.
2. La migración `20261113000001` ya está aplicada en la base de producción (13 nov 2026).
3. En Vercel (`skillpass-prod`, Production) se configuran las cuatro variables y se redespliega:

   | Variable | Qué es |
   |---|---|
   | `LEGAL_ENTITY_NAME` | Razón social del responsable (p. ej. «…, S.A.S. de C.V.») |
   | `LEGAL_ENTITY_ADDRESS` | Domicilio completo para oír y recibir notificaciones |
   | `LEGAL_CONTACT_EMAIL` | Buzón para derechos ARCO y avisos legales (p. ej. `privacidad@aindev.com.mx`); alguien debe leerlo |
   | `LEGAL_JURISDICTION` | Ciudad y estado de los tribunales competentes (p. ej. «Aguascalientes, Aguascalientes») |

   Con las cuatro, los textos quedan publicados: aparecen las páginas y los enlaces del pie, el registro
   exige la casilla y las cuentas existentes aceptan al entrar. Sin alguna, nada de eso existe.

**Cambiar un texto después:** editar `privacy.ts` o `terms.ts` y poner la fecha del cambio en `LEGAL_VERSION`.
Todas las cuentas aceptan la versión nueva la siguiente vez que entren; las aceptaciones anteriores se conservan.

## Puntos que debe decidir AINDEV con su abogado

1. **Razón social, domicilio, buzón de privacidad y jurisdicción** (las cuatro variables).
2. **Edad mínima.** El borrador dice 18 años. Hay estudiantes de primer semestre con 17: si se les quiere
   admitir, hace falta un mecanismo de autorización de madre, padre o tutor, que la plataforma no tiene.
3. **Transferencias y consentimiento** (aviso, secciones 4 y 5): el borrador trata como parte del servicio
   que la empresa del reto y la universidad vean ciertos datos, y pide autorizarlo al aceptar. Confirmar que
   esa forma de consentimiento basta.
4. **Autoridad y plazos** (aviso, secciones 8 y 12): el borrador cita la ley vigente desde marzo de 2025, a
   la Secretaría Anticorrupción y Buen Gobierno como autoridad, y plazos de 20 y 15 días hábiles. Verificar.
5. **Proveedores fuera de México** (aviso, sección 5): Supabase, Vercel y Resend guardan y procesan datos en
   Estados Unidos. Revisar si conviene firmar sus acuerdos de tratamiento de datos (DPA).
6. **Relación estudiante–empresa** (términos, sección 3): el borrador dice que participar en un reto no crea
   relación laboral con AINDEV y que la relación con la empresa se rige por las condiciones del reto. Revisar
   frente a la legislación laboral y a los convenios con universidades (prácticas, servicio social).
7. **Responsabilidad y consumo** (términos, secciones 10, 11 y 13): limitación de responsabilidad, servicio
   en piloto y jurisdicción, frente a la Ley Federal de Protección al Consumidor.
8. **Finalidades adicionales** (aviso, sección 3): novedades y encuestas. Quitarlas si AINDEV no las usará.
9. **Baja de cuenta y conservación** (aviso, sección 7): desde el 3 dic la baja es de autoservicio e
   inmediata (Mi perfil → «Eliminar mi cuenta»), y también hay «Ver y descargar mis datos» (derecho de acceso: legible, en PDF y en JSON). Una
   cuenta con historial se anonimiza en lugar de borrarse: se conservan, con el nombre «Cuenta eliminada», el
   trabajo que una empresa ya revisó o validó (horas, evidencias entregadas y sus archivos, decisiones,
   evaluaciones), la bitácora y el registro inmutable de cada credencial, que guarda el nombre con que se
   emitió; las credenciales quedan revocadas y sin verificación pública. Confirmar que esa conservación cabe
   en «obligación legal o para resolver una controversia», o decidir qué más borrar (por ejemplo, los
   archivos de evidencias revisadas, que hoy sólo AINDEV puede quitar a mano). El aviso puede decir que la baja
   es inmediata en lugar de «normalmente no mayor a 30 días».
10. **Avisos e invitaciones por correo** (aviso, secciones 2, 3 y 5): cuando se enciendan los avisos por
    correo, los mensajes llevan el nombre de la persona y el título del reto, salen por Resend y cada quien
    puede apagarlos en Notificaciones. Una invitación llega a alguien que todavía no tiene cuenta ni ha
    aceptado nada: el correo dice quién la invita y por qué lo recibe, y enlaza al Aviso de privacidad
    cuando está publicado. Confirmar que eso basta como primer contacto.
11. **Credencial descargable (Open Badges 3.0)** (aviso, secciones 2 y 4): el estudiante puede descargar sus
    credenciales firmadas y compartirlas fuera de SkillPass. Llevan su nombre, su correo sólo como hash con sal
    y los datos del reto que ya muestra la verificación pública. Confirmar que el aviso lo cubre.
12. **Convenios aparte:** estos textos no sustituyen el convenio con cada universidad ni los acuerdos de
    confidencialidad o propiedad intelectual entre empresa y estudiante.
13. **Lo que responde una empresa al terminar un reto** (aviso, secciones 2, 3 y 4; desde el 25 dic): si el
    resultado le sirvió, si contrataría a alguien del equipo, si haría otro reto y una frase. Dos decisiones:
    - AINDEV puede citar la frase con el nombre de quien respondió y el de la empresa, sólo si marcó esa casilla.
      Confirmar que la casilla basta como permiso y añadir esa finalidad al aviso.
    - Cuando en el reto participó una sola persona, «¿Contratarías a alguien del equipo?» es una opinión sobre
      ella. SkillPass no se la muestra. Decidir si se le entrega cuando pida acceso a sus datos, y decirlo en el aviso.
14. **Entrevistas** (aviso, secciones 3 y 4; términos, sección 3; desde el 25 dic): una
    empresa verificada pide una entrevista desde una credencial; si el estudiante acepta, cada quien recibe el
    correo del otro. Tres decisiones:
    - **¿Es una agencia de colocación?** La Ley Federal del Trabajo (arts. 537 a 539-F) y el Reglamento de Agencias
      de Colocación de Trabajadores piden autorización y registro a las que cobran, y un aviso a las que no. Según
      las búsquedas del 25 dic, el reglamento habla de quien tiene como **objeto principal** reclutar y colocar; no
      se pudo abrir el texto oficial. SkillPass no publica vacantes ni cobra por entrevista o contratación.
      Confirmarlo antes de la primera credencial real y de sumar empresas (el 25 dic no hay ninguna credencial; el
      botón sólo aparece en Talento verificado, a las 3 empresas y con los 3 estudiantes que ya están ahí), y no
      cobrar por esto sin preguntarlo.
    - Añadir al aviso la finalidad (recibir solicitudes de entrevista) y que, al aceptar, se comparte el correo con esa empresa.
    - Decir en los términos que la entrevista y lo que siga es entre la empresa y la persona, y que nadie puede cobrarle.
15. **Avisos de retos** (aviso, secciones 3 y 4; construido el 28 dic, **sin publicar**): cuando una empresa abre un
    reto, la plataforma compara lo que pide con el perfil de cada estudiante (competencias, intereses, carrera y
    horas) y avisa a quienes van con él, aquí y por correo. Dos decisiones:
    - Añadirlo al aviso como finalidad que la persona puede rechazar sin perder el servicio, y decir cómo: Mi SkillPass
      → Privacidad, o el enlace que trae cada correo.
    - Si hay que decir que esa comparación es automática. Son reglas fijas, explicadas en la página de cada reto, y no
      deciden nada: todos los estudiantes ven los mismos retos y pueden postularse. La empresa no sabe a quién se avisó.

## Pruebas

- Base de datos: `tests/database.test.ts`, «terms and privacy notice acceptance».
- App: `tests/unit/legal.test.ts` (configuración, textos en ambos idiomas, a quién se le pide, registro, aceptación).
- Navegador: `e2e/legal.spec.ts` (páginas, pie, traducción, casilla del registro). El bloqueo de cuentas reales
  se recorrió además en un navegador contra un Supabase simulado (ver QA-REPORT).
