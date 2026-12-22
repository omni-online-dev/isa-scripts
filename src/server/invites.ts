import { createHash, randomBytes } from "crypto";
import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb, projectId } from "./firebaseAdmin";

export type InviteRole = "agent" | "admin";

/**
 * Invitación por link. Se guarda en `invites/{huella del token}`: el token del link no se
 * almacena, así que leer la base de datos no permite entrar.
 */
export interface Invite {
  id: string;
  role: InviteRole;
  maxUses: number;
  /** Correos que entraron con este link. */
  usedBy: string[];
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

/** Documento de `users/{correo}`. */
export interface AccessRecord {
  role?: string;
  active?: boolean;
}

export type InviteStatus = "active" | "expired" | "full" | "revoked";

/** Tope de personas y días por link. El de administración es corto a propósito. */
export const INVITE_LIMITS = { maxUses: { agent: 50, admin: 10 }, maxDays: 30 } as const;

export const inviteIdOf = (token: string): string => createHash("sha256").update(token).digest("hex");

export function inviteStatus(invite: Invite, now: Date): InviteStatus {
  if (invite.revokedAt) return "revoked";
  if (Date.parse(invite.expiresAt) <= now.getTime()) return "expired";
  if (invite.usedBy.length >= invite.maxUses) return "full";
  return "active";
}

export type Redemption =
  /** Se le da acceso con `role` y cuenta como un uso del link. */
  | { ok: true; grant: InviteRole }
  /** Ya tenía ese acceso o uno mayor: no se cambia nada ni se gasta un uso. */
  | { ok: true; grant: null }
  | { ok: false; reason: "invalid" | "revoked" | "expired" | "full" | "disabled" | "removed" };

/** Qué pasa cuando `email` abre el link. No escribe nada. */
export function redemption(
  invite: Invite | undefined,
  access: AccessRecord | undefined,
  email: string,
  now: Date,
): Redemption {
  if (!invite) return { ok: false, reason: "invalid" };
  if (access?.active === false) return { ok: false, reason: "disabled" };
  // Un link nunca actúa dos veces sobre la misma persona: si después se le quitó el acceso
  // o se le bajó el rol, abrirlo otra vez no lo deshace.
  if (invite.usedBy.includes(email)) return access ? { ok: true, grant: null } : { ok: false, reason: "removed" };
  if (access && (access.role === "admin" || invite.role === "agent")) return { ok: true, grant: null };

  const status = inviteStatus(invite, now);
  return status === "active" ? { ok: true, grant: invite.role } : { ok: false, reason: status };
}

export interface InviteStore {
  create(invite: Invite): Promise<void>;
  /** De la más reciente a la más antigua. */
  list(limit: number): Promise<Invite[]>;
  /** false si no existe. */
  revoke(id: string, at: string): Promise<boolean>;
  /** Comprueba el link y da el acceso en una sola operación: el tope de usos no se puede saltar. */
  redeem(id: string, email: string, now: Date): Promise<Redemption>;
}

/** Para tests y para desarrollo local sin credenciales. No persiste nada. */
export class MemoryInviteStore implements InviteStore {
  private readonly invites = new Map<string, Invite>();
  readonly users = new Map<string, AccessRecord>();

  async create(invite: Invite): Promise<void> {
    this.invites.set(invite.id, structuredClone(invite));
  }

  async list(limit: number): Promise<Invite[]> {
    return structuredClone([...this.invites.values()].reverse().slice(0, limit));
  }

  async revoke(id: string, at: string): Promise<boolean> {
    const invite = this.invites.get(id);
    if (!invite) return false;
    invite.revokedAt ??= at;
    return true;
  }

  async redeem(id: string, email: string, now: Date): Promise<Redemption> {
    const invite = this.invites.get(id);
    const result = redemption(invite, this.users.get(email), email, now);
    if (invite && result.ok && result.grant) {
      this.users.set(email, { role: result.grant, active: true });
      invite.usedBy.push(email);
    }
    return result;
  }
}

/** `invites/` no aparece en firestore.rules: solo el servidor puede leerla o escribirla. */
export class FirestoreInviteStore implements InviteStore {
  constructor(private readonly db: Firestore) {}

  private get invites() {
    return this.db.collection("invites");
  }

  async create(invite: Invite): Promise<void> {
    await this.invites.doc(invite.id).create(invite);
  }

  async list(limit: number): Promise<Invite[]> {
    const found = await this.invites.orderBy("createdAt", "desc").limit(limit).get();
    return found.docs.map((doc) => doc.data() as Invite);
  }

  async revoke(id: string, at: string): Promise<boolean> {
    const ref = this.invites.doc(id);
    return this.db.runTransaction(async (tx) => {
      const invite = (await tx.get(ref)).data() as Invite | undefined;
      if (!invite) return false;
      if (!invite.revokedAt) tx.update(ref, { revokedAt: at });
      return true;
    });
  }

  async redeem(id: string, email: string, now: Date): Promise<Redemption> {
    const inviteRef = this.invites.doc(id);
    const userRef = this.db.collection("users").doc(email);
    return this.db.runTransaction(async (tx) => {
      const [inviteDoc, userDoc] = await tx.getAll(inviteRef, userRef);
      const invite = inviteDoc?.data() as Invite | undefined;
      const result = redemption(invite, userDoc?.data(), email, now);
      if (invite && result.ok && result.grant) {
        // Solo `role` y `active`: son los campos que admiten las reglas al editar desde /admin.
        tx.set(userRef, { role: result.grant, active: true });
        tx.update(inviteRef, { usedBy: [...invite.usedBy, email] });
      }
      return result;
    });
  }
}

/** Crea el link. El token solo existe en la respuesta: no se puede recuperar después. */
export async function createInvite(
  store: InviteStore,
  input: { role: InviteRole; maxUses: number; days: number; createdBy: string },
  now: Date = new Date(),
): Promise<{ token: string; invite: Invite }> {
  const token = randomBytes(24).toString("base64url");
  const invite: Invite = {
    id: inviteIdOf(token),
    role: input.role,
    maxUses: input.maxUses,
    usedBy: [],
    createdBy: input.createdBy,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + input.days * 24 * 60 * 60 * 1000).toISOString(),
    revokedAt: null,
  };
  await store.create(invite);
  return { token, invite };
}

let store: InviteStore | undefined;

/** Mismo criterio que `getClinicStore`: Firestore si hay proyecto; si no, memoria. */
export function getInviteStore(env: NodeJS.ProcessEnv = process.env): InviteStore {
  if (store) return store;
  const memory = env.STORE?.trim() === "memory" || !projectId(env);
  store = memory ? new MemoryInviteStore() : new FirestoreInviteStore(getAdminDb());
  return store;
}
