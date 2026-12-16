import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { HEADING_SIDES, NEAR_AND_POINT } from '../../src/shared/headingCommands.ts';
import { MAX_POINT_OFFSET } from '../../src/shared/lineCommands.ts';
import { HEADING_SIZES, MAX_HEADING_SUB, MAX_HEADING_TEXT } from '../../src/shell/headings.ts';
import { pagePath } from './pagePath.ts';
import { error, outcomeOf } from './replies.ts';
import type { McpOptions } from './server.ts';

const side = z
  .enum(HEADING_SIDES)
  .optional()
  .describe(
    'Which side of it: to its right (the default), below it, to its left (it ends there and grows leftward, away from ' +
      'a row: the way to name a row) or above it.',
  );

type HeadingOptions = Required<Pick<McpOptions, 'addHeading'>>;

/** Headings on the board: Claude naming a row or a region, in type that stays readable when the board is zoomed out. */
export function registerHeadingTools(server: McpServer, { addHeading }: HeadingOptions) {
  server.registerTool(
    'add_heading',
    {
      title: 'Put a heading on the board',
      description:
        'Label a section of the board with a heading: large type that stays readable when the whole board is in view, ' +
        'which a note does not (a note is a small card). Use it to name a row or group of screens ("Main site"), not ' +
        `to say something about one screen (that is add_note). One line (at most ${MAX_HEADING_TEXT} characters), and ` +
        `an optional smaller second line (sub, at most ${MAX_HEADING_SUB}). Give near (a screen, or a note or a ` +
        'document from get_board_notes; side "left" names a row from its left, "above" puts it over the first screen), ' +
        "a point (as add_note's), or neither for the middle of what the person is looking at; not both. size is s, m " +
        '(the default) or l. It lands in free space and the reply says where if that was not the spot asked for ' +
        "(placedAt). It only changes the board, and undo in the canvas takes it off. Returns the heading's id. " +
        'Headings are read by get_board_notes, and no line can end on one.',
      inputSchema: {
        text: z.string().min(1).max(MAX_HEADING_TEXT).describe('What the heading says: one line.'),
        sub: z.string().max(MAX_HEADING_SUB).optional().describe('A smaller second line.'),
        size: z.enum(HEADING_SIZES).optional().describe('s, m (default) or l.'),
        near: z
          .union([
            z.object({ page: pagePath(), device: z.enum(DEVICE_NAMES).optional(), side }),
            z.object({ note: z.string().min(1).max(64), side }),
            z.object({ doc: z.string().min(1).max(60), side }),
          ])
          .optional()
          .describe(
            'What the heading labels: a screen by its page as in list_screens ({ page }, and device when it is on ' +
              'the board at several sizes), a note by its id ({ note }) or a document by its slug ({ doc }). To name ' +
              'a row, put it beside the first screen of the row with side "left" or "above".',
          ),
        point: z
          .object({
            page: pagePath(),
            device: z.enum(DEVICE_NAMES).optional(),
            x: z.number().min(-MAX_POINT_OFFSET).max(MAX_POINT_OFFSET),
            y: z.number().min(-MAX_POINT_OFFSET).max(MAX_POINT_OFFSET),
          })
          .optional()
          .describe("A spot of open canvas for the heading's top left: { page, device?, x, y }, as add_note's point."),
      },
    },
    async ({ text, sub, size, near, point }) => {
      if (!text.trim()) return error('A heading needs some text.');
      if (near && point) return error(NEAR_AND_POINT);
      const result = await addHeading({
        text: text.trim(),
        ...(sub?.trim() && { sub: sub.trim() }),
        ...(size && { size }),
        ...(near && { near }),
        ...(point && { point }),
      });
      const id = typeof result === 'object' ? result?.id : undefined;
      const placed = typeof result === 'object' ? result?.placedAt : undefined;
      return outcomeOf(result, 1, {
        ok: true,
        ...(id && { id }),
        ...(placed && {
          placedAt: placed,
          placedWhy: 'That spot was taken, so the heading went to the nearest free space.',
        }),
      });
    },
  );
}
