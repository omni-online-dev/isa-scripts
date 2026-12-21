import { z } from "zod";
import { TreatmentKeySchema } from "./treatment";

/** Texto opcional: la Master puede no traer el dato. Nunca cadena vacía. */
const OptionalText = z.string().trim().min(1).nullable();

/**
 * Trozo de una celda que puede ir dirigido a unos tratamientos concretos
 * ("Implantes:", "Ortodoncia y Blanqueamiento:"). Sin tratamientos vale para todos.
 */
export const TextSectionSchema = z.object({
  treatments: z.array(TreatmentKeySchema),
  lines: z.array(z.string().min(1)).min(1),
});
export type TextSection = z.infer<typeof TextSectionSchema>;

export const LocationSchema = z.object({
  /** Nombre de la sede cuando la clínica tiene varias. */
  name: OptionalText,
  address: z.string().trim().min(1),
  /** Indicación para ubicar la clínica ("enfrente del…"). */
  reference: OptionalText,
});
export type Location = z.infer<typeof LocationSchema>;

export const WEEKDAYS = ["lunes", "martes", "miercoles", "jueves", "viernes"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  lunes: "Lunes",
  martes: "Martes",
  miercoles: "Miércoles",
  jueves: "Jueves",
  viernes: "Viernes",
};

/** Una fila de «Copia de Horarios». */
export const ScheduleSchema = z.object({
  site: OptionalText,
  /** Texto de la columna «Tratamiento», tal como está escrito. */
  label: OptionalText,
  treatments: z.array(TreatmentKeySchema),
  days: z.object({
    lunes: OptionalText,
    martes: OptionalText,
    miercoles: OptionalText,
    jueves: OptionalText,
    viernes: OptionalText,
  }),
  duration: OptionalText,
  /** Columna «Fechas sueltas», una línea por fecha. */
  extraDates: z.array(z.string().min(1)),
  notes: OptionalText,
  priority: OptionalText,
});
export type Schedule = z.infer<typeof ScheduleSchema>;

/** Guion que la Master asigna a la clínica, con el enlace a su pestaña del documento. */
export const ScriptRefSchema = z.object({
  label: z.string().min(1),
  treatments: z.array(TreatmentKeySchema),
  /** Pestaña del documento de guiones (`t.xxxx`). */
  tabId: z.string().nullable(),
  url: z.string().url().nullable(),
});
export type ScriptRef = z.infer<typeof ScriptRefSchema>;

export const LinkSchema = z.object({ label: OptionalText, url: z.string().url() });
export type Link = z.infer<typeof LinkSchema>;

/**
 * Clínica publicada en Firestore (`clinics/{id}`). Une «Copia de Información clínicas»
 * y «Copia de Horarios» por la columna ID.
 */
export const ClinicSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: z.string().trim().min(1),
  locations: z.array(LocationSchema),
  valuePoints: z.array(TextSectionSchema),
  scripts: z.array(ScriptRefSchema),
  financing: z.array(TextSectionSchema),
  aid: OptionalText,
  insurance: OptionalText,
  reminder: OptionalText,
  whatsapp: OptionalText,
  sameDay: OptionalText,
  longTerm: z.array(TextSectionSchema),
  promotion: z.array(TextSectionSchema),
  mbCriteria: z.array(TextSectionSchema),
  mbLinks: z.array(LinkSchema),
  mbInfo: OptionalText,
  notes: OptionalText,
  /** Agenda externa de la clínica, si las notas la indican. */
  platform: z.object({ name: z.string().min(1), url: z.string().url().nullable() }).nullable(),
  treatments: z.array(TreatmentKeySchema),
  schedules: z.array(ScheduleSchema),
  /** Fila en «Copia de Información clínicas». */
  source: z.object({ row: z.number().int().positive() }),
});
export type Clinic = z.infer<typeof ClinicSchema>;
