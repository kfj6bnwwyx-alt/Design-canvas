import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { DEVICE_NAMES } from '../../src/shared/devices.ts';
import { MAX_NOTE_COMMAND_TEXT, NOTE_SIDES } from '../../src/shared/noteCommands.ts';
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
        'or below it) or in the middle of what the person is looking at. A note is for ' +
        `a few lines (at most ${MAX_NOTE_COMMAND_TEXT} characters); a brief or a spec is a document (write_doc). ` +
        'Mark bold with **double stars**. It lands in free space, like a note a person adds. It only changes the ' +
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
      },
    },
    async ({ text, near }) => {
      if (!text.trim()) return error('A note needs some text.');
      const result = await addNote({ text: text.trim(), ...(near && { near }) });
      const id = typeof result === 'object' ? result?.id : undefined;
      return outcomeOf(result, 1, { ok: true, ...(id && { id }) });
    },
  );
}
