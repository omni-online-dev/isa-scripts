/**
 * Lecturas de los textos libres de la Master que la interfaz necesita por separado:
 * qué es promoción y qué es una nota operativa, qué exige cada documento y si hay que
 * preguntar por ASNEF. Nada de esto se guarda: se calcula sobre lo publicado.
 */
import type { ScriptStep, TextSection } from "../schema";

const fold = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Frases sobre cómo trabaja la clínica, escritas en la celda de «Promoción». */
const OPERATIONAL =
  /^(?:(?:no|si|tambien)\s+)?(?:realizan|hacen|trabajan|colaboran|disponen|cuentan con|aceptan|atienden)\b|^clinica especializada\b|\bpodemos citar\b|\bpueden\s+acceder a financiacion\b/;

/** Separa el descuento de las notas operativas. Todo el texto queda en uno de los dos lados. */
export function splitPromotion(sections: TextSection[]): { offer: TextSection[]; operational: TextSection[] } {
  const offer: TextSection[] = [];
  const operational: TextSection[] = [];
  for (const { treatments, lines } of sections) {
    const kept: string[] = [];
    const notes: string[] = [];
    for (const line of lines) {
      const sentences = line.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/);
      const isNote = sentences.map((sentence) => OPERATIONAL.test(fold(sentence)));
      const pick = (note: boolean) => sentences.filter((_, i) => isNote[i] === note).join(" ");
      if (pick(false)) kept.push(pick(false));
      if (pick(true)) notes.push(pick(true));
    }
    if (kept.length) offer.push({ treatments, lines: kept });
    if (notes.length) operational.push({ treatments, lines: notes });
  }
  return { offer, operational };
}

/** Líneas de «Quién cualifica» que repiten los criterios de financiación de la Master. */
const REPEATED = /^(dni|nie|pasaporte|nomina|pension|autonomo|tercero|jubila|no asnef)/;

/**
 * Algunos guiones empiezan con los criterios de financiación. Ya están en el panel, y
 * completos: el paso se quita. Lo que solo dice el guion («Sin tratamientos inconclusos…»)
 * se devuelve en `extra` para no perderlo.
 */
export function withoutCriteria(steps: ScriptStep[]): { steps: ScriptStep[]; extra: string[] } {
  const isCriteria = (step: ScriptStep) => /^quien cualifica$/.test(fold(step.title));
  const lines = steps.filter(isCriteria).flatMap((step) => step.blocks.map((block) => block.text));
  return {
    steps: steps.filter((step) => !isCriteria(step)),
    extra: [...new Set(lines.filter((line) => !REPEATED.test(fold(line))))],
  };
}

export const DOCS = ["DNI", "NIE", "Pasaporte"] as const;
export type Doc = (typeof DOCS)[number];

export const INCOMES = ["nomina", "pension", "autonomo", "tercero", "cuenta"] as const;
export type Income = (typeof INCOMES)[number];

export interface IncomeRule {
  income: Income;
  /** Condición añadida, como la escribe la Master: «+ 1 año de antigüedad + 1000€». */
  requirement: string | null;
}

/** Una línea «DNI: Nómina, Pensión…» de los criterios. */
export interface DocRule {
  doc: Doc;
  /** Lo que acompaña al documento: «con antigüedad de 1 año», «necesidad 1 a 3 piezas». */
  qualifier: string | null;
  /** Vacío: con ese documento no se piden ingresos. */
  incomes: IncomeRule[];
  asnef: boolean;
  /** Aclaraciones que siguen a la lista. */
  detail: string | null;
}

export interface Criteria {
  rules: DocRule[];
  accepted: Doc[];
  /** false: la clínica no pide ni siquiera el documento. */
  needsDoc: boolean;
}

const ASNEF = /\bno asnef\b/i;
const INCOME_PATTERNS: Array<[Income, RegExp]> = [
  ["tercero", /^terceros?\b/],
  ["nomina", /^(empleado fijo|nomina)\b/],
  ["pension", /^(pension|jubila)/],
  ["autonomo", /^autonomos?\b/],
  ["cuenta", /^(cuenta|tarjeta|la caixa|caixa)\b/],
];
const INCOME_NAME =
  /^[\s+]*(?:empleado fijo\s*(?:\(n[oó]mina\))?|n[oó]mina|pensi[oó]n contributiva\s*(?:\(jubilados\))?|jubilaci[oó]n|jubilados|aut[oó]nomos?|terceros?)\s*/i;
const SEPARATOR = /^(?:,|\s\/\s|\s[oy]\s+(?=terceros|jubilad|aut[oó]nomo|pensi[oó]n|n[oó]mina))/i;

