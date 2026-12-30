// The project's files as modules: what a name a file imports or writes comes to, through whatever passes it on.

import type { FoundComponent, ImportedName } from '../../src/shared/components.ts';
import type { Aliases } from '../detect/importAliases.ts';
import type { FileFacts } from './fileFacts.ts';
import { resolveImport } from './resolveImport.ts';

/** A component by its file, or a whole module taken as one name (`import * as UI`). */
export type Target = { file: string; component: FoundComponent } | { space: string };

export class ModuleGraph {
  constructor(
    private readonly root: string,
    readonly files: ReadonlyMap<string, FileFacts>,
    private readonly aliases: Aliases,
  ) {}

  resolve(from: string, specifier: string): string | null {
    return resolveImport(this.root, from, specifier, this.files, this.aliases);
  }

  /** What `file` exports as `name`. `seen` ends a circle of files passing it to each other. */
  exported(file: string, name: string, seen = new Set<string>()): Target | null {
    const key = `${file}\0${name}`;
    const facts = this.files.get(file);
    if (!facts || seen.has(key)) return null;
    seen.add(key);
    return this.own(file, facts, name, seen) ?? this.passedOn(file, facts, name, seen);
  }

  /** What a file exports of its own: a component, or a name it has further down or imported. */
  private own(file: string, facts: FileFacts, name: string, seen: Set<string>): Target | null {
    const alias = facts.exports.find((e) => e.exported === name);
    if (alias) return this.local(file, alias.local, seen);
    const component = facts.components.find((c) => (name === 'default' ? c.isDefault : c.name === name));
    return component ? { file, component } : null;
  }

  private passedOn(file: string, facts: FileFacts, name: string, seen: Set<string>): Target | null {
    for (const line of facts.imports.filter((l) => l.passesOn)) {
      for (const passed of line.names) {
        const found = this.through(file, line.from, passed, name, seen);
        if (found) return found;
      }
    }
    return null;
  }

  /** `name` through one name of an `export … from`; a bare `export *` passes every name but the default. */
  private through(
    file: string,
    specifier: string,
    { imported, local }: ImportedName,
    name: string,
    seen: Set<string>,
  ): Target | null {
    const all = local === '*';
    if (all ? name === 'default' : local !== name) return null;
    return this.imported(file, specifier, { imported: all ? name : imported, local }, seen);
  }

  /** What a name means inside a file: a component it declares, or what it imported under it. */
  local(file: string, name: string, seen = new Set<string>()): Target | null {
    const facts = this.files.get(file);
    const declared = facts?.components.find((c) => c.name === name);
    if (declared) return { file, component: declared };
    for (const line of facts?.imports.filter((l) => !l.passesOn) ?? []) {
      const found = line.names.find((n) => n.local === name);
      if (found) return this.imported(file, line.from, found, seen);
    }
    return null;
  }

  /** What one imported name comes to. */
  imported(file: string, specifier: string, { imported }: ImportedName, seen = new Set<string>()): Target | null {
    const from = this.resolve(file, specifier);
    if (!from) return null;
    return imported === '*' ? { space: from } : this.exported(from, imported, seen);
  }

  /** A component by a name a file writes: its own, imported, or `UI.Button`. */
  written(file: string, name: string): { file: string; component: FoundComponent } | null {
    const [first, member] = name.split('.');
    const found = this.local(file, first);
    if (!found) return null;
    if (member === undefined) return 'space' in found ? null : found;
    const inside = 'space' in found ? this.exported(found.space, member) : null;
    return inside && !('space' in inside) ? inside : null;
  }
}
