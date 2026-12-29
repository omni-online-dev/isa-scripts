# ADR 0004 · Fuente de datos: las dos pestañas «Copia de…» y el documento de guiones

**Estado:** aplicado (21/12/2026). Sustituye a los ADR 0001 y 0002.

## Contexto

La app leía `Activos` y `'Horarios '`. Esa segunda pestaña mezcla datos y horarios en un formato libre que solo entienden quienes la usan a diario. Operaciones separó su contenido en dos tablas, «Copia de Información clínicas» y «Copia de Horarios», y los guiones viven en un documento de Google Docs con una pestaña por guion.

## Decisión

- La app lee **solo** las dos pestañas «Copia de…», unidas por la columna **ID**, y el documento de guiones (`SCRIPTS_DOCUMENT_ID`).
- El texto de los guiones ya no está escrito en el código. La app lo toma del documento y rellena sus huecos («[Clínica]», «[promoción]», «[Dirección corta]»…). Cambiar un guion es cambiar el documento.
- Qué guion toca en la primera llamada lo dice la columna «Enlace del script» (`?tab=t.…`). Los de confirmación, reprogramación, recontacto, visita e inglés se reconocen por el título de la pestaña.
- Las columnas publicadas son las de `INFO_COLUMNS` y `SCHEDULE_COLUMNS` (`src/core/master/mapping.ts`).

## Cambio en la lista blanca

A petición de Operaciones ahora **sí** se publican las notas, los criterios de formulario de los media buyers, sus enlaces y la información para el MB. El ADR 0002 lo prohibía.

Las notas pueden incluir usuarios y contraseñas de agendas externas. La interfaz oculta las contraseñas hasta que se pulsa para verlas, pero **viajan a Firestore y al navegador** de cualquier persona autorizada. Ocultarlas en pantalla no es una medida de seguridad.

## Consecuencias

- Las dos pestañas no tienen estado de campaña (pausa, presupuesto agotado, vacaciones), que estaba en `Activos`. La app ya no avisa de clínicas pausadas. Para recuperarlo hace falta una columna de estado.
- Un enlace de guion que apunte a una pestaña inexistente no bloquea: queda como incidencia `script_tab_not_found` y la pantalla lo avisa.
- Las pestañas se reconocen por su nombre. **Actualizado el 29/12/2026:** Operaciones quita el prefijo «Copia de». Se aceptan los nombres con y sin prefijo, con preferencia por el nombre sin él. Como la hoja antigua también se llama «Horarios», la pestaña debe tener además las columnas obligatorias («ID», «Tratamiento», «Lunes»).
- El proyecto necesita activadas las API de Sheets, Docs y Drive, y la cuenta de servicio del backend debe poder leer la Master y el documento.
