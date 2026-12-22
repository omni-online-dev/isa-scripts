"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LoadingScreen, MessageScreen } from "@/components/AppShell";
import { useApi } from "@/lib/adminApi";
import { useAuth } from "@/lib/auth";

const primaryClass =
  "inline-flex h-11 w-full items-center justify-center rounded-lg bg-omni px-4 font-medium text-white shadow-sm transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-60";

/** Destino de los links de invitación: `/invitacion#<token>`. */
export default function InvitationPage() {
  const { state, signIn, signOut } = useAuth();
  const call = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state.status === "loading") return <LoadingScreen />;

  if (state.status === "ready" && state.local) {
    return (
      <MessageScreen title="Invitaciones no disponibles">
        <p>En modo local no hay inicio de sesión.</p>
      </MessageScreen>
    );
  }

  const accept = async () => {
    const token = window.location.hash.slice(1);
    if (!token) return setError("Al link le falta una parte. Cópialo entero y vuelve a abrirlo.");
    setBusy(true);
    setError(null);
    try {
      await call("/api/invites/accept", { method: "POST", body: JSON.stringify({ token }) });
      // Recarga completa para que la app vuelva a leer el acceso recién dado.
      window.location.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo activar el acceso.");
      setBusy(false);
    }
  };

  return (
    <MessageScreen title="Te han invitado a OmniScripts ISA">
      {state.status === "signedOut" ? (
        <>
          <p>Entra con tu cuenta de Google para activar el acceso.</p>
          <button
            type="button"
            onClick={() =>
              signIn().catch(() => toast.error("No se pudo abrir Google. Abre el link en Chrome o Edge y vuelve a intentarlo."))
            }
            className={primaryClass}
          >
            Entrar con Google
          </button>
        </>
      ) : (
        <>
          <p>
            Vas a entrar como <span className="font-medium text-slate-900">{state.email}</span>.
          </p>
          <button type="button" onClick={accept} disabled={busy} className={primaryClass}>
            {busy ? "Activando…" : "Aceptar invitación"}
          </button>
          <button type="button" onClick={signOut} className="font-medium text-omni hover:underline">
            Usar otra cuenta
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">
          {error}
        </p>
      )}
    </MessageScreen>
  );
}
