// A note's text: runs of regular and bold, never HTML, so a saved board can't
// put markup on the canvas. Editing happens in a contenteditable, read back here.

export interface NoteRun {
  text: string;
  bold?: boolean;
}

export const MAX_NOTE_TEXT = 10_000;

/** Join neighbours of the same weight, drop empties and cap the length. */
export function cleanRuns(runs: NoteRun[]): NoteRun[] {
  const out: NoteRun[] = [];
  let left = MAX_NOTE_TEXT;
  for (const run of runs) {
    const text = run.text.slice(0, left);
    if (!text) continue;
    left -= text.length;
    const last = out[out.length - 1];
    if (last && !!last.bold === !!run.bold) last.text += text;
    else out.push(run.bold ? { text, bold: true } : { text });
  }
  return out;
}

/** Runs from untrusted JSON: anything that isn't one is dropped. */
export function parseRuns(data: unknown): NoteRun[] {
  if (!Array.isArray(data)) return [];
  const runs = data.filter((r): r is NoteRun => typeof r?.text === 'string');
  return cleanRuns(runs.map((r) => ({ text: r.text, bold: r.bold === true })));
}

/** Bold everything, or back to regular when it's all bold already. */
export function toggleBold(runs: NoteRun[]): NoteRun[] {
  const bold = !runs.every((r) => r.bold);
  return cleanRuns(runs.map((r) => ({ text: r.text, bold })));
}

/** A note as plain text for Claude, with bold **marked**. */
export function markedText(runs: NoteRun[]): string {
  return runs.map((r) => (r.bold ? `**${r.text}**` : r.text)).join('');
}

/** Runs from text with bold **marked**, as `markedText` writes it. An unclosed mark bolds to the end. */
export function runsFromMarked(text: string): NoteRun[] {
  return cleanRuns(text.split('**').map((part, i) => ({ text: part, bold: i % 2 === 1 })));
}

/** The parts of a DOM node read here, so this stays testable without a browser. */
export interface NodeLike {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null;
  childNodes: ArrayLike<NodeLike>;
  style?: { fontWeight: string };
}

const TEXT_NODE = 3;
const BLOCK = /^(DIV|P)$/;

function weightOf(node: NodeLike, inherited: boolean): boolean {
  const w = node.style?.fontWeight;
  if (w === 'normal' || w === '400') return false;
  if (w === 'bold' || Number(w) >= 600 || /^(B|STRONG)$/.test(node.nodeName)) return true;
  return inherited;
}

/**
 * What an editable note holds. Browsers mark line breaks with `<br>` or a new
 * block, and end the text with a `<br>` that only holds the caret's last line.
 */
export function runsFromDom(root: NodeLike): NoteRun[] {
  const runs: NoteRun[] = [];
  const add = (text: string, bold: boolean) => runs.push({ text, bold });
  const endsLine = () => {
    const last = runs[runs.length - 1];
    return !last || last.text.endsWith('\n');
  };
  const walk = (node: NodeLike, bold: boolean) => {
    if (node.nodeType === TEXT_NODE) return add(node.nodeValue ?? '', bold);
    if (node.nodeName === 'BR') return add('\n', bold);
    if (BLOCK.test(node.nodeName) && node !== root && !endsLine()) add('\n', bold);
    const weight = node === root ? bold : weightOf(node, bold);
    for (const child of Array.from(node.childNodes)) walk(child, weight);
  };
  walk(root, false);
  let last: NodeLike = root;
  while (last.childNodes.length) last = last.childNodes[last.childNodes.length - 1];
  if (last.nodeName === 'BR') runs.pop();
  return cleanRuns(runs);
}
