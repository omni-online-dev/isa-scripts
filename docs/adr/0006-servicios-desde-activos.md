# ADR 0006 · Los servicios de cada clínica salen de «Activos»

**Estado:** aplicado (22/12/2026). Cambia en parte el ADR 0004.

## Contexto

Las pestañas «Copia de…» nombran tratamientos que la clínica no tiene contratados (horarios, guiones o promociones antiguas). La app los mostraba como servicios.

## Decisión

- Los servicios salen de «Activos», columna «Clínica - Tratamiento»: «Clínica - Servicio (Razón social)».
- Es la **única** columna que se lee de esa hoja (`SERVICE_COLUMNS`), y solo se publican los tratamientos, nunca el texto.
- Una fila sin guion es un caso especial: la clínica queda sin servicios y usa su guion o documento propio.
- Se cuentan todas las filas, también las de clínicas en pausa: el estado de la campaña no se lee.
- Las filas se unen a «Copia de Información clínicas» por el nombre (`matchClinic`). Lo que no casa queda como incidencia (`service_without_clinic`, `not_in_services`).
- Una clínica que no sale en «Activos» conserva los tratamientos que indiquen las «Copia de…».

## Consecuencias

- Cambiar el nombre de una clínica en una sola de las dos pestañas rompe la unión; se ve en las incidencias.
- Si falta la pestaña «Activos» o su columna, no se publica.
