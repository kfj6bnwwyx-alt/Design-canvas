// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { contentsOf } from './contents.ts';

const at = (file: string, line: number) => `data-canvas-source="${file}:${line}:1"`;
const of = (html: string) => {
  document.body.innerHTML = html;
  return contentsOf(document.querySelector('#it') as Element);
};

describe('contentsOf', () => {
  it('gives the outermost things written in another file, its own file’s gone into', () => {
    const got = of(`<main ${at('Home.tsx', 4)}><div id="it" ${at('Card.tsx', 2)}>
      <h2 ${at('Card.tsx', 3)}>T</h2>
      <section ${at('Card.tsx', 4)}><button ${at('Button.tsx', 2)}><i ${at('Icon.tsx', 1)}></i></button></section>
      <p ${at('Home.tsx', 6)}>Hi</p></div></main>`);
    expect(got).toEqual({
      at: 'Card.tsx:2:1',
      around: 'Home.tsx:4:1',
      held: [
        { source: 'Button.tsx:2:1', text: false },
        { source: 'Home.tsx:6:1', text: true },
      ],
      bare: false,
    });
  });

  it('says bare for nothing at all in it, and nothing for an element with no place', () => {
    expect(of(`<div id="it" ${at('Card.tsx', 2)}>  </div>`)).toMatchObject({ around: null, held: [], bare: true });
    expect(of(`<div id="it" ${at('Card.tsx', 2)}>words</div>`)).toMatchObject({ bare: false });
    expect(of('<div id="it"></div>')).toBeNull();
  });

  it('stops at the most it sends and says there is more', () => {
    const many = `<b ${at('B.tsx', 1)}></b>`.repeat(30);
    expect(of(`<div id="it" ${at('Card.tsx', 2)}>${many}</div>`)).toMatchObject({ more: true });
  });

  it('says there is more where words stand beside what is in it, whoever wrote them', () => {
    const button = `<button ${at('Button.tsx', 2)}>x</button>`;
    expect(of(`<div id="it" ${at('Card.tsx', 2)}>Hello there ${button}</div>`)).toMatchObject({ more: true });
    // A heading of its own says nothing of what is beside it.
    const titled = of(`<div id="it" ${at('Card.tsx', 2)}><h2 ${at('Card.tsx', 3)}>Title</h2> ${button}</div>`);
    expect(titled).not.toHaveProperty('more');
  });
});
