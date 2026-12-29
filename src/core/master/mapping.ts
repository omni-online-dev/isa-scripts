/**
 * LISTA BLANCA de la Master: solo se leen estas dos pestañas y, de ellas, solo estas
 * columnas, siempre por el nombre de la cabecera (nunca por posición).
 */
import type { TreatmentKey } from "../schema";

export const SHEET_NAMES = {
  info: "Información clínicas",
  schedules: "Horarios",
  services: "Activos",
} as const;

/**
 * Nombres con los que se acepta cada pestaña, por orden de preferencia. El nombre no
 * basta: la hoja antigua también se llama «Horarios», así que se exigen además las
 * columnas obligatorias (`findTab`). El nombre sin «Copia de» va primero porque Google
 * llama «Copia de …» a cualquier duplicado que alguien haga de la pestaña.
 */
export const SHEET_ALIASES: Record<keyof typeof SHEET_NAMES, string[]> = {
  info: ["informacion clinicas", "copia de informacion clinicas"],
  schedules: ["horarios", "copia de horarios"],
  services: ["activos"],
};

export const INFO_COLUMNS = {
  id: "ID",
  name: "Clínica",
  address: "Dirección",
  valuePoints: "Puntos de valor",
  script: "Script",
  scriptLink: "Enlace del script",
  financing: "Criterios de financiación",
  aid: "Ayuda",
  insurance: "Seguros",
  reminder: "Recordatorio",
  whatsapp: "WhatsApp",
  sameDay: "Agendamiento el mismo día",
  longTerm: "Agendamiento a largo plazo",
  promotion: "Promoción",
  mbCriteria: "Criterios para formulario MB",
  mbLinks: "Enlace a los criterios del formulario",
  mbInfo: "Información para el MB",
  notes: "Notas",
} as const;
export type InfoColumn = keyof typeof INFO_COLUMNS;

export const SCHEDULE_COLUMNS = {
  id: "ID",
  name: "Clínica",
  site: "Sede",
  treatment: "Tratamiento",
  lunes: "Lunes",
  martes: "Martes",
  miercoles: "Miércoles",
  jueves: "Jueves",
  viernes: "Viernes",
  duration: "Duración",
  extraDates: "Fechas sueltas",
  notes: "Notas",
  priority: "Días prioritarios",
} as const;
export type ScheduleColumn = keyof typeof SCHEDULE_COLUMNS;

/** De «Activos» solo se lee qué clínica y qué servicio: el resto de la hoja no. */
export const SERVICE_COLUMNS = {
  clinic: "Clínica - Tratamiento",
} as const;

/** Sin estas columnas no se publica nada. */
export const REQUIRED_INFO: InfoColumn[] = ["id", "name", "address", "script"];
export const REQUIRED_SCHEDULE: ScheduleColumn[] = ["id", "treatment", "lunes"];
export const REQUIRED_SERVICES: Array<keyof typeof SERVICE_COLUMNS> = ["clinic"];

/** Servicios que ya no se atienden desde la app, aunque sigan en la Master. */
export const RETIRED_TREATMENTS: readonly TreatmentKey[] = ["digestivo"];

/** Raíces con las que se reconoce un tratamiento en un texto sin tildes. */
export const TREATMENT_PATTERNS: Array<[TreatmentKey, RegExp]> = [
  ["implantes", /\bimpla[nm]t/],
  ["ortodoncia", /\bortodon/],
  ["carillas", /\bcarill/],
  ["blanqueamiento", /\bblanqueam/],
  ["estetica", /\bestetica\b/],
  ["apnea", /\bapnea/],
  ["digestivo", /\b(sibo|gastro|ozono|sueroterapia|digestiv)/],
];
