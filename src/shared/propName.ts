// What a prop may be called (SPEC.md, "Make a component"): checked as a person types it in the form, and again in the
// request, which is untrusted. Pure.

const MAX_PROP_NAME = 60;
const SHAPE = /^[A-Za-z_$][\w$]*$/;

const WORDS = new Set(
  `arguments await break case catch class const continue debugger default delete do else enum eval export extends false
  finally for function if implements import in Infinity instanceof interface let NaN new null package private protected
  public return static super switch this throw true try typeof undefined var void while with yield`.split(/\s+/),
);

/** A word of the language, or what any object has: one missing would be read as that, and `__proto__` isn't a prop. */
const isOwnWord = (name: string): boolean => WORDS.has(name) || name in Object.prototype;

/** What is wrong with a prop's name, or null when it can be one. */
export function propNameProblem(name: string): string | null {
  if (!name) return 'Give it a name.';
  if (/^\d/.test(name)) return 'It can’t start with a number.';
  if (!SHAPE.test(name)) return 'Use letters a to z, numbers, _ and $ only.';
  if (name.length > MAX_PROP_NAME) return `Use ${MAX_PROP_NAME} characters at most.`;
  if (name === 'key' || name === 'ref') return `${name} is kept by React for itself, so the component may not get it.`;
  if (name === 'children') return 'children is what is put inside a component.';
  return isOwnWord(name) ? `${name} is a word of JavaScript’s own.` : null;
}

export const isPropName = (v: unknown): v is string => typeof v === 'string' && propNameProblem(v) === null;
