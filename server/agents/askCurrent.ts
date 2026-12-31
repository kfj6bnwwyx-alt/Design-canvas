// An agent can change what a call would do after asking about it. The person's answer is only for what their card said,
// so a request that changed while its card was up is taken back and asked again as it is now.

import type { RunApprovals } from '../claude/approvals.ts';

export interface Asked {
  tool: string;
  input: Record<string, unknown>;
}

/** What a request is now; null for one that needs no asking. */
type Read = () => Asked | null;

/** All that was judged and shown, to be compared with what the request is by the time there's an answer. */
const versionOf = (asked: Asked | null) => JSON.stringify(asked);

/** One run's requests for leave, each answered for the version the person saw. */
export class CurrentRequests {
  private readonly open = new Set<() => void>();

  constructor(private readonly approvals: RunApprovals) {}

  /** Something a request is read from changed: any whose card no longer says what it is loses that card. */
  changed(): void {
    for (const look of [...this.open]) look();
  }

  /** Whether it may go ahead, as it is when that's said. */
  async ask(read: Read): Promise<boolean> {
    for (;;) {
      const asked = read();
      if (!asked) return true;
      const version = versionOf(asked);
      const isSame = () => versionOf(read()) === version;
      const gone = new AbortController();
      const look = () => {
        if (!isSame()) gone.abort();
      };
      this.open.add(look);
      const { behavior } = await this.approvals.request(asked.tool, asked.input, gone.signal);
      this.open.delete(look);
      if (isSame() && !gone.signal.aborted) return behavior === 'allow';
    }
  }
}
