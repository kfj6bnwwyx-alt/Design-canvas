import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { MAX_SELECTOR } from '../../src/shared/elementRef.ts';
import { LINE_ARROWS, MAX_LABEL, MAX_POINT_OFFSET } from '../../src/shared/lineCommands.ts';
import { pagePath } from './pagePath.ts';
import { error, outcomeOf } from './replies.ts';
import type { McpOptions } from './server.ts';

type LineOptions = Required<Pick<McpOptions, 'drawLine' | 'removeLine'>>;

const END_HELP =
  'A screen by its page as in list_screens (with device when the page is on the board at several sizes), and ' +
  'selector for an element in that page; or a note by its id; or a document by its slug. Give one of page, note, doc or point. ' +
  'A point is a spot of open canvas for an end with nothing there yet: { page, device?, x, y }, in pixels from the ' +
  "top left of that screen (negative, or past the screen's size, is outside it).";

const lineEnd = () =>
  z.object({
    page: pagePath().optional(),
    device: z.enum(DEVICE_NAMES).optional(),
    selector: z.string().min(1).max(MAX_SELECTOR).optional().describe('A CSS selector for one element of the page.'),
    note: z.string().min(1).max(64).optional(),
    doc: z.string().min(1).max(200).optional(),
    point: z
      .object({
        page: pagePath(),
        device: z.enum(DEVICE_NAMES).optional(),
        x: z.number().min(-MAX_POINT_OFFSET).max(MAX_POINT_OFFSET),
        y: z.number().min(-MAX_POINT_OFFSET).max(MAX_POINT_OFFSET),
      })
      .optional(),
  });

type End = z.infer<ReturnType<typeof lineEnd>>;

/** An end as the canvas takes it, or why it isn't one. */
function endOf(end: End, which: string) {
  const named = [end.page, end.note, end.doc, end.point].filter((v) => v !== undefined).length;
  if (named !== 1) return { why: `Give ${which} exactly one of page, note, doc or point.` };
  if (end.point) return { end: { point: end.point } };
  if (end.note) return { end: { note: end.note } };
  if (end.doc) return { end: { doc: end.doc } };
  const { page = '', device, selector } = end;
  return { end: { page, ...(device && { device }), ...(selector && { selector }) } };
}

/** Lines on the board: drawing one between things, and taking one off. */
export function registerLineTools(server: McpServer, { drawLine, removeLine }: LineOptions) {
  server.registerTool(
    'draw_line',
    {
      title: 'Draw a line between things on the board',
      description:
        'Join two things on the canvas with a line, to show how they relate: a flow from one screen to the next, or ' +
        'a note to what it is about. An end with a selector starts at that element, so a line from a button to a ' +
        'screen says "this leads there"; label it with what the person does ("Book", "Confirm"). The screens must ' +
        'be on the board (add_screens). It only changes the board, and undo in the canvas takes it off. Returns ' +
        "the line's id.",
      inputSchema: {
        from: lineEnd().describe(`Where it starts. ${END_HELP}`),
        to: lineEnd().describe(`Where it ends, with the arrowhead. ${END_HELP}`),
        label: z.string().min(1).max(MAX_LABEL).optional().describe('A few words on the line.'),
        arrow: z.enum(LINE_ARROWS).optional().describe('Where the arrowheads go. At the end if left out.'),
        dash: z.boolean().optional().describe('Dashed, for something less certain.'),
      },
    },
    async ({ from, to, label, arrow, dash }) => {
      const a = endOf(from, 'from');
      const b = endOf(to, 'to');
      if (!a.end || !b.end) return error(a.why ?? b.why ?? 'Each end needs a page, a note, a doc or a point.');
      const result = await drawLine({
        from: a.end,
        to: b.end,
        ...(label && { label }),
        ...(arrow && { arrow }),
        ...(dash !== undefined && { dash }),
      });
      const id = typeof result === 'object' ? result?.id : undefined;
      return outcomeOf(result, 1, { ok: true, ...(id && { id }) });
    },
  );

  server.registerTool(
    'remove_line',
    {
      title: 'Take a line off the board',
      description:
        'Remove a line by its id, from draw_line or get_board_notes: one drawn by mistake, or that no longer holds. ' +
        'It only changes the board, and undo in the canvas brings it back.',
      inputSchema: { id: z.string().min(1).max(64).describe("The line's id.") },
    },
    async ({ id }) => outcomeOf(await removeLine({ id }), 1, { ok: true }),
  );
}
