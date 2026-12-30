// `list_components`: the project's components as Claude is told them. Names, files and values are the project's own
// text, given as data in the reply's JSON and never as part of a description or an instruction.

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { plural } from '../../src/shared/text.ts';
import type { ListedParts } from '../components/listedParts.ts';
import { text } from './replies.ts';

export const MAX_COMPONENTS = 50;

export type ListComponents = (query: string, most: number) => Promise<ListedParts>;

export function listedComponents({ components, complete, more }: ListedParts) {
  const notes = [
    components.length === 0 && 'No component was found, or none has that in its name or file.',
    more > 0 && `There are ${plural(more, 'more', 'more')}: give query to find them.`,
    components.some((c) => c.partsUnread) &&
      'partsUnread: it may have more props than are listed, or more to one of them; read its file.',
    components.some((c) => c.parts === null) && 'parts: null means its file could not be read.',
    !complete && 'Not all of the code could be read, so some may be missing, and more files may use one than it says.',
  ].filter(Boolean);
  return notes.length ? { components, note: notes.join(' ') } : components;
}

export function registerComponentTools(server: McpServer, list: ListComponents) {
  server.registerTool(
    'list_components',
    {
      title: 'List the project’s components',
      description:
        "The project's components, as its source is read: name, file, how many files use it and its props (variants, " +
        `states, slots and the rest). Pages aren't components. At most ${MAX_COMPONENTS}: narrow with query. ` +
        'Needs no open board.',
      inputSchema: {
        query: z.string().max(200).optional().describe('Text the name or file must have, e.g. "button".'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => text(listedComponents(await list(query ?? '', MAX_COMPONENTS))),
  );
}
