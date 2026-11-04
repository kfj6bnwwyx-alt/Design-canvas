/**
 * The cookies a site being reviewed gave out, kept here. In the browser they'd sit on `localhost`, whose cookies every
 * local app shares whatever its port, and that app's would go to the site.
 */
export class CookieJar {
  private readonly cookies = new Map<string, string>();

  /** Take in what `Set-Cookie` said. */
  take(headers: string[]): void {
    for (const header of headers) {
      const [pair, ...attributes] = header.split(';');
      const eq = pair.indexOf('=');
      if (eq < 1) continue;
      const name = pair.slice(0, eq).trim();
      if (attributes.some(isExpiry)) this.cookies.delete(name);
      else this.cookies.set(name, pair.slice(eq + 1).trim());
    }
  }

  /** What to send as `Cookie`, if there's anything. */
  header(): string | undefined {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ') || undefined;
  }
}

/** Whether this attribute of a cookie says it's already over, which is how a site logs someone out. */
function isExpiry(attribute: string): boolean {
  const [name, value = ''] = attribute.split('=').map((s) => s.trim());
  if (/^max-age$/i.test(name)) return Number(value) <= 0;
  return /^expires$/i.test(name) && Date.parse(value) <= Date.now();
}
