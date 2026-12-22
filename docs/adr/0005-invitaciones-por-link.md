# ADR 0005 — Invitaciones por link

## Contexto

Dar de alta al equipo correo a correo en `/admin` no compensa.

## Decisión

Quien administra crea en `/admin` un link para **Operadores** (`agent`) o **Administración** (`admin`).
Quien lo abre entra con Google y el servidor crea su documento en `users/{correo}`.

- Cada link tiene un máximo de personas (25 operadores o 3 administradores por defecto) y caduca (7 días por defecto). Se puede anular.
- El link admite cualquier cuenta de Google con correo verificado. No se limita por dominio: quien tenga el link puede entrar mientras siga activo.
- Solo se guarda la huella del token (`invites/{sha256}`). El link no se puede volver a mostrar.
- `invites/` queda fuera de `firestore.rules`: solo el servidor la lee y la escribe.
- Un link no actúa dos veces sobre la misma persona: a quien se le quita el acceso o se le baja el rol no lo recupera con el mismo link. Sí podría con otro link activo que tenga, así que conviene anularlos cuando el equipo ya esté dentro.
- Un link nunca baja un rol ni reactiva una cuenta desactivada.

El alta por correo sigue disponible.
