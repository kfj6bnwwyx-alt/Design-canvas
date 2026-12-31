import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { VARIABLES } from './tools.ts';

const read = (file: string) => fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8');

/** What each way of being told how to use the canvas has to mention. */
const GUIDES = ['README.md', 'docs/index.html'].map((file) => [file, read(file)] as const);

/** The MCP tools: the approval tool isn't here, being only for runs the canvas started. */
const TOOL_FILES = fs
  .readdirSync(path.join(import.meta.dirname, 'mcp'))
  .filter((file) => /Tools\.ts$/.test(file) && !file.endsWith('.test.ts'));
const TOOLS = TOOL_FILES.flatMap((file) =>
  [...read(`server/mcp/${file}`).matchAll(/registerTool\(\s*'(\w+)'/g)].map((m) => m[1]),
);

const OPTIONS = [...read('server/cli.ts').matchAll(/^\s+'?([a-z-]+)'?: \{ type: '/gm)].map((m) => `--${m[1]}`);

describe('the guides', () => {
  it('are checking against real lists', () => {
    expect(TOOLS).toContain('get_pending_edits');
    // Every file of tools is read, not a list of them that a new file would be missing from.
    for (const tool of ['draw_line', 'add_note', 'write_doc', 'add_screens']) expect(TOOLS).toContain(tool);
    expect(OPTIONS).toContain('--no-claude');
  });

  it.each(GUIDES)('%s tells people how to set up', (_file, text) => {
    for (const step of ['canvas setup', '--check', 'canvas@design-canvas', '--scope user'])
      expect(text).toContain(step);
  });

  it.each(GUIDES)('%s names every variable that points at a tool', (_file, text) => {
    const variables = Object.values(VARIABLES);
    expect(variables).toContain('CANVAS_CLAUDE_BIN');
    expect(variables.filter((v) => !text.includes(v))).toEqual([]);
  });

  it.each(GUIDES)('%s names every MCP tool and option', (_file, text) => {
    expect(TOOLS.filter((t) => !text.includes(t))).toEqual([]);
    expect(OPTIONS.filter((o) => !text.includes(o))).toEqual([]);
  });
});
