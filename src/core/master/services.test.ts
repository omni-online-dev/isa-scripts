import { describe, expect, it } from "vitest";
import { demoMaster } from "../../../fixtures/demo";
import { parseMaster, parseScripts } from "./index";
import { matchClinic, parseServiceRow } from "./services";

const active = (...rows: string[]) => ({
  ...demoMaster,
  services: { values: [["Clínica - Tratamiento", "Presupuesto"], ...rows.map((r) => [r, "1500"])] },
});

describe("parseServiceRow", () => {
  it("separa clínica y servicio, sin la razón social", () => {
    expect(parseServiceRow("Clínica Uno (PPL) ı Centro - Ortodoncia  (UNO SL)", 2)).toMatchObject({
      clinic: "Clínica Uno ı Centro",
      treatments: ["ortodoncia"],
    });
    expect(parseServiceRow("Clínica Uno - Implantes - Meta", 2)?.treatments).toEqual(["implantes"]);
  });

  it("sin guion no hay servicio y los separadores de la hoja no cuentan", () => {
    expect(parseServiceRow("Caso Especial (Otra SL)", 2)).toMatchObject({ service: null, treatments: [] });
    expect(parseServiceRow("EN PROCESO DE ONBOARDING", 3)).toBeNull();
  });
});

describe("matchClinic", () => {
  const clinics = [{ name: "Sol Dental" }, { name: "Espacio Sol Dental" }, { name: "Marca Ciudad" }];

  it("prefiere el nombre igual y admite palabras de más", () => {
    expect(matchClinic("Sol Dental", clinics)).toBe(clinics[0]);
    expect(matchClinic("Espacio Sol Dental", clinics)).toBe(clinics[1]);
    expect(matchClinic("Marca Plus ı Ciudad", clinics)).toBe(clinics[2]);
    expect(matchClinic("Otra Clínica", clinics)).toBeNull();
  });
});

describe("servicios según «Activos»", () => {
  const norte = demoMaster.info.values[1]![demoMaster.info.values[0]!.indexOf("Clínica")]!;

  it("deja solo los tratamientos contratados y no publica nada más de la hoja", () => {
    const { clinics } = parseMaster(active(`${norte} - Implantes (Demo SL)`));
    expect(clinics.find((c) => c.name === norte)?.treatments).toEqual(["implantes"]);
    expect(JSON.stringify(clinics)).not.toMatch(/1500|Demo SL/);
  });

  it("una fila sin guion deja la clínica sin servicios", () => {
    expect(parseMaster(active(norte)).clinics.find((c) => c.name === norte)?.treatments).toEqual([]);
  });

  it("avisa de lo que no casa, sin bloquear", () => {
    const { issues, blocked } = parseMaster(active("Desconocida - Implantes"));
    expect(blocked).toBe(false);
    expect(issues).toContainEqual(expect.objectContaining({ code: "service_without_clinic" }));
    expect(issues).toContainEqual(expect.objectContaining({ code: "not_in_services" }));
  });

  it("bloquea si falta la columna", () => {
    expect(parseMaster({ ...demoMaster, services: { values: [["Otra"]] } }).blocked).toBe(true);
  });
});

describe("enlaces a otro documento", () => {
  it("no toman la pestaña del documento de guiones", () => {
    const url = "https://docs.google.com/document/d/propio/edit?tab=t.0";
    expect(parseScripts("Guion", url, null, "guiones")[0]?.tabId).toBeNull();
    expect(parseScripts("Guion", url, null, "propio")[0]?.tabId).toBe("t.0");
  });
});
