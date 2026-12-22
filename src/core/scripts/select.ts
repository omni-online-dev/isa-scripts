/** Qué pestaña del documento toca según la clínica, el tratamiento y el tipo de llamada. */
import type { Clinic, Objection, ScriptRef, ScriptTab, TreatmentKey } from "../schema";

export const CALL_KINDS = ["primera", "confirmacion", "reprogramacion", "recontacto", "seguimiento", "ingles"] as const;
export type CallKind = (typeof CALL_KINDS)[number];

export const CALL_KIND_LABELS: Record<CallKind, string> = {
  primera: "Primera llamada",
  confirmacion: "Confirmación",
  reprogramacion: "Reprogramación",
  recontacto: "Recontacto",
  seguimiento: "Tras la visita",
  ingles: "In English",
};

/** Guiones comunes a todas las clínicas: se reconocen por el título de la pestaña. */
const SHARED: Partial<Record<CallKind, RegExp>> = {
  confirmacion: /confirmaci[oó]n/i,
  reprogramacion: /reprogramaci[oó]n/i,
  recontacto: /recontacto/i,
  seguimiento: /feedback|seguimiento/i,
  ingles: /simplified|english/i,
};

export function scriptRefFor(clinic: Clinic, treatment: TreatmentKey | null): ScriptRef | null {
  return (
    clinic.scripts.find((s) => treatment && s.treatments.includes(treatment)) ??
    clinic.scripts.find((s) => !s.treatments.length) ??
    // Un solo guion nombrando otro tratamiento («Selectivo Implantes») no vale para el resto.
    (treatment ? null : (clinic.scripts[0] ?? null))
  );
}

export interface Selection {
  tab: ScriptTab | null;
  ref: ScriptRef | null;
  /** Aviso cuando no hay guion que mostrar o no es el que indica la Master. */
  notice: string | null;
  objections: Objection[];
  /** true: las objeciones son las generales del tratamiento, no las de este guion. */
  generalObjections: boolean;
}

/**
 * Objeciones generales: el primer guion completo del tratamiento que las tenga. Solo hay
 * generales de implantes y ortodoncia; las de uno no sirven para otro tratamiento.
 */
function generalObjections(tabs: ScriptTab[], treatment: TreatmentKey | null): Objection[] {
  if (treatment !== "implantes" && treatment !== "ortodoncia") return [];
  const word = new RegExp(`^${treatment}`, "i");
  return tabs.find((t) => word.test(t.title) && t.objections.length)?.objections ?? [];
}

/**
 * Dirección de la pestaña en Google Docs. La Master solo enlaza los guiones de cada
 * clínica; los comunes (confirmación, inglés…) viven en el mismo documento.
 */
export function sourceUrl(tab: ScriptTab, clinics: Clinic[], tabs: ScriptTab[]): string | null {
  const known = new Set(tabs.map((t) => t.id));
  const refs = clinics
    .flatMap((c) => c.scripts)
    .filter((ref) => ref.url?.startsWith("https://docs.google.com/document/") && ref.tabId && known.has(ref.tabId));
  const own = refs.find((ref) => ref.tabId === tab.id);
  if (own) return own.url;
  const base = refs[0]?.url?.split(/[?#]/)[0];
  return base ? `${base}?tab=${tab.id}` : null;
}

export function selectScript(
  clinic: Clinic,
  treatment: TreatmentKey | null,
  kind: CallKind,
  tabs: ScriptTab[],
): Selection {
  const shared = SHARED[kind];
  const ref = shared ? null : scriptRefFor(clinic, treatment);
  const tab = shared
    ? (tabs.find((t) => shared.test(t.title)) ?? null)
    : (tabs.find((t) => t.id === ref?.tabId) ?? null);

  let notice: string | null = null;
  if (!tab) {
    if (shared) notice = `El documento de guiones no tiene la pestaña de «${CALL_KIND_LABELS[kind]}».`;
    else if (ref?.url && !ref.tabId && !clinic.treatments.length) notice = "Esta clínica tiene su propio documento de guion.";
    else if (!ref) notice = "La Master no asigna un guion a esta clínica para este tratamiento.";
    else notice = `La Master indica «${ref.label}», pero el enlace no lleva a ninguna pestaña del documento. Ábrelo a mano o avisa a tu responsable.`;
  }

  const own = tab?.objections ?? [];
  const objections = own.length ? own : generalObjections(tabs, treatment);
  return { tab, ref, notice, objections, generalObjections: !own.length && objections.length > 0 };
}
