// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { letGoOfField } from './fieldFocus.ts';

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
});
