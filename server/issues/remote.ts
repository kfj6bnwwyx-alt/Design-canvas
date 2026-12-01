const NAME = '[\\w.-]{1,100}';
const SLUG = new RegExp(`^(${NAME})/(${NAME})$`);
const HTTPS = new RegExp(`^https://(?:[^@/]+@)?github\\.com/(${NAME})/(${NAME}?)(?:\\.git)?/?$`);
const SCP = new RegExp(`^(?:[\\w.-]+@)?github\\.com:(${NAME})/(${NAME}?)(?:\\.git)?/?$`);
const SSH_URL = new RegExp(`^ssh://(?:[\\w.-]+@)?github\\.com(?::22)?/(${NAME})/(${NAME}?)(?:\\.git)?/?$`);

/** `owner/name` as the person typed it for `--repo`, or null. */
export function parseSlug(v: string): string | null {
  return SLUG.test(v.trim()) ? v.trim() : null;
}

/** `owner/name` from a git remote's address when it's a github.com repository (https or ssh form), else null. */
export function parseGithubRemote(remote: string): string | null {
  const url = remote.trim();
  for (const form of [HTTPS, SCP, SSH_URL]) {
    const m = form.exec(url);
    if (m) return `${m[1]}/${m[2]}`;
  }
  return null;
}
