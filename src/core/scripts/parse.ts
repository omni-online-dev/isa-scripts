/**
 * Convierte el documento de guiones (respuesta de `documents.get` de Google Docs,
 * con pestañas) en pasos y objeciones. Función pura: el texto se conserva tal cual,
 * con sus huecos «[Clínica]», «[promoción]»…
 */
import type { Objection, ScriptBlock, ScriptStep, ScriptTab, TreatmentKey } from "../schema";

export interface DocElement {
  textRun?: { content?: string | null; textStyle?: { strikethrough?: boolean | null } | null } | null;
}
export interface DocContent {
  paragraph?: {
    elements?: DocElement[] | null;
    paragraphStyle?: { namedStyleType?: string | null } | null;
    bullet?: unknown;
  } | null;
  table?: { tableRows?: Array<{ tableCells?: Array<{ content?: DocContent[] | null }> | null }> | null } | null;
}
export interface DocTab {
  tabProperties?: { tabId?: string | null; title?: string | null } | null;
  documentTab?: { body?: { content?: DocContent[] | null } | null } | null;
  childTabs?: DocTab[] | null;
}
export interface ScriptDocument {
  documentId?: string | null;
  tabs?: DocTab[] | null;
}

interface Line {
  text: string;
  heading: boolean;
  bullet: boolean;
}

function toLines(content: DocContent[]): Line[] {
  return content.flatMap((item): Line[] => {
    if (item.table) {
      const cells = item.table.tableRows?.flatMap((row) => row.tableCells ?? []) ?? [];
      return cells.flatMap((cell) => toLines(cell.content ?? []));
    }
    const paragraph = item.paragraph;
    if (!paragraph) return [];
    const heading = /^(HEADING|TITLE)/.test(paragraph.paragraphStyle?.namedStyleType ?? "");
    const text = (paragraph.elements ?? [])
      .map((el) => (el.textRun?.textStyle?.strikethrough ? "" : (el.textRun?.content ?? "")))
      .join("");
    return text
      .split(/[\n\u000b]/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .map((line) => ({ text: line, heading, bullet: Boolean(paragraph.bullet) }));
  });
}

const fold = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** «8.1 Rebates», «6.1 Rebates»: la alternativa cuando no puede en esa fecha. */
const DATE_REBATE = /^\d+(\.\d+)?\s*\.?\s*rebates?$/i;
const NUMBERED = /^\d+(\.\d+)?\s*[.\-)]?\s*[A-ZÁÉÍÓÚÑ¿]/;
const ONLY_TREATMENT = /^(implantes|ortodoncia|carillas|blanqueamiento|estetica|apnea)\s*:?$/;

/** «Si…», «B- Si…», «(Si…»: abre un camino alternativo. «Sí, …» es algo que se dice. */
const CONDITION = /^(?:[A-Z]\s*-\s*)?\(?\s*(?:Si|SI) (?!í)/;

/** «Si tu situación cambia, nos avisas…»: se le habla al paciente, no es un camino. */
const SPOKEN_IF = /\b(tu|tus|te)\b/i;
const isCondition = (text: string) => CONDITION.test(text) && !SPOKEN_IF.test(text);

function stepTitle(text: string): string {
  if (/^cualifica$/i.test(text)) return "Quién cualifica";
  return (
    text
      .replace(/^\d+(\.\d+)?\s*[.\-)]?\s*/, "")
      .replace(/\((?:[^()]*nuevo[^()]*|pregunta abierta[^()]*)\)/gi, "")
      .replace(/[:\s]+$/, "")
      .trim() || text
  );
}

function classify(text: string): ScriptBlock | null {
  const folded = fold(text);
  if (/^(usuario|paciente|lead)\s*:/.test(folded)) return { kind: "reply", text: "El paciente responde" };
  if (folded === ":") return null;
  // «[Esperar respuesta. Si confirma:]» es una indicación, no un hueco que rellenar.
  const aside = text.match(/^\[((?:esperar|escuchar|pausa)[^\]]*)\]\.?$/i);
  if (aside) return { kind: "note", text: aside[1] ?? text };

  const speaker = text.match(/^(?:operador|agente|:)\s*:?\s*(.*)$/i);
  if (speaker && /^(operador|agente|:)/i.test(text)) {
    return speaker[1] ? { kind: "say", text: speaker[1] } : null;
  }

  const only = folded.match(ONLY_TREATMENT);
  if (only) return { kind: "treatment", text: text.replace(/:$/, ""), treatments: [only[1] as TreatmentKey] };

  const bare = text.replace(/^[→\->\s]+/, "");
  if (isCondition(bare) && bare.length < 140) return { kind: "condition", text: bare.replace(/[:\s]+$/, "") };
  // «si ya lo ha explicado, no insistir»: instrucción para el operador.
  if (/^si /.test(bare)) return { kind: "note", text: bare };
  if (/^[→]/.test(text) || /^\(.*\)\.?$/.test(text) || /^(nota|importante|criterios)\b/.test(folded)) {
    return { kind: "note", text: bare };
  }
  return { kind: "say", text };
}

