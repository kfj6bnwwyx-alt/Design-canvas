import { type AgentStatus, parseAgentStatus } from '../src/shared/agentStatus.ts';

/** A status fades after this long with no activity from whoever said it. */
export const STATUS_FADE = 60_000;

interface Said {
  status: AgentStatus;
  fade: NodeJS.Timeout;
}

/**
 * What everyone working on the canvas says they're doing: each run and each connected session has a status of its own,
 * which fades by itself and which nobody else's end takes away. The canvas shows the latest one said.
 */
export class AgentStatuses {
  /** By who said it (a `Taker`'s id), the latest last. */
  private readonly said = new Map<string, Said>();
  private shown: AgentStatus | null = null;

  constructor(
    private readonly onChange: (latest: AgentStatus | null) => void,
    /** Hears every change, whoever's. */
    private readonly onAny: () => void = () => {},
  ) {}

  /** Everyone's, by who said it, the latest last. */
  all(): { asker: string; status: AgentStatus }[] {
    return [...this.said].map(([asker, { status }]) => ({ asker, status }));
  }

  latest(): AgentStatus | null {
    return [...this.said.values()].at(-1)?.status ?? null;
  }

  /** What this one is doing now; null, or anything malformed, for nothing. */
  set(asker: string, status: AgentStatus | null): void {
    clearTimeout(this.said.get(asker)?.fade);
    this.said.delete(asker);
    const parsed = parseAgentStatus(status);
    if (parsed) {
      const fade = setTimeout(() => this.set(asker, null), STATUS_FADE).unref();
      this.said.set(asker, { status: parsed, fade });
    }
    this.tell();
    this.onAny();
  }

  /** Only when what's shown is another: one that isn't the latest can go unseen. */
  private tell() {
    const latest = this.latest();
    if (latest === this.shown) return;
    this.shown = latest;
    this.onChange(latest);
  }
}
