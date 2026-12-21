import { describe, expect, it } from "vitest";
import { datedLine, splitSecrets, yesNo } from "./clinic";

describe("splitSecrets", () => {
  it("marca solo la contraseña", () => {
    const parts = splitSecrets("Usuario: demo Contraseña: ficticia123 (agenda)");
    expect(parts.filter((p) => p.secret).map((p) => p.text)).toEqual(["ficticia123"]);
    expect(parts.map((p) => p.text).join("")).toBe("Usuario: demo Contraseña: ficticia123 (agenda)");
  });

  it("un texto sin contraseña queda entero", () => {
    expect(splitSecrets("Llamar por la tarde")).toEqual([{ secret: false, text: "Llamar por la tarde" }]);
  });
});

describe("lecturas de la Master", () => {
  it("entiende sí y no, y deja el resto tal cual", () => {
    expect([yesNo("SI"), yesNo("No"), yesNo("Depende")]).toEqual([true, false, null]);
  });

  it("elige el año que deja la fecha más cerca de hoy", () => {
    expect(datedLine("martes 05/01: 10:00", new Date(2026, 11, 21)).date?.getFullYear()).toBe(2027);
  });
});
