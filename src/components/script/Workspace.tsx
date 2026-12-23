"use client";

import { AlertTriangle, ChevronsLeft, ChevronsRight, ExternalLink, FileText, MapPin, WifiOff } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { TREATMENT_LABELS, type Clinic, type ScriptTab, type TreatmentKey } from "@/core/schema";
import {
  CALL_KINDS,
  CALL_KIND_LABELS,
  EMPTY_NOTE,
  asnefCheck,
  buildContext,
  parseCriteria,
  scriptRefFor,
  sectionsFor,
  selectScript,
  sourceUrl,
  withoutCriteria,
  type CallKind,
  type NoteForm,
} from "@/core/scripts";
import { TopBar } from "@/components/AppShell";
import { mapsUrl, onlyGeneratesLeads, schedulesFor } from "@/lib/clinic";
import type { Dataset } from "@/lib/dataset";
import { fold, formatDateTime, isoDay } from "@/lib/text";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Tag } from "@/components/ui/bits";
import { ClinicCard, ClinicList, SearchBox, TREATMENT_TONES, filterClinics, useFilter } from "./ClinicBrowser";
import { AsnefTag, InfoPanel } from "./InfoPanel";
import { Speech, scriptToText } from "./Speech";

const RECENTS_KEY = "omniscripts:recientes";
const OPERATOR_KEY = "omniscripts:operador";
const CLINIC_PARAM = "clinica";
const MAX_RECENTS = 6;

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sin almacenamiento local solo se pierde la preferencia.
  }
}

function readRecents(): string[] {
  try {
    const stored: unknown = JSON.parse(read(RECENTS_KEY) || "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-slate-500 sm:flex-none">
      {label}
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="h-9 w-full min-w-0 rounded-lg border border-line bg-white px-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-omni focus:ring-2 focus:ring-cyan-100 sm:w-32"
      />
    </label>
  );
}

/** Los tratamientos de la clínica. Si hay varios, también eligen qué guion se ve. */
function Treatments({ clinic, value, onChange }: { clinic: Clinic; value: TreatmentKey | null; onChange: (key: TreatmentKey) => void }) {
  if (clinic.treatments.length < 2) {
    return clinic.treatments.map((key) => (
      <Tag key={key} tone={TREATMENT_TONES[key]}>
        {TREATMENT_LABELS[key]}
      </Tag>
    ));
  }
  return (
    <div role="group" aria-label="Tratamiento" className="flex flex-wrap gap-1.5">
      {clinic.treatments.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className={cn(
            "h-7 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
            key === value ? "border-ink bg-ink text-white" : "border-line bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900",
          )}
        >
          {TREATMENT_LABELS[key]}
        </button>
      ))}
    </div>
  );
}

/** El tipo de guion que indica la columna «Script» de la Master. */
function ScriptBadge({ label }: { label: string | null }) {
  // Algunas celdas añaden una explicación tras el nombre: aquí basta el nombre (el resto está en «Notas»).
  const name = label?.match(/^(.{10,}?)\.\s/)?.[1] ?? label;
  return (
    <span
      title={label ?? undefined}
      className={cn(
        "inline-flex h-8 min-w-0 max-w-full items-center gap-2 rounded-lg border px-3 text-sm font-semibold",
        label ? "border-cyan-200 bg-cyan-50 text-cyan-900" : "border-amber-200 bg-amber-50 text-amber-900",
      )}
    >
      <FileText aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{name ?? "Sin guion asignado"}</span>
    </span>
  );
}

const VIEWS = [
  { value: "guion", label: "Guion" },
  { value: "datos", label: "Datos de la clínica" },
] as const;
type View = (typeof VIEWS)[number]["value"];

