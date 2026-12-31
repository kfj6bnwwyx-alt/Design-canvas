// The person's own deny rules (SPEC.md, "Keeping secrets in"): `permissions.deny` in the settings file of their home,
// read as data at the start of each run and held to every request a run makes, before anything may allow it. Only
// ever a refusal: a rule grants nothing, and no other setting is read, nor any project's file, which a clone brings.
// A rule that can't be read refuses all its tool does.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isObject } from '../../src/shared/guards.ts';
import { commandPattern, matchesName, type Places, pathPattern, sitePattern, wordsOf } from './denyPatterns.ts';
import { changesOf, filesOf, reachesUnnamed } from './fileChanges.ts';

type Input = Record<string, unknown>;
/** Whether a rule refuses this request. */
type DenyRule = (tool: string, input: Input) => boolean;

/** Past this it isn't a settings file anyone wrote. */
const MAX_SETTINGS = 1_000_000;

export const DENIED_BY_RULE =
  "One of the person's own Claude Code deny rules refuses this. Do not try again or look for another way to do it; say what you would have done.";

/** Where the person's settings are: their home, or the folder a test names, so that none reads the real one. */
const claudeHome = () => process.env.CANVAS_CLAUDE_HOME || os.homedir();

const EDITS = ['edit', 'write', 'multiedit', 'notebookedit'];
const READS = ['read', 'grep', 'glob', 'ls', 'notebookread'];
/** Looks through a folder rather than at a file, so a path it may not read can be anywhere in it. */
const SEARCHES = new Set(['grep', 'glob', 'ls']);

const str = (v: unknown) => (typeof v === 'string' ? v : null);

/** Whether a rule's tool is this one: by name, with `*`, as one of the tools that do the same, or an MCP server's. */
function names(rule: string, tool: string): boolean {
  const [wanted, asked] = [rule.toLowerCase(), tool.toLowerCase()];
  if (matchesName(wanted, asked)) return true;
  if ([EDITS, READS].some((same) => same.includes(wanted) && same.includes(asked))) return true;
  return wanted.startsWith('mcp__') && matchesName(`${wanted}__*`, asked);
}

/** Runs a shell command, whatever it's called. */
const commandOf = (input: Input) => str(input.command);

/** A rule about files: the tools that take a path, and a command that names one. Reading is refused with changing. */
function pathRule(name: string, spec: string, places: Places): DenyRule | null {
  const matches = pathPattern(spec, places);
  if (!matches) return null;
  const tools = READS.includes(name) ? [...READS, ...EDITS] : EDITS;
  return (tool, input) => {
    // Both ends of a move, each of several files; and one whose files aren't all named could be of any.
    const changes = changesOf(tool, input);
    const unnamed = changes.some((c) => reachesUnnamed(c, (file) => path.resolve(places.root, file)));
    if (unnamed || filesOf(tool, input).some(matches)) return true;
    const command = commandOf(input);
    if (command !== null) return wordsOf(command).some(matches);
    const asked = tool.toLowerCase();
    if (!tools.includes(asked)) return false;
    if (changes.length) return false;
    const file = str(input.file_path) ?? str(input.notebook_path);
    return SEARCHES.has(asked) || file === null || matches(file);
  };
}

function commandRule(spec: string): DenyRule | null {
  const matches = commandPattern(spec);
  return (
    matches &&
    ((tool, input) => {
      const command = commandOf(input);
      return command === null ? tool.toLowerCase() === 'bash' : matches(command);
    })
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

/** A rule about a site: a fetch from it, and a command's request to reach it. */
function siteRule(spec: string): DenyRule | null {
  const matches = sitePattern(spec);
  return (
    matches &&
    ((tool, input) => {
      const url = str(input.url);
      const host = url === null ? str(input.host) : hostOf(url);
      return host === null ? tool.toLowerCase() === 'webfetch' : matches(host);
    })
  );
}

function specRule(name: string, spec: string, places: Places): DenyRule | null {
  if (READS.includes(name) || EDITS.includes(name)) return pathRule(name, spec, places);
  if (name === 'bash') return commandRule(spec);
  return name === 'webfetch' ? siteRule(spec) : null;
}

/** Everything a tool does. Bash is whatever runs a command. */
const wholeTool =
  (name: string): DenyRule =>
  (tool, input) =>
    names(name, tool) || (name.toLowerCase() === 'bash' && commandOf(input) !== null);

/** One rule, or null for text that names no tool, which refuses nothing in Claude Code either. */
export function denyRule(text: string, places: Places): DenyRule | null {
  const name = /^[\w*-]+/.exec(text.trim())?.[0];
  if (!name) return null;
  const spec = /^\(([\s\S]*)\)$/.exec(text.trim().slice(name.length))?.[1].trim();
  const narrow = spec && !/^\*+$/.test(spec) ? specRule(name.toLowerCase(), spec, places) : null;
  return narrow ?? wholeTool(name);
}

/** The person's rules, as one question, and how many there are. */
export interface DenyRules {
  count: number;
  refuses: (tool: string, input: Input) => boolean;
}

export const NO_RULES: DenyRules = { count: 0, refuses: () => false };

/** The rules' text, or none for a file that isn't there, can't be read or says something else. */
function writtenIn(file: string): string[] {
  try {
    if (fs.statSync(file).size > MAX_SETTINGS) return [];
    const settings: unknown = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    const deny = isObject(settings) && isObject(settings.permissions) ? settings.permissions.deny : null;
    return Array.isArray(deny) ? deny.filter((r): r is string => typeof r === 'string') : [];
  } catch {
    return [];
  }
}

/** The person's deny rules as their settings file has them now, for a run in the project at `root`. */
export function personalDenyRules(root: string, home: string = claudeHome()): DenyRules {
  const rules = writtenIn(path.join(home, '.claude', 'settings.json'))
    .map((text) => denyRule(text, { root, home }))
    .filter((r): r is DenyRule => !!r);
  return { count: rules.length, refuses: (tool, input) => rules.some((r) => r(tool, input)) };
}

/** What the panel says of them: how many, never what they say. */
export const denyNotice = (count: number): string | null => {
  if (!count) return null;
  const which = `${count} of your own Claude Code deny rules ${count === 1 ? 'applies' : 'apply'}`;
  return `${which} to what a run asks for. What Claude may do without asking, reading files in the project and commands that only read, isn't covered.`;
};
