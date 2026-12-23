import { describe, expect, it } from "vitest";
import { asnefCheck, parseCriteria, splitPromotion, withoutCriteria } from "./criteria";
import { cityOf } from "./fill";
import { parseScriptTab } from "./parse";
import { EMPTY_NOTE, aidVerdict, buildNote, type NoteContext, type NoteForm } from "./note";

const all = (...lines: string[]) => [{ treatments: [], lines }];

describe("cityOf", () => {
  const city = (address: string) => cityOf({ name: null, address, reference: null });

  it("da todo lo que sigue al código postal", () => {
    expect(city("Calle Uno, 102, 28000, Barrio, Madrid")).toBe("Barrio, Madrid");
    expect(city("Calle Dos 20, 46000 Pueblo, Valencia")).toBe("Pueblo, Valencia");
    expect(city("CC Tres. CP 35000. Playa, Pueblo, Provincia")).toBe("Playa, Pueblo, Provincia");
    expect(city("Paseo Cuatro 28, 08000 Ciudad, Barcelona (Planta baja)")).toBe("Ciudad, Barcelona");
  });

  it("sin código postal usa el final de la dirección", () => {
    expect(city("Avda. Cinco 77, Bajos. Pueblo, Barcelona")).toBe("Pueblo, Barcelona");
  });
});

describe("splitPromotion", () => {
  it("deja en la promoción solo el descuento", () => {
    const { offer, operational } = splitPromotion(
      all("Descuento 25%", "Realizan carga inmediata (según el caso). No realizan sedación consciente."),
    );
    expect(offer).toEqual(all("Descuento 25%"));
    expect(operational).toEqual(all("Realizan carga inmediata (según el caso). No realizan sedación consciente."));
  });

  it("separa por frases y no toca los precios", () => {
    const { offer, operational } = splitPromotion(
      all("Implante + corona: 990€. Colaboran con bancos para facilitar el pago.", "2 Arcadas + Carga inmediata: 18000€"),
    );
    expect(offer[0]?.lines).toEqual(["Implante + corona: 990€.", "2 Arcadas + Carga inmediata: 18000€"]);
    expect(operational[0]?.lines).toEqual(["Colaboran con bancos para facilitar el pago."]);
  });
});

describe("withoutCriteria", () => {
  it("quita el paso repetido y conserva lo que solo dice el guion", () => {
    const say = (text: string) => ({ kind: "say" as const, text });
    const greeting = { title: "Saludo", blocks: [say("Hola")] };
    const result = withoutCriteria([
      { title: "Quién cualifica", blocks: ["DNI:", "Nómina", "No ASNEF.", "Solo implantes", "NIE:", "Solo implantes"].map(say) },
      greeting,
    ]);
    expect(result).toEqual({ steps: [greeting], extra: ["Solo implantes"] });
  });
});

describe("frases con «Si…» dirigidas al paciente", () => {
  it("son texto del guion, no un camino alternativo", () => {
    const paragraph = (content: string) => ({ paragraph: { elements: [{ textRun: { content } }] } });
    const tab = parseScriptTab("t.x", "X", [
      paragraph("1. Cualificación"),
      paragraph("Si menciona ingresos irregulares"),
      paragraph("«Entiendo."),
      paragraph("Si tu situación cambia, nos avisas.»"),
    ]);
    expect(tab.steps[0]?.blocks.map((b) => b.kind)).toEqual(["condition", "say", "say"]);
  });
});

describe("parseCriteria", () => {
  const incomes = (line: string) => parseCriteria(all(line)).rules[0]!.incomes.map((i) => [i.income, i.requirement]);

  it("lee listas con comas, barras y requisitos", () => {
    expect(incomes("DNI: Nómina, Pensión contributiva (Jubilados), Terceros (avalistas con nómina, pensión o autónomos), Autónomos, + No ASNEF")).toEqual([
      ["nomina", null],
      ["pension", null],
      ["tercero", null],
      ["autonomo", null],
    ]);
    expect(incomes("NIE: Empleado fijo (nómina) + 1 año de antigüedad + 1000€ / pensión contributiva + 1000€ / Autónomo + 1 año")).toEqual([
      ["nomina", "+ 1 año de antigüedad + 1000€"],
      ["pension", "+ 1000€"],
      ["autonomo", "+ 1 año"],
    ]);
    expect(incomes("NIE: Nómina de más de 1500€, y con 18 meses de antigüedad laboral.")).toEqual([
      ["nomina", "de más de 1500€, y con 18 meses de antigüedad laboral"],
    ]);
  });

  it("guarda las aclaraciones aparte", () => {
    const rule = parseCriteria(all("NIE : Nómina (+2 años de antigüedad) , Autónomos (+ 1 año). Si son autónomos, último IRPF.")).rules[0]!;
    expect(rule.incomes.map((i) => i.requirement)).toEqual(["+2 años de antigüedad", "+ 1 año"]);
    expect(rule.detail).toBe("Si son autónomos, último IRPF.");
  });

  it("entiende a las clínicas que no cualifican", () => {
    expect(parseCriteria(all("No cualificamos, solo preguntar si poseen documentación (DNI o NIE)"))).toEqual({
      rules: [],
      accepted: ["DNI", "NIE"],
      needsDoc: true,
    });
    expect(parseCriteria(all("No cualificamos")).needsDoc).toBe(false);
  });
});