const isShouting = (text: string) => text.length > 6 && text === text.toUpperCase() && /[A-ZÁÉÍÓÚ]/.test(text);
const unquote = (text: string) => text.replace(/^[“"«]+/, "").replace(/[”"»]+$/, "").trim();

export function parseScriptTab(id: string, title: string, content: DocContent[]): ScriptTab {
  const all = toLines(content);
  const intro: string[] = [];
  const steps: ScriptStep[] = [];
  const objections: Objection[] = [];
  let step: ScriptStep | null = null;
  let objection: Objection | null = null;
  let closing = false;
  let inObjections = false;

  all.forEach((line, i) => {
    const { text } = line;

    if (/^rebates?\s*:?$/i.test(text)) {
      inObjections = true;
      return;
    }

    if (inObjections) {
      // Un título de paso después de las objeciones devuelve al guion.
      if (line.heading && NUMBERED.test(text)) {
        inObjections = false;
        objection = null;
      } else {
        const close = text.match(/^cierre\s*:\s*(.*)$/i);
        if (close) {
          closing = true;
          if (objection) objection.close = unquote(close[1] ?? "") || null;
          return;
        }
        if ((line.bullet || line.heading || isShouting(text)) && !/^[“"«]/.test(text)) {
          objection = { title: text.replace(/[:\s]+$/, ""), response: [], close: null };
          objections.push(objection);
          closing = false;
          return;
        }
        if (objection) {
          if (closing && !objection.close) objection.close = unquote(text);
          else objection.response.push(unquote(text));
        }
        return;
      }
    }

    // El título de la pestaña y su aclaración inicial.
    if (i === 0 && line.heading && !NUMBERED.test(text)) return;

    const condition = CONDITION.test(text) || /^si /.test(text);
    if (DATE_REBATE.test(text)) {
      step?.blocks.push({ kind: "condition", text: "Si no puede en esas fechas" });
      return;
    }
    const startsStep =
      !condition &&
      !/^clasificar/i.test(text) &&
      ((line.heading && text.length < 90 && !/^[“"«]/.test(text)) || (NUMBERED.test(text) && text.length < 90));
    if (startsStep) {
      // «Agendamiento: En lugar de preguntar…»: lo que sigue a los dos puntos es una indicación.
      const long = text.match(/^([^:]{4,40}):\s*(.{20,})$/);
      step = { title: stepTitle(long?.[1] ?? text), blocks: long ? [{ kind: "note", text: long[2] ?? "" }] : [] };
      steps.push(step);
      return;
    }

    if (!step) {
      // Sin apartados numerados (guion simplificado) todo es un único paso.
      if (/^(operador|agente|usuario)\b/i.test(text)) {
        step = { title: "Conversación", blocks: [] };
        steps.push(step);
      } else {
        intro.push(text);
        return;
      }
    }
    const block = classify(text);
    if (block) step.blocks.push(block);
  });

  // Un guion sin ningún paso (texto suelto) se muestra entero.
  if (!steps.length && intro.length) {
    const blocks = intro.splice(0).flatMap((text) => classify(text) ?? []);
    steps.push({ title: "Guion", blocks });
  }

  return {
    id,
    title,
    intro,
    steps: steps.filter((s) => s.blocks.length > 0),
    objections: objections.filter((o) => o.response.length > 0 || o.close),
  };
}

export function parseScriptDocument(doc: ScriptDocument): ScriptTab[] {
  const tabs: ScriptTab[] = [];
  const walk = (list: DocTab[]) => {
    for (const tab of list) {
      const id = tab.tabProperties?.tabId;
      if (id) {
        const title = tab.tabProperties?.title?.replace(/\*+/g, "").trim() || id;
        const parsed = parseScriptTab(id, title, tab.documentTab?.body?.content ?? []);
        if (parsed.steps.length) tabs.push(parsed);
      }
      walk(tab.childTabs ?? []);
    }
  };
  walk(doc.tabs ?? []);
  return tabs;
}
