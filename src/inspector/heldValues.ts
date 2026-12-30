// Answers to "does this value hold on this element" (usedTokens.ts), kept while what they depend on is as it was. The
// probe behind each answer starts an animation, so a selection measured at every step of a scrub would otherwise ask
// again for every prop that has nothing to do with the one being scrubbed.

import type { Corner } from '../shared/corners.ts';
import type { NameProp } from '../shared/protocol.ts';

/** The most answers kept for one element before it starts again. */
const MOST_PER_ELEMENT = 200;

export class HeldValues {
  private readonly answers = new WeakMap<Element, Map<string, boolean>>();

  /**
   * `ask` is the page's answer; `state` is everything the answer depends on besides the value asked about (what the
   * prop computes to now, what the token's own value is, how the element's own inline style sets the prop): the same
   * state is the same answer.
   */
  constructor(
    private readonly ask: (el: Element, prop: NameProp | Corner, value: string) => boolean,
    private readonly state: (el: Element, prop: NameProp | Corner, value: string) => string,
  ) {}

  holds(el: Element, prop: NameProp | Corner, value: string): boolean {
    const known = this.answers.get(el) ?? new Map<string, boolean>();
    this.answers.set(el, known);
    const key = `${prop}\n${value}\n${this.state(el, prop, value)}`;
    const had = known.get(key);
    if (had !== undefined) return had;
    if (known.size >= MOST_PER_ELEMENT) known.clear();
    const answer = this.ask(el, prop, value);
    known.set(key, answer);
    return answer;
  }
}
