import fs from 'node:fs/promises';
import path from 'node:path';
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

export function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
