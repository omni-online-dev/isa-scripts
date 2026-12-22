"use client";

import { Link2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CopyButton, Tag, type Tone } from "@/components/ui/bits";
import { useApi } from "@/lib/adminApi";
import type { Role } from "@/lib/auth";
import { firebaseEnabled } from "@/lib/firebase";
import { formatDateTime } from "@/lib/text";

interface Invite {
  id: string;
  role: Role;
  maxUses: number;
  usedBy: string[];
  expiresAt: string;
  status: "active" | "expired" | "full" | "revoked";
}

const STATUS: Record<Invite["status"], { label: string; tone: Tone }> = {
  active: { label: "Activo", tone: "emerald" },
  full: { label: "Completo", tone: "slate" },
  expired: { label: "Caducado", tone: "amber" },
  revoked: { label: "Anulado", tone: "red" },
};

const ROLE_NAME: Record<Role, string> = { agent: "Operadores", admin: "Administración" };

/** Cifras de partida para el equipo actual; se pueden cambiar antes de crear el link. */
const DEFAULT_USES: Record<Role, number> = { agent: 25, admin: 3 };

const fieldClass =
  "mt-1 block h-10 rounded-lg border border-line bg-white px-3 text-sm font-normal shadow-sm outline-none focus:border-omni focus:ring-2 focus:ring-cyan-100";

export function InvitesSection() {
  const call = useApi();
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("agent");
  const [maxUses, setMaxUses] = useState(String(DEFAULT_USES.agent));
  const [days, setDays] = useState("7");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ role: Role; url: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setInvites((await call("/api/admin/invites")).invites);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron leer las invitaciones.");
    }
  }, [call]);

  useEffect(() => {
    // Carga inicial: sincroniza la pantalla con el servidor.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { token } = await call("/api/admin/invites", {
        method: "POST",
        body: JSON.stringify({ role, maxUses: Number(maxUses), days: Number(days) }),
      });
      // El token va tras «#»: el navegador no lo envía al servidor y no queda en sus registros.
      setCreated({ role, url: `${window.location.origin}/invitacion#${token}` });
      await load();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo crear el link.");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (invite: Invite) => {
    if (!window.confirm("¿Anular este link? Quien ya entró conserva su acceso.")) return;
    try {
      await call(`/api/admin/invites?id=${invite.id}`, { method: "DELETE" });
      setCreated(null);
      await load();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo anular el link.");
    }
  };

  return (
    <section className="card p-6" aria-labelledby="admin-invites">
      <h2 id="admin-invites" className="text-base font-semibold text-slate-900">
        Invitar con un link
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Un mismo link sirve para todo el grupo: cada persona lo abre y entra con su cuenta de Google.
      </p>
      {!firebaseEnabled && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Modo local: los links son de prueba y no dan acceso a nadie.
        </p>
      )}

      <form onSubmit={create} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-slate-700">
          Para
          <select
            value={role}
            onChange={(event) => {
              const next = event.target.value as Role;
              setRole(next);
              setMaxUses(String(DEFAULT_USES[next]));
            }}
            className={fieldClass}
          >
            <option value="agent">Operadores</option>
            <option value="admin">Administración</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Máximo de personas
          <input
            type="number"
            required
            min={1}
            max={role === "admin" ? 10 : 50}
            value={maxUses}
            onChange={(event) => setMaxUses(event.target.value)}
            className={`${fieldClass} w-36`}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Caduca en (días)
          <input
            type="number"
            required
            min={1}
            max={30}
            value={days}
            onChange={(event) => setDays(event.target.value)}
            className={`${fieldClass} w-32`}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Link2 aria-hidden className="size-4" />
          Crear link
        </button>
      </form>
      {role === "admin" && (
        <p className="mt-3 text-sm text-amber-800">
          Quien abra este link podrá gestionar personas y restaurar versiones. Envíalo en privado.
        </p>
      )}

      {created && (
        <div className="mt-4 rounded-lg border border-cyan-200 bg-cyan-50 p-3">
          <p className="text-sm font-medium text-slate-900">Link para {ROLE_NAME[created.role]}</p>
          <div className="mt-2 flex items-center gap-2">
            <input
              readOnly
              value={created.url}
              aria-label="Link de invitación"
              onFocus={(event) => event.target.select()}
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-white px-3 font-mono text-[13px] text-slate-800"
            />
            <CopyButton text={created.url} label="Copiar" className="bg-white" />
          </div>
          <p className="mt-2 text-xs text-slate-600">Cópialo ahora: por seguridad no se vuelve a mostrar.</p>
        </div>
      )}

      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {invites && invites.length > 0 && (
        <ul className="mt-4 divide-y divide-line">
          {invites.map((invite) => (
            <li key={invite.id} className="py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="w-32 font-medium text-slate-900">{ROLE_NAME[invite.role]}</span>
                <Tag tone={STATUS[invite.status].tone}>{STATUS[invite.status].label}</Tag>
                <span className="tabular-nums text-slate-600">
                  {invite.usedBy.length} de {invite.maxUses}
                </span>
                <span className="text-slate-500">Caduca: {formatDateTime(invite.expiresAt)}</span>
                {invite.status !== "revoked" && invite.status !== "expired" && (
                  <button
                    type="button"
                    onClick={() => revoke(invite)}
                    className="ml-auto inline-flex h-9 items-center rounded-lg border border-line bg-white px-3 font-medium text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    Anular
                  </button>
                )}
              </div>
              {invite.usedBy.length > 0 && <p className="mt-1 break-words text-slate-500">{invite.usedBy.join(", ")}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
