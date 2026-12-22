import { describe, expect, it } from "vitest";
import { MemoryInviteStore, createInvite, inviteIdOf, inviteStatus, type InviteRole } from "./invites";

const NOW = new Date("2026-12-22T09:00:00.000Z");
const later = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

const setup = async (role: InviteRole = "agent", maxUses = 2) => {
  const store = new MemoryInviteStore();
  const { token, invite } = await createInvite(store, { role, maxUses, days: 7, createdBy: "soporte@demo.es" }, NOW);
  const open = (email: string, now = NOW) => store.redeem(inviteIdOf(token), email, now);
  return { store, token, invite, open };
};

describe("invitaciones", () => {
  it("no guarda el token, solo su huella", async () => {
    const { store, token, invite } = await setup();
    expect(invite.id).toBe(inviteIdOf(token));
    expect(JSON.stringify(await store.list(10))).not.toContain(token);
  });

  it("da acceso con el rol del link y cuenta el uso", async () => {
    const { store, open } = await setup("admin");
    expect(await open("ana@demo.es")).toEqual({ ok: true, grant: "admin" });
    expect(store.users.get("ana@demo.es")).toEqual({ role: "admin", active: true });
    expect((await store.list(1))[0]?.usedBy).toEqual(["ana@demo.es"]);
  });

  it("deja de servir al llegar al tope de personas", async () => {
    const { store, open } = await setup("agent", 2);
    await open("a@demo.es");
    await open("b@demo.es");
    expect(await open("c@demo.es")).toEqual({ ok: false, reason: "full" });
    expect(store.users.has("c@demo.es")).toBe(false);
  });

  it("volver a abrirlo no gasta otro uso", async () => {
    const { store, open } = await setup();
    await open("a@demo.es");
    expect(await open("a@demo.es")).toEqual({ ok: true, grant: null });
    expect((await store.list(1))[0]?.usedBy).toEqual(["a@demo.es"]);
  });

  it("caduca y se puede anular", async () => {
    const { store, invite, open } = await setup();
    expect(await open("a@demo.es", later(7))).toEqual({ ok: false, reason: "expired" });
    await store.revoke(invite.id, NOW.toISOString());
    expect(await open("a@demo.es")).toEqual({ ok: false, reason: "revoked" });
  });

  it("un token que no existe no entra", async () => {
    const { store } = await setup();
    expect(await store.redeem(inviteIdOf("inventado"), "a@demo.es", NOW)).toEqual({ ok: false, reason: "invalid" });
  });

  it("quien fue quitado no recupera el acceso con el mismo link", async () => {
    const { store, open } = await setup();
    await open("a@demo.es");
    store.users.delete("a@demo.es");
    expect(await open("a@demo.es")).toEqual({ ok: false, reason: "removed" });
  });

  it("una cuenta desactivada no se reactiva", async () => {
    const { store, open } = await setup();
    store.users.set("a@demo.es", { role: "agent", active: false });
    expect(await open("a@demo.es")).toEqual({ ok: false, reason: "disabled" });
  });

  it("el link de operadores no baja a un administrador y el de administración sube a un operador", async () => {
    const agents = await setup("agent");
    agents.store.users.set("jefe@demo.es", { role: "admin", active: true });
    expect(await agents.open("jefe@demo.es")).toEqual({ ok: true, grant: null });
    expect(agents.store.users.get("jefe@demo.es")?.role).toBe("admin");

    const admins = await setup("admin");
    admins.store.users.set("lider@demo.es", { role: "agent", active: true });
    expect(await admins.open("lider@demo.es")).toEqual({ ok: true, grant: "admin" });
    expect(admins.store.users.get("lider@demo.es")?.role).toBe("admin");
  });

  it("resume el estado de cada link", async () => {
    const { invite } = await setup("agent", 1);
    expect(inviteStatus(invite, NOW)).toBe("active");
    expect(inviteStatus(invite, later(8))).toBe("expired");
    expect(inviteStatus({ ...invite, usedBy: ["a@demo.es"] }, NOW)).toBe("full");
    expect(inviteStatus({ ...invite, revokedAt: NOW.toISOString() }, NOW)).toBe("revoked");
  });
});
