import os from 'node:os';
import path from 'node:path';
import { codexAgent } from './codex/agent.ts';
import { commandSucceeds } from './commandSucceeds.ts';
import { devinAgent } from './devin/agent.ts';
import type { Agent } from './types.ts';

/** Where each might be: what the person said, what's on the path, then where its desktop app or installer puts it. */
export const codexPlaces = (env: NodeJS.ProcessEnv, home: string): string[] => [
  ...(env.CANVAS_CODEX_BIN ? [env.CANVAS_CODEX_BIN] : []),
  'codex',
  '/Applications/Codex.app/Contents/Resources/codex',
  path.join(home, '.codex/plugins/.plugin-appserver/codex'),
];

export const devinPlaces = (env: NodeJS.ProcessEnv, home: string): string[] => [
  ...(env.CANVAS_DEVIN_BIN ? [env.CANVAS_DEVIN_BIN] : []),
  'devin',
  path.join(home, '.local/bin/devin'),
];

async function firstWorking(places: string[], args: string[], works = commandSucceeds): Promise<string | null> {
  for (const place of places) {
    if (await works(place, args)) return place;
  }
  return null;
}

/** The other agents on this machine, for the panel to offer. An older Codex without its app server doesn't count. */
export async function findOtherAgents(env = process.env, home = os.homedir()): Promise<Agent[]> {
  const [codex, devin] = await Promise.all([
    firstWorking(codexPlaces(env, home), ['app-server', '--help']),
    firstWorking(devinPlaces(env, home), ['--version']),
  ]);
  return [...(codex ? [codexAgent(codex)] : []), ...(devin ? [devinAgent(devin)] : [])];
}
