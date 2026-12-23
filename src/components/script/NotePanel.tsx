"use client";

import { AlertTriangle, Check, RotateCcw } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import {
  DOCS,
  EMPTY_NOTE,
  INCOMES,
  INCOME_LABELS,
  activeRule,
  asnefNeeded,
  buildNote,
  docVerdict,
  incomeVerdict,
  rulesFor,
  type NoteContext,
  type NoteForm,
  type NoteIncome,
  type Verdict,
} from "@/core/scripts";
import { Segmented, copyText } from "@/components/ui/bits";
import { cn } from "@/lib/utils";

const INPUT =
  "h-9 w-full min-w-0 rounded-lg border border-line bg-white px-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-omni focus:ring-2 focus:ring-cyan-100";

const VERDICTS: Record<Verdict, { idle: string; active: string; suffix: string }> = {
  ok: {
    idle: "border-line bg-white text-slate-700 hover:border-slate-400",
    active: "border-emerald-600 bg-emerald-50 text-emerald-900",
    suffix: "",
  },
  no: {
    idle: "border-red-200 bg-white text-red-700 hover:border-red-400",
    active: "border-red-600 bg-red-50 text-red-800",
    suffix: " · No permitido",
  },
  review: {
    idle: "border-amber-200 bg-white text-amber-800 hover:border-amber-400",
    active: "border-amber-600 bg-amber-50 text-amber-900",
    suffix: " · Revisar",
  },
};

interface Option<T> {
  value: T;
  label: string;
  verdict?: Verdict;
}

