// Source mapping (SPEC.md section 4): what one kind of source file needs for its elements to say where they are written.
// An adapter reads one framework's templates and nothing else; a build tool's plugin (vite.ts) does the rest, so a Vue
// or Svelte adapter is one more module like jsx.ts, put in that plugin's list.

/** A host element's opening tag in a file. */
export interface OpeningTag {
  /** Where its `<` is. */
  start: number;
  /** Where an attribute can be put: just past its name, so any the author wrote still comes after it. */
  attributesAt: number;
}

/** The build tool's own parser: a syntax tree with `start` and `end` offsets, for a file of this language. */
export type Parse = (code: string, lang: 'jsx' | 'tsx') => unknown;

export interface Adapter {
  /** The files it reads, by name. */
  files: RegExp;
  /** The opening tags of host elements, without those that say their place already. Throws on what doesn't parse. */
  tags(code: string, file: string, parse: Parse): OpeningTag[];
  /** The attribute as this language writes it, for a value that is any text. */
  write(name: string, value: string): string;
}
