// The names a file's imports give it, and what is left of the file without them: read from code whose strings and
// comments are blanked, each reader going over it once.

/** An import up to its quotes; `import('./a')` isn't one. */
const IMPORT = /(?<![\w$.])import\s[^'"()=;]*/g;
/** `Props as Base` gives `Base`. */
const RENAMED = /(?<![\w$])[\w$]+\s+as\s+/g;

export function importedNames(code: string): Set<string> {
  const names = new Set<string>();
  for (const [words] of code.matchAll(IMPORT)) {
    for (const name of words.replace(RENAMED, ' ').match(/[\w$]+/g) ?? []) names.add(name);
  }
  return names;
}

/** The code with its imports blanked, every place in it where it was. */
export const withoutImports = (code: string): string => code.replace(IMPORT, (all) => ' '.repeat(all.length));
