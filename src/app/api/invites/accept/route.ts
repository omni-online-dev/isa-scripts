import { z } from "zod";
import { json } from "@/server/adminAuth";
import { getAdminAuth, projectId } from "@/server/firebaseAdmin";
import { getInviteStore, inviteIdOf, type Redemption } from "@/server/invites";
import { bearerToken } from "@/server/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({ token: z.string().min(16).max(128) });

type Reason = Extract<Redemption, { ok: false }>["reason"];

const REASONS: Record<Reason, string> = {
  invalid: "Este link no es válido. Comprueba que lo has copiado entero.",
  revoked: "Este link se ha anulado. Pide uno nuevo.",
  expired: "Este link ha caducado. Pide uno nuevo.",
  full: "Este link ya lo ha usado el máximo de personas. Pide uno nuevo.",
  disabled: "Tu cuenta está desactivada. Habla con Soporte.",
  removed: "Se te quitó el acceso. Habla con Soporte.",
};

/**
 * La única ruta que usa alguien sin acceso todavía: exige una sesión de Google verificada
 * y el token del link. El correo sale de la sesión, nunca del cuerpo de la petición.
 */
export async function POST(request: Request) {
  if (!projectId()) return json({ error: "Las invitaciones no funcionan en modo local." }, 400);

  const idToken = bearerToken(request.headers.get("authorization"));
  const decoded = idToken ? await getAdminAuth().verifyIdToken(idToken).catch(() => null) : null;
  const email = decoded?.email?.toLowerCase();
  if (!email || decoded?.email_verified !== true) return json({ error: "Entra con tu cuenta de Google." }, 401);

  const body = BodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ error: REASONS.invalid }, 400);

  try {
    const result = await getInviteStore().redeem(inviteIdOf(body.data.token), email, new Date());
    return result.ok ? json({ ok: true }) : json({ error: REASONS[result.reason] }, 403);
  } catch (error) {
    console.error("[invites/accept]", error);
    return json({ error: "No se pudo activar el acceso. Inténtalo de nuevo." }, 500);
  }
}
