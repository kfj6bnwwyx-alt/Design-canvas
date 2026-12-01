// An element snapshot for tests, as an inspector sends it, with what a test cares about over it.

import { type ElementSnapshot, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';

const STYLES: Partial<Record<StyleProp, string>> = {
  'font-size': '16px',
  'line-height': 'normal',
  'font-weight': '600',
  'text-align': 'center',
  color: 'rgb(255, 255, 255)',
  'background-color': 'rgb(37, 99, 235)',
  'border-radius': '8px',
  opacity: '1',
  display: 'inline-flex',
  'flex-direction': 'row',
  'align-items': 'center',
  'justify-content': 'center',
  gap: '8px',
  'padding-top': '12px',
  'padding-right': '24px',
  'padding-bottom': '12px',
  'padding-left': '24px',
};

export function snapshot(over: Partial<ElementSnapshot> = {}): ElementSnapshot {
  const styles = Object.fromEntries(STYLE_PROPS.map((p) => [p, STYLES[p] ?? '0px'])) as Record<StyleProp, string>;
  return {
    id: 'e1',
    tag: 'button',
    selector: 'main > button.primary',
    classes: 'primary big',
    text: 'Place order',
    html: '<button class="primary big">Place order</button>',
    page: '/board/drafts/checkout.html',
    styles,
    display: 'inline-flex',
    rect: { x: 100, y: 200, width: 160, height: 48 },
    ancestors: ['body', 'main.page'],
    overridden: [],
    similar: 1,
    ...over,
  };
}
