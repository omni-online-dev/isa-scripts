import { z } from "zod";
import { TreatmentKeySchema } from "./treatment";

/**
 * say        → lo que se le dice al paciente.
 * note       → indicación para el operador; no se lee en voz alta.
 * condition  → abre un camino alternativo («Si no tiene documento…»).
 * treatment  → lo que sigue solo aplica a esos tratamientos.
 * reply      → turno del paciente.
 */
export const ScriptBlockSchema = z.object({
  kind: z.enum(["say", "note", "condition", "treatment", "reply"]),
  text: z.string(),
  treatments: z.array(TreatmentKeySchema).optional(),
});
export type ScriptBlock = z.infer<typeof ScriptBlockSchema>;

export const ScriptStepSchema = z.object({
  title: z.string().min(1),
  blocks: z.array(ScriptBlockSchema),
});
export type ScriptStep = z.infer<typeof ScriptStepSchema>;

export const ObjectionSchema = z.object({
  title: z.string().min(1),
  response: z.array(z.string().min(1)),
  close: z.string().nullable(),
});
export type Objection = z.infer<typeof ObjectionSchema>;

/** Una pestaña del documento de guiones (`scripts/{id}`). */
export const ScriptTabSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  intro: z.array(z.string().min(1)),
  steps: z.array(ScriptStepSchema),
  objections: z.array(ObjectionSchema),
});
export type ScriptTab = z.infer<typeof ScriptTabSchema>;
