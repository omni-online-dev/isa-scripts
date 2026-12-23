# ADR 0008 · Promoción, criterios, ASNEF y nota de cita

**Estado:** aplicado (23/12/2026). Sale de la revisión de Operaciones previa al lanzamiento.

## Decisión

- **Digestivo (SIBO)** se retira de la app (`RETIRED_TREATMENTS`). Una clínica que solo tenga servicios retirados no se publica, aunque siga en la Master. La clave se conserva en el esquema para poder leer versiones antiguas.
- **Ubicación:** se muestra todo lo que sigue al código postal («Moncada, Valencia»), también en el hueco `[Ciudad]` de los guiones.
- **Promoción:** las frases sobre cómo trabaja la clínica («Realizan carga inmediata…») pasan a «Notas operativas» y no entran en `[promoción]`.
- **«Quién cualifica»** no se muestra como paso: repite los criterios de la Master. Lo que solo diga el guion se añade a la tarjeta de criterios.
- **ASNEF:** se pregunta si los criterios de financiación del tratamiento dicen «No ASNEF».
- **Nota de cita:** el operador marca las respuestas y copia un texto para HighLevel. Las opciones y los requisitos se leen de los criterios de financiación y de la columna «Ayuda». Con datos sin completar o criterios incumplidos no se puede copiar.

Todo se calcula en la interfaz con `src/core/scripts/criteria.ts` y `note.ts`: ni el esquema ni lo publicado en Firestore cambian.

## Consecuencias

- La lectura depende de cómo se escriban las celdas: «DNI: Nómina, Pensión…, + No ASNEF». El texto original sigue siempre a la vista en «Clave».
- Los requisitos («+ 1 año de antigüedad») no se comprueban solos: se muestran literales y el operador indica si se cumplen.
- La nota no se guarda ni se envía: vive en la pantalla y se pierde al cambiar de clínica.
