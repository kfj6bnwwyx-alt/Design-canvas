// What a page says of a match, for tests of making a component.

import type { MatchPart, MatchRead } from '../shared/makeComponent.ts';
import { STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';

const styles = Object.fromEntries(STYLE_PROPS.map((prop) => [prop, '0px'])) as Record<StyleProp, string>;

export const part = (path: string, value: string, more: Partial<MatchPart> = {}): MatchPart => ({
  path,
  kind: 'text',
  value,
  hint: 'h3',
  ...more,
});

export const match = (selector: string, title: string, more: Partial<MatchRead> = {}): MatchRead => ({
  selector,
  at: '',
  page: '/',
  rect: { x: 0, y: 0, width: 100, height: 40 },
  styles: { ...styles },
  parts: [part('0', title)],
  ...more,
});
