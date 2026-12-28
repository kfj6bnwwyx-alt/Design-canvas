// @vitest-environment happy-dom
// A form's field named `children` or `id` is what `form.children` and `form.id` then give. What picking such a form's
// row reaches must still read the form. A browser does this by named getters; here they are put on the element.
import { afterEach, describe, expect, it } from 'vitest';
import { ElementRegistry } from './registry.ts';
import { describeLikeness, shapeOf } from './similarMarks.ts';
import { label } from './snapshot.ts';

const SHADOWED = ['children', 'id', 'localName', 'tagName', 'parentNode', 'isConnected'];

// happy-dom reads them itself as it takes the page down, which a browser doesn't.
afterEach(() => {
  const form = document.querySelector('form') as unknown as Record<string, unknown>;
  for (const name of SHADOWED) delete form[name];
  document.body.innerHTML = '';
});

function shadowedForm(): HTMLFormElement {
  document.body.innerHTML = '<main><form class="card"><input name="children"><p>Hi</p></form></main>';
  const form = document.querySelector('form') as HTMLFormElement;
  const field = form.querySelector('input') as HTMLInputElement;
  for (const name of SHADOWED) Object.defineProperty(form, name, { configurable: true, value: field });
  return form;
}

describe('a form whose fields shadow its own properties', () => {
  it('is labelled by its own tag and classes', () => {
    expect(label(shadowedForm())).toBe('form.card');
  });

  it('has its shape and likeness read from its own children', () => {
    const form = shadowedForm();
    expect(shapeOf(form)).toBe('input,p');
    expect(describeLikeness(form)).toMatchObject({ tag: 'form' });
  });

  it('is found by its id in the registry', () => {
    const form = shadowedForm();
    const registry = new ElementRegistry();
    expect(registry.find(registry.idOf(form))).toBe(form);
  });
});
