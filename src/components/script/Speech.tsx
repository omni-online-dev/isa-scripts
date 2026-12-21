"use client";

import { Check, ChevronRight, CornerDownRight, MessageCircle } from "lucide-react";
import { useState } from "react";
import type { ScriptBlock, ScriptStep, ScriptTab, TreatmentKey } from "@/core/schema";
import { fillLine, plainText, type FillContext } from "@/core/scripts";
import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/ui/bits";

/** Una línea del guion con los datos de la clínica resaltados y los huecos marcados. */
export function Line({ text, context }: { text: string; context: FillContext }) {
  const segments = fillLine(text, context);
  // Un dato largo (puntos de valor) se lee mejor en su propio bloque.
  const long = (i: number) => segments[i]?.type === "value" && segments[i].text.length > 90;
  const punctuation = /^\s*[.,;:]+/;
  return (
    <>
      {segments.map((segment, i) => {
        // La puntuación que sigue a un bloque se queda dentro de él, no suelta en otra línea.
        if (segment.type === "text") return <span key={i}>{long(i - 1) ? segment.text.replace(punctuation, "") : segment.text}</span>;
        if (segment.type === "blank") {
          return (
            <span key={i} className="mx-0.5 border-b border-dashed border-amber-500 px-0.5 font-medium text-amber-700">
              {segment.text}
            </span>
          );
        }
        return (
          <strong
            key={i}
            className={cn(
              "font-semibold text-cyan-800",
              long(i) && "my-2 block border-l-2 border-cyan-300 pl-3 font-medium",
            )}
          >
            {segment.text}
            {long(i) && segments[i + 1]?.type === "text" && segments[i + 1]?.text.match(punctuation)?.[0].trim()}
          </strong>
        );
      })}
    </>
  );
}

function Block({ block, context }: { block: ScriptBlock; context: FillContext }) {
  if (block.kind === "say") {
    return (
      <p className="text-[17px] leading-relaxed text-slate-900">
        <Line text={block.text} context={context} />
      </p>
    );
  }
  if (block.kind === "reply") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-slate-400">
        <MessageCircle aria-hidden className="size-3.5" />
        {block.text}
      </p>
    );
  }
  if (block.kind === "treatment") {
    return <p className="eyebrow pt-1 text-omni">{block.text}</p>;
  }
  return (
    <p className="flex items-start gap-2 text-sm leading-relaxed text-slate-500">
      <CornerDownRight aria-hidden className="mt-1 size-3.5 shrink-0" />
      <span>
        <Line text={block.text} context={context} />
      </span>
    </p>
  );
}

interface Branch {
  condition: string | null;
  blocks: ScriptBlock[];
}

/** Lo que cuelga de un «Si…» se agrupa para plegarlo: el camino principal queda limpio. */
function toBranches(blocks: ScriptBlock[]): Branch[] {
  const branches: Branch[] = [{ condition: null, blocks: [] }];
  for (const block of blocks) {
    if (block.kind !== "condition") {
      branches.at(-1)!.blocks.push(block);
      continue;
    }
    // «Si no conoce la zona: No hay problema…» trae la respuesta en la misma línea.
    const inline = block.text.match(/^([^:]{4,80}):\s*(.{25,})$/);
    branches.push({
      condition: inline?.[1] ?? block.text,
      blocks: inline ? [{ kind: "say", text: inline[2]! }] : [],
    });
  }
  return branches;
}

/** Con apartados por tratamiento (Implantes / Ortodoncia…) solo se ve el elegido. */
function onlyTreatment(blocks: ScriptBlock[], treatment: TreatmentKey | null): ScriptBlock[] {
  if (!treatment || !blocks.some((b) => b.kind === "treatment" && b.treatments?.includes(treatment))) return blocks;
  let skipping = false;
  return blocks.filter((block) => {
    if (block.kind === "treatment") {
      skipping = !block.treatments?.includes(treatment);
      return !skipping;
    }
    if (block.kind !== "say") skipping = false;
    return !skipping;
  });
}

const spoken = (blocks: ScriptBlock[], context: FillContext) =>
  blocks
    .filter((b) => b.kind === "say")
    .map((b) => plainText(b.text, context))
    .join("\n");

export function scriptToText(title: string, steps: ScriptStep[], context: FillContext, treatment: TreatmentKey | null): string {
  const body = steps.map((step, i) => {
    const main = toBranches(onlyTreatment(step.blocks, treatment))[0]!.blocks;
    return `${i + 1}. ${step.title.toUpperCase()}\n${spoken(main, context)}`;
  });
  return [title, ...body].join("\n\n");
}

function Step({
  step,
  number,
  done,
  onToggle,
  context,
  treatment,
}: {
  step: ScriptStep;
  number: number;
  done: boolean;
  onToggle: () => void;
  context: FillContext;
  treatment: TreatmentKey | null;
}) {
  const branches = toBranches(onlyTreatment(step.blocks, treatment));
  const [main, ...alternatives] = branches;

  return (
    <li className="px-4 py-4 sm:px-6 sm:py-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={done}
          aria-label={done ? `Desmarcar el paso ${number}` : `Marcar el paso ${number} como hecho`}
          title={done ? "Desmarcar" : "Marcar como hecho"}
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors",
            done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 text-slate-600 hover:border-omni hover:text-omni",
          )}
        >
          {done ? <Check aria-hidden className="size-4" /> : number}
        </button>
        <h3 className={cn("eyebrow flex-1", done && "text-slate-400 line-through")}>{step.title}</h3>
        <CopyButton text={spoken(main!.blocks, context)} name={`Copiar el paso ${number}`} className="text-slate-400" />
      </div>

      {!done && (
        <div className="mt-3 space-y-3 sm:pl-10">
          {main!.blocks.map((block, i) => (
            <Block key={i} block={block} context={context} />
          ))}
          {alternatives.map((branch, i) =>
            branch.blocks.length === 0 ? (
              <p key={i} className="border-l-2 border-amber-300 pl-3 text-sm font-medium text-amber-800">
                <Line text={branch.condition!} context={context} />
              </p>
            ) : (
              <details key={i} className="group border-l-2 border-amber-300">
                <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-r-lg pl-2 pr-3 text-sm font-medium text-amber-800 hover:bg-amber-50">
                  <ChevronRight aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-90" />
                  {branch.condition}
                </summary>
                <div className="space-y-3 py-2 pl-3">
                  {branch.blocks.map((block, j) => (
                    <Block key={j} block={block} context={context} />
                  ))}
                </div>
              </details>
            ),
          )}
        </div>
      )}
    </li>
  );
}

/** El estado de «hecho» se reinicia al cambiar de clínica o de guion (ver `key` en quien lo usa). */
export function Speech({ tab, context, treatment }: { tab: ScriptTab; context: FillContext; treatment: TreatmentKey | null }) {
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const toggle = (i: number) =>
    setDone((current) => {
      const next = new Set(current);
      if (!next.delete(i)) next.add(i);
      return next;
    });

  return (
    <ol className="divide-y divide-line">
      {tab.steps.map((step, i) => (
        <Step
          key={i}
          step={step}
          number={i + 1}
          done={done.has(i)}
          onToggle={() => toggle(i)}
          context={context}
          treatment={treatment}
        />
      ))}
    </ol>
  );
}
