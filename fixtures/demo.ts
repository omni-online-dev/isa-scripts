/** Datos ficticios de demostración: los mismos que usa la app local si no hay volcado real. */
import type { MasterInput } from "@/core/master";
import type { ScriptDocument } from "@/core/scripts";
import master from "./demo-master.json";
import scripts from "./demo-scripts.json";

export const demoMaster: MasterInput = master;
export const demoScripts: ScriptDocument = scripts;

/** La Master ficticia con una celda cambiada (fila de la hoja, nombre de columna). */
export function editInfo(row: number, column: string, value: string): MasterInput {
  const at = demoMaster.info.values[0]!.indexOf(column);
  if (at < 0) throw new Error(`La fixture no tiene la columna «${column}»`);
  const values = demoMaster.info.values.map((cells, i) =>
    i === row - 1 ? cells.map((cell, c) => (c === at ? value : cell)) : cells,
  );
  return { ...demoMaster, info: { values } };
}

/** La Master ficticia con las `rows` primeras clínicas. */
export function firstClinics(rows: number): MasterInput {
  return { ...demoMaster, info: { values: demoMaster.info.values.slice(0, rows + 1) } };
}
