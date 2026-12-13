// `canvas issues --forget <issue>`: take an issue off `.canvas/issues.json`, so pulling again brings its thread back.

const ISSUE_URL = /^https:\/\/github\.com\/[\w.-]{1,100}\/[\w.-]{1,100}\/issues\/[1-9]\d{0,9}$/;
const NUMBER = /^#?([1-9]\d{0,9})$/;

/** The addresses of the issues to forget, from what was typed: a number in this repository (`12`, `#12`), or an issue's address. */
export function forgetAddresses(given: string[], repo: string): { urls: string[] } | { problem: string } {
  const urls: string[] = [];
  for (const raw of given) {
    const typed = raw.trim();
    const number = NUMBER.exec(typed)?.[1];
    const url = number ? `https://github.com/${repo}/issues/${number}` : typed.replace(/\/$/, '');
    if (!ISSUE_URL.test(url))
      return {
        problem: `--forget is an issue's number, like 12, or its address, like https://github.com/${repo}/issues/12, not ${raw}`,
      };
    urls.push(url);
  }
  return { urls: [...new Set(urls)] };
}

/**
 * The pulled issues without these, and which of them were on the list (as the list spells them). GitHub's addresses
 * are case-insensitive, and a git remote's casing needn't match the canonical one, so they're compared in lower case.
 */
export function forgetPulled(pulled: string[], urls: string[]): { pulled: string[]; forgot: string[] } {
  const gone = new Set(urls.map((u) => u.toLowerCase()));
  const forgot = pulled.filter((u) => gone.has(u.toLowerCase()));
  return { pulled: pulled.filter((u) => !gone.has(u.toLowerCase())), forgot };
}
