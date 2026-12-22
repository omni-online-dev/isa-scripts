import { describe, expect, it } from "vitest";
import { demoMaster, demoScripts } from "../../../fixtures/demo";
import { parseMaster } from "../master";
import { acceptedDocs, buildContext, parseScriptDocument, plainText, selectScript, sourceUrl } from "./index";

const tabs = parseScriptDocument(demoScripts);
const clinics = parseMaster(demoMaster).clinics;
const norte = clinics[0]!;
const tab = (id: string) => tabs.find((t) => t.id === id)!;

describe("parseScriptDocument", () => {
  it("separa pasos, caminos alternativos y objeciones", () => {
    const { steps, objections } = tab("t.demoimpl");
    expect(steps.map((s) => s.title)).toEqual(["Saludo y ubicación", "Cualificación"]);
    expect(steps[0]!.blocks.map((b) => b.kind)).toEqual(["say", "say", "condition", "say"]);
    expect(steps[1]!.blocks.map((b) => b.kind)).toEqual(["say", "note"]);
    expect(objections).toEqual([
      { title: "No tiene tiempo", response: ["La primera visita son 30 minutos."], close: "¿Te va mejor mañana o tarde?" },
    ]);
  });

  it("una indicación entre corchetes no es un hueco", () => {
    expect(tab("t.democonf").steps[0]!.blocks).toContainEqual({ kind: "note", text: "Esperar respuesta. Si confirma:" });
  });
});

describe("plainText", () => {
  const context = buildContext(norte, "implantes", norte.locations[0]!, { patient: "Marta", operator: "Luis" });
  const fill = (line: string) => plainText(line, context);

  it("distingue al paciente del operador", () => {
    expect(fill("Hola [Nombre], soy [Nombre].")).toBe("Hola Marta, soy Luis.");
    expect(fill("Hello [Patient Name], I'm [Name].")).toBe("Hello Marta, I'm Luis.");
  });

  it("pone la dirección sin código postal, la ciudad y la referencia", () => {
    expect(fill("Estamos en [calle y número]")).toBe("Estamos en Calle Uno 1, Ciudad Norte");
    expect(fill("[Ciudad]")).toBe("Ciudad Norte");
    expect(fill("en [Dirección corta], cerca de [Referencia].")).toContain(", enfrente de la plaza mayor.");
  });

  it("deja a la vista lo que no sabe", () => {
    expect(fill("Mañana a las [Hora]")).toBe("Mañana a las [Hora]");
  });

  it("lista los documentos que admite la clínica", () => {
    expect(acceptedDocs(norte.financing)).toBe("DNI o NIE");
  });
});

describe("sourceUrl", () => {
  it("usa el enlace de la Master y, para los guiones comunes, el mismo documento", () => {
    expect(sourceUrl(tab("t.demoorto"), clinics, tabs)).toBe("https://docs.google.com/document/d/DEMO/edit?tab=t.demoorto");
    expect(sourceUrl(tab("t.democonf"), clinics, tabs)).toBe("https://docs.google.com/document/d/DEMO/edit?tab=t.democonf");
    expect(sourceUrl(tab("t.democonf"), [], tabs)).toBeNull();
  });
});

describe("selectScript", () => {
  it("elige el guion del tratamiento y los comunes por título", () => {
    expect(selectScript(norte, "ortodoncia", "primera", tabs).tab?.id).toBe("t.demoorto");
    expect(selectScript(norte, "implantes", "confirmacion", tabs).tab?.id).toBe("t.democonf");
    expect(selectScript(norte, "implantes", "ingles", tabs).tab?.id).toBe("t.demoen");
  });

  it("usa las objeciones generales si el guion no trae", () => {
    const selection = selectScript(norte, "implantes", "confirmacion", tabs);
    expect(selection.generalObjections).toBe(true);
    expect(selection.objections).toHaveLength(1);
  });

  it("no presta las objeciones de implantes a otro tratamiento", () => {
    expect(selectScript(norte, "apnea", "confirmacion", tabs).objections).toEqual([]);
    expect(selectScript(norte, null, "confirmacion", tabs).objections).toEqual([]);
  });

  it("avisa si la pestaña enlazada no existe", () => {
    const selection = selectScript(norte, "ortodoncia", "primera", [tab("t.demoimpl")]);
    expect(selection.tab).toBeNull();
    expect(selection.notice).toContain("no lleva a ninguna pestaña");
  });
});
