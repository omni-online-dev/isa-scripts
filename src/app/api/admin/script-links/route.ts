import { z } from "zod";
import { TREATMENT_LABELS, TreatmentKeySchema } from "@/core/schema";
import { scriptRefFor, slotsOf } from "@/core/scripts";
import { adminEmail, json } from "@/server/adminAuth";
import { getMasterSource } from "@/server/master/source";
import { getClinicStore } from "@/server/store";
import { publishScriptLink } from "@/server/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cada clínica publicada con la pestaña que usa cada servicio y las que hay para elegir. */
export async function GET(request: Request) {
  if (!(await adminEmail(request))) return json({ error: "No autorizado." }, 401);
  try {
    const store = getClinicStore();
    const [current, links] = await Promise.all([store.getCurrent(), store.getScriptLinks()]);
    const tabs = current?.scripts.map(({ id, title }) => ({ id, title })) ?? [];
    const known = new Set(tabs.map((t) => t.id));
    const clinics = (current?.clinics ?? [])
      .map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
        slots: slotsOf(clinic).map((slot) => {
          const tabId = scriptRefFor(clinic, slot === "general" ? null : slot)?.tabId;
          return {
            key: slot,
            label: slot === "general" ? "Guion" : TREATMENT_LABELS[slot],
            /** Pestaña que ven hoy los agentes, o null si no ven ninguna. */
            tabId: tabId && known.has(tabId) ? tabId : null,
            assigned: links[clinic.id]?.[slot] ?? null,
          };
        }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
    return json({ tabs, clinics });
  } catch (error) {
    console.error("[admin/script-links]", error);
    return json({ error: "No se pudieron leer los guiones." }, 500);
  }
}

const BodySchema = z.object({
  clinicId: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  slot: z.union([TreatmentKeySchema, z.literal("general")]),
  /** null: volver a lo que diga la Master. */
  tabId: z.string().min(1).nullable(),
});

export async function POST(request: Request) {
  if (!(await adminEmail(request))) return json({ error: "No autorizado." }, 401);
  const body = BodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ error: "Elige una clínica y una pestaña." }, 400);
  const { clinicId, slot, tabId } = body.data;
  try {
    const store = getClinicStore();
    const current = await store.getCurrent();
    const clinic = current?.clinics.find((c) => c.id === clinicId);
    if (!clinic || !slotsOf(clinic).includes(slot)) return json({ error: "Esa clínica ya no tiene ese servicio." }, 404);
    if (tabId && !current?.scripts.some((s) => s.id === tabId)) return json({ error: "Esa pestaña ya no existe." }, 404);
    const published = await publishScriptLink({ source: getMasterSource(), store }, clinicId, slot, tabId);
    return json({ published });
  } catch (error) {
    console.error("[admin/script-links]", error);
    return json({ error: "No se pudo guardar." }, 500);
  }
}
