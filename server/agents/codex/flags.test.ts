import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SECRET_FILES } from '../../claude/secretFiles.ts';
import { codexFlags, threadServers } from './flags.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-flags-'));
// There as the run starts: only on a Mac is a name that isn't there kept too (keptPaths.test.ts).
fs.mkdirSync(path.join(root, 'node_modules/.cache/jiti'), { recursive: true });
fs.mkdirSync(path.join(root, '.claude'));
fs.writeFileSync(path.join(root, 'package.json'), '{}');
fs.writeFileSync(path.join(root, '.npmrc'), '');
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const flags = codexFlags(root);
const value = (key: string) => flags.find((f) => f.startsWith(`${key}=`))?.slice(key.length + 1);

describe('codexFlags', () => {
  it('keeps every secret file the same as for Claude out of the sandbox', () => {
    const rules = value('permissions.canvas.filesystem');
    for (const file of SECRET_FILES) expect(rules).toContain(`"**/${file}"="deny"`);
    expect(value('default_permissions')).toBe('"canvas"');
  });

  it('keeps from a run that only looks what is one person’s own, too', () => {
    const its = codexFlags(root, true).find((f) => f.startsWith('permissions.canvas.filesystem='));
    for (const file of ['.git/config', '.canvas/claude.json*']) {
      expect(its).toContain(`"**/${file}"="deny"`);
      expect(value('permissions.canvas.filesystem')).not.toContain(file);
    }
  });

  it('keeps what runs outside the sandbox from being written, by whole paths, and never lets a secret be read', () => {
    const rules = value('permissions.canvas.filesystem') ?? '';
    expect(rules).toContain('"package.json"="read"');
    expect(rules).toContain('"node_modules"="read"');
    expect(rules).toContain('"node_modules/.vite"="write"');
    expect(rules).toContain('"node_modules/.cache"="write"');
    expect(rules).toContain('"node_modules/.cache/jiti"="read"');
    expect(rules).not.toContain('".npmrc"="read"');
    expect(rules).not.toMatch(/\*[^"]*"="read"/);
  });

  it('lets a run that only looks write nowhere, the drafts and the tools’ caches included', () => {
    const rules = (look: boolean) =>
      codexFlags(root, look).find((f) => f.startsWith('permissions.canvas.filesystem=')) ?? '';
    expect(rules(false)).toContain('".canvas/drafts"="write"');
    expect(rules(true)).toContain('"."="read"');
    expect(rules(true)).not.toContain('="write"');
    for (const file of SECRET_FILES) expect(rules(true)).toContain(`"**/${file}"="deny"`);
    // No rule by a whole path, which could let what a pattern keeps from it be read after all.
    expect(rules(true).match(/"[^"]+"="read"/g)).toEqual(['":minimal"="read"', '"."="read"']);
  });

  it('stays few enough that no command waits on them, however many packages there are', () => {
    for (let i = 0; i < 80; i++) {
      fs.mkdirSync(path.join(root, `packages/p${i}/node_modules`), { recursive: true });
      fs.writeFileSync(path.join(root, `packages/p${i}/package.json`), '{}');
    }
    const rules = codexFlags(root).find((f) => f.startsWith('permissions.canvas.filesystem=')) ?? '';
    expect(rules.match(/="read"/g)?.length).toBeLessThanOrEqual(51);
    for (const kept of ['.claude', 'node_modules', 'package.json']) expect(rules).toContain(`"${kept}"="read"`);
  });

  it("turns off what a page's text shouldn't be able to reach", () => {
    for (const f of ['apps', 'plugins', 'hooks', 'computer_use', 'browser_use', 'multi_agent']) {
      expect(value(`features.${f}`)).toBe('false');
    }
    expect(value('web_search')).toBe('"disabled"');
    expect(value('shell_environment_policy.inherit')).toBe('"core"');
    expect(value('project_doc_max_bytes')).toBe('0');
  });
});

describe('threadServers', () => {
  const URL = 'http://localhost:4400/__canvas/mcp';

  it("turns off the person's own servers, and points it at the canvas without asking for each tool", () => {
    const servers = threadServers({ mcp_servers: { figma: {}, canvas: {} } }, URL);
    expect(servers.figma).toEqual({ enabled: false });
    expect(servers.canvas).toMatchObject({ url: URL, default_tools_approval_mode: 'approve' });
  });

  it('copes with a config that has none', () => {
    expect(Object.keys(threadServers({}, URL))).toEqual(['canvas']);
    expect(Object.keys(threadServers(null, URL))).toEqual(['canvas']);
  });
});
