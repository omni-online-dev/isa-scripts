"use client";

import { ChevronDown, ExternalLink, ShieldAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  TREATMENT_LABELS,
  WEEKDAYS,
  WEEKDAY_LABELS,
  type Clinic,
  type Schedule,
  type TextSection,
  type TreatmentKey,
} from "@/core/schema";
import {
  asnefCheck,
  sectionsFor,
  splitPromotion,
  type AsnefCheck,
  type FillContext,
  type NoteContext,
  type NoteForm,
  type Selection,
} from "@/core/scripts";
import { datedLine, schedulesFor, startOfDay, weekdayOf, yesNo } from "@/lib/clinic";
import { cn } from "@/lib/utils";
import { CopyButton, MasterText, Tag } from "@/components/ui/bits";
import { NotePanel } from "./NotePanel";
import { Line } from "./Speech";

const PANEL_TABS = ["info", "cita", "objeciones", "notas"] as const;
type PanelTab = (typeof PANEL_TABS)[number];
const PANEL_LABELS: Record<PanelTab, string> = {
  info: "Info",
  cita: "Cita",
  objeciones: "Objeciones",
  notas: "Notas",
};

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="eyebrow">{title}</h2>
        {action}
      </div>
      <div className="text-sm leading-relaxed text-slate-800">{children}</div>
    </section>
  );
}

/** Un apartado dentro de una tarjeta que reúne varios. */
function Block({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="py-2.5 first:pt-0 last:pb-0">
      <div className="mb-0.5 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-500">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}

const Empty = () => <span className="text-slate-400">Sin dato en la Master</span>;

const names = (section: TextSection) => section.treatments.map((t) => TREATMENT_LABELS[t]).join(" y ");

function SectionList({ sections }: { sections: TextSection[] }) {
  return (
    <div className="space-y-3">
      {sections.map((section, i) => (
        <div key={i}>
          {section.treatments.length > 0 && <p className="mb-0.5 text-xs font-semibold text-omni">{names(section)}</p>}
          <MasterText text={section.lines.join("\n")} />
        </div>
      ))}
    </div>
  );
}

/** Primero lo del tratamiento elegido; lo demás queda plegado, nunca se oculta del todo. */
function ByTreatment({
  title,
  sections,
  treatment,
  lead,
  children,
  as: Wrapper = Card,
}: {
  title: string;
  sections: TextSection[];
  treatment: TreatmentKey | null;
  lead?: ReactNode;
  children?: ReactNode;
  as?: typeof Card | typeof Block;
}) {
  const own = sectionsFor(sections, treatment);
  const others = sections.filter((s) => !own.includes(s));
  const text = own.flatMap((s) => s.lines).join("\n");
  return (
    <Wrapper title={title} action={text && <CopyButton text={text} name={`Copiar ${title.toLowerCase()}`} />}>
      {lead}
      {own.length ? <SectionList sections={own} /> : <Empty />}
      {children}
      {others.length > 0 && (
        <details className="mt-3 border-t border-line pt-2">
          <summary className="cursor-pointer text-xs font-medium text-slate-500">Otros tratamientos</summary>
          <div className="mt-2 text-slate-600">
            <SectionList sections={others} />
          </div>
        </details>
      )}
    </Wrapper>
  );
}

/** Se ve de un vistazo si en esta clínica hay que preguntar por ASNEF. */
export function AsnefTag({ check }: { check: AsnefCheck }) {
  if (check.required === null) return null;
  return check.required ? (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-3 text-sm font-semibold text-amber-900">
      <ShieldAlert aria-hidden className="size-4 shrink-0" />
      Consultar ASNEF{check.scope && `: ${check.scope}`}
    </span>
  ) : (
    <span className="inline-flex min-h-8 items-center rounded-lg border border-line bg-slate-50 px-3 text-sm font-medium text-slate-600">
      No consultar ASNEF
    </span>
  );
}

function Plain({ title, value, as: Wrapper = Card }: { title: string; value: string | null; as?: typeof Card | typeof Block }) {
  return <Wrapper title={title}>{value ? <MasterText text={value} /> : <Empty />}</Wrapper>;
}

function Answer({ label, value }: { label: string; value: string | null }) {
  const answer = yesNo(value);
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right">
        {answer === null ? (
          (value ?? <Empty />)
        ) : (
          <Tag tone={answer ? "emerald" : "red"}>{value}</Tag>
        )}
      </dd>
    </div>
  );
}

