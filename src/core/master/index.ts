/**
 * Convierte las dos pestañas de la Master en clínicas. Función pura: no lanza
 * excepciones por datos mal escritos, devuelve incidencias para quien edita la hoja.
 */
import {
  ClinicSchema,
  WEEKDAYS,
  type Clinic,
  type IssueCode,
  type IssueSeverity,
  type Link,
  type Schedule,
  type ScriptRef,
  type SyncIssue,
  type TreatmentKey,
} from "../schema";
import { TREATMENT_KEYS } from "../schema/treatment";
import {
  INFO_COLUMNS,
  REQUIRED_INFO,
  REQUIRED_SCHEDULE,
  REQUIRED_SERVICES,
  RETIRED_TREATMENTS,
  SCHEDULE_COLUMNS,
  SERVICE_COLUMNS,
  SHEET_NAMES,
} from "./mapping";
import { matchClinic, parseServiceRow } from "./services";
import {
  clean,
  fold,
  lines,
  orNull,
  parseLocations,
  slug,
  splitLongTerm,
  splitSections,
  treatmentsIn,
  urlsIn,
} from "./text";

export interface SheetData {
  values: string[][];
  /** Enlace de cada celda, si la tiene. */
  hyperlinks?: (string | null)[][];
}

export interface MasterInput {
  info: SheetData;
  schedules: SheetData;
  /** «Activos». Sin ella, los tratamientos salen solo de «Información clínicas» y «Horarios». */
  services?: SheetData;
}

export interface ParsedMaster {
  clinics: Clinic[];
  issues: SyncIssue[];
  /** true: falta algo estructural y no se debe publicar. */
  blocked: boolean;
}

/** Posición de cada columna de la lista blanca según la cabecera. */
export function resolveColumns<K extends string>(
  header: readonly string[],
  columns: Record<K, string>,
): { index: Partial<Record<K, number>>; unknown: string[] } {
  const names = header.map((h) => fold(clean(h)));
  const index: Partial<Record<K, number>> = {};
  const used = new Set<number>();
  for (const [key, label] of Object.entries(columns) as Array<[K, string]>) {
    const at = names.indexOf(fold(label));
    if (at >= 0) {
      index[key] = at;
      used.add(at);
    }
  }
  return { index, unknown: header.filter((h, i) => clean(h) && !used.has(i)).map(clean) };
}

function reader<K extends string>(row: string[], index: Partial<Record<K, number>>) {
  return (key: K): string => {
    const at = index[key];
    return at === undefined ? "" : clean(row[at]);
  };
}

function issue(
  severity: IssueSeverity,
  code: IssueCode,
  sheet: string,
  row: number | null,
  clinic: string | null,
  message: string,
): SyncIssue {
  return { severity, code, sheet, row, clinic, message };
}

function parseSchedules(
  data: SheetData,
  index: Partial<Record<keyof typeof SCHEDULE_COLUMNS, number>>,
  issues: SyncIssue[],
): Map<string, { row: number; name: string; schedules: Schedule[] }> {
  const byId = new Map<string, { row: number; name: string; schedules: Schedule[] }>();
  data.values.slice(1).forEach((cells, i) => {
    const row = i + 2;
    const get = reader(cells, index);
    const id = slug(get("id"));
    if (!id) {
      if (cells.some((c) => clean(c))) {
        issues.push(
          issue("warning", "missing_id", SHEET_NAMES.schedules, row, get("name") || null, "La fila no tiene ID: no se muestra."),
        );
      }
      return;
    }
    const label = get("treatment");
    const treatments = treatmentsIn(label);
    if (label && !treatments.length) {
      issues.push(
        issue("warning", "unknown_treatment", SHEET_NAMES.schedules, row, get("name") || id, `No se reconoce el tratamiento «${label}».`),
      );
    }
    const schedule: Schedule = {
      site: get("site") || null,
      label: label || null,
      treatments,
      days: {
        lunes: get("lunes") || null,
        martes: get("martes") || null,
        miercoles: get("miercoles") || null,
        jueves: get("jueves") || null,
        viernes: get("viernes") || null,
      },
      duration: get("duration") || null,
      extraDates: lines(get("extraDates")),
      notes: get("notes") || null,
      priority: get("priority") || null,
    };
    const entry = byId.get(id) ?? { row, name: get("name") || id, schedules: [] };
    entry.schedules.push(schedule);
    byId.set(id, entry);
  });
  return byId;
}

