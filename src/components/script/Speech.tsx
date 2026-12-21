"use client";

import { Check, ChevronRight, CornerDownRight, MessageCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ScriptBlock, ScriptStep, ScriptTab, TreatmentKey } from "@/core/schema";
import { fillLine, plainText, type FillContext } from "@/core/scripts";
import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/ui/bits";

/** Una línea del guion con los datos de la clínica resaltados y los huecos marcados. */
export function Line({ text, context }: { text: string; context: FillContext }) {
  return (
    <>
      {fillLine(text, context).map((segment, i) => {
        if (segment.type === "text") return <span key={i}>{segment.text}</span>;
        if (segment.type === "blank") {
          return (
            <span key={i} className="mx-0.5 rounded border border-dashed border-amber-400 bg-amber-50 px-1.5 text-[0.85em] font-medium text-amber-800">
              {segment.text}
            </span>
          );
        }
        return (
          <strong
            key={i}
            className={cn(
              "rounded bg-cyan-50 px-1 font-semibold text-cyan-900",
              // Un dato largo (puntos de valor) se lee mejor en su propio bloque.
              segment.text.length > 90 && "my-1.5 block border-l-2 border-omni px-3 py-2 font-medium",
            )}
          >
            {segment.text}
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
      <p className="flex items-center gap-2 text-xs font-medium text-slate-400">
        <MessageCircle aria-hidden className="size-3.5" />
        {block.text}
        <span aria-hidden className="h-px flex-1 bg-line" />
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
    <li className={cn("card overflow-hidden", done && "opacity-60")}>
      <div className="flex items-center gap-3 px-5 pt-4">
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={done}
          aria-label={done ? `Desmarcar el paso ${number}` : `Marcar el paso ${number} como hecho`}
          title={done ? "Desmarcar" : "Marcar como hecho"}
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors",
            done ? "bg-emerald-500 text-white" : "bg-ink text-white hover:bg-omni",
          )}
        >
          {done ? <Check aria-hidden className="size-4" /> : number}
        </button>
        <h3 className="eyebrow flex-1 text-slate-600">{step.title}</h3>
        <CopyButton text={spoken(main!.blocks, context)} name={`Copiar el paso ${number}`} />
      </div>

      {!done && (
        <div className="space-y-3 px-5 pb-5 pt-3">
          {main!.blocks.map((block, i) => (
            <Block key={i} block={block} context={context} />
          ))}
          {alternatives.map((branch, i) =>
            branch.blocks.length === 0 ? (
              <Condition key={i}>
                <p className="px-3 py-2 text-sm font-medium text-amber-900">
                  <Line text={branch.condition!} context={context} />
                </p>
              </Condition>
            ) : (
              <Condition key={i}>
                <details className="group">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100/60">
                    <ChevronRight aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-90" />
                    {branch.condition}
                  </summary>
                  <div className="space-y-3 border-t border-amber-200 bg-white p-4">
                    {branch.blocks.map((block, j) => (
                      <Block key={j} block={block} context={context} />
                    ))}
                  </div>
                </details>
              </Condition>
            ),
          )}
        </div>
      )}
      {done && <div className="pb-4" />}
    </li>
  );
}

const Condition = ({ children }: { children: ReactNode }) => (
  <div className="overflow-hidden rounded-lg border border-amber-200 bg-amber-50">{children}</div>
);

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
    <div>
      {tab.intro.length > 0 && (
        <details className="mb-3 rounded-lg border border-line bg-white px-4 py-2 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700">Sobre este guion</summary>
          {tab.intro.map((line, i) => (
            <p key={i} className="mt-2">
              {line}
            </p>
          ))}
        </details>
      )}
      <ol className="space-y-3">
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
    </div>
  );
}
