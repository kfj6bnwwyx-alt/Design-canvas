// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { looksLike, pageShape } from './pageShape.ts';

const skip = (el: Element) => el.localName.startsWith('canvas-inspector');
const shapeOf = (markup: string) => {
  document.body.innerHTML = markup;
  return pageShape(document, skip);
};

describe('pageShape', () => {
  it("counts the page's text, elements, pictures and error wording, not the canvas's nor scripts", () => {
    const shape = shapeOf(
      '<h1>Hello  there</h1><img src="a.png"><p>Network error: failed to fetch</p><script>var error = 1</script><canvas-inspector-box>Error here</canvas-inspector-box>',
    );
    expect(shape).toEqual({
      text: 'Hello there'.length + 'Network error: failed to fetch'.length,
      elements: 3,
      media: 1,
      errors: 2,
      headings: ['Hello there'],
      alerts: 0,
    });
  });

  it('is empty for an empty body', () => {
    expect(shapeOf('<canvas-inspector-box>x</canvas-inspector-box>')).toEqual({
      text: 0,
      elements: 0,
      media: 0,
      errors: 0,
      headings: [],
      alerts: 0,
    });
  });

  it('reads headings with their counts left out, and counts alerts with words and busy marks', () => {
    const shape = shapeOf(
      '<h1>Orders (12)</h1><div role="heading">Today</div><p role="alert">No signal</p><div role="alert"></div><ul aria-busy="true"></ul>',
    );
    expect(shape.headings.toSorted()).toEqual(['Orders (#)', 'Today']);
    expect(shape.alerts).toBe(2);
  });
});

describe('pageShape in open shadow roots', () => {
  it('counts what a component shows from its open shadow root, as the snapshot writes it out', () => {
    document.body.innerHTML = '<my-app></my-app>';
    const host = document.querySelector('my-app') as HTMLElement;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>h1{color:teal}</style><h1>Orders</h1><inner-part></inner-part>';
    (root.querySelector('inner-part') as HTMLElement).attachShadow({ mode: 'open' }).innerHTML =
      '<p>12 open orders</p><img src="a.png">';
    expect(pageShape(document, skip)).toEqual({
      text: 'Orders'.length + '12 open orders'.length,
      elements: 5,
      media: 1,
      errors: 0,
      headings: ['Orders'],
      alerts: 0,
    });
  });
});

describe('looksLike', () => {
  const good = shapeOf(
    '<header><nav>Home Shop Cart</nav></header><main><h1>Our shop</h1><p>Twelve things to buy today</p></main>',
  );

  it('takes a page about as big as the good one, with no more error wording', () => {
    expect(
      looksLike(
        shapeOf(
          '<header><nav>Home Shop Cart</nav></header><main><h1>Our shop</h1><p>Eleven things to buy today</p></main>',
        ),
        good,
      ),
    ).toBe(true);
  });

  it("doesn't take a page that is now only an error", () => {
    expect(looksLike(shapeOf('<h1>Something went wrong</h1>'), good)).toBe(false);
  });

  it("doesn't take one that kept its size but shows error wording it didn't have", () => {
    expect(
      looksLike(
        shapeOf(
          '<header><nav>Home Shop Cart</nav></header><main><h1>Our shop</h1><p>Could not load, try again</p></main>',
        ),
        good,
      ),
    ).toBe(false);
  });

  it("doesn't take one that grew or shrank a lot", () => {
    const big = `<main>${'<p>Twelve things to buy today</p>'.repeat(10)}</main>`;
    expect(looksLike(shapeOf(big), good)).toBe(false);
  });
});