/** Servicios de cada clínica según «Activos». Las clínicas que no salen ahí no están en el mapa. */
function parseServices(
  data: SheetData,
  index: Partial<Record<keyof typeof SERVICE_COLUMNS, number>>,
  clinics: Array<{ id: string; name: string }>,
  issues: SyncIssue[],
): Map<string, Set<TreatmentKey>> {
  const byId = new Map<string, Set<TreatmentKey>>();
  const unmatched = new Set<string>();
  data.values.slice(1).forEach((cells, i) => {
    const entry = parseServiceRow(reader(cells, index)("clinic"), i + 2);
    if (!entry) return;
    const report = (code: IssueCode, message: string) =>
      issues.push(issue("warning", code, SHEET_NAMES.services, entry.row, entry.clinic, message));
    const clinic = matchClinic(entry.clinic, clinics);
    if (!clinic) {
      if (!unmatched.has(entry.clinic)) {
        report("service_without_clinic", "Está en «Activos» pero no en «Información clínicas»: no sale en la app.");
      }
      unmatched.add(entry.clinic);
      return;
    }
    if (entry.service && !entry.treatments.length) report("unknown_treatment", `No se reconoce el servicio «${entry.service}».`);
    const found = byId.get(clinic.id) ?? new Set<TreatmentKey>();
    entry.treatments.forEach((key) => found.add(key));
    byId.set(clinic.id, found);
  });
  return byId;
}

