/** Pestañas elegidas en Administración: mandan sobre el enlace de la Master. */
import type { Clinic, ScriptRef, ScriptTab, TreatmentKey } from "../schema";

/** El servicio de una clínica, o «general» cuando no tiene servicios. */
export type ScriptSlot = TreatmentKey | "general";

/** clinicId → servicio → pestaña del documento de guiones. */
export type ScriptLinks = Record<string, Partial<Record<ScriptSlot, string>>>;

export const slotsOf = (clinic: Pick<Clinic, "treatments">): ScriptSlot[] =>
  clinic.treatments.length ? clinic.treatments : ["general"];

export interface BrokenLink {
  clinic: Clinic;
  slot: ScriptSlot;
}

/** Quita de los enlaces de la Master el servicio que se ha reasignado. */
function without(refs: ScriptRef[], slot: ScriptSlot): ScriptRef[] {
  if (slot === "general") return refs.filter((ref) => ref.treatments.length);
  return refs.flatMap((ref) => {
    if (!ref.treatments.includes(slot)) return [ref];
    const treatments = ref.treatments.filter((t) => t !== slot);
    // Sin tratamientos valdría para todos: un enlace que se queda vacío se descarta.
    return treatments.length ? [{ ...ref, treatments }] : [];
  });
}

export function applyScriptLinks(
  clinics: Clinic[],
  links: ScriptLinks,
  tabs: ScriptTab[],
  documentId?: string | null,
): { clinics: Clinic[]; broken: BrokenLink[] } {
  const byId = new Map(tabs.map((tab) => [tab.id, tab]));
  const broken: BrokenLink[] = [];

  const result = clinics.map((clinic) => {
    const chosen = links[clinic.id];
    if (!chosen) return clinic;
    let scripts = clinic.scripts;
    let replaced = 0;
    // Un servicio que la clínica ya no tiene se ignora, pero la elección se conserva.
    for (const slot of slotsOf(clinic)) {
      const tabId = chosen[slot];
      if (!tabId) continue;
      const tab = byId.get(tabId);
      if (!tab) {
        broken.push({ clinic, slot });
        continue;
      }
      const url = documentId ? `https://docs.google.com/document/d/${documentId}/edit?tab=${tabId}` : null;
      const ref = { label: tab.title, treatments: slot === "general" ? [] : [slot], tabId, url };
      scripts = [ref, ...without(scripts, slot)];
      replaced++;
    }
    // Con todos los servicios elegidos, el enlace común de la Master ya no se usa.
    if (replaced && replaced === clinic.treatments.length) {
      scripts = scripts.filter((ref) => ref.treatments.length);
    }
    return replaced ? { ...clinic, scripts } : clinic;
  });

  return { clinics: result, broken };
}
