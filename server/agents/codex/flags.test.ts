import { describe, expect, it } from 'vitest';
import { SECRET_FILES } from '../../claude/secretFiles.ts';
import { codexFlags, threadServers } from './flags.ts';

const flags = codexFlags();
const value = (key: string) => flags.find((f) => f.startsWith(`${key}=`))?.slice(key.length + 1);

describe('codexFlags', () => {
  it('keeps every secret file the same as for Claude out of the sandbox', () => {
    const rules = value('permissions.canvas.filesystem');
    for (const file of SECRET_FILES) expect(rules).toContain(`"**/${file}"="deny"`);
    expect(value('default_permissions')).toBe('"canvas"');
  });

  it('keeps from a run that only looks what is one person’s own, too', () => {
    const its = codexFlags(true).find((f) => f.startsWith('permissions.canvas.filesystem='));
    for (const file of ['.git/config', '.canvas/claude.json*']) {
      expect(its).toContain(`"**/${file}"="deny"`);
      expect(value('permissions.canvas.filesystem')).not.toContain(file);
    }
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
