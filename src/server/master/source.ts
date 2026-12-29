import fs from "fs/promises";
import path from "path";
import { google, type sheets_v4 } from "googleapis";
import {
  INFO_COLUMNS,
  REQUIRED_INFO,
  REQUIRED_SCHEDULE,
  REQUIRED_SERVICES,
  SCHEDULE_COLUMNS,
  SERVICE_COLUMNS,
  SHEET_ALIASES,
  SHEET_NAMES,
  fold,
  resolveColumns,
  type MasterInput,
  type SheetData,
} from "@/core/master";
import type { ScriptDocument } from "@/core/scripts";

export interface SourceData {
  master: MasterInput;
  scripts: ScriptDocument;
}

/** Capa de lectura. La sincronización no sabe de dónde salen los datos. */
export interface MasterSource {
  read(): Promise<SourceData>;
  /**
   * Última modificación de la Master o del documento de guiones (ISO), o null si no
   * se puede saber. Permite comprobar a menudo si hay cambios sin leerlos.
   */
  modifiedTime(): Promise<string | null>;
}

/** Falta una pestaña de la Master. La sincronización lo convierte en `sheet_not_found`. */
export class MasterSheetNotFoundError extends Error {
  constructor(readonly sheet: string) {
    super(`No existe la pestaña «${sheet}» en la Master.`);
    this.name = "MasterSheetNotFoundError";
  }
}

/** LISTA BLANCA en la lectura: la cabecera completa y, del resto, solo las columnas conocidas. */
function whitelist(data: SheetData, columns: Record<string, string>): SheetData {
  const header = data.values[0] ?? [];
  const allowed = new Set(Object.values(resolveColumns(header, columns).index));
  const keep = <T>(row: T[], i: number, empty: T) => (i === 0 ? row : row.map((v, c) => (allowed.has(c) ? v : empty)));
  return {
    values: data.values.map((row, i) => keep(row.map((v) => String(v ?? "")), i, "")),
    hyperlinks: data.hyperlinks?.map((row, i) => keep<string | null>(row, i, null)),
  };
}

export function applyWhitelist({ info, schedules, services }: MasterInput): MasterInput {
  return {
    info: whitelist(info, INFO_COLUMNS),
    schedules: whitelist(schedules, SCHEDULE_COLUMNS),
    ...(services && { services: whitelist(services, SERVICE_COLUMNS) }),
  };
}

type Cell = sheets_v4.Schema$CellData;

/** El enlace puede estar en la celda entera o en un tramo del texto. */
const cellLink = (cell: Cell): string | null =>
  cell.hyperlink ?? cell.textFormatRuns?.find((run) => run.format?.link?.uri)?.format?.link?.uri ?? null;

/** Convierte una pestaña de `spreadsheets.get` en la entrada del parser. */
export function toSheetData(spreadsheet: sheets_v4.Schema$Spreadsheet, title: string): SheetData {
  const sheet = spreadsheet.sheets?.find((s) => s.properties?.title === title);
  if (!sheet) throw new MasterSheetNotFoundError(title);
  const rows = (sheet.data?.[0]?.rowData ?? []).map((row) => row.values ?? []);
  return {
    values: rows.map((row) => row.map((cell) => cell.formattedValue ?? "")),
    hyperlinks: rows.map((row) => row.map(cellLink)),
  };
}

type TabKey = keyof typeof SHEET_NAMES;

const hasAll = <K extends string>(header: string[], columns: Record<K, string>, required: K[]) => {
  const { index } = resolveColumns(header, columns);
  return required.every((column) => index[column] !== undefined);
};

const HAS_REQUIRED_COLUMNS: Record<TabKey, (header: string[]) => boolean> = {
  info: (header) => hasAll(header, INFO_COLUMNS, REQUIRED_INFO),
  schedules: (header) => hasAll(header, SCHEDULE_COLUMNS, REQUIRED_SCHEDULE),
  services: (header) => hasAll(header, SERVICE_COLUMNS, REQUIRED_SERVICES),
};

/** Pestañas cuyo nombre encaja, por orden de preferencia y sin depender de tildes ni mayúsculas. */
export function candidateTabs(titles: string[], key: TabKey): string[] {
  return SHEET_ALIASES[key].flatMap((alias) => titles.filter((title) => fold(title) === alias));
}

/**
 * Nombre real de la pestaña: la primera candidata con las columnas obligatorias. Si
 * ninguna las tiene se devuelve la primera, y el parser bloquea diciendo qué columna falta.
 */
export function findTab(headers: ReadonlyMap<string, string[]>, key: TabKey): string {
  const candidates = candidateTabs([...headers.keys()], key);
  const found = candidates.find((title) => HAS_REQUIRED_COLUMNS[key](headers.get(title)!)) ?? candidates[0];
  if (found === undefined) throw new MasterSheetNotFoundError(SHEET_NAMES[key]);
  return found;
}

// Todo en solo lectura, con la cuenta de servicio del backend (sin claves).
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const DOCS_SCOPE = "https://www.googleapis.com/auth/documents.readonly";
const DRIVE_METADATA_SCOPE = "https://www.googleapis.com/auth/drive.metadata.readonly";

const FIELDS = "sheets(properties(title),data(rowData(values(formattedValue,hyperlink,textFormatRuns/format/link/uri))))";

const authFor = (scope: string) => new google.auth.GoogleAuth({ scopes: [scope] });
const quote = (title: string) => `'${title.replace(/'/g, "''")}'`;

export class GoogleMasterSource implements MasterSource {
  constructor(
    private readonly spreadsheetId: string,
    private readonly scriptsDocumentId: string,
  ) {}

