import { describe, expect, it } from 'vitest';
import { alsoRuns, alsoState } from './alsoText.ts';

describe('alsoState', () => {
  it('says what each state is, and the last line of a script that stopped with an error', () => {
    expect(alsoState({ state: 'idle', output: '' })).toBe('will start first');
    expect(alsoState({ state: 'running', output: 'Listening' })).toBe('running');
    expect(alsoState({ state: 'running', output: '', unheard: true })).toContain('had not said where it was');
    expect(alsoState({ state: 'ended', output: 'done' })).toBe('ended');
    expect(alsoState({ state: 'idle', output: '', port: 4000 })).toBe(
      'will start first, and the app waits for port 4000',
    );
    for (const state of ['running', 'ended'] as const)
      expect(alsoState({ state, output: '', port: 4000, unheard: true })).toContain(
        'nothing had answered on port 4000',
      );
    expect(alsoState({ state: 'idle', output: '', port: 4000, path: '/health' })).toBe(
      'will start first, and the app waits for port 4000 to answer /health',
    );
    expect(alsoState({ state: 'running', output: '', port: 4000, path: '/health', unheard: true })).toBe(
      'running, though /health on port 4000 had not answered when the app started',
    );
    expect(alsoState({ state: 'failed', output: 'no database' })).toBe('stopped with an error: no database');
    expect(alsoState({ state: 'failed', output: '' })).toBe('stopped with an error');
  });
});

describe('alsoRuns', () => {
  it('gives what the script runs, and warns of a file that can change it', () => {
    expect(alsoRuns({ runs: 'node api.js', overriddenBy: null })).toBe('node api.js');
    expect(alsoRuns({ runs: 'node api.js', overriddenBy: '.npmrc' })).toContain('.npmrc');
    expect(alsoRuns({ runs: null, overriddenBy: null })).toBeNull();
  });
});
