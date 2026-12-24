import path from 'node:path';
import { writtenFile } from './realPath.ts';

/** The tools that change one file, and where each names it. */
const FILE_INPUTS: Record<string, string> = {
  Write: 'file_path',
  Edit: 'file_path',
  MultiEdit: 'file_path',
  NotebookEdit: 'notebook_path',
};

/** The file a tool would change, as given; null for one that changes none, or can change any (a command). */
export function fileOf(tool: string, input: Record<string, unknown>): string | null {
  const file = Object.hasOwn(FILE_INPUTS, tool) ? input[FILE_INPUTS[tool]] : null;
  return typeof file === 'string' && file ? file : null;
}

/** One name for a file however it's written: many disks take `Card.tsx` and `card.tsx` for the same one. */
const nameOf = (root: string, file: string) => writtenFile(path.resolve(root, file)).normalize('NFC').toLowerCase();

/**
 * Which run is changing which file, so that two going at once never write the same one: a file is the first's to be
 * allowed to change it, by where its path really leads, until that run has gone. In memory only.
 */
export class FileClaims {
  private readonly owners = new Map<string, string>();

  constructor(private readonly root: string) {}

  /** Whether another run has this file. */
  isTaken(runId: string, file: string): boolean {
    const owner = this.owners.get(nameOf(this.root, file));
    return owner !== undefined && owner !== runId;
  }

  /** It's this run's from now on, unless another has it. Returns whether it is. */
  claim(runId: string, file: string): boolean {
    if (this.isTaken(runId, file)) return false;
    this.owners.set(nameOf(this.root, file), runId);
    return true;
  }

  /** The run has gone: its files are anyone's. */
  release(runId: string): void {
    for (const [file, owner] of this.owners) if (owner === runId) this.owners.delete(file);
  }
}
