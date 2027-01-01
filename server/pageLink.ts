/** Where the canvas prints: its stdout, or a test's. */
interface Out {
  isTTY?: boolean;
  write: (text: string) => unknown;
}

/**
 * Prints the link that lets a page act while an agent works (server/pageKeys.ts), where a person alone would see it: a
 * terminal. Undefined for a log or a pipe, which an agent that started the canvas reads as easily as they do.
 */
export const linkPrinter = (out: Out): ((link: string) => void) | undefined =>
  out.isTTY
    ? (link) => {
        out.write(
          `  A browser opened the canvas while an agent works, so it can only look and press Stop. If that was you, open this there, once: ${link}\n`,
        );
      }
    : undefined;
