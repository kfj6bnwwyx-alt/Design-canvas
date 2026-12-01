// Where each screen's frame is, by screen id, and the way back from a window: a message from a framed page names its
// window and nothing else. One module so whatever talks to the pages (an inspector, pins that follow elements) finds
// them in one place.

export class ScreenRegistry {
  private readonly frames = new Map<string, HTMLIFrameElement>();

  /** A screen's frame as it mounts; null as it goes. */
  register = (screenId: string, frame: HTMLIFrameElement | null): void => {
    if (frame) this.frames.set(screenId, frame);
    else this.frames.delete(screenId);
  };

  get(screenId: string): HTMLIFrameElement | undefined {
    return this.frames.get(screenId);
  }

  /** The screen whose page is this window, such as the source of a `message` event. */
  screenOf(win: MessageEventSource | null): string | null {
    if (!win) return null;
    for (const [id, frame] of this.frames) if (frame.contentWindow === win) return id;
    return null;
  }

  ids(): string[] {
    return [...this.frames.keys()];
  }
}

/** The viewer's own. */
export const screenRegistry = new ScreenRegistry();