  async modifiedTime(): Promise<string | null> {
    const drive = google.drive({ version: "v3", auth: authFor(DRIVE_METADATA_SCOPE) });
    const times = await Promise.all(
      [this.spreadsheetId, this.scriptsDocumentId].map(async (fileId) => {
        const file = await drive.files.get({ fileId, fields: "modifiedTime", supportsAllDrives: true });
        return file.data.modifiedTime ?? null;
      }),
    );
    // Las fechas ISO se ordenan como texto.
    return times.some((t) => t === null) ? null : (times as string[]).sort().at(-1)!;
  }

  async read(): Promise<SourceData> {
    const sheets = google.sheets({ version: "v4", auth: authFor(SHEETS_SCOPE) });
    const docs = google.docs({ version: "v1", auth: authFor(DOCS_SCOPE) });

    const meta = await sheets.spreadsheets.get({ spreadsheetId: this.spreadsheetId, fields: "sheets.properties.title" });
    const titles = (meta.data.sheets ?? []).flatMap((s) => s.properties?.title ?? []);
    const candidates = (["info", "schedules", "services"] as const).flatMap((key) => candidateTabs(titles, key));
    const headers = new Map<string, string[]>();
    if (candidates.length) {
      const rows = await sheets.spreadsheets.values.batchGet({
        spreadsheetId: this.spreadsheetId,
        ranges: candidates.map((title) => `${quote(title)}!1:1`),
      });
      // La API responde en el mismo orden en que se piden los rangos.
      candidates.forEach((title, i) => headers.set(title, (rows.data.valueRanges?.[i]?.values?.[0] ?? []).map(String)));
    }
    const info = findTab(headers, "info");
    const schedules = findTab(headers, "schedules");
    const services = findTab(headers, "services");

    const [spreadsheet, document] = await Promise.all([
      sheets.spreadsheets.get({ spreadsheetId: this.spreadsheetId, ranges: [quote(info), quote(schedules), quote(services)], fields: FIELDS }),
      docs.documents.get({ documentId: this.scriptsDocumentId, includeTabsContent: true }),
    ]);

    return {
      master: applyWhitelist({
        info: toSheetData(spreadsheet.data, info),
        schedules: toSheetData(spreadsheet.data, schedules),
        services: toSheetData(spreadsheet.data, services),
      }),
      scripts: document.data as ScriptDocument,
    };
  }
}

const isSheet = (value: unknown): value is SheetData =>
  typeof value === "object" && value !== null && Array.isArray((value as { values?: unknown }).values);

/** Desarrollo local: lee dos JSON (Master y documento de guiones). Misma lista blanca. */
export class FileMasterSource implements MasterSource {
  constructor(
    private readonly masterFile: string,
    private readonly scriptsFile: string,
  ) {}

  async modifiedTime(): Promise<string | null> {
    const stats = await Promise.all([fs.stat(this.masterFile), fs.stat(this.scriptsFile)]);
    return new Date(Math.max(...stats.map((s) => s.mtimeMs))).toISOString();
  }

  async read(): Promise<SourceData> {
    const [master, scripts] = await Promise.all(
      [this.masterFile, this.scriptsFile].map(async (file) => JSON.parse(await fs.readFile(file, "utf8"))),
    );
    const { info, schedules, services } = (master ?? {}) as Partial<Record<keyof MasterInput, unknown>>;
    if (!isSheet(info)) throw new MasterSheetNotFoundError(SHEET_NAMES.info);
    if (!isSheet(schedules)) throw new MasterSheetNotFoundError(SHEET_NAMES.schedules);
    // Admite la respuesta de la API tal cual o envuelta en `content`.
    return { master: applyWhitelist({ info, schedules, ...(isSheet(services) && { services }) }), scripts: (scripts?.content ?? scripts) as ScriptDocument };
  }
}

/** Primero el volcado real (ignorado por git); si no está, el ficticio. */
async function firstExisting(candidates: Array<string | undefined>): Promise<string> {
  const files = candidates.flatMap((f) => (f ? [path.resolve(/* turbopackIgnore: true */ process.cwd(), f)] : []));
  for (const file of files) {
    if (await fs.access(file).then(() => true, () => false)) return file;
  }
  return files[0]!;
}

export async function localSource(env: NodeJS.ProcessEnv = process.env): Promise<FileMasterSource> {
  return new FileMasterSource(
    await firstExisting([env.MASTER_LOCAL_FILE?.trim(), "fixtures/private/master-copias.json", "fixtures/demo-master.json"]),
    await firstExisting([env.SCRIPTS_LOCAL_FILE?.trim(), "fixtures/private/scripts-doc.json", "fixtures/demo-scripts.json"]),
  );
}

/** `MASTER_SOURCE=sheets|file`. Sin indicarlo: Google si hay ID de hoja; si no, archivo. */
export function getMasterSource(env: NodeJS.ProcessEnv = process.env): MasterSource {
  const spreadsheetId = env.MASTER_SPREADSHEET_ID?.trim();
  const documentId = env.SCRIPTS_DOCUMENT_ID?.trim();
  const kind = env.MASTER_SOURCE?.trim() || (spreadsheetId ? "sheets" : "file");

  if (kind === "file") {
    const later = localSource(env);
    return {
      read: async () => (await later).read(),
      modifiedTime: async () => (await later).modifiedTime(),
    };
  }
  if (kind !== "sheets") throw new Error(`MASTER_SOURCE no válido: «${kind}». Usa "sheets" o "file".`);
  if (!spreadsheetId) throw new Error("Falta MASTER_SPREADSHEET_ID para leer la Master.");
  if (!documentId) throw new Error("Falta SCRIPTS_DOCUMENT_ID para leer los guiones.");
  return new GoogleMasterSource(spreadsheetId, documentId);
}
