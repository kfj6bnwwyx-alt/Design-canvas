// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { letGoOfButton, letGoOfField, letGoOfFieldOnScreenPress } from './fieldFocus.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

function page() {
  document.body.innerHTML = `
    <input id="filter" />
    <div id="note" contenteditable="true"><b id="inner">text</b></div>
    <textarea id="other"></textarea>
    <main id="stage"><div id="label">Laptop</div></main>`;
  const get = (id: string) => document.getElementById(id) as HTMLElement;
  return {
    filter: get('filter'),
    note: get('note'),
    inner: get('inner'),
    other: get('other'),
    label: get('label'),
    stage: get('stage'),
  };
}

describe('letGoOfField', () => {
  it('takes the focus from a field when the press is on the board', () => {
    const p = page();
    p.filter.focus();
    expect(document.activeElement).toBe(p.filter);
    letGoOfField(p.label, document.activeElement);
    expect(document.activeElement).not.toBe(p.filter);
    p.filter.focus();
    letGoOfField(p.stage, document.activeElement);
    expect(document.activeElement).not.toBe(p.filter);
  });

  it('leaves the focus where a press is in the field itself, or inside it', () => {
    const p = page();
    p.filter.focus();
    letGoOfField(p.filter, document.activeElement);
    expect(document.activeElement).toBe(p.filter);
    p.note.focus();
    letGoOfField(p.inner, document.activeElement);
    expect(document.activeElement).toBe(p.note);
  });

  it('leaves it to a press on another field, which takes the focus itself', () => {
    const p = page();
    p.filter.focus();
    letGoOfField(p.other, document.activeElement);
    expect(document.activeElement).toBe(p.filter);
  });

  it('does nothing when no field has the focus', () => {
    const p = page();
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();
    letGoOfField(p.label, document.activeElement);
    expect(document.activeElement).toBe(button);
  });

  it('keeps the focus when the press is on a button in the box around the field, such as a mention suggestion', () => {
    document.body.innerHTML = `
      <form id="box"><div class="mention-field"><textarea id="ta"></textarea>
        <ul><li><button id="pick">@Claude</button></li></ul></div><button id="send">Send</button></form>
      <div id="away"></div>`;
    const get = (id: string) => document.getElementById(id) as HTMLElement;
    get('ta').focus();
    letGoOfField(get('pick'), document.activeElement);
    letGoOfField(get('send'), document.activeElement);
    expect(document.activeElement).toBe(get('ta'));
    letGoOfField(get('away'), document.activeElement);
    expect(document.activeElement).not.toBe(get('ta'));
  });
});

describe('letGoOfFieldOnScreenPress', () => {
  it('takes the focus from a field outside the screen that was pressed', () => {
    document.body.innerHTML = '<input id="filter" /><iframe id="screen"></iframe>';
    const filter = document.getElementById('filter') as HTMLElement;
    filter.focus();
    letGoOfFieldOnScreenPress(document.getElementById('screen'), document.activeElement);
    expect(document.activeElement).not.toBe(filter);
  });

  it('does nothing without the screen, or when the focus is already in it', () => {
    document.body.innerHTML = '<input id="filter" /><iframe id="screen"></iframe>';
    const filter = document.getElementById('filter') as HTMLElement;
    filter.focus();
    letGoOfFieldOnScreenPress(null, document.activeElement);
    expect(document.activeElement).toBe(filter);
    const screen = document.getElementById('screen') as HTMLElement;
    screen.focus();
    letGoOfFieldOnScreenPress(screen, document.activeElement);
    expect(document.activeElement).toBe(screen);
  });
});

describe('letGoOfButton', () => {
  const page = () => {
    document.body.innerHTML = '<button id="undo">Undo</button><main><iframe></iframe></main>';
    const undo = document.getElementById('undo') as HTMLButtonElement;
    undo.focus();
    return { undo, main: document.querySelector('main') as HTMLElement, iframe: document.querySelector('iframe') };
  };

  it('takes the focus from the last button clicked when the press is elsewhere', () => {
    const p = page();
    letGoOfButton(p.main, document.activeElement);
    expect(document.activeElement).not.toBe(p.undo);
  });

  it('leaves it on a press on the button itself', () => {
    const p = page();
    letGoOfButton(p.undo, document.activeElement);
    expect(document.activeElement).toBe(p.undo);
  });

  it('lets go on a press in a screen too', () => {
    const p = page();
    letGoOfFieldOnScreenPress(p.iframe, document.activeElement);
    expect(document.activeElement).not.toBe(p.undo);
  });
});

describe('a panel resting with the focus (panelFocus.ts)', () => {
  const rest = () => {
    document.body.innerHTML = '<aside tabindex="-1" data-resting><p>Edits</p></aside><main></main>';
    const aside = document.querySelector('aside') as HTMLElement;
    aside.focus();
    return aside;
  };

  it('lets go on a press outside it, and not on one inside', () => {
    const aside = rest();
    letGoOfButton(document.querySelector('p'), document.activeElement);
    expect(document.activeElement).toBe(aside);
    letGoOfButton(document.querySelector('main'), document.activeElement);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('what lets go in a panel’s list (PanelViews.tsx)', () => {
  it('is blurred by a press outside the list’s wrapper, and not by one inside it', () => {
    document.body.innerHTML = '<div data-let-go><p>Head</p><ul tabindex="0"></ul></div><main></main>';
    const list = document.querySelector('ul') as HTMLElement;
    list.focus();
    letGoOfButton(document.querySelector('p'), document.activeElement);
    expect(document.activeElement).toBe(list);
    letGoOfButton(document.querySelector('main'), document.activeElement);
    expect(document.activeElement).toBe(document.body);
  });
});
