/**
 * Nota de cita para pegar en HighLevel. Función pura: recibe lo que ha marcado el operador
 * y los criterios de la clínica, y devuelve el texto y lo que falta o no se cumple.
 */
import type { TreatmentKey } from "../schema";
import { TREATMENT_LABELS } from "../schema/treatment";
import type { Criteria, Doc, DocRule, Income } from "./criteria";

export type Unknown = "no-especifica";
export type NoteIncome = Income | "ayuda" | "sin-ingresos" | Unknown;

export interface NoteForm {
  mode: "nueva" | "reprogramar";
  /** AAAA-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  need: string;
  reason: string;
  doc: Doc | Unknown | null;
  /** Qué regla aplica cuando la Master trae varias para el mismo documento. */
  variant: number | null;
  docMeets: boolean | null;
  income: NoteIncome | null;
  /** Qué aporta el avalista. */
  guarantor: Extract<Income, "nomina" | "pension" | "autonomo"> | null;
  incomeMeets: boolean | null;
  asnef: "no" | "si" | Unknown | null;
}

export const EMPTY_NOTE: NoteForm = {
  mode: "nueva",
  date: "",
  time: "",
  need: "",
  reason: "",
  doc: null,
  variant: null,
  docMeets: null,
  income: null,
  guarantor: null,
  incomeMeets: null,
  asnef: null,
};

export interface NoteContext {
  criteria: Criteria;
  /** Columna «Ayuda» de la Master. */
  aid: string | null;
  treatment: TreatmentKey | null;
  site: string | null;
  /** AAAA-MM-DD */
  today: string;
}

export const INCOME_LABELS: Record<NoteIncome, string> = {
  nomina: "Nómina",
  pension: "Pensión contributiva",
  autonomo: "Autónomo",
  tercero: "Tercero / avalista",
  cuenta: "Cuenta bancaria o tarjeta",
  ayuda: "Ayuda o subsidio",
  "sin-ingresos": "Sin ingresos",
  "no-especifica": "No especifica",
};

export type Verdict = "ok" | "no" | "review";

/** Reglas del documento elegido; más de una obliga a elegir cuál. */
export const rulesFor = (criteria: Criteria, doc: NoteForm["doc"]): DocRule[] =>
  criteria.rules.filter((rule) => rule.doc === doc);

export function activeRule(form: NoteForm, criteria: Criteria): DocRule | null {
  const rules = rulesFor(criteria, form.doc);
  return rules.length > 1 ? (rules[form.variant ?? -1] ?? null) : (rules[0] ?? null);
}

export function docVerdict(doc: Doc | Unknown, criteria: Criteria): Verdict {
  if (doc === "no-especifica") return "review";
  return criteria.accepted.includes(doc) ? "ok" : "no";
}