function ClinicView({
  clinic,
  clinics,
  scripts,
  status,
}: {
  clinic: Clinic;
  clinics: Clinic[];
  scripts: ScriptTab[];
  status: ReactNode;
}) {
  // Se monta de nuevo por clínica (`key`): tratamiento, sede y paciente empiezan de cero.
  const [treatmentKey, setTreatment] = useState<TreatmentKey | null>(clinic.treatments[0] ?? null);
  const [kind, setKind] = useState<CallKind>("primera");
  const [siteIndex, setSiteIndex] = useState(0);
  const [patient, setPatient] = useState("");
  const [operator, setOperator] = useState(() => read(OPERATOR_KEY));
  // La nota vive aquí para no perderla al cambiar de pestaña en el panel.
  const [note, setNote] = useState<NoteForm>(EMPTY_NOTE);
  // Solo en pantallas estrechas, donde el guion y los datos no caben a la vez.
  const [view, setView] = useState<View>("guion");

  const treatment = treatmentKey && clinic.treatments.includes(treatmentKey) ? treatmentKey : (clinic.treatments[0] ?? null);
  const location = clinic.locations[siteIndex] ?? clinic.locations[0] ?? null;
  const selection = selectScript(clinic, treatment, kind, scripts);
  const duration = schedulesFor(clinic, treatment, location?.name ?? null)[0]?.duration ?? null;
  const context = buildContext(clinic, treatment, location, { patient, operator, duration });
  const assigned = scriptRefFor(clinic, treatment);
  const source = selection.tab ? sourceUrl(selection.tab, clinics, scripts) : null;
  const financing = sectionsFor(clinic.financing, treatment);
  const { steps, extra } = withoutCriteria(selection.tab?.steps ?? []);
  const scriptTitle = selection.tab ? selection.tab.title : CALL_KIND_LABELS[kind];

  const changeTreatment = (key: TreatmentKey) => {
    setTreatment(key);
    // Cada tratamiento tiene sus criterios: se conservan la fecha y la hora, no la cualificación.
    if (key !== treatment) setNote(({ mode, date, time, reason }) => ({ ...EMPTY_NOTE, mode, date, time, reason }));
  };
  const changeKind = (value: CallKind) => {
    setKind(value);
    setNote((current) => ({ ...current, mode: value === "reprogramacion" ? "reprogramar" : "nueva" }));
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
      <header className="border-b border-line bg-white px-4 py-3 lg:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">{clinic.name}</h1>
          <Treatments clinic={clinic} value={treatment} onChange={changeTreatment} />
          <span className="ml-auto hidden sm:block">{status}</span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600">
          {location ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <MapPin aria-hidden className="size-4 shrink-0 text-omni" />
              {clinic.locations.length > 1 && (
                <select
                  aria-label="Sede"
                  value={siteIndex}
                  onChange={(event) => setSiteIndex(Number(event.target.value))}
                  className="h-8 max-w-full rounded-lg border border-cyan-300 bg-cyan-50 px-2 text-sm font-semibold text-cyan-900"
                >
                  {clinic.locations.map((l, i) => (
                    <option key={l.name ?? i} value={i}>
                      {l.name ?? `Sede ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}
              <span className="min-w-0 text-slate-700">{location.address}</span>
              <span className="flex items-center">
                <CopyButton text={location.address} name="Copiar dirección" />
                <a
                  href={mapsUrl(clinic, location)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <ExternalLink aria-hidden className="size-4" />
                  Mapa
                </a>
              </span>
            </div>
          ) : (
            <p>La Master no indica la dirección.</p>
          )}
          <ScriptBadge label={assigned?.label ?? null} />
          <AsnefTag check={asnefCheck(financing)} />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2 lg:px-6">
        <select
          aria-label="Tipo de llamada"
          value={kind}
          onChange={(event) => changeKind(event.target.value as CallKind)}
          className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-sm font-semibold text-slate-900 md:hidden"
        >
          {CALL_KINDS.map((value) => (
            <option key={value} value={value}>
              {CALL_KIND_LABELS[value]}
            </option>
          ))}
        </select>
        <div className="hidden min-w-0 md:block">
          <Segmented
            label="Tipo de llamada"
            value={kind}
            onChange={changeKind}
            options={CALL_KINDS.map((value) => ({ value, label: CALL_KIND_LABELS[value] }))}
          />
        </div>
        <div className="flex w-full items-center gap-3 sm:ml-auto sm:w-auto">
          <Field label="Paciente" value={patient} onChange={setPatient} placeholder="Nombre" />
          <Field
            label="Soy"
            value={operator}
            onChange={(value) => {
              setOperator(value);
              write(OPERATOR_KEY, value);
            }}
            placeholder="Tu nombre"
          />
        </div>
      </div>

      <div className="sticky top-0 z-10 flex border-b border-line bg-white px-4 py-2 lg:hidden">
        <Segmented label="Qué ver" value={view} onChange={setView} options={VIEWS} />
      </div>

      <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
        <main aria-label="Guion" className={cn("min-w-0 flex-1 px-3 py-4 sm:px-4 lg:block lg:overflow-y-auto lg:px-6", view !== "guion" && "hidden")}>
          <div className="mx-auto max-w-3xl">
            {onlyGeneratesLeads(clinic) && (
              <Alert>De momento no gestionamos los leads de esta clínica: solo los generamos.</Alert>
            )}
            {selection.notice && <Alert>{selection.notice}</Alert>}
            {selection.tab ? (
              <article className="card overflow-hidden">
                <Speech key={`${selection.tab.id}:${treatment}`} steps={steps} context={context} treatment={treatment} />
                <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-slate-50/60 px-4 py-2 sm:px-6">
                  {source ? (
                    <a
                      href={source}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-w-0 items-center gap-1.5 text-xs text-slate-500 hover:text-omni hover:underline"
                    >
                      <span className="truncate">Fuente: {selection.tab.title} (Google Docs)</span>
                      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                    </a>
                  ) : (
                    <span className="text-xs text-slate-500">Fuente: documento de guiones</span>
                  )}
                  <CopyButton
                    label="Copiar guion"
                    text={scriptToText(`${clinic.name} · ${scriptTitle}`, steps, context, treatment)}
                  />
                </footer>
              </article>
            ) : (
              selection.ref?.url && (
                <a href={selection.ref.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-omni hover:underline">
                  Abrir el guion en Google Docs
                  <ExternalLink aria-hidden className="size-4" />
                </a>
              )
            )}
          </div>
        </main>
        <aside
          aria-label="Datos de la clínica"
          className={cn(
            "min-w-0 border-line lg:flex lg:min-h-0 lg:w-[22rem] lg:shrink-0 lg:flex-col lg:border-l xl:w-[25rem]",
            view !== "datos" && "hidden",
          )}
        >
          <InfoPanel
            clinic={clinic}
            treatment={treatment}
            site={location?.name ?? null}
            selection={selection}
            context={context}
            scriptCriteria={extra}
            note={note}
            onNote={setNote}
            noteContext={{
              criteria: parseCriteria(financing),
              aid: clinic.aid,
              treatment,
              site: clinic.locations.length > 1 ? (location?.name ?? null) : null,
              today: isoDay(new Date()),
            }}
          />
        </aside>
      </div>
    </div>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

export function Workspace({ dataset }: { dataset: Extract<Dataset, { status: "ready" }> }) {
  const { clinics, scripts, meta, fromCache } = dataset;
  // La clínica abierta vive en la dirección: así funciona el botón «atrás» del navegador.
  const clinicId = useSearchParams().get(CLINIC_PARAM);
  const [filter, setFilter] = useFilter();
  // El buscador lateral empieza siempre oculto.
  const [browser, setBrowser] = useState(false);
  // Este componente solo se monta en el navegador, con los datos ya cargados.
  const [recents, setRecents] = useState<string[]>(readRecents);

  // Avisa cuando llega una publicación nueva de la Master con la app abierta.
  const lastVersion = useRef<number | null>(null);
  useEffect(() => {
    if (!meta) return;
    if (lastVersion.current !== null && meta.version > lastVersion.current) toast.success("Datos actualizados desde la Master");
    lastVersion.current = meta.version;
  }, [meta]);

  // La clínica se busca en cada render: así refleja al instante los cambios de la Master.
  const clinic = useMemo(() => clinics.find((c) => c.id === clinicId) ?? null, [clinics, clinicId]);
  const visible = filterClinics(clinics, filter);
  const open = clinic !== null;

  // Con una clínica abierta, «/» y Ctrl+K despliegan el buscador y Escape lo cierra.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") return setBrowser(false);
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if ((event.key === "/" && !typing) || (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey))) {
        event.preventDefault();
        setBrowser(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const goHome = () => {
    setBrowser(false);
    window.history.pushState(null, "", window.location.pathname);
  };

  const select = (next: Clinic) => {
    setBrowser(false);
    window.history.pushState(null, "", `?${CLINIC_PARAM}=${next.id}`);
    const updated = [next.id, ...recents.filter((id) => id !== next.id)].slice(0, MAX_RECENTS);
    setRecents(updated);
    write(RECENTS_KEY, JSON.stringify(updated));
    window.scrollTo({ top: 0 });
  };

  const status = (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-400">
      {fromCache && (
        <Tag tone="amber">
          <WifiOff aria-hidden className="size-3.5" />
          Sin conexión
        </Tag>
      )}
      {meta?.publishedAt && <span>Actualizado {formatDateTime(meta.publishedAt)}</span>}
    </span>
  );

  if (!clinic) {
    const recentClinics = recents.flatMap((id) => clinics.find((c) => c.id === id) ?? []);
    const browsing = filter.query || filter.treatment;
    const sorted = [...visible].sort((a, b) => fold(a.name).localeCompare(fold(b.name)));
    return (
      <div className="flex min-h-full flex-col">
        <TopBar />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">¿A qué clínica llamas?</h1>
            <p className="mb-5 mt-1 text-sm text-slate-500">
              {clinics.length} clínicas. Pulsa <kbd className="rounded border border-line bg-white px-1.5">/</kbd> para buscar y Enter para abrir.
            </p>
            <div className="text-left">
              <SearchBox clinics={clinics} filter={filter} onFilter={setFilter} onSelect={select} autoFocus />
            </div>
          </div>

          {!browsing && recentClinics.length > 0 && (
            <section className="mt-8">
              <h2 className="eyebrow mb-3">Recientes</h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {recentClinics.map((c) => (
                  <li key={c.id}>
                    <ClinicCard clinic={c} onSelect={select} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-8">
            <h2 className="eyebrow mb-3">
              {browsing ? `${sorted.length} resultado${sorted.length === 1 ? "" : "s"}` : "Todas las clínicas"}
            </h2>
            {sorted.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">Ninguna clínica coincide con la búsqueda.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sorted.map((c) => (
                  <li key={c.id}>
                    <ClinicCard clinic={c} onSelect={select} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="mt-8 flex justify-center">{status}</div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col lg:h-full">
      <TopBar>
        <button
          type="button"
          onClick={goHome}
          className="hidden h-8 rounded-lg px-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:inline-flex sm:items-center"
        >
          Todas las clínicas
        </button>
        <button
          type="button"
          aria-expanded={browser}
          onClick={() => setBrowser((value) => !value)}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-sm font-medium text-slate-700 md:hidden"
        >
          Clínicas
          <ChevronsRight aria-hidden className="size-4" />
        </button>
      </TopBar>

      <div className="relative flex flex-1 lg:min-h-0">
        {/* Plegado: una franja con la flecha para desplegar el buscador. */}
        <div className={cn("hidden w-11 shrink-0 flex-col border-r border-line bg-white md:flex", browser && "xl:hidden")}>
          <button
            type="button"
            aria-label="Mostrar el buscador de clínicas"
            aria-expanded={browser}
            title="Buscar otra clínica (/)"
            onClick={() => setBrowser(true)}
            className="flex flex-col items-center gap-3 py-3 text-slate-500 hover:bg-slate-50 hover:text-omni"
          >
            <ChevronsRight aria-hidden className="size-5" />
            <span className="text-xs font-semibold [writing-mode:vertical-rl]">Clínicas</span>
          </button>
        </div>

        {browser && (
          <>
            <button
              type="button"
              aria-label="Cerrar el buscador"
              tabIndex={-1}
              onClick={() => setBrowser(false)}
              className="fixed inset-0 z-20 cursor-default bg-ink/20 xl:hidden"
            />
            <nav
              aria-label="Clínicas"
              className="fixed inset-y-0 left-0 z-30 flex w-[min(20rem,85vw)] flex-col border-r border-line bg-white shadow-xl xl:static xl:z-auto xl:w-72 xl:shrink-0 xl:shadow-none"
            >
              <div className="space-y-2 border-b border-line p-3">
                <div className="flex items-center justify-between">
                  <p className="eyebrow">
                    {visible.length} de {clinics.length} clínicas
                  </p>
                  <button
                    type="button"
                    onClick={() => setBrowser(false)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <ChevronsLeft aria-hidden className="size-4" />
                    Ocultar
                  </button>
                </div>
                <SearchBox clinics={clinics} filter={filter} onFilter={setFilter} onSelect={select} autoFocus compact />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <ClinicList clinics={visible} selectedId={clinic.id} onSelect={select} />
              </div>
            </nav>
          </>
        )}

        <ClinicView key={clinic.id} clinic={clinic} clinics={clinics} scripts={scripts} status={status} />
      </div>
    </div>
  );
}
