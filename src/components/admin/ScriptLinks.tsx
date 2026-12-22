"use client";

import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useApi } from "@/lib/adminApi";
import { fold } from "@/lib/text";
import { cn } from "@/lib/utils";

interface Slot {
  key: string;
  label: string;
  tabId: string | null;
  assigned: string | null;
}

interface Data {
  tabs: { id: string; title: string }[];
  clinics: { id: string; name: string; slots: Slot[] }[];
}

const fieldClass =
  "h-10 rounded-lg border border-line bg-white px-3 text-sm font-normal shadow-sm outline-none focus:border-omni focus:ring-2 focus:ring-cyan-100 disabled:opacity-60";

export function ScriptLinksSection() {
  const call = useApi();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await call("/api/admin/script-links"));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron leer los guiones.");
    }
  }, [call]);

  useEffect(() => {
    // Carga inicial: sincroniza la pantalla con el servidor.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const assign = async (clinic: Data["clinics"][number], slot: Slot, tabId: string) => {
    setSaving(`${clinic.id}:${slot.key}`);
    try {
      const { published } = await call("/api/admin/script-links", {
        method: "POST",
        body: JSON.stringify({ clinicId: clinic.id, slot: slot.key, tabId: tabId || null }),
      });
      if (published) toast.success(`Guion de ${clinic.name} actualizado.`);
      else toast.warning("Guardado, pero aún sin publicar. Revisa las incidencias.");
      await load();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "No se pudo guardar.");
    } finally {
      setSaving(null);
    }
  };

  const missing = data?.clinics.filter((c) => c.slots.some((s) => !s.tabId)).length ?? 0;
  const visible = data?.clinics.filter(
    (c) => fold(c.name).includes(fold(query)) && (!onlyMissing || c.slots.some((s) => !s.tabId)),
  );

  return (
    <section className="card p-6" aria-labelledby="admin-scripts">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="admin-scripts" className="text-base font-semibold text-slate-900">
            Guiones por clínica
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Elige qué pestaña del documento usa cada servicio en la primera llamada. Lo que elijas aquí manda sobre la Master.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-medium text-slate-700 shadow-sm hover:border-slate-300"
        >
          <RefreshCw aria-hidden className="size-4" />
          Actualizar lista
        </button>
      </div>

      {error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!data && !error && <p className="mt-4 text-sm text-slate-500">Cargando…</p>}
      {data && data.clinics.length === 0 && (
        <p className="mt-4 text-sm text-slate-500">Todavía no se ha sincronizado. Pulsa «Sincronizar ahora» y actualiza la lista.</p>
      )}

      {data && data.clinics.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar clínica"
              aria-label="Buscar clínica"
              className={cn(fieldClass, "min-w-0 flex-1")}
            />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} />
              Solo sin guion ({missing})
            </label>
          </div>

          <ul className="mt-3 max-h-[28rem] divide-y divide-line overflow-y-auto">
            {visible?.map((clinic) => (
              <li key={clinic.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
                <p className="w-64 min-w-0 pt-2 text-sm font-medium text-slate-900">{clinic.name}</p>
                <div className="min-w-0 flex-1 space-y-2">
                  {clinic.slots.map((slot) => (
                    <label key={slot.key} className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                      <span className="w-28">{slot.label}</span>
                      <select
                        value={slot.assigned ?? ""}
                        disabled={saving !== null}
                        onChange={(event) => void assign(clinic, slot, event.target.value)}
                        className={cn(fieldClass, "min-w-0 flex-1", !slot.tabId && "border-amber-300 bg-amber-50 text-amber-900")}
                      >
                        <option value="">
                          {slot.assigned
                            ? "Volver a lo que diga la Master"
                            : `Según la Master: ${data.tabs.find((t) => t.id === slot.tabId)?.title ?? "sin guion"}`}
                        </option>
                        {slot.assigned && !data.tabs.some((t) => t.id === slot.assigned) && (
                          <option value={slot.assigned}>Pestaña borrada del documento</option>
                        )}
                        {data.tabs.map((tab) => (
                          <option key={tab.id} value={tab.id}>
                            {tab.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </li>
            ))}
            {visible?.length === 0 && <li className="py-6 text-center text-sm text-slate-500">Ninguna clínica coincide.</li>}
          </ul>
        </>
      )}
    </section>
  );
}
