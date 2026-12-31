import path from 'node:path';
import { writtenFile } from './realPath.ts';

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
