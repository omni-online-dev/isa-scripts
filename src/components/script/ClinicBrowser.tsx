"use client";

import { Clock, MapPin, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TREATMENT_KEYS, TREATMENT_LABELS, type Clinic, type TreatmentKey } from "@/core/schema";
import { locationLabel, onlyGeneratesLeads, weekdayOf } from "@/lib/clinic";
import { fold } from "@/lib/text";
import { cn } from "@/lib/utils";
import { Tag, type Tone } from "@/components/ui/bits";

export const TREATMENT_TONES: Record<TreatmentKey, Tone> = {
  implantes: "cyan",
  ortodoncia: "violet",
  carillas: "teal",
  blanqueamiento: "slate",
  estetica: "amber",
  apnea: "emerald",
  digestivo: "emerald",
};

export interface Filter {
  query: string;
  treatment: TreatmentKey | null;
}

export function filterClinics(clinics: Clinic[], { query, treatment }: Filter): Clinic[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return clinics.filter((clinic) => {
    if (treatment && !clinic.treatments.includes(treatment)) return false;
    const haystack = fold(`${clinic.name} ${clinic.locations.map((l) => `${l.name ?? ""} ${l.address}`).join(" ")}`);
    return words.every((word) => haystack.includes(word));
  });
}

/** Buscador («/» o Ctrl+K) y filtro por tratamiento. Enter abre el primer resultado. */
export function SearchBox({
  clinics,
  filter,
  onFilter,
  onSelect,
  autoFocus,
  compact,
}: {
  clinics: Clinic[];
  filter: Filter;
  onFilter: (filter: Filter) => void;
  onSelect: (clinic: Clinic) => void;
  autoFocus?: boolean;
  /** En el panel lateral el filtro es un desplegable: ocupa una línea. */
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const present = TREATMENT_KEYS.filter((key) => clinics.some((c) => c.treatments.includes(key)));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if ((event.key === "/" && !typing) || (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey))) {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-2.5 size-5 text-slate-400" />
        <input
          ref={input}
          type="search"
          aria-label="Buscar clínica por nombre, ciudad o sede"
          placeholder="Clínica, ciudad o sede…"
          autoFocus={autoFocus}
          autoComplete="off"
          value={filter.query}
          // «/» es el atajo para llegar aquí: si ya se estaba en el buscador, no cuenta como texto.
          onChange={(event) => onFilter({ ...filter, query: event.target.value.replace(/^\//, "") })}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            const first = filterClinics(clinics, filter)[0];
            if (!first) return;
            onSelect(first);
            onFilter({ ...filter, query: "" });
            input.current?.blur();
          }}
          className="h-10 w-full rounded-lg border border-line bg-white pl-10 pr-3 text-sm text-slate-900 shadow-sm outline-none placeholder:text-slate-500 hover:border-slate-300 focus:border-omni focus:ring-2 focus:ring-cyan-100"
        />
      </div>
      {compact ? (
        <select
          aria-label="Filtrar por tratamiento"
          value={filter.treatment ?? ""}
          onChange={(event) => onFilter({ ...filter, treatment: (event.target.value || null) as TreatmentKey | null })}
          className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-sm text-slate-700"
        >
          <option value="">Todos los tratamientos</option>
          {present.map((key) => (
            <option key={key} value={key}>
              {TREATMENT_LABELS[key]}
            </option>
          ))}
        </select>
      ) : (
      <div role="group" aria-label="Filtrar por tratamiento" className="flex flex-wrap gap-1.5">
        {[null, ...present].map((key) => (
          <button
            key={key ?? "todas"}
            type="button"
            aria-pressed={filter.treatment === key}
            onClick={() => onFilter({ ...filter, treatment: key })}
            className={cn(
              "h-7 rounded-full border px-2.5 text-xs font-medium transition-colors",
              filter.treatment === key
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
            )}
          >
            {key ? TREATMENT_LABELS[key] : "Todas"}
          </button>
        ))}
      </div>
      )}
    </div>
  );
}

/** Lista lateral mientras se trabaja con una clínica. */
export function ClinicList({ clinics, selectedId, onSelect }: { clinics: Clinic[]; selectedId: string; onSelect: (c: Clinic) => void }) {
  if (!clinics.length) return <p className="px-3 py-6 text-center text-sm text-slate-500">Ninguna clínica coincide.</p>;
  return (
    <ul className="space-y-0.5">
      {clinics.map((clinic) => (
        <li key={clinic.id}>
          <button
            type="button"
            aria-current={clinic.id === selectedId ? "true" : undefined}
            onClick={() => onSelect(clinic)}
            className={cn(
              "w-full rounded-lg px-3 py-2 text-left transition-colors",
              clinic.id === selectedId ? "bg-cyan-50 ring-1 ring-cyan-200" : "hover:bg-slate-100",
            )}
          >
            <span className="block truncate text-sm font-medium text-slate-900">{clinic.name}</span>
            <span className="block truncate text-xs text-slate-500">{locationLabel(clinic)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function todayHours(clinic: Clinic): string | null {
  const day = weekdayOf(new Date());
  if (!day) return null;
  const hours = [...new Set(clinic.schedules.flatMap((s) => s.days[day] ?? []))];
  if (!hours.length) return null;
  return hours.length === 1 ? hours[0]! : "varios horarios";
}

export function ClinicCard({ clinic, onSelect }: { clinic: Clinic; onSelect: (c: Clinic) => void }) {
  const hours = todayHours(clinic);
  return (
    <button
      type="button"
      onClick={() => onSelect(clinic)}
      className="card flex h-full w-full flex-col gap-2 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-md"
    >
      <span className="text-sm font-semibold leading-snug text-slate-900">{clinic.name}</span>
      <span className="flex items-center gap-1.5 text-xs text-slate-500">
        <MapPin aria-hidden className="size-3.5 shrink-0" />
        {locationLabel(clinic)}
      </span>
      <span className="flex items-center gap-1.5 text-xs tabular-nums text-slate-500">
        <Clock aria-hidden className="size-3.5 shrink-0" />
        {hours ? `Hoy ${hours}` : "Sin horario fijo hoy"}
      </span>
      <span className="mt-auto flex flex-wrap gap-1 pt-1">
        {clinic.treatments.map((key) => (
          <Tag key={key} tone={TREATMENT_TONES[key]}>
            {TREATMENT_LABELS[key]}
          </Tag>
        ))}
        {onlyGeneratesLeads(clinic) && <Tag tone="red">Solo generamos leads</Tag>}
      </span>
    </button>
  );
}

export function useFilter() {
  return useState<Filter>({ query: "", treatment: null });
}