function Choices<T extends string | number | boolean>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-slate-800">{label}</legend>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((option) => {
          const tone = VERDICTS[option.verdict ?? "ok"];
          const checked = option.value === value;
          return (
            <label
              key={String(option.value)}
              // `relative`: sin él, el control oculto se sale del panel y alarga la página.
              className={cn(
                "relative inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[13px] font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-omni",
                checked ? tone.active : tone.idle,
              )}
            >
              <input type="radio" name={name} className="sr-only" checked={checked} onChange={() => onChange(option.value)} />
              {checked && <Check aria-hidden className="size-3.5" />}
              {option.label}
              {tone.suffix}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const MEETS: Option<boolean>[] = [
  { value: true, label: "Sí, cumple" },
  { value: false, label: "No cumple", verdict: "no" },
];
// «No cumple» ya lo dice: sin la coletilla «No permitido».
function Meets({ requirement, value, onChange }: { requirement: string; value: boolean | null; onChange: (value: boolean) => void }) {
  return (
    <div role="group" aria-label="¿Cumple el requisito?" className="rounded-lg border border-line bg-slate-50 p-3">
      <p className="text-xs font-semibold text-slate-600">La clínica pide</p>
      <p className="text-sm text-slate-900">{requirement}</p>
      <div className="mt-2 flex gap-1.5">
        {MEETS.map((option) => {
          const tone = VERDICTS[option.verdict ?? "ok"];
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={value === option.value}
              onClick={() => onChange(option.value)}
              className={cn("h-8 rounded-lg border px-2.5 text-[13px] font-medium", value === option.value ? tone.active : tone.idle)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Notices({ tone, items }: { tone: "red" | "amber" | "slate"; items: string[] }) {
  if (!items.length) return null;
  return (
    <ul
      className={cn(
        "space-y-1 text-sm",
        tone === "red" && "rounded-lg border border-red-200 bg-red-50 p-3 font-medium text-red-800",
        tone === "amber" && "rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900",
        tone === "slate" && "text-xs text-slate-500",
      )}
    >
      {items.map((item) => (
        <li key={item} className="flex items-start gap-1.5">
          {tone !== "slate" && <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />}
          {item}
        </li>
      ))}
    </ul>
  );
}

/** El operador marca las respuestas durante la llamada y copia la nota en HighLevel. */
export function NotePanel({ form, onChange, context }: { form: NoteForm; onChange: (form: NoteForm) => void; context: NoteContext }) {
  const [copied, setCopied] = useState(false);
  const { criteria, aid } = context;
  const set = (changes: Partial<NoteForm>) => onChange({ ...form, ...changes });
  const note = buildNote(form, context);
  const blocked = note.missing.length > 0 || note.failed.length > 0;

  const rules = rulesFor(criteria, form.doc);
  const rule = activeRule(form, criteria);
  const income = form.income ? incomeVerdict(form.income, rule, aid) : null;
  const incomes: NoteIncome[] = [
    ...INCOMES.filter((key) => key !== "cuenta" || criteria.rules.some((r) => r.incomes.some((i) => i.income === "cuenta"))),
    "ayuda",
    "sin-ingresos",
    "no-especifica",
  ];
  const askAsnef = asnefNeeded(form, criteria);
  const noIncomeRules = rule ? !rule.incomes.length : criteria.rules.every((r) => !r.incomes.length);

  const copy = async () => {
    if (!(await copyText(note.text))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-3">
      <section className="card space-y-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="eyebrow">Nota de cita</h2>
          <button
            type="button"
            onClick={() => onChange({ ...EMPTY_NOTE, mode: form.mode })}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <RotateCcw aria-hidden className="size-3.5" />
            Vaciar
          </button>
        </div>
        <Segmented
          label="Tipo de nota"
          value={form.mode}
          onChange={(mode) => set({ mode })}
          options={[
            { value: "nueva", label: "Cita nueva" },
            { value: "reprogramar", label: "Reprogramar" },
          ]}
        />

        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm font-semibold text-slate-800">
            Fecha
            <input type="date" min={context.today} value={form.date} onChange={(e) => set({ date: e.target.value })} className={cn(INPUT, "mt-1 font-normal")} />
          </label>
          <label className="text-sm font-semibold text-slate-800">
            Hora
            <input type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} className={cn(INPUT, "mt-1 font-normal")} />
          </label>
        </div>

        {form.mode === "reprogramar" ? (
          <label className="block text-sm font-semibold text-slate-800">
            Motivo <span className="font-normal text-slate-500">(opcional)</span>
            <input value={form.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="Ej. no pudo venir por trabajo" autoComplete="off" className={cn(INPUT, "mt-1 font-normal")} />
          </label>
        ) : (
          <>
            <label className="block text-sm font-semibold text-slate-800">
              Necesidad del paciente
              <input value={form.need} onChange={(e) => set({ need: e.target.value })} placeholder="Ej. rehabilitación completa" autoComplete="off" className={cn(INPUT, "mt-1 font-normal")} />
            </label>

            <Choices
              label="Documentación"
              hint={criteria.needsDoc ? undefined : "Esta clínica no la exige."}
              value={form.doc}
              // Los requisitos dependen del documento: lo confirmado con otro no vale.
              onChange={(doc) => set({ doc, variant: null, docMeets: null, incomeMeets: null, asnef: null })}
              options={[
                ...DOCS.map((doc) => ({ value: doc, label: doc, verdict: docVerdict(doc, criteria) })),
                { value: "no-especifica" as const, label: "No especifica", verdict: "review" as const },
              ]}
            />
            {rules.length > 1 && (
              <Choices
                label={`¿Qué caso de ${form.doc} es?`}
                value={form.variant}
                onChange={(variant) => set({ variant, incomeMeets: null, asnef: null })}
                options={rules.map((r, i) => ({ value: i, label: r.qualifier ?? `Caso ${i + 1}` }))}
              />
            )}
            {rules.length === 1 && rule?.qualifier && (
              <Meets requirement={`${rule.doc} ${rule.qualifier}`} value={form.docMeets} onChange={(docMeets) => set({ docMeets })} />
            )}
            {rule?.detail && <p className="text-xs leading-relaxed text-slate-600">{rule.detail}</p>}

            <Choices
              label="Situación laboral"
              hint={noIncomeRules ? "Opcional: aquí no se cualifica por ingresos." : undefined}
              value={form.income}
              onChange={(value) => set({ income: value, guarantor: null, incomeMeets: null })}
              options={incomes.map((key) => ({ value: key, label: INCOME_LABELS[key], verdict: incomeVerdict(key, rule, aid).verdict }))}
            />
            {form.income === "tercero" && (
              <Choices
                label="¿Qué aporta el avalista?"
                value={form.guarantor}
                onChange={(guarantor) => set({ guarantor })}
                options={(["nomina", "pension", "autonomo"] as const).map((key) => ({ value: key, label: INCOME_LABELS[key] }))}
              />
            )}
            {income?.verdict === "ok" && income.requirement && (
              <Meets requirement={income.requirement} value={form.incomeMeets} onChange={(incomeMeets) => set({ incomeMeets })} />
            )}

            {askAsnef && (
              <Choices
                label="¿Está en ASNEF?"
                value={form.asnef}
                onChange={(asnef) => set({ asnef })}
                options={[
                  { value: "no", label: "Indica que no" },
                  { value: "si", label: "Sí", verdict: "no" },
                  { value: "no-especifica", label: "No especifica", verdict: "review" },
                ]}
              />
            )}
          </>
        )}
      </section>

      <section aria-label="Vista previa de la nota" className="card space-y-3 p-4">
        <h2 className="eyebrow">Vista previa</h2>
        <p className="select-text whitespace-pre-line break-words rounded-lg border border-line bg-slate-50 p-3 text-sm leading-relaxed text-slate-900">{note.text}</p>
        <div aria-live="polite" className="space-y-2">
          <Notices tone="red" items={note.failed} />
          <Notices tone="amber" items={note.review} />
          <Notices tone="slate" items={note.missing} />
        </div>
        <button
          type="button"
          disabled={blocked}
          onClick={copy}
          className="h-10 w-full rounded-lg bg-ink text-sm font-semibold text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
        >
          {copied ? "Nota copiada" : "Copiar nota"}
        </button>
        <p className="text-xs text-slate-500">Prepara el texto para pegarlo en HighLevel. No crea ni modifica citas, ni confirma la financiación.</p>
      </section>
    </div>
  );
}
