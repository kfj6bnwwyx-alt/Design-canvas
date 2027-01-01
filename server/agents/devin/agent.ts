import { isObject } from '../../../src/shared/guards.ts';
import { servedToLook } from '../../claude/lookOnly.ts';
import { CANVAS_SYSTEM_PROMPT, LOOK_SYSTEM_PROMPT } from '../../claude/prompt.ts';
import { whyPassedOver } from '../../tools.ts';
import { CurrentRequests } from '../askCurrent.ts';
import { commandSucceeds } from '../commandSucceeds.ts';
import { agentEnv } from '../env.ts';
import type { JsonRpcPeer } from '../jsonRpc.ts';
import { startRpcRun } from '../rpcRun.ts';
import type { Agent, RunHears, RunSetup } from '../types.ts';
import { askedCall, canvasToolIn, chosenOption, devinTool, readDevinUpdate, updatedCall } from './events.ts';

type Json = Record<string, unknown>;

const OWN_VARS = /^(DEVIN_|WINDSURF_)|PROXY$/i;

const NOT_INSTALLED = "Devin isn't installed here. Install its CLI, then restart the canvas.";
const NOT_SIGNED_IN = "Devin isn't signed in. Run `devin auth login`, then choose it again.";

const CAVEAT =
  "Devin has less keeping it in here than Claude or Codex: the canvas can't give it a list of secret files or a sandbox, so it can read a file like .env without asking, and what's in the project's .devin folder applies. It still asks before commands and edits.";

const answer = (optionId: string | null) => ({
  outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' },
});

function requestHandler(
  { root, look }: Pick<RunSetup, 'root' | 'look'>,
  requests: CurrentRequests,
  seen: Map<string, Json>,
) {
  /** The call a request is about, as it is whenever that's asked. */
  const callOf = (params: Json): (() => Json) => {
    const asked = askedCall(params);
    const id = asked.toolCallId;
    if (typeof id !== 'string') return () => asked;
    seen.set(id, updatedCall(seen.get(id), asked));
    requests.changed();
    return () => seen.get(id) ?? asked;
  };
  return async (method: string, params: Json): Promise<unknown> => {
    if (method !== 'session/request_permission') throw new Error(`The canvas doesn't handle ${method}.`);
    const current = callOf(params);
    const allowed = await requests.ask(() => {
      const call = current();
      // The canvas's own tools don't ask: what they do is on the board for all to see. One a run that only looks isn't
      // served is refused as anything else is.
      const own = canvasToolIn(call);
      if (own && (!look || servedToLook(own))) return null;
      const { name, input } = devinTool(call, root);
      return { tool: name, input };
    });
    return answer(chosenOption(params.options, allowed));
  };
}

/** Carry on a conversation if it can, or else start one. Which it did says whether it knows how to behave here yet. */
async function openSession(peer: JsonRpcPeer, setup: RunSetup, canLoad: boolean, mcpServers: Json[]) {
  const where = { cwd: setup.root, mcpServers };
  if (setup.sessionId && canLoad) {
    await peer.call('session/load', { ...where, sessionId: setup.sessionId });
    return { sessionId: setup.sessionId, carriedOn: true };
  }
  const { sessionId } = await peer.call('session/new', where);
  if (typeof sessionId !== 'string') throw new Error('Devin started no conversation.');
  return { sessionId, carriedOn: false };
}

function capabilities(result: Json) {
  const of = isObject(result.agentCapabilities) ? result.agentCapabilities : {};
  const mcp = isObject(of.mcpCapabilities) ? of.mcpCapabilities : {};
  return { canLoad: of.loadSession === true, http: mcp.http === true };
}

const CAPABILITIES = { fs: { readTextFile: false, writeTextFile: false }, terminal: false };

function driveTurn(setup: RunSetup, hears: RunHears, doneReplaying: () => void) {
  return async (peer: JsonRpcPeer) => {
    const hello = await peer.call('initialize', {
      protocolVersion: 1,
      clientCapabilities: CAPABILITIES,
      clientInfo: { name: 'canvas', version: '1' },
    });
    const { canLoad, http } = capabilities(hello);
    if (!http) throw new Error("This Devin can't reach the canvas's tools, since it has no HTTP MCP. Try updating it.");
    const canvas = { type: 'http', name: 'canvas', url: setup.mcpUrl, headers: [] };
    const { sessionId, carriedOn } = await openSession(peer, setup, canLoad, [canvas]);
    hears.onEvent({ type: 'session', id: sessionId });
    doneReplaying();
    // ACP has no place for instructions, so they go at the start of the conversation they're for.
    const text = carriedOn
      ? setup.prompt
      : `${setup.look ? LOOK_SYSTEM_PROMPT : CANVAS_SYSTEM_PROMPT}\n\n${setup.prompt}`;
    await peer.call('session/prompt', { sessionId, prompt: [{ type: 'text', text }] });
  };
}

function start(bin: string, setup: RunSetup, hears: RunHears) {
  const seen = new Map<string, Json>();
  const requests = new CurrentRequests(setup.approvals);
  // Carrying on a conversation sends it all again, which the panel already has.
  let replaying = !!setup.sessionId;
  const onNotification = (method: string, params: Json) => {
    if (method !== 'session/update' || replaying || !isObject(params.update)) return;
    const { update } = params;
    const id = String(update.toolCallId);
    if (update.sessionUpdate === 'tool_call') seen.set(id, update);
    if (update.sessionUpdate === 'tool_call_update') seen.set(id, updatedCall(seen.get(id), update));
    requests.changed();
    for (const event of readDevinUpdate(update, seen.get(id))) hears.onEvent(event);
  };
  return startRpcRun(
    {
      bin,
      args: ['acp'],
      cwd: setup.root,
      env: { ...agentEnv(process.env, OWN_VARS), DEVIN_PERMISSION_MODE: 'normal' },
    },
    { onRequest: requestHandler(setup, requests, seen), onNotification },
    driveTurn(setup, hears, () => {
      replaying = false;
    }),
    hears.onEnd,
  );
}

/** Devin's CLI, through the Agent Client Protocol it offers editors: of its ways in, the one that can ask before it acts. */
export const devinAgent = (bin: string): Agent => ({
  id: 'devin',
  name: 'Devin',
  async whyUnavailable() {
    if (!(await commandSucceeds(bin, ['--version']))) return whyPassedOver('devin') ?? NOT_INSTALLED;
    return (await commandSucceeds(bin, ['auth', 'status'])) ? null : NOT_SIGNED_IN;
  },
  caveat: async () => CAVEAT,
  isSessionGone: ({ detail }) => /session.*not found|no such session/i.test(detail),
  start: (setup, hears) => start(bin, setup, hears),
});
