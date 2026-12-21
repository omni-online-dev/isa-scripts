"use client";

import { AlertTriangle, ExternalLink, MapPin, PanelLeft, WifiOff, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { TREATMENT_LABELS, type Clinic, type TreatmentKey } from "@/core/schema";
import {
  CALL_KINDS,
  CALL_KIND_LABELS,
  buildContext,
  scriptRefFor,
  sectionsFor,
  selectScript,
  type CallKind,
} from "@/core/scripts";
import { TopBar } from "@/components/AppShell";
import { locationLabel, locationMessage, mapsUrl, onlyGeneratesLeads, schedulesFor, yesNo } from "@/lib/clinic";
import type { Dataset } from "@/lib/dataset";
import { fold, formatDateTime } from "@/lib/text";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Tag } from "@/components/ui/bits";
import { ClinicCard, ClinicList, SearchBox, TREATMENT_TONES, filterClinics, useFilter } from "./ClinicBrowser";
import { InfoPanel } from "./InfoPanel";
import { Speech, scriptToText } from "./Speech";

const RECENTS_KEY = "omniscripts:recientes";
const OPERATOR_KEY = "omniscripts:operador";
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
    <label className="flex items-center gap-2 text-xs font-medium text-slate-500">
      {label}
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="h-9 w-32 rounded-lg border border-line bg-white px-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-omni focus:ring-2 focus:ring-cyan-100"
      />
    </label>
  );
}

function YesNoTag({ label, value }: { label: string; value: string | null }) {
  const answer = yesNo(value);
  if (answer === null) return null;
  return (
    <Tag tone={answer ? "emerald" : "red"}>
      {label}: {answer ? "Sí" : "No"}
    </Tag>
  );
}

