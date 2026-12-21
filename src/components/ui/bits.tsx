"use client";

import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { splitSecrets } from "@/lib/clinic";
import { cn } from "@/lib/utils";

export type Tone = "slate" | "cyan" | "teal" | "violet" | "emerald" | "amber" | "red";

const TONES: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700",
  cyan: "bg-cyan-50 text-cyan-800",
  teal: "bg-teal-50 text-teal-800",
  violet: "bg-violet-50 text-violet-800",
  emerald: "bg-emerald-50 text-emerald-800",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
};

export function Tag({ tone = "slate", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-medium", TONES[tone])}
    >
      {children}
    </span>
  );
}

/** Grupo de botones excluyentes. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-slate-50 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-8 shrink-0 rounded-md px-3 text-sm font-medium transition-colors",
            option.value === value ? "bg-ink text-white shadow-sm" : "text-slate-600 hover:bg-white hover:text-slate-900",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    toast.error("No se pudo copiar. Selecciona el texto y cópialo a mano.");
    return false;
  }
}

/** Botón de copiar; sin `label` queda solo el icono (con nombre accesible). */
export function CopyButton({
  text,
  label,
  name = "Copiar",
  className,
}: {
  text: string;
  label?: string;
  name?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      aria-label={label ? undefined : name}
      title={name}
      onClick={async () => {
        if (!(await copyText(text))) return;
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className={cn(
        "inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900",
        label && "px-2.5",
        className,
      )}
    >
      <Icon aria-hidden className={cn("size-4", copied && "text-emerald-600")} />
      {label && (copied ? "Copiado" : label)}
    </button>
  );
}

function Password({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      onClick={() => setShown((v) => !v)}
      aria-label={shown ? "Ocultar contraseña" : "Mostrar contraseña"}
      className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 font-mono text-[13px] text-slate-800 hover:bg-slate-200"
    >
      {shown ? value : "••••••••"}
      <Icon aria-hidden className="size-3.5" />
    </button>
  );
}

const LINK = /(https?:\/\/[^\s)]+)/;

/** Texto libre de la Master: respeta saltos de línea, enlaza direcciones y oculta contraseñas. */
export function MasterText({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cn("whitespace-pre-line break-words", className)}>
      {splitSecrets(text).map((part, i) =>
        part.secret ? (
          <Password key={i} value={part.text} />
        ) : (
          part.text.split(LINK).map((piece, j) =>
            LINK.test(piece) ? (
              <a key={`${i}-${j}`} href={piece} target="_blank" rel="noreferrer" className="font-medium text-omni underline-offset-2 hover:underline">
                {piece.length > 48 ? `${new URL(piece).hostname}/…` : piece}
              </a>
            ) : (
              piece
            ),
          )
        ),
      )}
    </p>
  );
}
