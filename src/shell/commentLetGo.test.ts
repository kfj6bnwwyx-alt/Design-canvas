// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { pressLetsGo } from './commentLetGo.ts';

const board = (stageClass = 'stage') => {
  document.body.innerHTML = `<aside><button id="panel">Comments</button></aside><main class="${stageClass}"><div id="bg"></div><div class="device-label" id="name">Laptop</div><div class="note" id="note">n</div><button class="comment-pin" id="pin">1</button><div class="comment-card comment-float"><p id="card">hi</p></div><div class="comment-composer"><textarea id="draft"></textarea></div></main>`;
  return (id: string) => document.getElementById(id);
};

describe('pressLetsGo', () => {
  it('lets go on the empty board, a screen’s name and a note', () => {
    const el = board();
    for (const id of ['bg', 'name', 'note']) expect(pressLetsGo({ target: el(id), button: 0 })).toBe(true);
  });

  it('keeps the comment on a press on a pin, in its card or in one being written', () => {
    const el = board();
    for (const id of ['pin', 'card', 'draft']) expect(pressLetsGo({ target: el(id), button: 0 })).toBe(false);
  });

  it('keeps it on a press in the panel, where its thread is read and answered', () => {
    expect(pressLetsGo({ target: board()('panel'), button: 0 })).toBe(false);
  });

  it('keeps it when the press only moves the view: the hand tool or Space held, or another button', () => {
    expect(pressLetsGo({ target: board('stage can-pan')('bg'), button: 0 })).toBe(false);
    expect(pressLetsGo({ target: board()('bg'), button: 1 })).toBe(false);
  });
});