function ClinicView({ clinic, scripts, status }: { clinic: Clinic; scripts: Extract<Dataset, { status: "ready" }>["scripts"]; status: ReactNode }) {
  // Se monta de nuevo por clínica (`key`): tratamiento, sede y paciente empiezan de cero.
  const [treatmentKey, setTreatment] = useState<TreatmentKey | null>(clinic.treatments[0] ?? null);
  const [kind, setKind] = useState<CallKind>("primera");
  const [siteIndex, setSiteIndex] = useState(0);
  const [patient, setPatient] = useState("");
  const [operator, setOperator] = useState(() => read(OPERATOR_KEY));

  const treatment = treatmentKey && clinic.treatments.includes(treatmentKey) ? treatmentKey : (clinic.treatments[0] ?? null);
  const location = clinic.locations[siteIndex] ?? clinic.locations[0] ?? null;
  const selection = selectScript(clinic, treatment, kind, scripts);
  const duration = schedulesFor(clinic, treatment, location?.name ?? null)[0]?.duration ?? null;
  const context = buildContext(clinic, treatment, location, { patient, operator, duration });
  const longTerm = sectionsFor(clinic.longTerm, treatment)[0]?.lines[0] ?? null;
  const assigned = scriptRefFor(clinic, treatment);
  const scriptTitle = selection.tab ? selection.tab.title : CALL_KIND_LABELS[kind];

  return (
    <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
      <header className="border-b border-line bg-white px-4 py-3 lg:px-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="text-xl font-bold text-slate-900">{clinic.name}</h1>
          <div className="flex flex-wrap gap-1.5">
            {clinic.treatments.map((key) => (
              <Tag key={key} tone={TREATMENT_TONES[key]}>
                {TREATMENT_LABELS[key]}
              </Tag>
            ))}
            <YesNoTag label="Mismo día" value={clinic.sameDay} />
            <YesNoTag label="+72 h" value={longTerm} />
            <YesNoTag label="Recordatorio" value={clinic.reminder} />
            {assigned && <Tag title="Guion que indica la Master">{assigned.label.length > 34 ? `${assigned.label.slice(0, 32)}…` : assigned.label}</Tag>}
          </div>
          <span className="ml-auto">{status}</span>
        </div>

        {location ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700">
            <MapPin aria-hidden className="size-4 shrink-0 text-omni" />
            {clinic.locations.length > 1 && (
              <select
                aria-label="Sede"
                value={siteIndex}
                onChange={(event) => setSiteIndex(Number(event.target.value))}
                className="h-8 rounded-lg border border-cyan-300 bg-cyan-50 px-2 text-sm font-semibold text-cyan-900"
              >
                {clinic.locations.map((l, i) => (
                  <option key={l.name ?? i} value={i}>
                    {l.name ?? `Sede ${i + 1}`}
                  </option>
                ))}
              </select>
            )}
            <span>{location.address}</span>
            {location.reference && <span className="text-slate-500">· {location.reference}</span>}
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
              <CopyButton text={locationMessage(clinic, location, patient)} label="Mensaje WhatsApp" name="Copiar mensaje de ubicación para WhatsApp" />
            </span>
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-500">La Master no indica la dirección.</p>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-white px-4 py-2 lg:px-5">
        {clinic.treatments.length > 1 && treatment && (
          <Segmented
            label="Tratamiento"
            value={treatment}
            onChange={setTreatment}
            options={clinic.treatments.map((key) => ({ value: key, label: TREATMENT_LABELS[key] }))}
          />
        )}
        <Segmented
          label="Tipo de llamada"
          value={kind}
          onChange={setKind}
          options={CALL_KINDS.map((value) => ({ value, label: CALL_KIND_LABELS[value] }))}
        />
        <div className="ml-auto flex flex-wrap items-center gap-3">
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

      <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
        <main aria-label="Guion" className="min-w-0 flex-1 px-4 py-4 lg:overflow-y-auto lg:px-5">
          <div className="mx-auto max-w-3xl">
            {onlyGeneratesLeads(clinic) && (
              <Alert>De momento no gestionamos los leads de esta clínica: solo los generamos.</Alert>
            )}
            {selection.notice && <Alert>{selection.notice}</Alert>}
            {selection.tab ? (
              <>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="eyebrow">Guion · {selection.tab.title}</h2>
                  <CopyButton label="Copiar guion" text={scriptToText(`${clinic.name} · ${scriptTitle}`, selection.tab.steps, context, treatment)} />
                </div>
                <Speech key={`${selection.tab.id}:${treatment}`} tab={selection.tab} context={context} treatment={treatment} />
              </>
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
        <aside aria-label="Datos de la clínica" className="border-line px-4 py-3 lg:w-[22rem] lg:shrink-0 lg:overflow-y-auto lg:border-l xl:w-[25rem]">
          <InfoPanel clinic={clinic} treatment={treatment} site={location?.name ?? null} selection={selection} context={context} />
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
  const [clinicId, setClinicId] = useState<string | null>(null);
  const [filter, setFilter] = useFilter();
  const [drawer, setDrawer] = useState(false);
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

  const select = (next: Clinic) => {
    setClinicId(next.id);
    setDrawer(false);
    const updated = [next.id, ...recents.filter((id) => id !== next.id)].slice(0, MAX_RECENTS);
    setRecents(updated);
    write(RECENTS_KEY, JSON.stringify(updated));
    window.scrollTo({ top: 0 });
  };

  const status = (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-500">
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
          onClick={() => setClinicId(null)}
          className="hidden h-8 rounded-lg px-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:inline-flex sm:items-center"
        >
          Todas las clínicas
        </button>
        <button
          type="button"
          aria-expanded={drawer}
          onClick={() => setDrawer((open) => !open)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-sm font-medium text-slate-700 xl:hidden"
        >
          <PanelLeft aria-hidden className="size-4" />
          Cambiar clínica
        </button>
      </TopBar>

      <div className="relative flex flex-1 lg:min-h-0">
        <nav
          aria-label="Clínicas"
          className={cn(
            "w-72 shrink-0 flex-col border-r border-line bg-white xl:flex",
            drawer ? "absolute inset-y-0 left-0 z-20 flex shadow-lg" : "hidden",
          )}
        >
          <div className="border-b border-line p-3">
            {drawer && (
              <button type="button" onClick={() => setDrawer(false)} className="mb-2 flex items-center gap-1 text-sm text-slate-500 xl:hidden">
                <X aria-hidden className="size-4" />
                Cerrar
              </button>
            )}
            <SearchBox clinics={clinics} filter={filter} onFilter={setFilter} onSelect={select} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <ClinicList clinics={visible} selectedId={clinic.id} onSelect={select} />
          </div>
          <p className="border-t border-line px-3 py-2 text-xs text-slate-500">
            {visible.length} de {clinics.length} · {locationLabel(clinic)}
          </p>
        </nav>

        <ClinicView key={clinic.id} clinic={clinic} scripts={scripts} status={status} />
      </div>
    </div>
  );
}