function ScheduleCard({ schedule, today, showSite }: { schedule: Schedule; today: Date; showSite: boolean }) {
  const current = weekdayOf(today);
  const dated = schedule.extraDates.map((text) => datedLine(text, today));
  const upcoming = dated.filter((d) => !d.date || d.date >= startOfDay(today));
  const past = dated.length - upcoming.length;
  const weekly = WEEKDAYS.some((day) => schedule.days[day]);
  const title = ["Horario", showSite ? schedule.site : null, schedule.label].filter(Boolean).join(" · ");

  return (
    <Card title={title} action={schedule.duration && <Tag>{schedule.duration}</Tag>}>
      {weekly && (
        <table className="w-full tabular-nums">
          <tbody>
            {/* Solo los días con horario; hoy se ve siempre, aunque no lo tenga. */}
            {WEEKDAYS.filter((day) => schedule.days[day] || day === current).map((day) => (
              <tr key={day} className={cn("align-top", day === current && "bg-cyan-50 font-medium text-cyan-950")}>
                <th scope="row" className="w-24 rounded-l-lg py-1 pl-2 text-left font-medium">
                  {WEEKDAY_LABELS[day]}
                  {day === current && <span className="sr-only"> (hoy)</span>}
                </th>
                <td className="rounded-r-lg py-1 pr-2">{schedule.days[day] ?? <span className="text-slate-300">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {upcoming.length > 0 && (
        <div className={cn(weekly && "mt-3 border-t border-line pt-2")}>
          <p className="mb-1 text-xs font-semibold text-slate-500">Fechas sueltas</p>
          <ul className="space-y-0.5 tabular-nums">
            {upcoming.map((d) => (
              <li key={d.text}>{d.text}</li>
            ))}
          </ul>
        </div>
      )}
      {!weekly && upcoming.length === 0 && (
        <p className="text-slate-500">
          Sin horario fijo{past > 0 ? " (las fechas sueltas ya han pasado)" : ""}. Consulta las notas y la agenda de la clínica.
        </p>
      )}
      {schedule.priority && (
        <p className="mt-3">
          <Tag tone="violet">Prioridad: {schedule.priority}</Tag>
        </p>
      )}
      {schedule.notes && (
        <details className="group mt-3 border-t border-line pt-2" open={schedule.notes.length < 240}>
          <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-semibold text-slate-500">
            Notas de agenda
            <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180" />
          </summary>
          <MasterText text={schedule.notes} className="mt-1.5" />
        </details>
      )}
    </Card>
  );
}

interface Props {
  clinic: Clinic;
  treatment: TreatmentKey | null;
  site: string | null;
  selection: Selection;
  context: FillContext;
  /** Criterios que solo aparecen en el guion, no en la Master. */
  scriptCriteria: string[];
  note: NoteForm;
  onNote: (note: NoteForm) => void;
  noteContext: NoteContext;
}

/** Todo lo que el operador consulta sin salir del guion. */
export function InfoPanel({ clinic, treatment, site, selection, context, scriptCriteria, note, onNote, noteContext }: Props) {
  const [tab, setTab] = useState<PanelTab>("info");
  const today = new Date();
  const schedules = schedulesFor(clinic, treatment, site);
  const { offer, operational } = splitPromotion(clinic.promotion);
  const longTerm = sectionsFor(clinic.longTerm, treatment).flatMap((s) => s.lines);

  return (
    <div className="flex flex-col lg:min-h-0 lg:flex-1">
      {/* La barra de pestañas queda fuera de la zona que se desplaza: nada pasa por detrás. */}
      <div role="tablist" aria-label="Información de la clínica" className="flex shrink-0 gap-1 border-b border-line bg-white px-3 py-2">
        {PANEL_TABS.map((value) => (
          <button
            key={value}
            role="tab"
            type="button"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              "h-9 min-w-0 flex-auto rounded-lg px-1 text-sm font-medium transition-colors",
              tab === value ? "bg-cyan-50 text-cyan-800" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {PANEL_LABELS[value]}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={PANEL_LABELS[tab]} className="relative space-y-3 p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {tab === "info" && (
          <>
            <Card title="Info rápida">
              <div className="divide-y divide-line">
                <ByTreatment as={Block} title="Promoción" sections={offer} treatment={treatment} />
                <ByTreatment
                  as={Block}
                  title="Criterios de financiación"
                  sections={clinic.financing}
                  treatment={treatment}
                  lead={
                    <div className="mb-2 empty:hidden">
                      <AsnefTag check={asnefCheck(sectionsFor(clinic.financing, treatment))} />
                    </div>
                  }
                >
                  {scriptCriteria.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-0.5 text-xs font-semibold text-omni">Además, según el guion</p>
                      <MasterText text={scriptCriteria.join("\n")} />
                    </div>
                  )}
                </ByTreatment>
                <Plain as={Block} title="Ayudas" value={clinic.aid} />
                <Plain as={Block} title="Seguros" value={clinic.insurance} />
                {operational.length > 0 && (
                  <ByTreatment as={Block} title="Notas operativas" sections={operational} treatment={treatment} />
                )}
              </div>
            </Card>
            {schedules.length ? (
              schedules.map((schedule, i) => (
                <ScheduleCard key={i} schedule={schedule} today={today} showSite={clinic.locations.length > 1} />
              ))
            ) : (
              <Card title="Horario">
                <Empty />
              </Card>
            )}
            <Card title="Antes de agendar">
              <dl className="divide-y divide-line">
                <Answer label="El mismo día" value={clinic.sameDay} />
                <Answer label="A más de 72 horas" value={longTerm.join(" · ") || null} />
                <Answer label="Recordatorio" value={clinic.reminder} />
                <Answer label="WhatsApp" value={clinic.whatsapp} />
              </dl>
              {clinic.platform && (
                <p className="mt-2 border-t border-line pt-2">
                  Agenda externa:{" "}
                  {clinic.platform.url ? (
                    <a href={clinic.platform.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-omni hover:underline">
                      {clinic.platform.name}
                      <ExternalLink aria-hidden className="size-3.5" />
                    </a>
                  ) : (
                    <span className="font-medium">{clinic.platform.name}</span>
                  )}
                </p>
              )}
            </Card>
            <ByTreatment title="Puntos de valor" sections={clinic.valuePoints} treatment={treatment} />
          </>
        )}

        {tab === "cita" && <NotePanel form={note} onChange={onNote} context={noteContext} />}

        {tab === "objeciones" && (
          <>
            {selection.generalObjections && (
              <p className="text-xs text-slate-500">Este guion no trae objeciones: se muestran las generales.</p>
            )}
            {selection.objections.length === 0 && <p className="text-sm text-slate-500">No hay objeciones para este guion.</p>}
            {selection.objections.map((objection) => (
              <details key={objection.title} name="objeciones" className="card group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm font-semibold text-slate-900 hover:text-omni">
                  {objection.title.charAt(0) + objection.title.slice(1).toLowerCase()}
                  <ChevronDown aria-hidden className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-2 border-t border-line px-4 py-3 text-[15px] leading-relaxed text-slate-800">
                  {objection.response.map((line, i) => (
                    <p key={i}>
                      <Line text={line} context={context} />
                    </p>
                  ))}
                  {objection.close && (
                    <p className="rounded-lg bg-cyan-50 p-3 font-medium text-cyan-900">
                      Cierre: «<Line text={objection.close} context={context} />»
                    </p>
                  )}
                </div>
              </details>
            ))}
          </>
        )}

        {tab === "notas" && (
          <>
            <Plain title="Notas especiales" value={clinic.notes} />
            {selection.tab && selection.tab.intro.length > 0 && (
              <Card title="Sobre este guion">
                {selection.tab.intro.map((line, i) => (
                  <p key={i} className="mt-1 first:mt-0">
                    {line}
                  </p>
                ))}
              </Card>
            )}
            <Card title="Guiones asignados en la Master">
              {clinic.scripts.length ? (
                <ul className="space-y-2">
                  {clinic.scripts.map((script, i) => (
                    <li key={i}>
                      <p>{script.label}</p>
                      {script.url && (
                        <a href={script.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-omni hover:underline">
                          Abrir en el documento
                          <ExternalLink aria-hidden className="size-3.5" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty />
              )}
            </Card>
            <ByTreatment title="Criterios del formulario (Media Buyers)" sections={clinic.mbCriteria} treatment={treatment} />
            {(clinic.mbLinks.length > 0 || clinic.mbInfo) && (
              <Card title="Para Media Buyers">
                {clinic.mbLinks.map((link) => (
                  <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-medium text-omni hover:underline">
                    Criterios del formulario{link.label ? ` · ${link.label}` : ""}
                    <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                ))}
                {clinic.mbInfo && <MasterText text={clinic.mbInfo} className="mt-2" />}
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}
