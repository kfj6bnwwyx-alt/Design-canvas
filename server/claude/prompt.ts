import type { AskRequest, AskTarget } from '../../src/shared/claude.ts';
import { draftFile, draftSlug } from '../../src/shared/drafts.ts';
import { STYLE_PROPS } from '../../src/shared/protocol.ts';

/** How to work when the person is on the canvas rather than in a terminal. Appended to Claude Code's own prompt. */
export const CANVAS_SYSTEM_PROMPT = `You are running inside the canvas, a visual board in front of this project. The person
talks to you from the board and watches their screens change; they see your replies in a narrow side panel.

- They can't answer questions during a run. Make the sensible choice, do the work, and say what you assumed.
- Reply briefly, in plain language: a few short sentences on what changed. No headings or long lists.
- Call set_status when you start each piece of work, with the page you're working on.
- Draft screens live in .canvas/drafts. Change them with draft_screen, passing the draft's page as replaces, not by editing source.
- Changing the project's source asks them for permission in the panel. That's expected: go ahead and try.
- Check visual work with screenshot_page before you say it's done.`;

function describeTarget(t: AskTarget): string[] {
  const slug = draftSlug(t.page);
  const lines = [`They are looking at the screen "${t.name}" (page ${t.page}, ${t.device}).`];
  if (slug) {
    lines.push(`It's a draft, not in the app yet: its file is ${draftFile(slug)}, and its text may be their brief.`);
  }
  if (t.element) {
    lines.push(
      `They selected one element in it. Selector: ${t.element.selector}`,
      `Its text: ${t.element.text}`,
      `Its HTML: ${t.element.html}`,
    );
  }
  return lines;
}

function howToExplore(count: number, t?: AskTarget): string[] {
  const page = t?.page ?? 'the page they mean';
  const lines = [
    `Don't change the screen itself. Make ${count} clearly different options to compare; they will pick one and the rest go.`,
    `Draw each with draft_screen as a whole page, passing option_of: "${page}" and a short name for what's different ` +
      `about it, such as "Compact". Start from what the screen shows now (read its file, or use screenshot_page).`,
  ];
  if (t && !draftSlug(t.page)) {
    lines.push(
      `If an option only changes ${STYLE_PROPS.join(', ')}, you can use propose_variant for it instead, with screen: "${page}".`,
    );
  }
  lines.push("Change nothing in the project's source. End by saying in a line how the options differ.");
  return lines;
}

/** What Claude is told for one request: where it is, what was asked, and how to answer. */
export function buildPrompt(ask: AskRequest): string {
  const t = ask.target;
  const parts = [...(t ? describeTarget(t) : []), '', `Their request: ${ask.prompt}`];
  if (ask.mode === 'explore') {
    parts.push('', ...howToExplore(ask.count ?? 3, t));
  } else if (t && draftSlug(t.page)) {
    parts.push('', `Make the change with draft_screen, passing replaces: "${t.page}" and device: "${t.device}".`);
  }
  return parts.join('\n').trim();
}

/** Who a request is about, for the panel. */
export function aboutTarget(t?: AskTarget): string | undefined {
  if (!t) return undefined;
  return t.element ? `${t.element.selector} on ${t.name}` : t.name;
}

/** The request behind sending edits from the panel. */
export const APPLY_EDITS: AskRequest = {
  prompt:
    'I sent edits from the canvas. Call get_pending_edits, apply each to source, and report each with mark_applied or mark_failed.',
  mode: 'change',
};

/** The request behind handing a comment thread to Claude. */
export const answerThread = (id: string): AskRequest => ({
  prompt: `I handed you comment thread ${id} on the canvas. Read it with list_comments, do what it asks, and reply to it with reply_to_comment.`,
  mode: 'change',
});
