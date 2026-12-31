import { isObject } from '../../../src/shared/guards.ts';
import { plural } from '../../../src/shared/text.ts';
import type { RunApprovals } from '../../claude/approvals.ts';
import { lookAhead } from '../../claude/keptPaths.ts';
import { CANT_INSTALL, CANVAS_SYSTEM_PROMPT, LOOK_SYSTEM_PROMPT } from '../../claude/prompt.ts';
import { whyPassedOver } from '../../tools.ts';
import { CurrentRequests } from '../askCurrent.ts';
import { commandSucceeds } from '../commandSucceeds.ts';
import { agentEnv } from '../env.ts';
import type { JsonRpcPeer } from '../jsonRpc.ts';
import { startRpcRun } from '../rpcRun.ts';
import type { Agent, RunHears, RunSetup } from '../types.ts';
import { commandInput, fileChangeInput, noteItem, readCodexNotification, turnFailure } from './events.ts';
import { codexFlags, keptForCodex, threadServers } from './flags.ts';

type Json = Record<string, unknown>;

const OWN_VARS = /^(OPENAI_|CODEX_)|PROXY$/i;

const NOT_INSTALLED = "Codex isn't installed here. Install it, then restart the canvas.";
const NOT_SIGNED_IN = "Codex isn't signed in. Run `codex login`, then choose it again.";

/** Everything that isn't known safe asks first, and what's approved still runs in the sandbox. */
const APPROVAL_POLICY = 'untrusted';

const decision = (allowed: boolean) => ({ decision: allowed ? 'accept' : 'decline' });

const NO_NETWORK =
  "Codex's commands run in its own sandbox, with no network. A command that needs the network won't work from here.";

/** Said where a project has more than the sandbox can close (keptPaths.ts). */
const leftOpen = (open: number) =>
  open > 0
    ? `This project has more config files and scripts than that sandbox can close: ${plural(open, 'is', 'are')} open to its commands.`
    : '';

const NO_THREAD = /no (?:thread|rollout)|not found/i;

/** Answers what Codex asks during a run. */
function requestHandler(approvals: RunApprovals, requests: CurrentRequests, items: Map<string, Json>) {
  const ask = async (tool: string, input: Json) => (await approvals.request(tool, input)).behavior === 'allow';
  return async (method: string, params: Json): Promise<unknown> => {
    if (method === 'item/commandExecution/requestApproval') {
      const input = commandInput(params);
      return decision(!!input && (await ask('Bash', input)));
    }
    if (method === 'item/fileChange/requestApproval') {
      return decision(await requests.ask(() => fileChangeInput(items.get(String(params.itemId)), params)));
    }
    // More access than the sandbox gives isn't something to grant from a panel.
    if (method === 'item/permissions/requestApproval') return { permissions: {} };
    if (method === 'mcpServer/elicitation/request') return { action: 'decline' };
    // Nobody can answer during a run; the prompt says so too.
    if (method === 'item/tool/requestUserInput') return { answers: {} };
    throw new Error(`The canvas doesn't handle ${method}.`);
  };
}

async function startThread(peer: JsonRpcPeer, { root, sessionId, mcpUrl, look }: RunSetup): Promise<string> {
  const { config } = await peer.call('config/read', { cwd: root });
  const settings = {
    cwd: root,
    approvalPolicy: APPROVAL_POLICY,
    developerInstructions: look ? LOOK_SYSTEM_PROMPT : `${CANVAS_SYSTEM_PROMPT}\n${CANT_INSTALL}`,
    config: { mcp_servers: threadServers(config, mcpUrl) },
  };
  const started = sessionId
    ? await peer.call('thread/resume', { ...settings, threadId: sessionId })
    : await peer.call('thread/start', settings);
  const id = isObject(started.thread) ? started.thread.id : null;
  if (typeof id !== 'string') throw new Error('Codex started no conversation.');
  return id;
}

/** One request: start up, start or carry on the conversation, and wait for the turn to finish. */
function driveTurn(setup: RunSetup, hears: RunHears, turnOver: Promise<void>) {
  return async (peer: JsonRpcPeer) => {
    await peer.call('initialize', { clientInfo: { name: 'canvas', title: 'Canvas', version: '1' } });
    peer.notify('initialized');
    const threadId = await startThread(peer, setup);
    hears.onEvent({ type: 'session', id: threadId });
    await peer.call('turn/start', { threadId, input: [{ type: 'text', text: setup.prompt }] });
    await turnOver;
  };
}

/** Text of two messages would run together with nothing between them: a break goes in ahead of the second one's text. */
function messageBreaks(onEvent: RunHears['onEvent']) {
  let afterMessage = false;
  return (method: string, params: Json) => {
    if (method === 'item/agentMessage/delta') {
      if (afterMessage) onEvent({ type: 'text', text: '\n\n' });
      afterMessage = false;
    }
    if (method === 'item/completed' && isObject(params.item) && params.item.type === 'agentMessage')
      afterMessage = true;
  };
}

function start(bin: string, setup: RunSetup, hears: RunHears) {
  const items = new Map<string, Json>();
  const requests = new CurrentRequests(setup.approvals);
  const separate = messageBreaks((event) => hears.onEvent(event));
  let finishTurn: (failure: string | null) => void = () => {};
  const turnOver = new Promise<void>((resolve, reject) => {
    finishTurn = (failure) => (failure ? reject(new Error(failure)) : resolve());
  });
  const onNotification = (method: string, params: Json) => {
    noteItem(items, method, params);
    requests.changed();
    separate(method, params);
    for (const event of readCodexNotification(method, params)) hears.onEvent(event);
    if (method === 'turn/completed') finishTurn(turnFailure(params));
  };
  return startRpcRun(
    {
      bin,
      args: ['app-server', ...codexFlags(setup.root, setup.look)],
      cwd: setup.root,
      env: agentEnv(process.env, OWN_VARS),
    },
    { onRequest: requestHandler(setup.approvals, requests, items), onNotification },
    driveTurn(setup, hears, turnOver),
    hears.onEnd,
  );
}

/** Codex, through the app server its desktop app uses: of its ways in, the one that can ask before it acts. */
export const codexAgent = (bin: string): Agent => ({
  id: 'codex',
  name: 'Codex',
  async whyUnavailable() {
    if (!(await commandSucceeds(bin, ['--version']))) return whyPassedOver('codex') ?? NOT_INSTALLED;
    return (await commandSucceeds(bin, ['login', 'status'])) ? null : NOT_SIGNED_IN;
  },
  async caveat(root) {
    await lookAhead(root);
    return [NO_NETWORK, leftOpen(keptForCodex(root).open)].filter(Boolean).join(' ');
  },
  isSessionGone: ({ detail }) => NO_THREAD.test(detail),
  start: (setup, hears) => start(bin, setup, hears),
});
