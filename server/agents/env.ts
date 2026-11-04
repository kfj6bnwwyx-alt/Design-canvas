import { withoutSecrets } from '../claude/command.ts';

/** The environment for an agent: nothing that looks like a secret, except what it may be signing in with itself. */
export function agentEnv(env: NodeJS.ProcessEnv, own: RegExp): NodeJS.ProcessEnv {
  const owned = Object.entries(env).filter(([name]) => own.test(name));
  return { ...withoutSecrets(env), ...Object.fromEntries(owned) };
}