const documentOf = (url: string) => url.match(/\/document\/d\/([^/?#]+)/)?.[1] ?? null;

/**
 * Empareja cada línea de «Script» con el enlace de la misma posición. Con `documentId`,
 * un enlace a otro documento no cuenta como pestaña: «t.0» existe en todos.
 */
export function parseScripts(script: string, links: string, cellLink: string | null, documentId?: string | null): ScriptRef[] {
  const names = lines(script);
  const urls = urlsIn(links);
  if (!urls.length && cellLink) urls.push(cellLink);
  const count = Math.max(names.length > 1 && urls.length <= 1 ? 1 : names.length, urls.length);
  return Array.from({ length: count }, (_, i) => {
    // Una descripción larga en varias líneas con un solo enlace es un único guion.
    const label = count === 1 ? names.join(" ") : (names[i] ?? names[0] ?? "Guion");
    const url = urls[i] ?? null;
    return {
      label: label || "Guion",
      treatments: count === 1 ? [] : treatmentsIn(label),
      tabId:
        url && (!documentId || (documentOf(url) ?? documentId) === documentId)
          ? (url.match(/[?&#]tab=(t\.[a-z0-9]+)/i)?.[1] ?? null)
          : null,
      url,
    };
  });
}

function parsePlatform(notes: string): Clinic["platform"] {
  const match = notes.match(/plataforma externa\s*:\s*([^\n(]+?)\s*(?:\((https?:\/\/[^)\s]+)\))?\s*(?:\.|\n|$)/i);
  if (!match?.[1]) return null;
  return { name: match[1].trim(), url: match[2] ?? null };
}

/** «Implantes: https://…», una línea por enlace. */
function parseLinks(value: string, cellLink: string | null): Link[] {
  const links = lines(value).flatMap((line) =>
    urlsIn(line).map((url) => {
      const label = line.slice(0, line.indexOf("http")).replace(/[:\s-]+$/, "").trim();
      return { label: label || null, url };
    }),
  );
  return links.length || !cellLink ? links : [{ label: null, url: cellLink }];
}

export function parseMaster(
  { info, schedules, services }: MasterInput,
  { scriptsDocumentId }: { scriptsDocumentId?: string | null } = {},
): ParsedMaster {
  const issues: SyncIssue[] = [];
  const infoColumns = resolveColumns(info.values[0] ?? [], INFO_COLUMNS);
  const scheduleColumns = resolveColumns(schedules.values[0] ?? [], SCHEDULE_COLUMNS);
  const serviceColumns = resolveColumns(services?.values[0] ?? [], SERVICE_COLUMNS);

  for (const [sheet, required, index, labels] of [
    [SHEET_NAMES.info, REQUIRED_INFO, infoColumns.index, INFO_COLUMNS],
    [SHEET_NAMES.schedules, REQUIRED_SCHEDULE, scheduleColumns.index, SCHEDULE_COLUMNS],
    [SHEET_NAMES.services, services ? REQUIRED_SERVICES : [], serviceColumns.index, SERVICE_COLUMNS],
  ] as const) {
    for (const key of required) {
      if ((index as Record<string, number>)[key] === undefined) {
        const label = (labels as Record<string, string>)[key];
        issues.push(
          issue("error", "missing_required_column", sheet, 1, null, `Falta la columna «${label}». No se ha publicado nada.`),
        );
      }
    }
  }
  if (issues.length) return { clinics: [], issues, blocked: true };

  for (const [sheet, unknown] of [
    [SHEET_NAMES.info, infoColumns.unknown],
    [SHEET_NAMES.schedules, scheduleColumns.unknown],
  ] as const) {
    for (const column of unknown) {
      issues.push(issue("info", "new_column_detected", sheet, 1, null, `Columna nueva «${column}»: la app no la muestra.`));
    }
  }

  const byId = parseSchedules(schedules, scheduleColumns.index, issues);
  const linkAt = (row: number, column: number | undefined) =>
    column === undefined ? null : (info.hyperlinks?.[row]?.[column] ?? null);

  const active = services
    ? parseServices(
        services,
        serviceColumns.index,
        info.values.slice(1).flatMap((cells) => {
          const get = reader(cells, infoColumns.index);
          const id = slug(get("id"));
          return id && get("name") ? [{ id, name: get("name") }] : [];
        }),
        issues,
      )
    : null;

  const clinics: Clinic[] = [];
  const seen = new Set<string>();

  info.values.slice(1).forEach((cells, i) => {
    const row = i + 2;
    const get = reader(cells, infoColumns.index);
    const name = get("name");
    const id = slug(get("id"));
    if (!name && !id) return;
    const report = (severity: IssueSeverity, code: IssueCode, message: string) =>
      issues.push(issue(severity, code, SHEET_NAMES.info, row, name || id, message));

    if (!id || !name) return report("error", "missing_id", "La fila necesita ID y nombre de clínica: no se publica.");
    if (seen.has(id)) return report("error", "duplicate_clinic", `El ID «${id}» está repetido: solo se publica la primera fila.`);
    seen.add(id);
    const issuesBefore = issues.length;

    const locations = parseLocations(get("address"));
    if (!locations.length) report("warning", "missing_address", "No tiene dirección.");

    const scripts = parseScripts(
      get("script"),
      get("scriptLink"),
      linkAt(i + 1, infoColumns.index.scriptLink),
      scriptsDocumentId,
    );
    if (!get("script") && !get("scriptLink")) report("warning", "missing_script", "No tiene script asignado.");

    const agenda = byId.get(id)?.schedules ?? [];
    byId.delete(id);
    if (!agenda.length) report("warning", "missing_schedule", "No tiene ninguna fila en «Horarios».");

    const valuePoints = splitSections(get("valuePoints"));
    const financing = splitSections(get("financing"));
    const promotion = splitSections(get("promotion"));
    const longTerm = splitLongTerm(get("longTerm"));
    const mbCriteria = splitSections(get("mbCriteria"));

    const named = new Set<TreatmentKey>(
      [...agenda, ...scripts, ...valuePoints, ...financing, ...promotion, ...longTerm].flatMap((x) => x.treatments),
    );
    const notes = get("notes") || null;
    // «Activos» manda. Una clínica que no salga ahí conserva lo que digan las otras dos.
    const contracted = active?.get(id);
    if (active && !contracted) report("warning", "not_in_services", "No está en «Activos»: sus servicios salen de «Información clínicas» y «Horarios».");

    const offered = TREATMENT_KEYS.filter((key) => (contracted ?? named).has(key));
    const treatments = offered.filter((key) => !RETIRED_TREATMENTS.includes(key));
    if (offered.length && !treatments.length) {
      // Solo tiene servicios retirados: ni se publica ni se avisa de lo que le falte.
      issues.length = issuesBefore;
      return;
    }

    const candidate: Clinic = {
      id,
      name,
      locations,
      valuePoints,
      scripts,
      financing,
      aid: orNull(get("aid")),
      insurance: orNull(get("insurance")),
      reminder: orNull(get("reminder")),
      whatsapp: orNull(get("whatsapp")),
      sameDay: orNull(get("sameDay")),
      longTerm,
      promotion,
      mbCriteria,
      mbLinks: parseLinks(get("mbLinks"), linkAt(i + 1, infoColumns.index.mbLinks)),
      mbInfo: orNull(get("mbInfo")),
      notes,
      platform: parsePlatform([notes, ...agenda.map((s) => s.notes)].filter(Boolean).join("\n")),
      treatments,
      schedules: agenda,
      source: { row },
    };

    const parsed = ClinicSchema.safeParse(candidate);
    if (parsed.success) clinics.push(parsed.data);
    else report("error", "invalid_clinic", "No se pudo leer la fila: revisa enlaces y campos.");
  });

  for (const [id, entry] of byId) {
    issues.push(
      issue("warning", "schedule_without_clinic", SHEET_NAMES.schedules, entry.row, entry.name, `El ID «${id}» no está en «Información clínicas»: su horario no se muestra.`),
    );
  }

  return { clinics, issues, blocked: false };
}

export { WEEKDAYS };
export {
  SHEET_ALIASES,
  SHEET_NAMES,
  INFO_COLUMNS,
  SCHEDULE_COLUMNS,
  SERVICE_COLUMNS,
  REQUIRED_INFO,
  REQUIRED_SCHEDULE,
  REQUIRED_SERVICES,
} from "./mapping";
export { fold } from "./text";
