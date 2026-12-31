import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import type { ProjectContext } from '../../src/shared/context.ts';
import { EditStore } from '../edits.ts';
import { GUIDES, INSTRUCTIONS, INSTRUCTIONS_LIMIT } from './instructions.ts';
import { createMcpServer } from './server.ts';

// Found by running the real Claude Code (2.1.316) against a canvas: it cuts a server's instructions at 4,096
// characters, and the canvas's ran to 13,000, so everything after the middle of "Applying edits" never reached the
// model (screens, drafts, notes, documents, comment threads). What has to be seen sits in the first 4,096; the rest is
// in guides the model reads as resources when the task needs them.
const flat = (text = '') => text.replace(/\s+/g, ' ');

describe('the instructions', () => {
  it('fit what Claude Code keeps of them', () => {
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(INSTRUCTIONS_LIMIT);
  });

  it('open with what to do on every task: say what you are doing, read the project, look at the result', () => {
    const opening = INSTRUCTIONS.slice(0, INSTRUCTIONS.indexOf('Applying edits'));
    expect(opening).toContain('set_status');
    expect(opening).toContain('screenshot_page');
    expect(opening).toContain('canvas://context');
  });

  it('say how an edit is applied, token edits included, without needing a guide', () => {
    for (const word of ['get_pending_edits', 'mark_applied', 'mark_failed', 'token', 'from', 'to']) {
      expect(INSTRUCTIONS).toContain(word);
    }
  });

  it('say that how far a change to a component goes is the person’s choice, without needing a guide', () => {
    const step = flat(/\n5\.[\s\S]*?\n6\./.exec(INSTRUCTIONS)?.[0]);
    expect(step).toMatch(
      /componentReach[\s\S]*user's choice[\s\S]*"every"[\s\S]*component's file[\s\S]*"one"[\s\S]*only where this one is used/,
    );
  });

  it('say in the edits guide that a reach is as old as the edit, its guesses guesses, and promise no check', () => {
    const step = flat(/\n4\.[\s\S]*?\n5\./.exec(GUIDES.edits)?.[0]);
    // The choice comes before the rule for an edit without one.
    expect(step.indexOf('componentReach')).toBeLessThan(step.indexOf('unless that would clearly affect'));
    expect(step).toMatch(/when the edit was made/);
    expect(step).toMatch(/"inList" is a guess too/);
    expect(step).not.toMatch(/fails the edit|the canvas is certain of/);
  });

  it('send a thread that asks for a preview to suggest_edits, without needing the comments guide', () => {
    expect(INSTRUCTIONS).toMatch(/preview[\s\S]{0,120}suggest_edits/);
  });

  it('name every guide, and say when to read it', () => {
    for (const topic of Object.keys(GUIDES)) expect(INSTRUCTIONS).toContain(`canvas://guide/${topic}`);
    expect(Object.keys(GUIDES).sort()).toEqual(['board', 'comments', 'documents', 'drafts', 'edits', 'screens']);
  });

  it('keep, in the guides, the tools each job uses', () => {
    const all = Object.values(GUIDES).join('\n');
    for (const tool of [
      'list_stories',
      'add_screens',
      'arrange_screens',
      'remove_screen',
      'draft_screen',
      'promote_draft',
      'add_note',
      'add_heading',
      'draw_line',
      'write_doc',
      'suggest_edits',
      'reply_to_comment',
      'propose_variant',
      'resolve_name',
    ]) {
      expect(all).toContain(tool);
    }
  });

  it('say a Claude run can’t add a story, and that an edit’s story may be missing', () => {
    expect(GUIDES.screens).toMatch(/Claude run started from the board can't add or picture a story/);
    expect(GUIDES.edits).toContain('may have "story"');
  });

  it('say which comment threads are answered with suggest_edits and which by changing source', () => {
    expect(GUIDES.comments).toMatch(/preview|try|show/i);
    expect(GUIDES.comments).toMatch(/suggest_edits[^.]*(when|if)|(when|if)[^.]*suggest_edits/i);
  });
});

describe('the guides as resources', () => {
  it('are listed and read by the address the instructions give', async () => {
    const server = createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext);
    const [ours, theirs] = InMemoryTransport.createLinkedPair();
    await server.connect(ours);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(theirs);
    const { resources } = await client.listResources();
    for (const topic of Object.keys(GUIDES)) {
      expect(resources.map((r) => r.uri)).toContain(`canvas://guide/${topic}`);
      const read = await client.readResource({ uri: `canvas://guide/${topic}` });
      expect(read.contents[0]).toMatchObject({ mimeType: 'text/markdown', text: GUIDES[topic as keyof typeof GUIDES] });
    }
    await client.close();
  });
});

describe('a change to a component', () => {
  const guide = GUIDES.edits.replace(/\s+/g, ' ');

  it('is written in the component for every one, and where it is used for one', () => {
    expect(guide).toContain('"componentReach"');
    expect(guide).toMatch(/"every": change the component's own file/);
    expect(guide).toMatch(/"one": change only where this one is used/);
    expect(guide).toContain('a prop or variant the component already has, else a class passed in, else mark_failed');
    expect(guide).toContain('Never copy the component');
  });

  it('says which of what it is told is a guess, and what a list changes', () => {
    expect(guide).toMatch(/usedIn is a guess/);
    expect(guide).toContain('every row of that list');
  });
});
