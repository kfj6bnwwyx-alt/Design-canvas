import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { MAX_POINT_OFFSET } from '../../src/shared/lineCommands.ts';
import { MAX_NOTE_COMMAND_TEXT, NEAR_AND_POINT, NOTE_SIDES } from '../../src/shared/noteCommands.ts';
import { pagePath } from './pagePath.ts';
import { error, outcomeOf } from './replies.ts';
import type { McpOptions } from './server.ts';

const side = z.enum(NOTE_SIDES).optional().describe('Which side of it: to its right (the default), or below it.');

type NoteOptions = Required<Pick<McpOptions, 'addNote'>>;

/** Notes on the board: Claude putting one down, to say something beside a screen or to end a line on. */
export function registerNoteTools(server: McpServer, { addNote }: NoteOptions) {
  server.registerTool(
    'add_note',
    {
      title: 'Put a note on the board',
      description:
        'Put a note on the canvas: a sentence or a few lines to say what you did, what you chose or what to check, ' +
        'beside what it is about (give near: a screen, or a note or a document from get_board_notes; to its right, ' +
        'or below it), at a spot of open canvas (give point, as draw_line does), or in the middle of what the ' +
        'person is looking at (neither). Give near or point, not both. A note is for ' +
        `a few lines (at most ${MAX_NOTE_COMMAND_TEXT} characters); a brief or a spec is a document (write_doc). ` +
        'Mark bold with **double stars**. It lands in free space, like a note a person adds: at a point that is ' +
        'taken it goes to the nearest free space, and the reply says where (placedAt). It only changes the ' +
        "board, and undo in the canvas takes it off. Returns the note's id, which draw_line takes as an end " +
        '({ note: id }) to point a line from the note at a screen or an element.',
      inputSchema: {
        text: z.string().min(1).max(MAX_NOTE_COMMAND_TEXT).describe('What the note says.'),
        near: z
          .union([
            z.object({ page: pagePath(), device: z.enum(DEVICE_NAMES).optional(), side: side }),
            z.object({ note: z.string().min(1).max(64), side: side }),
            z.object({ doc: z.string().min(1).max(60), side: side }),
          ])
          .optional()
          .describe(
            'What the note is about, and goes beside: a screen, by its page as in list_screens ({ page }, and device ' +
              'when it is on the board at several sizes); another note, by the id get_board_notes gives ({ note }); or ' +
              'a document, by its slug ({ doc }). Beside a screen it goes below it with side "below", so a note can ' +
              'sit under a screen to say what happens there; the default is to its right.',
          ),
        point: z
          .object({
            page: pagePath(),
            device: z.enum(DEVICE_NAMES).optional(),
            x: z.number().min(-MAX_POINT_OFFSET).max(MAX_POINT_OFFSET),
            y: z.number().min(-MAX_POINT_OFFSET).max(MAX_POINT_OFFSET),
          })
          .optional()
          .describe(
            "A spot of open canvas for the note's top left: { page, device?, x, y }, in pixels from the top left of " +
              "that screen (as in list_screens; negative, or past the screen's size, is outside it). On a screen is " +
              "fine, but a note never crosses a screen's edge: if the spot is taken, or would straddle one, the note " +
              'goes to the nearest free space.',
          ),
      },
    },
    async ({ text, near, point }) => {
      if (!text.trim()) return error('A note needs some text.');
      if (near && point) return error(NEAR_AND_POINT);
      const result = await addNote({ text: text.trim(), ...(near && { near }), ...(point && { point }) });
      const id = typeof result === 'object' ? result?.id : undefined;
      const placed = typeof result === 'object' ? result?.placedAt : undefined;
      return outcomeOf(result, 1, {
        ok: true,
        ...(id && { id }),
        ...(placed && {
          placedAt: placed,
          placedWhy: 'That spot was taken, so the note went to the nearest free space.',
        }),
      });
    },
  );
}
