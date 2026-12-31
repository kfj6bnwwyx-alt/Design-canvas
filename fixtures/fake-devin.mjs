#!/usr/bin/env node
// A stand-in for `devin` in tests: the Agent Client Protocol as its schema has it, and no model. No real Devin has been
// through this. Asked to "run the tests" it asks first and says what it heard back; "move x to y" is a call that moves a
// file, made only once it's allowed.
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
if (args[0] === '--version' || args[0] === 'auth') process.exit(0);

const send = (v) => console.log(JSON.stringify(v));
const update = (sessionId, u) => send({ method: 'session/update', params: { sessionId, update: u } });
let seq = 1000;
const waiting = new Map();
const ask = (method, params) =>
  new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve);
    send({ id, method, params });
  });

const OPTIONS = [
  { optionId: 'always', name: 'Always', kind: 'allow_always' },
  { optionId: 'once', name: 'Yes', kind: 'allow_once' },
  { optionId: 'no', name: 'No', kind: 'reject_once' },
];

async function prompt(id, sessionId, text) {
  const say = (t) => update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } });
  const move = /\bmove (\S+) to (\S+)/.exec(text);
  if (move) {
    const files = move.slice(1).map((file) => path.resolve(file));
    const call = { toolCallId: 't2', title: 'Tidy up', kind: 'move', locations: [{ path: files[0] }] };
    update(sessionId, { sessionUpdate: 'tool_call', status: 'pending', ...call });
    const locations = files.map((file) => ({ path: file }));
    update(sessionId, { sessionUpdate: 'tool_call_update', toolCallId: 't2', locations });
    const toolCall = { toolCallId: 't2' };
    const { outcome } = await ask('session/request_permission', { sessionId, toolCall, options: OPTIONS });
    const yes = outcome.optionId === 'once';
    if (yes) fs.renameSync(...files);
    update(sessionId, { sessionUpdate: 'tool_call_update', toolCallId: 't2', status: yes ? 'completed' : 'failed' });
    say(`The move got ${outcome.optionId}.`);
  } else if (/\brun (the|them)\b/.test(text)) {
    const call = { toolCallId: 't1', title: 'npm test', kind: 'execute', rawInput: { command: 'npm test' } };
    update(sessionId, { sessionUpdate: 'tool_call', status: 'pending', ...call });
    const { outcome } = await ask('session/request_permission', { sessionId, toolCall: call, options: OPTIONS });
    const yes = outcome.optionId === 'once';
    update(sessionId, { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: yes ? 'completed' : 'failed' });
    say(`The command got ${outcome.optionId}.`);
  } else {
    say(
      `Heard on ${sessionId}: ${text.includes('running inside the canvas') ? 'told how to work. ' : ''}${text.slice(-20)}`,
    );
  }
  send({ id, result: { stopReason: 'end_turn' } });
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (!m.method) return waiting.get(m.id)?.(m.result);
  if (m.id === undefined) return;
  const { sessionId } = m.params;
  if (m.method === 'initialize') {
    send({
      id: m.id,
      result: { protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true } } },
    });
  } else if (m.method === 'session/new') {
    send({ id: m.id, result: { sessionId: 'session-1' } });
  } else if (m.method === 'session/load') {
    // Everything so far comes back first, which isn't news to anyone.
    update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'REPLAYED' } });
    send({ id: m.id, result: {} });
  } else if (m.method === 'session/prompt') {
    prompt(m.id, sessionId, m.params.prompt[0].text);
  }
});
