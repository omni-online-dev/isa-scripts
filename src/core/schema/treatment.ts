import { z } from "zod";

/** Tratamientos que la app reconoce en la Master y en los guiones. */
export const TREATMENT_KEYS = [
  "implantes",
  "ortodoncia",
  "carillas",
  "blanqueamiento",
  "estetica",
  "apnea",
  "digestivo",
] as const;

export const TreatmentKeySchema = z.enum(TREATMENT_KEYS);
export type TreatmentKey = z.infer<typeof TreatmentKeySchema>;

export const TREATMENT_LABELS: Record<TreatmentKey, string> = {
  implantes: "Implantes",
  ortodoncia: "Ortodoncia",
  carillas: "Carillas",
  blanqueamiento: "Blanqueamiento",
  estetica: "Estética",
  apnea: "Apnea del sueño",
  digestivo: "Digestivo (SIBO)",
};