/** Parte una lista por comas y barras, sin entrar en los paréntesis. */
function splitList(text: string): string[] {
  const parts = [""];
  let depth = 0;
  for (let i = 0; i < text.length; ) {
    const separator = depth === 0 ? text.slice(i).match(SEPARATOR)?.[0] : undefined;
    if (separator) {
      parts.push("");
      i += separator.length;
      continue;
    }
    const char = text[i]!;
    if (char === "(") depth++;
    if (char === ")") depth = Math.max(0, depth - 1);
    parts[parts.length - 1] += char;
    i++;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

function requirementOf(segment: string): string | null {
  const rest = segment.replace(INCOME_NAME, "").trim();
  if (!/\d|\bSMI\b|declaraci|condiciones/i.test(rest)) return null;
  const text = rest.replace(/^\((.*)\)$/, "$1").replace(/[\s+.]+$/, "").trim();
  // Un paréntesis que la Master cierra sin haberlo abierto.
  return (text.includes("(") ? text : text.replace(/\)+$/, "")) || null;
}

function parseIncomes(list: string): IncomeRule[] {
  const rules: IncomeRule[] = [];
  for (const segment of splitList(list)) {
    const key = fold(segment).replace(/^[\s+]+/, "");
    // «SMI = Salario mínimo…» es una aclaración, no un ingreso.
    if (/^smi\s*=/.test(key)) continue;
    const income = INCOME_PATTERNS.find(([, pattern]) => pattern.test(key))?.[0];
    const last = rules.at(-1);
    if (income) {
      if (!rules.some((rule) => rule.income === income)) {
        rules.push({ income, requirement: income === "cuenta" ? null : requirementOf(segment) });
      }
    } else if (last) {
      // «Nómina de más de 1500€, y con 18 meses…»: sigue hablando del mismo ingreso.
      last.requirement = [last.requirement, segment.replace(/[\s.]+$/, "")].filter(Boolean).join(", ");
    }
  }
  return rules;
}

function parseRule(line: string): DocRule | null {
  const match = line.match(/^\s*(DNI|NIE|Pasaporte)\b([^:]{0,60}):\s*(.+)$/i);
  if (!match) return null;
  const doc = DOCS.find((d) => d.toLowerCase() === match[1]!.toLowerCase())!;
  const body = match[3]!.replace(/(?:[\s,+]+y)?[\s,+]*\bno asnef\b/gi, "").replace(/^[\s,.]+/, "");
  const [list = "", ...rest] = body.split(/\.\s+(?=[A-ZÁÉÍÓÚÑ])/);
  const incomes = parseIncomes(list);
  return {
    doc,
    qualifier: match[2]!.replace(/[()]/g, "").trim() || null,
    incomes,
    asnef: ASNEF.test(match[3]!),
    detail: (incomes.length ? rest : [list, ...rest]).join(". ").trim() || null,
  };
}

/** Criterios de financiación de un tratamiento (secciones ya filtradas). */
export function parseCriteria(sections: TextSection[]): Criteria {
  const lines = sections.flatMap((section) => section.lines);
  const rules = lines.flatMap((line) => parseRule(line) ?? []);
  // «No cualificamos, solo preguntar si poseen documentación (DNI, NIE o Pasaporte)».
  const asked = lines.filter((line) => /documentaci/i.test(line)).join(" ");
  const named = DOCS.filter((doc) =>
    rules.length ? rules.some((rule) => rule.doc === doc) : new RegExp(`\\b${doc}\\b`, "i").test(asked),
  );
  return { rules, accepted: named.length ? named : [...DOCS], needsDoc: rules.length > 0 || asked !== "" };
}

export interface AsnefCheck {
  /** null: la Master no trae criterios. */
  required: boolean | null;
  /** A qué documentos afecta, cuando no es a todos. */
  scope: string | null;
}

/** ¿Hay que preguntar por ASNEF en esta clínica? */
export function asnefCheck(sections: TextSection[]): AsnefCheck {
  const lines = sections.flatMap((section) => section.lines);
  if (!lines.length) return { required: null, scope: null };
  const { rules } = parseCriteria(sections);
  const affected = rules.filter((rule) => rule.asnef);
  const partial = affected.length > 0 && affected.length < rules.length;
  return {
    required: lines.some((line) => ASNEF.test(line)),
    scope: partial ? affected.map((r) => (r.qualifier ? `${r.doc} (${r.qualifier})` : r.doc)).join(" y ") : null,
  };
}
