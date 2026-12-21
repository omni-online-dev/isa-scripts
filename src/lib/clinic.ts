/** Lecturas de una clínica que solo necesita la interfaz. */
import { WEEKDAYS, type Clinic, type Location, type Schedule, type TreatmentKey, type Weekday } from "@/core/schema";
import { cityOf } from "@/core/scripts";
import { fold } from "./text";

export { cityOf };

/** «SI», «Sí para ambos» → true; «NO» → false; cualquier otra cosa → null (se muestra el texto). */
export function yesNo(value: string | null | undefined): boolean | null {
  const text = fold(value ?? "");
  if (/^si\b/.test(text)) return true;
  if (/^no\b/.test(text)) return false;
  return null;
}

export function locationLabel(clinic: Clinic): string {
  if (clinic.locations.length > 1) return `${clinic.locations.length} sedes`;
  return cityOf(clinic.locations[0]) ?? "Sin dirección";
}

/** La Master lo indica en las columnas de agendamiento cuando Omni solo genera los leads. */
export function onlyGeneratesLeads(clinic: Clinic): boolean {
  return /no gestionamos leads/i.test(`${clinic.sameDay ?? ""} ${clinic.reminder ?? ""}`);
}

export function mapsUrl(clinic: Clinic, location: Location): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${clinic.name}, ${location.address}`)}`;
}

/** Mensaje de ubicación para mandar al paciente por WhatsApp. */
export function locationMessage(clinic: Clinic, location: Location, patient: string): string {
  return [
    `Hola${patient.trim() ? ` ${patient.trim()}` : ""}, te compartimos la ubicación de ${clinic.name}:`,
    `📍 ${location.address}${location.reference ? ` (${location.reference})` : ""}`,
    mapsUrl(clinic, location),
  ].join("\n");
}

/** Día laborable de una fecha; null en fin de semana. */
export function weekdayOf(date: Date): Weekday | null {
  return WEEKDAYS[date.getDay() - 1] ?? null;
}

/** Horarios que aplican a la sede y al tratamiento elegidos. */
export function schedulesFor(clinic: Clinic, treatment: TreatmentKey | null, site: string | null): Schedule[] {
  const bySite = site
    ? clinic.schedules.filter((s) => !s.site || fold(s.site) === fold(site))
    : clinic.schedules;
  const pool = bySite.length ? bySite : clinic.schedules;
  const byTreatment = pool.filter((s) => !treatment || !s.treatments.length || s.treatments.includes(treatment));
  return byTreatment.length ? byTreatment : pool;
}

export interface DatedLine {
  text: string;
  date: Date | null;
}

/** «martes 22/12: 10:00 a 17:30»: el año es el que deja la fecha más cerca de hoy. */
export function datedLine(text: string, today: Date): DatedLine {
  const match = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (!match) return { text, date: null };
  const [, day, month, year] = match;
  const at = (y: number) => new Date(y, Number(month) - 1, Number(day));
  const candidates = year ? [at(Number(year))] : [-1, 0, 1].map((d) => at(today.getFullYear() + d));
  const date = candidates.sort((a, b) => Math.abs(+a - +today) - Math.abs(+b - +today))[0]!;
  return { text, date };
}

export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export interface SecretPart {
  secret: boolean;
  text: string;
}

/** Separa las contraseñas de un texto para mostrarlas ocultas. */
export function splitSecrets(text: string): SecretPart[] {
  return text
    .split(/((?:contrase[nñ]a|clave|password)[ \t]*:?[ \t]*)(\S+)/i)
    .reduce<SecretPart[]>((parts, piece, i, all) => {
      // split con dos grupos: texto, etiqueta, valor, texto, etiqueta, valor…
      if (piece) parts.push({ secret: i % 3 === 2 && all.length > 1, text: piece });
      return parts;
    }, []);
}
