import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { chosenScreen, ScreenChoice } from './viewerFocus.ts';

const element = {} as ElementSnapshot;

describe('the screen the viewer has chosen', () => {
  it('is the open one, else the one an element was picked in, never a picture', () => {
    expect(chosenScreen('a', null)).toBe('a');
    expect(chosenScreen(null, { screen: 'b', element, from: 'inspector' })).toBe('b');
    expect(chosenScreen('a', { screen: 'b', element, from: 'inspector' })).toBe('a');
    expect(chosenScreen(null, { screen: 'c', element, from: 'picture' })).toBe(null);
    expect(chosenScreen(null, null)).toBe(null);
  });
});

describe('ScreenChoice', () => {
  it('tells the chosen screen, again when asked (its page may have reloaded), and lets go of the last', () => {
    const told: string[] = [];
    const tell = (screen: string, focused: boolean) => told.push(`${screen}:${focused}`);
    const choice = new ScreenChoice();
    choice.tell('a', tell);
    choice.tell('a', tell);
    choice.tell('b', tell);
    choice.tell(null, tell);
    expect(told).toEqual(['a:true', 'a:true', 'a:false', 'b:true', 'b:false']);
  });
});
