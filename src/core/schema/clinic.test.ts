import { describe, expect, it } from "vitest";
import { demoMaster } from "../../../fixtures/demo";
import { parseMaster } from "../master";
import { ClinicSchema } from "./clinic";

const clinic = parseMaster(demoMaster).clinics[0]!;

describe("ClinicSchema", () => {
  it("acepta una clínica completa", () => {
    expect(ClinicSchema.parse(clinic)).toEqual(clinic);
  });

  it("descarta los campos que no están en el contrato", () => {
    expect(ClinicSchema.parse({ ...clinic, presupuesto: "1500" })).not.toHaveProperty("presupuesto");
  });

  it("rechaza identificadores que no son slug", () => {
    expect(ClinicSchema.safeParse({ ...clinic, id: "Clínica Ejemplo" }).success).toBe(false);
  });

  it("rechaza texto vacío donde debería ir null", () => {
    expect(ClinicSchema.safeParse({ ...clinic, aid: "  " }).success).toBe(false);
  });
});
