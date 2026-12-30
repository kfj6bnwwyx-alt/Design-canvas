// Where a selected element is written (SPEC.md "The component label"): the place the page's source mark names, else the
// one place its class list is certainly written. What a page says is untrusted, a name that merely matches is never
// enough, and `sourceWithin` is never used, being only the nearest element around it that says.

import fs from 'node:fs/promises';
import path from 'node:path';
import type { ComponentIndex, ElementAsked, Owner, UnknownWhy } from '../../src/shared/components.ts';
import { parseSourcePlace, type SourcePlace } from '../../src/shared/sourcePlace.ts';
import { wantedOf } from '../direct/candidates.ts';
import { searchSource } from '../direct/sourceSearch.ts';
import type { SearchOutcome } from '../direct/swapPlan.ts';

/** The most classes an element is searched by, and the longest list read at all. */
const MAX_CLASSES = 60;
const MAX_CLASS_TEXT = 4000;
/** A tag of HTML's own: a component's tag (`Card`, `motion.div`) renders what it likes, a package's included. */
const HOST_TAG = /^[a-z][a-z0-9-]*$/;

const unknown = (why: UnknownWhy): Owner => ({ kind: 'unknown', why });

/** What a place in the project's source belongs to. */
function at(index: ComponentIndex, { file, line }: { file: string; line: number }): Owner {
  const inside = index.components.filter((c) => c.file === file && c.line <= line && line <= c.end);
  const [component] = inside;
  if (inside.length === 1 && !component.page) {
    const { id, name, uses } = component;
    return { kind: 'component', id, name, file, line: component.line, uses: uses.length };
  }
  return index.pages.includes(file) ? { kind: 'page', file, line } : unknown('notFound');
}

/** Whether a source place names a file of the project itself, wherever links would lead. */
async function isOwnFile(root: string, { file }: SourcePlace): Promise<boolean> {
  const real = await fs.realpath(path.join(root, file)).catch(() => null);
  const own = await fs.realpath(root).catch(() => root);
  return !!real?.startsWith(own + path.sep) && (await fs.stat(real)).isFile();
}

/** The place a search is certain of, or why it isn't. */
function certain({ incomplete, conditional, count, sole }: SearchOutcome): { file: string; line: number } | Owner {
  if (incomplete) return unknown('incomplete');
  if (conditional || (!sole && count > 1)) return unknown('several');
  const host = typeof sole?.tag === 'string' && HOST_TAG.test(sole.tag);
  if (!sole?.file || !host || sole.kind === 'part' || sole.commented) return unknown('notFound');
  return { file: sole.file, line: sole.line };
}

async function byClasses(root: string, index: ComponentIndex, el: ElementAsked): Promise<Owner> {
  const classes = [...new Set(el.classes.split(/\s+/).filter(Boolean))];
  if (!classes.length) return unknown('noSource');
  if (classes.length > MAX_CLASSES || el.classes.length > MAX_CLASS_TEXT) return unknown('incomplete');
  // Every class is looked for: a condition or a helper that gives any of them makes the place uncertain.
  const found = certain(await searchSource(root, wantedOf({ ...el, source: null }, classes)));
  return 'kind' in found ? found : at(index, found);
}

export async function ownerOf(root: string, index: ComponentIndex, el: ElementAsked): Promise<Owner> {
  const place = parseSourcePlace(el.source);
  if (place && (await isOwnFile(root, place))) return at(index, place);
  return byClasses(root, index, el);
}
