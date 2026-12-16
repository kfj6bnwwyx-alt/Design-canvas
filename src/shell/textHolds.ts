/**
 * Screens whose text is being typed in place (a draft's, textEditor.ts) and the reloads that were asked of them
 * meanwhile. A reload would throw the typing away, so it waits: when the typing ends and has been saved into the file as
 * it is now, the screen loads the page.
 */
export class TextHolds {
  private readonly editing = new Set<string>();
  private readonly held = new Set<string>();
  private readonly saving = new Map<string, Promise<unknown>>();

  /** Typing started in this screen. */
  begin(frameId: string): void {
    this.editing.add(frameId);
  }

  /** Whether a reload of this screen has to wait. Asking is the reload being asked for: it's remembered. */
  holds(frameId: string): boolean {
    if (!this.editing.has(frameId)) return false;
    this.held.add(frameId);
    return true;
  }

  /** What was typed in this screen is being put in the file. */
  track(frameId: string, saving: Promise<unknown>): void {
    this.saving.set(frameId, saving);
  }

  /** Typing ended, once what it made has been saved. True when a reload was asked for meanwhile and is still owed. */
  async end(frameId: string): Promise<boolean> {
    const saving = this.saving.get(frameId);
    if (saving) await saving.catch(() => undefined);
    this.saving.delete(frameId);
    this.editing.delete(frameId);
    return this.held.delete(frameId);
  }

  /** The screen's page went away, and its typing with it. */
  forget(frameId: string): void {
    this.editing.delete(frameId);
    this.held.delete(frameId);
    this.saving.delete(frameId);
  }
}

export const textHolds = new TextHolds();