/** Qué dice la Master de los pacientes con ayudas; con condiciones, las decide el operador. */
export function aidVerdict(aid: string | null): { verdict: Verdict; requirement: string | null } {
  const text = (aid ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (/^(no\b|descartar)/.test(text)) return { verdict: "no", requirement: null };
  if (/\d|\bsi el paciente\b/.test(text)) return { verdict: "ok", requirement: aid };
  if (/^(si\b|se puede|podemos|aceptan)/.test(text)) return { verdict: "ok", requirement: null };
  return { verdict: "review", requirement: aid };
}

export function incomeVerdict(
  income: NoteIncome,
  rule: DocRule | null,
  aid: string | null,
): { verdict: Verdict; requirement: string | null } {
  if (income === "ayuda") return aidVerdict(aid);
  if (income === "no-especifica") return { verdict: "review", requirement: null };
  if (!rule?.incomes.length) return { verdict: "ok", requirement: null };
  const match = rule.incomes.find((item) => item.income === income);
  return match ? { verdict: "ok", requirement: match.requirement } : { verdict: "no", requirement: null };
}

export function asnefNeeded(form: NoteForm, criteria: Criteria): boolean {
  const rule = activeRule(form, criteria);
  return rule ? rule.asnef : criteria.rules.some((item) => item.asnef);
}

export interface Note {
  text: string;
  /** Datos por completar. */
  missing: string[];
  /** Criterios que no se cumplen. */
  failed: string[];
  /** Respuestas que hay que revisar; no impiden copiar. */
  review: string[];
}

const spanishDate = (iso: string) => iso.split("-").reverse().join("/");

export function buildNote(form: NoteForm, context: NoteContext): Note {
  const { criteria, aid, treatment, site, today } = context;
  const missing: string[] = [];
  const failed: string[] = [];
  const review: string[] = [];
  const again = form.mode === "reprogramar";

  if (!form.date) missing.push("Indica la fecha de la cita.");
  else if (form.date < today) missing.push("La fecha de la cita ya ha pasado.");
  if (!form.time) missing.push("Indica la hora de la cita.");

  const lines = [
    `${again ? "Cita reprogramada" : "Cita"} ${form.date ? spanishDate(form.date) : "[fecha]"} ${form.time || "[hora]"}`,
  ];
  if (site) lines.push(`Sede: ${site}`);
  if (treatment) lines.push(treatment === "implantes" ? "Implantes dentales" : TREATMENT_LABELS[treatment]);
  if (again) {
    if (form.reason.trim()) lines.push(`Motivo: ${form.reason.trim()}`);
    return { text: lines.join("\n"), missing, failed, review };
  }

  if (form.need.trim()) lines.push(`Necesidad: ${form.need.trim()}`);
  else missing.push("Indica la necesidad del paciente.");

  const rule = activeRule(form, criteria);
  if (form.doc === "no-especifica") {
    lines.push("Documentación: no especifica");
    review.push("El paciente no especifica su documentación.");
  } else if (form.doc) {
    const qualifier = rule?.qualifier ? ` (${rule.qualifier})` : "";
    lines.push(`${form.doc}${qualifier}`);
    if (docVerdict(form.doc, criteria) === "no") failed.push(`La clínica no admite ${form.doc}.`);
    else if (!rule && rulesFor(criteria, form.doc).length > 1) missing.push(`Elige qué caso de ${form.doc} es.`);
    else if (rule?.qualifier && rulesFor(criteria, form.doc).length === 1) {
      if (form.docMeets === null) missing.push(`Confirma: ${form.doc} ${rule.qualifier}.`);
      if (form.docMeets === false) failed.push(`No cumple: ${form.doc} ${rule.qualifier}.`);
    }
  } else if (criteria.needsDoc) missing.push("Indica la documentación del paciente.");

  // Sin documento elegido no se sabe aún si la clínica pide ingresos: basta con que alguna regla los pida.
  const needsIncome = rule ? rule.incomes.length > 0 : criteria.rules.some((item) => item.incomes.length > 0);
  if (form.income) {
    const { verdict, requirement } = incomeVerdict(form.income, rule, aid);
    const label = INCOME_LABELS[form.income];
    const guarantor = form.income === "tercero" && form.guarantor ? ` con ${INCOME_LABELS[form.guarantor].toLowerCase()}` : "";
    const met = verdict === "ok" && requirement && form.incomeMeets ? " (cumple los requisitos)" : "";
    lines.push(form.income === "no-especifica" ? "Situación laboral: no especifica" : `${label}${guarantor}${met}`);

    if (form.income === "tercero" && !form.guarantor) missing.push("Indica qué aporta el avalista.");
    if (verdict === "no") failed.push(`${label}: no cumple los criterios de la clínica.`);
    if (verdict === "review") {
      review.push(form.income === "ayuda" ? "Confirma con la clínica si acepta ayudas." : "El paciente no especifica su situación laboral.");
    }
    if (verdict === "ok" && requirement) {
      if (form.incomeMeets === null) missing.push(`Confirma si cumple el requisito de ${label.toLowerCase()}.`);
      if (form.incomeMeets === false) failed.push(`${label}: no cumple el requisito.`);
    }
  } else if (needsIncome) missing.push("Indica la situación laboral.");

  if (asnefNeeded(form, criteria)) {
    if (form.asnef === null) missing.push("Pregunta por ASNEF.");
    else if (form.asnef === "no") lines.push("ASNEF: indica que no");
    else if (form.asnef === "si") {
      lines.push("ASNEF: indica que sí");
      failed.push("Está en ASNEF: no cumple los criterios.");
    } else {
      lines.push("ASNEF: no especifica");
      review.push("El paciente no especifica si está en ASNEF.");
    }
  }

  return { text: lines.join("\n"), missing, failed, review };
}
