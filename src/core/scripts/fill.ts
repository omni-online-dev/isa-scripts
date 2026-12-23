/**
 * Rellena los huecos de un guion con los datos de la clínica y de la llamada.
 * El resultado son trozos: texto del documento, datos puestos y huecos por completar.
 */
import type { Clinic, Location, TextSection, TreatmentKey } from "../schema";
import { TREATMENT_LABELS } from "../schema/treatment";
import { splitPromotion } from "./criteria";

export type Segment =
  | { type: "text"; text: string }
  | { type: "value"; text: string }
  | { type: "blank"; text: string };

export interface FillContext {
  clinic: string;
  address: string | null;
  city: string | null;
  reference: string | null;
  valuePoints: string | null;
  promo: string | null;
  docs: string | null;
  treatment: string | null;
  duration: string | null;
  patient: string | null;
  operator: string | null;
}

/** Secciones de un tratamiento: las suyas y las generales. */
export function sectionsFor(sections: TextSection[], treatment: TreatmentKey | null): TextSection[] {
  if (!treatment) return sections;
  return sections.filter((s) => !s.treatments.length || s.treatments.includes(treatment));
}

const joined = (sections: TextSection[], separator: string) =>
  sections
    .flatMap((s) => s.lines)
    .map((line) => line.replace(/[\s.,;]+$/, ""))
    .join(separator) || null;

/** Quita el código postal: no se dice en voz alta. */
export function stripPostalCode(address: string): string {
  return address
    .replace(/\s*,?\s*\b\d{5}\b\s*,?\s*/g, ", ")
    .replace(/\s+,/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,]+|[\s,.]+$/g, "");
}

/** Todo lo que sigue al código postal («Moncada, Valencia»); si no lo hay, las dos últimas partes sin números. */
export function cityOf(location: Location | null | undefined): string | null {
  if (!location) return null;
  const afterPostalCode = location.address
    .match(/\b\d{5}\b[\s,.]*(.+)$/)?.[1]
    // «(Planta baja)» ayuda a llegar, pero no es parte de la ciudad.
    ?.replace(/\s*\((?:planta|local|bajo)[^)]*\)/gi, "")
    .replace(/[\s,.]+$/, "");
  if (afterPostalCode) return afterPostalCode;
  const parts = location.address.split(/[,.]/).map((p) => p.trim()).filter((p) => p && !/\d/.test(p));
  return parts.slice(-2).join(", ") || null;
}

/** Documentos que admite la clínica según sus criterios: «DNI, NIE o Pasaporte». */
export function acceptedDocs(sections: TextSection[]): string | null {
  const found = ["DNI", "NIE", "Pasaporte"].filter((doc) =>
    sections.some((s) => s.lines.some((line) => new RegExp(`^\\s*${doc}\\b[^:]{0,60}:`, "i").test(line))),
  );
  if (found.length <= 1) return found[0] ?? null;
  return `${found.slice(0, -1).join(", ")} o ${found.at(-1)}`;
}

export function buildContext(
  clinic: Clinic,
  treatment: TreatmentKey | null,
  location: Location | null,
  call: { patient?: string; operator?: string; duration?: string | null },
): FillContext {
  return {
    clinic: clinic.name,
    address: location ? stripPostalCode(location.address) : null,
    city: cityOf(location),
    reference: location?.reference ?? null,
    valuePoints: joined(sectionsFor(clinic.valuePoints, treatment), " "),
    promo: joined(splitPromotion(sectionsFor(clinic.promotion, treatment)).offer, "; "),
    docs: acceptedDocs(sectionsFor(clinic.financing, treatment)),
    treatment: treatment ? TREATMENT_LABELS[treatment].toLowerCase() : null,
    duration: call.duration ?? null,
    patient: call.patient?.trim() || null,
    operator: call.operator?.trim() || null,
  };
}

type Field = keyof FillContext | "clinicAndAddress";

function fieldFor(token: string, before: string): Field | null {
  const key = token.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (key === "clinica y direccion") return "clinicAndAddress";
  if (/^(clinica|nombre de (la )?clinica|clinic name)$/.test(key)) return "clinic";
  if (/^(nombre( del)? paciente|patient name)$/.test(key)) return "patient";
  if (key === "nombre del operador") return "operator";
  if (key === "nombre" || key === "name")
    return /\b(soy|i'm|i am|my name is|this is)\s*$/i.test(before) ? "operator" : "patient";
  if (/^(direccion( corta)?|calle y numero|address)$/.test(key)) return "address";
  if (key === "ciudad") return "city";
  if (key === "referencia") return "reference";
  if (key.startsWith("puntos de valor")) return "valuePoints";
  if (key.startsWith("promocion")) return "promo";
  if (key === "documentacion admitida") return "docs";
  if (key === "tratamiento") return "treatment";
  if (key === "duracion de cita") return "duration";
  return null;
}

/** Texto a la vista en un hueco sin dato. */
const BLANK_LABELS: Partial<Record<Field, string>> = {
  patient: "nombre del paciente",
  operator: "tu nombre",
  reference: "referencia",
  promo: "promoción vigente",
  valuePoints: "puntos de valor",
  docs: "documentación admitida",
};

const SELF_CONTAINED = /^(hay |tenemos |estamos |cerca|muy cerca|enfrente|frente|justo|al? lado|junto|detr[aá]s|a pie de calle|haciendo esquina|esquina|en |a \d)/i;

/** Evita «cerca de al lado del…» y «cerca de .» cuando la referencia ya lo dice o no existe. */
function adaptReference(line: string, reference: string | null): string {
  const clause = /,?\s*cerca de\s*(\[Referencia\])/i;
  if (!clause.test(line)) return line;
  if (!reference) return line.replace(clause, "");
  return SELF_CONTAINED.test(reference) ? line.replace(clause, ", $1") : line;
}

const TOKEN = /\[([^\]\n]{1,120})\]|\((duraci[oó]n de cita)\)/gi;

export function fillLine(line: string, context: FillContext): Segment[] {
  const source = adaptReference(line, context.reference)
    .replace(/\]\.\s*,(?=\s*de\b)/g, "],")
    .replace(/\]\.\s*,/g, "].");
  const segments: Segment[] = [];
  let at = 0;
  for (const match of source.matchAll(TOKEN)) {
    const before = source.slice(0, match.index);
    if (match.index > at) segments.push({ type: "text", text: source.slice(at, match.index) });
    at = match.index + match[0].length;

    const token = match[1] ?? match[2] ?? "";
    const field = fieldFor(token, before);
    let value =
      field === "clinicAndAddress"
        ? [context.clinic, context.address].filter(Boolean).join(", ")
        : field
          ? context[field]
          : null;
    if (value && field === "reference" && /,\s*$/.test(before)) value = value.charAt(0).toLowerCase() + value.slice(1);
    segments.push(
      value
        ? { type: "value", text: value }
        : { type: "blank", text: (field && BLANK_LABELS[field]) || token },
    );
  }
  if (at < source.length) segments.push({ type: "text", text: source.slice(at) });
  return segments;
}

export function plainText(line: string, context: FillContext): string {
  return fillLine(line, context)
    .map((s) => (s.type === "blank" ? `[${s.text}]` : s.text))
    .join("");
}
