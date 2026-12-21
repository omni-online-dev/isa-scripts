import fs from "fs";
import os from "os";
import path from "path";
import type { sheets_v4 } from "googleapis";
import { afterAll, describe, expect, it } from "vitest";
import {
  FileMasterSource,
  GoogleMasterSource,
  MasterSheetNotFoundError,
  applyWhitelist,
  findTab,
  getMasterSource,
  toSheetData,
} from "./source";

describe("lectura de Sheets", () => {
  const spreadsheet: sheets_v4.Schema$Spreadsheet = {
    sheets: [
      {
        properties: { title: "Copia de Horarios" },
        data: [
          {
            rowData: [
              { values: [{ formattedValue: "ID" }, { formattedValue: "Lunes" }] },
              {
                values: [
                  { formattedValue: "demo", hyperlink: "https://ejemplo.test/a" },
                  { formattedValue: "ver", textFormatRuns: [{ format: { link: { uri: "https://ejemplo.test/b" } } }] },
                ],
              },
              {},
            ],
          },
        ],
      },
    ],
  };

  it("entrega el texto y el enlace de cada celda, sin desplazar filas", () => {
    expect(toSheetData(spreadsheet, "Copia de Horarios")).toEqual({
      values: [["ID", "Lunes"], ["demo", "ver"], []],
      hyperlinks: [[null, null], ["https://ejemplo.test/a", "https://ejemplo.test/b"], []],
    });
  });

  it("encuentra las pestañas sin depender de tildes, y nunca la hoja antigua", () => {
    expect(findTab(["Horarios ", "Copia de Información clínicas"], "info")).toBe("Copia de Información clínicas");
    expect(() => findTab(["Horarios ", "Horarios"], "schedules")).toThrowError(MasterSheetNotFoundError);
  });

  it("vacía las columnas y los enlaces fuera de la lista blanca", () => {
    const out = applyWhitelist({
      info: {
        values: [
          ["ID", "Presupuesto"],
          ["demo", "1500"],
        ],
        hyperlinks: [
          [null, null],
          [null, "https://ejemplo.test/presupuesto"],
        ],
      },
      schedules: { values: [] },
    });
    expect(out.info.values[1]).toEqual(["demo", ""]);
    expect(out.info.hyperlinks?.[1]).toEqual([null, null]);
  });
});

describe("FileMasterSource", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omniscripts-source-"));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name: string, content: unknown) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, JSON.stringify(content));
    return file;
  };

  it("aplica la misma lista blanca y admite la respuesta de Docs envuelta en `content`", async () => {
    const master = write("master.json", {
      info: { values: [["ID", "Presupuesto"], ["demo", "1500"]] },
      schedules: { values: [["ID"]] },
    });
    const scripts = write("scripts.json", { content: { tabs: [] } });
    const data = await new FileMasterSource(master, scripts).read();
    expect(data.master.info.values[1]).toEqual(["demo", ""]);
    expect(data.scripts).toEqual({ tabs: [] });
  });

  it("trata un archivo sin una de las pestañas como pestaña ausente", async () => {
    const master = write("incompleto.json", { info: { values: [] } });
    const scripts = write("vacio.json", { tabs: [] });
    await expect(new FileMasterSource(master, scripts).read()).rejects.toBeInstanceOf(MasterSheetNotFoundError);
  });
});

describe("getMasterSource", () => {
  const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

  it("usa Google si hay ID de hoja y necesita el documento de guiones", () => {
    expect(getMasterSource(env({ MASTER_SPREADSHEET_ID: "abc", SCRIPTS_DOCUMENT_ID: "def" }))).toBeInstanceOf(
      GoogleMasterSource,
    );
    expect(() => getMasterSource(env({ MASTER_SPREADSHEET_ID: "abc" }))).toThrowError(/SCRIPTS_DOCUMENT_ID/);
  });

  it("MASTER_SOURCE manda sobre el valor por defecto", () => {
    expect(() => getMasterSource(env({ MASTER_SOURCE: "sheets" }))).toThrowError(/MASTER_SPREADSHEET_ID/);
    expect(() => getMasterSource(env({ MASTER_SOURCE: "otro" }))).toThrowError(/MASTER_SOURCE/);
  });
});
