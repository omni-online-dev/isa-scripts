import { describe, expect, it } from "vitest";
import { demoMaster, demoScripts } from "../../../fixtures/demo";
import { parseMaster } from "../master";
import { applyScriptLinks, parseScriptDocument, scriptRefFor } from "./index";

const tabs = parseScriptDocument(demoScripts);
const clinics = parseMaster(demoMaster).clinics;
const norte = clinics[0]!;

describe("applyScriptLinks", () => {
  it("cambia solo el servicio elegido", () => {
    const [result] = applyScriptLinks(clinics, { [norte.id]: { implantes: "t.demoorto" } }, tabs, "doc").clinics;
    expect(scriptRefFor(result!, "implantes")).toMatchObject({
      tabId: "t.demoorto",
      url: "https://docs.google.com/document/d/doc/edit?tab=t.demoorto",
    });
    expect(scriptRefFor(result!, "ortodoncia")?.tabId).toBe("t.demoorto");
    expect(result!.scripts).toHaveLength(2);
  });

  it("sirve para una clínica sin servicios", () => {
    const special = { ...norte, treatments: [], scripts: [] };
    const [result] = applyScriptLinks([special], { [norte.id]: { general: "t.demoimpl" } }, tabs).clinics;
    expect(scriptRefFor(result!, null)?.tabId).toBe("t.demoimpl");
  });

  it("si la pestaña ya no existe, deja la Master y lo señala", () => {
    const { clinics: result, broken } = applyScriptLinks(clinics, { [norte.id]: { implantes: "t.borrada" } }, tabs);
    expect(result[0]).toBe(norte);
    expect(broken).toEqual([{ clinic: norte, slot: "implantes" }]);
  });
});
