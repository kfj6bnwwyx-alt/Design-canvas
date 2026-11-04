import { expect, it } from 'vitest';
import { isSendKey } from './sendKey.ts';

const press = (key: string, shiftKey = false, isComposing = false) => ({ key, shiftKey, nativeEvent: { isComposing } });

it('sends on Enter, not on Shift+Enter, another key, or the Enter that ends an IME composition', () => {
  expect(isSendKey(press('Enter'))).toBe(true);
  expect(isSendKey(press('Enter', true))).toBe(false);
  expect(isSendKey(press('a'))).toBe(false);
  expect(isSendKey(press('Enter', false, true))).toBe(false);
});