describe("asnefCheck", () => {
  it("dice si hay que preguntar y a quién", () => {
    expect(asnefCheck(all("DNI: Nómina + No ASNEF", "NIE: Nómina, No Asnef."))).toEqual({ required: true, scope: null });
    expect(asnefCheck(all("DNI (1 a 3 piezas) : No ASNEF.", "DNI (4 o más) : Nómina"))).toEqual({ required: true, scope: "DNI (1 a 3 piezas)" });
    expect(asnefCheck(all("DNI: Nómina"))).toEqual({ required: false, scope: null });
    expect(asnefCheck([]).required).toBeNull();
  });
});

describe("buildNote", () => {
  const context: NoteContext = {
    criteria: parseCriteria(all("DNI: Nómina + 1000€, Terceros (avalistas con nómina) + No ASNEF", "NIE: Nómina")),
    aid: "No podemos citar pacientes con ayuda",
    treatment: "implantes",
    site: null,
    today: "2026-12-23",
  };
  const form: NoteForm = {
    ...EMPTY_NOTE,
    date: "2026-12-28",
    time: "10:30",
    need: "rehabilitación completa",
    doc: "DNI",
    income: "nomina",
    incomeMeets: true,
    asnef: "no",
  };
  const note = (changes: Partial<NoteForm> = {}, over: Partial<NoteContext> = {}) => buildNote({ ...form, ...changes }, { ...context, ...over });

  it("genera la nota completa", () => {
    expect(note()).toEqual({
      text: "Cita 28/12/2026 10:30\nImplantes dentales\nNecesidad: rehabilitación completa\nDNI\nNómina (cumple los requisitos)\nASNEF: indica que no",
      missing: [],
      failed: [],
      review: [],
    });
  });

  it("enumera lo que falta", () => {
    expect(buildNote(EMPTY_NOTE, context).missing).toHaveLength(6);
    expect(note({ incomeMeets: null }).missing).toHaveLength(1);
    expect(note({ income: "tercero" }).missing).toEqual(["Indica qué aporta el avalista."]);
    expect(note({ date: "2026-12-22" }).missing).toEqual(["La fecha de la cita ya ha pasado."]);
  });

  it("avisa de lo que no cumple y de lo que hay que revisar", () => {
    expect(note({ doc: "Pasaporte" }).failed).toEqual(["La clínica no admite Pasaporte."]);
    expect(note({ incomeMeets: false }).failed).toHaveLength(1);
    expect(note({ income: "ayuda" }).failed).toHaveLength(1);
    expect(note({ asnef: "si" }).failed).toHaveLength(1);
    expect(note({ doc: "no-especifica" })).toMatchObject({ failed: [], review: [expect.any(String)] });
  });

  it("solo pregunta por ASNEF con el documento que lo exige", () => {
    expect(note({ doc: "NIE", asnef: null })).toMatchObject({ missing: [], text: expect.not.stringContaining("ASNEF") });
  });

  it("al reprogramar solo pide fecha y hora", () => {
    const again = buildNote({ ...EMPTY_NOTE, mode: "reprogramar", date: "2026-12-28", time: "09:00" }, context);
    expect(again).toMatchObject({ missing: [], text: "Cita reprogramada 28/12/2026 09:00\nImplantes dentales" });
  });

  it("lee la columna «Ayuda»", () => {
    expect(aidVerdict("Podemos citar pacientes con ayuda")).toEqual({ verdict: "ok", requirement: null });
    expect(aidVerdict("Podemos agendar ayudas por encima de 1000€").requirement).toContain("1000€");
    expect(aidVerdict("Descartar pacientes con ayuda").verdict).toBe("no");
    expect(aidVerdict("A confirmar con la clínica").verdict).toBe("review");
  });
});
