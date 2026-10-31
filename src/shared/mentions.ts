// @mentions in comment messages (docs/plan-comments.md "Commenting in detail"):
// `@Claude` hands the thread to Claude; `@Name` names a person who has commented
// (their git user name). Messages stay plain text; mentions are read out of it.

import type { Thread } from './comment.ts';

export const CLAUDE_NAME = 'Claude';

/** A run of a message: plain text, or a mention of one of the known names. */
export interface Segment {
  text: string;
  mention?: string;
}

const WORD = /[\p{L}\p{N}_]/u;

/** Whether `body` mentions Claude: `@Claude` at the start or after a space, as a whole word. */
export function mentionsClaude(body: string): boolean {
  return splitMentions(body, [CLAUDE_NAME]).some((s) => s.mention === CLAUDE_NAME);
}

/**
 * Split `body` into text and mentions of `names`. A mention is `@` at the start
 * or after whitespace, then a known name (any case, the longest that fits),
 * not followed by a letter or digit. Names may contain spaces.
 */
export function splitMentions(body: string, names: string[]): Segment[] {
  const byLength = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  const out: Segment[] = [];
  let text = '';
  let i = 0;
  while (i < body.length) {
    const at = body[i] === '@' && (i === 0 || /\s/.test(body[i - 1]));
    const name = at
      ? byLength.find((n) => {
          const end = i + 1 + n.length;
          return body.slice(i + 1, end).toLowerCase() === n.toLowerCase() && !WORD.test(body[end] ?? '');
        })
      : undefined;
    if (name === undefined) {
      text += body[i++];
      continue;
    }
    if (text) out.push({ text });
    text = '';
    const end = i + 1 + name.length;
    out.push({ text: body.slice(i, end), mention: name });
    i = end;
  }
  if (text) out.push({ text });
  return out;
}

/** Whether someone else mentions `name` in `thread`. */
export function threadMentions(thread: Thread, name: string): boolean {
  return thread.messages.some(
    (m) =>
      !(m.author.kind === 'person' && m.author.name === name) && splitMentions(m.body, [name]).some((s) => s.mention),
  );
}

/** Who can be mentioned: Claude, you, and everyone who has written in a thread. */
export function mentionable(threads: Thread[], me: string): string[] {
  const names = new Set([CLAUDE_NAME, ...(me ? [me] : [])]);
  for (const t of threads) for (const m of t.messages) if (m.author.kind === 'person') names.add(m.author.name);
  return [...names];
}

/**
 * The mention being typed at `caret`, for suggestions: where its `@` is and the
 * text typed after it (no spaces yet), or null when the caret isn't in one.
 */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([^\s@]{0,40})$/u.exec(text.slice(0, caret));
  return m ? { start: caret - m[2].length - 1, query: m[2] } : null;
}

/** Names to suggest for `query`, those starting with it first. */
export function suggestNames(names: string[], query: string, max = 5): string[] {
  const q = query.toLowerCase();
  const starts = names.filter((n) => n.toLowerCase().startsWith(q));
  const contains = names.filter((n) => !starts.includes(n) && n.toLowerCase().includes(q));
  return [...starts, ...contains].slice(0, max);
}
