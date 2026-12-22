/**
 * Pestaña «Activos»: una fila por clínica y servicio contratado, escrita como
 * «Clínica - Servicio (Razón social)». Sin guion, la clínica es un caso especial:
 * no tiene servicios y usa su propio documento.
 */
import type { TreatmentKey } from "../schema";
import { clean, fold, treatmentsIn } from "./text";

export interface ServiceRow {
  row: number;
  /** Nombre de la clínica, sin razón social. */
  clinic: string;
  /** Lo que va tras el guion, o null si la fila no lo tiene. */
  service: string | null;
  treatments: TreatmentKey[];
}

export function parseServiceRow(value: string, row: number): ServiceRow | null {
  // La razón social y notas como «(PPL)» no forman parte del nombre.
  const text = clean(value).replace(/\([^()]*\)/g, " ").replace(/\s+/g, " ").trim();
  // Separadores de la hoja («En proceso de onboarding»), no clínicas.
  if (!text || /\ben proceso de\b/.test(fold(text))) return null;
  const [clinic = "", ...rest] = text.split(/\s+[-–—]\s+/);
  const service = rest.join(" - ") || null;
  return { row, clinic, service, treatments: service ? treatmentsIn(service) : [] };
}

const words = (name: string) => fold(name).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * A qué clínica pertenece una fila: la de nombre igual o, si no hay, la que tenga todas
 * sus palabras en el nombre de la fila («Marca Ciudad» ⊂ «Marca Plus ı Ciudad»;
 * las sedes «… Estudio Centro» van a «… Estudio»).
 * Si hay empate no se adivina.
 */
export function matchClinic<T extends { name: string }>(rowName: string, clinics: readonly T[]): T | null {
  const target = words(rowName);
  const exact = clinics.find((c) => words(c.name).join(" ") === target.join(" "));
  if (exact) return exact;
  const inside = clinics
    .map((clinic) => ({ clinic, size: words(clinic.name).length }))
    .filter(({ clinic, size }) => size > 0 && words(clinic.name).every((w) => target.includes(w)))
    .sort((a, b) => b.size - a.size);
  return inside[0] && inside[0].size !== inside[1]?.size ? inside[0].clinic : null;
}
