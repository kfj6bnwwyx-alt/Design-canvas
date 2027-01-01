// Source mapping (SPEC.md section 4): what one kind of source file needs for its elements to say where they are written.
// An adapter reads one framework's templates, and may have a part that answers for its components in the page; a build tool's plugin (vite.ts) does the rest, so a Vue
// or Svelte adapter is one more module like jsx.ts, put in that plugin's list.

/** A host element's opening tag in a file. */
export interface OpeningTag {
  /** Where its `<` is. */
  start: number;
  /** Where an attribute can be put: just past its name, so any the author wrote still comes after it. */
  attributesAt: number;
}

export interface FileRead {
  /** The opening tags of host elements, without those that say their place already. */
  tags: OpeningTag[];
  /** The components it has, by the names its own code holds them by once it has run. */
  components: string[];
}

/** The build tool's own parser: a syntax tree with `start` and `end` offsets, for a file of this language. */
export type Parse = (code: string, lang: 'jsx' | 'tsx') => unknown;

export interface Adapter {
  /** The files it reads, by name. */
  files: RegExp;
  /** Throws on what doesn't parse. */
  read(code: string, file: string, parse: Parse): FileRead;
  /** The attribute as this language writes it, for a value that is any text. */
  write(name: string, value: string): string;
  /**
   * The module beside these, plain JavaScript, that answers in the page for the components of its files
   * (src/shared/componentsAsked.ts). Its `register(file, { Card })` is called at the end of each.
   */
  inPage?: string;
}
