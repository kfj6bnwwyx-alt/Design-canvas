// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { asScript, ownScript } from './ownScript.ts';

describe('asScript', () => {
  it('takes a script tag and nothing else', () => {
    const script = document.createElement('script');
    const image = document.createElement('img');
    image.setAttribute('name', 'currentScript');
    expect(asScript(script)).toBe(script);
    expect(asScript(image)).toBeNull();
    expect(asScript(null)).toBeNull();
  });
});

describe('ownScript', () => {
  it('is not an element the page named currentScript', () => {
    const image = document.createElement('img');
    image.setAttribute('name', 'currentScript');
    document.body.append(image);
    Object.defineProperty(document, 'currentScript', { configurable: true, value: image });
    expect(ownScript(document)).toBeNull();
    Reflect.deleteProperty(document, 'currentScript');
    image.remove();
  });
});
