// What the canvas answers about components. The project is read once and kept, with its modules, until its code changes,
// and so are the answers. One search goes at a time, each being over the whole project.

import type { SheetSource } from '../../src/shared/componentSheet.ts';
import type {
  ComponentDetail,
  ComponentList,
  ComponentNames,
  Contents,
  ElementAsked,
  MadeBy,
  Owner,
  SlotRow,
} from '../../src/shared/components.ts';
import { parseSourcePlace } from '../../src/shared/sourcePlace.ts';
import { LastAnswers } from './lastAnswers.ts';
import { type ListedParts, listedParts, sheetSources } from './listedParts.ts';
import { listOf } from './listOf.ts';
import { namesOf } from './namesOf.ts';
import { ownerOf } from './ownerOf.ts';
import { detailOf } from './partsOf.ts';
import { type ProjectRead, readProject } from './projectRead.ts';
import { slotsOf } from './slotsOf.ts';

/** How long what was read stands where nobody hears the code change, or when there wasn't time to read it all. */
const UNSURE_FOR = 5000;
const MAX_ANSWERS = 200;

interface Kept {
  stamp: number | null;
  at: number;
  /** Null until it has been read. */
  read: ProjectRead | null;
  project: Promise<ProjectRead>;
  answers: LastAnswers<Promise<Owner>>;
}

/** How a project is read and asked about, and the time: given by tests. */
export interface Reading {
  read: (root: string) => Promise<ProjectRead>;
  ask: typeof ownerOf;
  now: () => number;
}

export class ComponentReader {
  private kept: Kept | null = null;
  private last: Promise<unknown> = Promise.resolve();
  private readonly by: Reading;

  /** `stamp` counts the changes to the project's code, and is null while nobody is listening for them. */
  constructor(
    private readonly root: string,
    private readonly stamp: () => number | null,
    by: Partial<Reading> = {},
  ) {
    this.by = { read: readProject, ask: ownerOf, now: Date.now, ...by };
  }

  /** The project's components and the modules they are in, read once however many ask while they are being read. */
  project(): Promise<ProjectRead> {
    return this.current().project;
  }

  private current(): Kept {
    const stamp = this.stamp();
    if (this.kept && this.stands(this.kept, stamp)) return this.kept;
    const project = this.by.read(this.root);
    const kept: Kept = { stamp, at: this.by.now(), read: null, project, answers: new LastAnswers(MAX_ANSWERS) };
    this.kept = kept;
    project.then(
      (read) => {
        kept.read = read;
        kept.at = this.by.now();
      },
      () => {
        if (this.kept === kept) this.kept = null;
      },
    );
    return kept;
  }

  private stands({ stamp, at, read }: Kept, now: number | null): boolean {
    if (stamp !== now) return false;
    return (now !== null && !read?.hurried) || this.by.now() - at < UNSURE_FOR;
  }

  /** Where an element is written. Nothing is kept of an answer that fails. */
  owner(el: ElementAsked): Promise<Owner> {
    const kept = this.current();
    const key = JSON.stringify([el.classes, el.html, el.text, el.source]);
    const known = kept.answers.get(key);
    if (known) return known;
    const answer = this.inTurn(async () => this.by.ask(this.root, await kept.project, el));
    kept.answers.set(key, answer);
    answer.catch(() => kept.answers.clear());
    return answer;
  }

  /** The project's components, pages left out. */
  async list(): Promise<ComponentList> {
    return listOf((await this.current().project).index);
  }

  /** What a new one can't be called. */
  async names(): Promise<ComponentNames> {
    return namesOf(await this.current().project);
  }

  /**
   * The component an element is the outermost of, so that it is all there is of it: the nearest element around it
   * (`around`, a source place) is written somewhere else. Null where it isn't, or can't be told.
   */
  async madeBy(el: ElementAsked, around: string | null): Promise<MadeBy | null> {
    const owner = await this.owner(el);
    if (owner.kind !== 'component') return null;
    const { index } = await this.current().project;
    const one = index.components.find((c) => c.id === owner.id);
    const outer = around === null ? null : parseSourcePlace(around);
    if (!one || (around !== null && !outer)) return null;
    const isPart = outer?.file === one.file && one.line <= outer.line && outer.line <= one.end;
    return isPart ? null : { id: one.id, name: one.name };
  }

  /** What one is made of, or null for an id the index hasn't. */
  detail(id: string): Promise<ComponentDetail | null> {
    const { project } = this.current();
    return this.inTurn(async () => detailOf(this.root, await project, id));
  }

  /** What the slots of an instance hold, or null for an id the index hasn't. */
  async slots(id: string, contents: Contents): Promise<SlotRow[] | null> {
    const detail = await this.detail(id);
    return detail && slotsOf((await this.current().project).index.components, detail, contents);
  }

  /** The list's components whose name or file has `query`, each with its props, for Claude. */
  async listed(query: string, most: number): Promise<ListedParts> {
    const { project } = this.current();
    return this.inTurn(async () => listedParts(this.root, await project, query, most));
  }

  /** The list's components with what each takes, for a sheet of them all. */
  async sources(): Promise<SheetSource[]> {
    const { project } = this.current();
    return this.inTurn(async () => sheetSources(this.root, await project));
  }

  private inTurn<T>(ask: () => Promise<T>): Promise<T> {
    const answer = this.last.then(ask);
    this.last = answer.catch(() => {});
    return answer;
  }
}
