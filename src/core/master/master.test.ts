import { describe, expect, it } from "vitest";
import { demoMaster, editInfo } from "../../../fixtures/demo";
import { parseMaster, parseScripts } from "./index";
import { parseLocations, splitSections } from "./text";

const { clinics, issues, blocked } = parseMaster(demoMaster);
const byId = (id: string) => clinics.find((c) => c.id === id)!;

describe("parseMaster", () => {
  it("une la información y los horarios por ID", () => {
    expect(blocked).toBe(false);
    expect(clinics.map((c) => c.id)).toEqual(["demo-norte", "demo-sur", "demo-oeste"]);
    expect(byId("demo-norte").schedules).toHaveLength(2);
    expect(byId("demo-norte").treatments).toEqual(["implantes", "ortodoncia"]);
  });

  it("no publica una clínica que solo tiene servicios retirados, ni avisa de ella", () => {
    expect(byId("demo-este")).toBeUndefined();
    expect(issues.map((i) => i.clinic)).not.toContain("Clínica Este Digestivo");
  });

  it("reparte los guiones por tratamiento con su pestaña", () => {
    expect(byId("demo-norte").scripts.map((s) => [s.treatments, s.tabId])).toEqual([
      [["implantes"], "t.demoimpl"],
      [["ortodoncia"], "t.demoorto"],
    ]);
  });

  it("reconoce la plataforma externa de las notas", () => {
    expect(byId("demo-oeste").platform).toEqual({ name: "AgendaDemo", url: "https://agenda.ejemplo.test" });
  });

  it("avisa de la clínica sin guion sin bloquear", () => {
    const result = parseMaster({ ...demoMaster, info: { values: demoMaster.info.values.map((row, i) => (i === 2 ? row.map((c, j) => (j === 4 || j === 5 ? "" : c)) : row)) } });
    expect(result.blocked).toBe(false);
    expect(result.issues).toContainEqual(expect.objectContaining({ code: "missing_script", clinic: "Dental Sur" }));
  });

  it("bloquea si falta una columna obligatoria", () => {
    const result = parseMaster(editInfo(1, "Dirección", "Domicilio"));
    expect(result.blocked).toBe(true);
    expect(result.clinics).toEqual([]);
    expect(result.issues[0]).toMatchObject({ code: "missing_required_column", severity: "error" });
  });

  it("no publica un ID repetido ni una fila sin nombre", () => {
    expect(parseMaster(editInfo(3, "ID", "demo-norte")).issues).toContainEqual(
      expect.objectContaining({ code: "duplicate_clinic", row: 3 }),
    );
    expect(parseMaster(editInfo(3, "Clínica", "")).clinics.map((c) => c.id)).not.toContain("demo-sur");
  });

  it("no lee una columna nueva: solo avisa", () => {
    const values = demoMaster.info.values.map((row, i) => [...row, i === 0 ? "Presupuesto" : "secreto-1500"]);
    const result = parseMaster({ ...demoMaster, info: { values } });
    expect(result.issues).toContainEqual(expect.objectContaining({ code: "new_column_detected" }));
    expect(JSON.stringify(result.clinics)).not.toContain("secreto-1500");
  });
});

describe("celdas de la Master", () => {
  it("separa varias sedes y la referencia de cada una", () => {
    expect(parseLocations("Dirección Centro: Calle Uno 1\nDirección Playa: Paseo Dos 2 (junto al puerto)")).toEqual([
      { name: "Centro", address: "Calle Uno 1", reference: null },
      { name: "Playa", address: "Paseo Dos 2", reference: "junto al puerto" },
    ]);
  });

  it("reparte una celda por tratamiento sin perder texto", () => {
    expect(splitSections("Texto común\nImplantes:\nUno\nOrtodoncia:\nDos")).toEqual([
      { treatments: [], lines: ["Texto común"] },
      { treatments: ["implantes"], lines: ["Uno"] },
      { treatments: ["ortodoncia"], lines: ["Dos"] },
    ]);
  });

  it("una descripción larga con un solo enlace es un único guion", () => {
    const refs = parseScripts("Guion propio\ncon aclaración", "https://docs.google.com/document/d/x/edit?tab=t.abc", null);
    expect(refs).toEqual([expect.objectContaining({ label: "Guion propio con aclaración", tabId: "t.abc" })]);
  });
});
