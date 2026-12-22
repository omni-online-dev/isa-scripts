import { z } from "zod";
import { adminEmail, json } from "@/server/adminAuth";
import { INVITE_LIMITS, createInvite, getInviteStore, inviteStatus, type Invite } from "@/server/invites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z
  .object({
    role: z.enum(["agent", "admin"]),
    maxUses: z.number().int().positive(),
    days: z.number().int().positive().max(INVITE_LIMITS.maxDays),
  })
  .refine((body) => body.maxUses <= INVITE_LIMITS.maxUses[body.role]);

const summary = (invite: Invite, now: Date) => ({ ...invite, status: inviteStatus(invite, now) });

const unauthorized = () => json({ error: "No autorizado." }, 401);

/** Links creados, con su estado y quién entró con cada uno. */
export async function GET(request: Request) {
  if (!(await adminEmail(request))) return unauthorized();
  try {
    const now = new Date();
    return json({ invites: (await getInviteStore().list(20)).map((invite) => summary(invite, now)) });
  } catch (error) {
    console.error("[admin/invites]", error);
    return json({ error: "No se pudieron leer las invitaciones." }, 500);
  }
}

/** Crea un link. El token solo viaja en esta respuesta. */
export async function POST(request: Request) {
  const createdBy = await adminEmail(request);
  if (!createdBy) return unauthorized();
  const body = BodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return json(
      {
        error: `Revisa las cifras: hasta ${INVITE_LIMITS.maxUses.agent} operadores o ${INVITE_LIMITS.maxUses.admin} administradores, y ${INVITE_LIMITS.maxDays} días.`,
      },
      400,
    );
  }
  try {
    const { token, invite } = await createInvite(getInviteStore(), { ...body.data, createdBy });
    return json({ token, invite: summary(invite, new Date()) }, 201);
  } catch (error) {
    console.error("[admin/invites]", error);
    return json({ error: "No se pudo crear el link." }, 500);
  }
}

/** Anula un link: `?id=`. Quien ya entró conserva su acceso. */
export async function DELETE(request: Request) {
  if (!(await adminEmail(request))) return unauthorized();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{64}$/.test(id)) return json({ error: "Indica el link que quieres anular." }, 400);
  try {
    if (!(await getInviteStore().revoke(id, new Date().toISOString()))) return json({ error: "Ese link no existe." }, 404);
    return json({ ok: true });
  } catch (error) {
    console.error("[admin/invites]", error);
    return json({ error: "No se pudo anular el link." }, 500);
  }
}
