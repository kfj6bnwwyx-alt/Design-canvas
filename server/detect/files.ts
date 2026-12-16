import fs from 'node:fs/promises';
import path from 'node:path';
import { isObject } from '../../src/shared/guards.ts';
import { readProjectFile } from '../ownFile.ts';

export async function isFile(file: string): Promise<boolean> {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
}

export async function firstExisting(root: string, names: string[]): Promise<string | null> {
  for (const n of names) if (await isFile(path.join(root, n))) return n;
  return null;
}

export async function readJson(file: string): Promise<Record<string, unknown> | null> {
  try {
    return asRecord(JSON.parse(await readProjectFile(file)));
  } catch {
    return null;
  }
}

/** A JSON file read as text: what it holds, or why it couldn't be read, as a short phrase that names no path. */
export async function readJsonReport(
  file: string,
): Promise<{ json: Record<string, unknown> | null; problem: string | null }> {
  let text: string;
  try {
    text = await readProjectFile(file);
  } catch {
    return { json: null, problem: 'the file could not be read' };
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return isObject(parsed) ? { json: parsed, problem: null } : { json: null, problem: 'it is not a JSON object' };
  } catch (err) {
    return { json: null, problem: `not valid JSON${where(err instanceof Error ? err.message : '')}` };
  }
}

/** Where a parse error says the fault is: its line and column, else its position, else nothing. */
export function where(message: string): string {
  const lineColumn = /line (\d+) column (\d+)/.exec(message);
  if (lineColumn) return ` at line ${lineColumn[1]}, column ${lineColumn[2]}`;
  const position = /position (\d+)/.exec(message);
  return position ? ` at position ${position[1]}` : '';
}

export function asRecord(v: unknown): Record<string, unknown> {
  return isObject(v) ? v : {};
}
