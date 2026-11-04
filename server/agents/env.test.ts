import { describe, expect, it } from 'vitest';
import { agentEnv } from './env.ts';

describe('agentEnv', () => {
  it('keeps its own sign-in and nobody else’s', () => {
    const env = agentEnv({ OPENAI_API_KEY: 'a', ANTHROPIC_API_KEY: 'b', GITHUB_TOKEN: 'c', PATH: '/bin' }, /^OPENAI_/);
    expect(env).toEqual({ OPENAI_API_KEY: 'a', PATH: '/bin' });
  });
});
