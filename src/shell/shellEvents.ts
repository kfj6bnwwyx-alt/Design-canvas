import type { Action } from '../shared/input.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { type ActionContext, runCanvasAction } from './canvasActions.ts';
import { handleInspectorMessage, type MessageContext } from './inspectorMessages.ts';

export interface ShellEvents {
  onMessage: (frameId: string, msg: InspectorMessage, from: string) => void;
  run: (action: Action) => void;
}

type MessageParts = Omit<MessageContext, 'run'>;

/** What a screen's message or a shortcut does, given the state of the current render. */
export function shellEvents(messages: MessageParts, actions: ActionContext): ShellEvents {
  const run = (action: Action) => runCanvasAction(action, actions);
  return { run, onMessage: (frameId, msg, from) => handleInspectorMessage(frameId, msg, from, { ...messages, run }) };
}
