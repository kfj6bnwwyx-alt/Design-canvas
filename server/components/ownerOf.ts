// What the place a selected element is written in belongs to (SPEC.md "The component label"): a component, a page, or
// what can't be told. What a page says is untrusted, and `sourceWithin` is never used, being only the nearest element
// around it that says.

import {
  type ElementAsked,
  type FoundComponent,
  mayBeAPage,
  type Owner,
  type UnknownWhy,
} from '../../src/shared/components.ts';
import { parseSourcePlace } from '../../src/shared/sourcePlace.ts';
import { markedPlace, searchedPlace } from './placeOf.ts';
import type { ProjectRead } from './projectRead.ts';

const unknown = (why: UnknownWhy): Owner => ({ kind: 'unknown', why });

const isOn = (line: number) => (c: Pick<FoundComponent, 'line' | 'end'>) => c.line <= line && line <= c.end;

/** What a place in the project's source belongs to. */
function at({ index, graph }: ProjectRead, { file, line }: { file: string; line: number }): Owner {
  const facts = graph.files.get(file);
  if (!facts || facts.unsure.some(([from, to]) => from <= line && line <= to)) return unknown('notFound');
  if (facts.inner.some(isOn(line))) return unknown('notExported');
  const component = index.components.find((c) => c.file === file && isOn(line)(c));
  // What wasn't read may show it as a page, or use it: no verdict is given as if from the whole project.
  if (!index.complete) return unknown('incomplete');
  if (component && mayBeAPage(component)) return unknown(component.layout ? 'layout' : 'mayBePage');
  if (component && !component.page) {
    const { id, name, uses } = component;
    return { kind: 'component', id, name, file, line, declaredAt: component.line, uses: uses.length };
  }
  if (index.pages.includes(file)) return { kind: 'page', file, line };
  return unknown(index.maybePages.includes(file) ? 'mayBePage' : 'notFound');
}

export async function ownerOf(root: string, project: ProjectRead, el: ElementAsked): Promise<Owner> {
  const mark = parseSourcePlace(el.source);
  // A mark that names no file read here says nothing, so its classes are gone by as for an element with none.
  const place =
    mark && project.graph.files.has(mark.file) ? await markedPlace(root, el, mark) : await searchedPlace(root, el);
  return 'why' in place ? unknown(place.why) : at(project, place);
}
