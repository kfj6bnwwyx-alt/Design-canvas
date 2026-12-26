// A CSS value's parts, apart at the spaces or commas outside any bracket or quote.

const CLOSER: Record<string, string> = { '(': ')', '[': ']' };

/** One character on: the quote or closers still owed, innermost last. */
function owe(owed: string[], ch: string): void {
  const top = owed[owed.length - 1];
  if (top === '"' || top === "'") {
    if (ch === top) owed.pop();
  } else if (ch === '"' || ch === "'") {
    owed.push(ch);
  } else if (CLOSER[ch]) {
    owed.push(CLOSER[ch]);
  } else if (ch === top) {
    owed.pop();
  }
}

/** The index just past the bracket or quote opening at `open`, with what is inside it passed over; -1 when it never closes. */
function skipOver(text: string, open: number): number {
  const owed: string[] = [];
  for (let i = open; i < text.length; i++) {
    owe(owed, text[i]);
    if (owed.length === 0) return i + 1;
  }
  return -1;
}

/** The end of the part that starts at `at`: the next space outside any bracket or quote; -1 for a `/` or an open bracket. */
function partEnd(value: string, at: number): number {
  let end = at;
  while (end < value.length && !/\s/.test(value[end])) {
    const ch = value[end];
    if (ch === '/') return -1;
    end = CLOSER[ch] || ch === '"' || ch === "'" ? skipOver(value, end) : end + 1;
    if (end < 0) return -1;
  }
  return end;
}

/** A value's parts apart at the spaces outside any bracket or quote; none when a `/` is among them (`10px / 20px`) or a bracket is open. */
export function splitParts(value: string): string[] {
  const parts: string[] = [];
  for (let at = 0; at < value.length; ) {
    if (/\s/.test(value[at])) {
      at++;
      continue;
    }
    const end = partEnd(value, at);
    if (end < 0) return [];
    parts.push(value.slice(at, end));
    at = end;
  }
  return parts;
}

/** A list's layers, apart at the commas outside any bracket or quote (`box-shadow`, `transition`). */
export function splitLayers(value: string): string[] {
  const layers: string[] = [];
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (CLOSER[value[i]] || value[i] === '"' || value[i] === "'") {
      const end = skipOver(value, i);
      if (end < 0) break;
      i = end - 1;
    } else if (value[i] === ',') {
      layers.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  layers.push(value.slice(start).trim());
  return layers.filter(Boolean);
}
