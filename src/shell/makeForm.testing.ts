// What a page says of a match, for tests of making a component.

import type { MatchPart, MatchRead } from '../shared/makeComponent.ts';
import { LOOK_PROPS, type PlaceLook } from '../shared/placeLook.ts';
import { STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';

const styles = Object.fromEntries(STYLE_PROPS.map((prop) => [prop, '0px'])) as Record<StyleProp, string>;

export const part = (path: string, value: string, more: Partial<MatchPart> = {}): MatchPart => ({
  path,
  kind: 'text',
  value,
  hint: 'h3',
  ...more,
});

/** How one of a paragraph looks. */
export const looks = (words: string, [width, height]: [number, number] = [100, 40]): PlaceLook => ({
  elements: [
    { tag: 'div', depth: 0, box: [0, 0, width, height], style: 0 },
    { tag: 'p', depth: 1, box: [0, 0, width, 20], style: 0 },
  ],
  styles: [LOOK_PROPS.map(() => '0px')],
  words,
  pictures: [],
  links: [],
});

/** The same with other values, of all that is in it. */
export const styled = (look: PlaceLook, to: Partial<Record<string, string>>): PlaceLook => ({
  ...look,
  styles: look.styles.map((values) => values.map((value, i) => to[LOOK_PROPS[i]] ?? value)),
});

/** `match` as it is asked about again, with its look. */
export const seen = (selector: string, title: string, more: Partial<MatchRead> = {}): MatchRead => {
  const m = match(selector, title, more);
  return { look: looks(title, [m.rect.width, m.rect.height]), ...m };
};

export const match = (selector: string, title: string, more: Partial<MatchRead> = {}): MatchRead => ({
  selector,
  at: '',
  page: '/',
  rect: { x: 0, y: 0, width: 100, height: 40 },
  styles: { ...styles },
  parts: [part('0', title)],
  ...more,
});
