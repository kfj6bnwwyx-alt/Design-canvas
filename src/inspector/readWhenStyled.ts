/**
 * How long an empty read waits for the page to finish loading: less than the shell waits for any answer, so a page that
 * never finishes still gets one.
 */
export const STYLE_WAIT = 1000;

/**
 * Answers a read of the page's styles. A page still loading that has none yet is not a page with none: a dev server
 * (Vite) puts its styles in from a script, after the inspector started and before the page has loaded. So an empty read
 * waits for the page to finish loading (at most `STYLE_WAIT`) and reads again, once. A read that found something, or a
 * page that has loaded, answers at once.
 */
export function replyWhenStyled<T>(doc: Document, read: () => T[], reply: (found: T[]) => void): void {
  const found = read();
  if (found.length > 0 || doc.readyState === 'complete') {
    reply(found);
    return;
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    doc.removeEventListener('readystatechange', onChange);
    reply(read());
  };
  const onChange = () => {
    if (doc.readyState === 'complete') finish();
  };
  const timer = setTimeout(finish, STYLE_WAIT);
  doc.addEventListener('readystatechange', onChange);
}
