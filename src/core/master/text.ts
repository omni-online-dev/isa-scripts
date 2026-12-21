/** Utilidades puras para entender las celdas de la Master. */
import type { Location, TextSection, TreatmentKey } from "../schema";
import { TREATMENT_PATTERNS } from "./mapping";

/** Minúsculas, sin tildes y sin espacios sobrantes. */
export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export const clean = (value: unknown): string => String(value ?? "").replace(/\r/g, "").trim();
export const orNull = (value: unknown): string | null => clean(value) || null;
export const lines = (value: unknown): string[] =>
  clean(value)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export function slug(value: string): string {
  return fold(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function treatmentsIn(text: string): TreatmentKey[] {
  const folded = fold(text);
  return TREATMENT_PATTERNS.filter(([, pattern]) => pattern.test(folded)).map(([key]) => key);
}

const WORD = "(?:implantes?|ortodoncia|carillas|blanqueamiento|estetica|apnea(?: del sueno)?)";
const LIST = `${WORD}(?:\\s*(?:,|y|e|\\+|/)\\s*${WORD})*`;
/** «Implantes:», «Ortodoncia y Blanqueamiento», «Puntos de valor (implantes):». */
const HEADING = new RegExp(`^(?:(?:puntos de valor|criterios de financiacion)\\s*)?\\(?\\s*(${LIST})\\s*\\)?\\s*:?$`);
/** Cabecera y contenido en la misma línea: solo con la etiqueta larga o entre paréntesis. */
const INLINE =
  /^((?:puntos de valor|criterios de financiaci[oó]n)[^:\n]{0,60}?|\([^)\n]{3,60}\))\s*:\s*(.+)$/i;

/**
 * Reparte una celda en secciones por tratamiento. Nunca descarta texto: lo que no
 * se reconoce como cabecera se queda como contenido.
 */
export function splitSections(value: unknown): TextSection[] {
  const sections: TextSection[] = [];
  let treatments: TreatmentKey[] = [];
  let buffer: string[] = [];
  const flush = () => {
    if (buffer.length) sections.push({ treatments, lines: buffer });
    buffer = [];
  };

  for (const line of lines(value)) {
    const heading = fold(line).match(HEADING);
    if (heading) {
      flush();
      treatments = treatmentsIn(heading[1] ?? "");
      continue;
    }
    const inline = line.match(INLINE);
    const named = inline ? treatmentsIn(inline[1] ?? "") : [];
    if (inline && named.length) {
      flush();
      treatments = named;
      buffer.push(inline[2] ?? "");
      continue;
    }
    buffer.push(line);
  }
  flush();
  return sections;
}

/** «Agendamiento a largo plazo Implantes (+ de 72 horas): SI», una línea por tratamiento. */
export function splitLongTerm(value: unknown): TextSection[] {
  return lines(value).map((line) => {
    const match = line.match(/^agendamiento a largo plazo\s*([^(:]*?)\s*(?:\([^)]*\))?\s*:\s*(.+)$/i);
    return match
      ? { treatments: treatmentsIn(match[1] ?? ""), lines: [match[2] ?? ""] }
      : { treatments: [], lines: [line] };
  });
}

/** Comienzos de un paréntesis que indican cómo llegar. */
const REFERENCE_START =
  /^(a |al |en |con |azul|cerca|muy cerca|enfrente|frente|justo|al? lado|junto|detr[aá]s|delante|encima|arriba|debajo|entre |haciendo|esquina|metro|misma|hay |est[aá]|el |la |farmacia|parque|plaza|planta|primera|donde)/i;

function extractReference(address: string): { address: string; reference: string | null } {
  const references: string[] = [];
  const rest = address.replace(/\(([^()]*(?:\([^()]*\))?[^()]*)\)/g, (whole, inner: string) => {
    const text = inner.trim();
    if (text.length < 12 || !(REFERENCE_START.test(text) || text.length > 40)) return whole;
    references.push(text.replace(/[\s.]+$/, ""));
    return "";
  });
  const tidy = rest
    .replace(/\s+([,.])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s,.]+$/, "")
    .trim();
  return { address: tidy || address, reference: references.join(". ") || null };
}

/** Una dirección, o varias si vienen como «Dirección Sede: …». */
export function parseLocations(value: unknown): Location[] {
  const rows = lines(value);
  const siteLine = /^direcci[oó]n\s+([^:]{2,40}):\s*(.+)$/i;
  if (rows.length && rows.every((row) => siteLine.test(row))) {
    return rows.map((row) => {
      const [, name, address] = row.match(siteLine) as RegExpMatchArray;
      return { name: (name ?? "").trim(), ...extractReference(address ?? "") };
    });
  }
  const whole = rows.join(" ");
  return whole ? [{ name: null, ...extractReference(whole) }] : [];
}

export function urlsIn(value: unknown): string[] {
  return (clean(value).match(/https?:\/\/[^\s"<>)]+/g) ?? []).map((url) => url.replace(/[.,;:]+$/, ""));
}
