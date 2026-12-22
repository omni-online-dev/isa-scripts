# ADR 0007 · Asignar guiones desde Administración

**Estado:** aplicado (22/12/2026).

## Decisión

- En Administración se puede elegir qué pestaña del documento usa cada clínica y servicio en la primera llamada. El texto del guion se sigue editando solo en Google Docs.
- La elección se guarda en `env/{ns}/meta/scriptLinks` (solo servidor) y la sincronización la aplica encima del enlace de la Master (`applyScriptLinks`).
- Manda sobre la Master hasta que se vuelve a «lo que diga la Master».
- Si la pestaña elegida se borra del documento, se usa el enlace de la Master y queda como incidencia.

## Consecuencias

- La Master puede decir un guion y la app mostrar otro: la pantalla de Administración es donde se ve.
- Restaurar una versión recupera las asignaciones de aquel momento hasta la siguiente sincronización.
