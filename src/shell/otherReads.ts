// Questions to screens about the other instances of a component (`measure-at`), and their answers. One for the page.

import type { InspectorMessage, ShellMessage } from '../shared/protocol.ts';

export type OthersMeasured = Extract<InspectorMessage, { type: 'measured-at' }>;
export type MeasureAt = Extract<ShellMessage, { type: 'measure-at' }>;

/** A page that never answers (it was reloading, or rests) counts as saying nothing. */
const TIMEOUT = 1500;

class OtherReads {
  private readonly waiting = new Map<string, (msg: OthersMeasured | null) => void>();
  private n = 0;

  ask(send: (msg: MeasureAt) => void, msg: Omit<MeasureAt, 'type' | 'requestId'>): Promise<OthersMeasured | null> {
    const requestId = `o${++this.n}`;
    return new Promise((resolve) => {
      const done = (answer: OthersMeasured | null) => {
        clearTimeout(timer);
        this.waiting.delete(requestId);
        resolve(answer);
      };
      const timer = setTimeout(() => done(null), TIMEOUT);
      this.waiting.set(requestId, done);
      send({ ...msg, type: 'measure-at', requestId });
    });
  }

  answered(msg: OthersMeasured): void {
    this.waiting.get(msg.requestId)?.(msg);
  }
}

export const otherReads = new OtherReads();
