import type { Action } from '../shared/input.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { type ActionContext, runCanvasAction } from './canvasActions.ts';
import { handleInspectorMessage, type MessageContext, snapshotBack } from './inspectorMessages.ts';
import { onPage } from './snapshotMessages.ts';

export interface ShellEvents {
  onMessage: (frameId: string, msg: InspectorMessage, from: string) => void;
  run: (action: Action) => void;
  /** The Back on a screen's name bar, after a link followed on its last-seen snapshot. */
  snapshotBack: (frameId: string) => void;
}

type MessageParts = Omit<MessageContext, 'run'>;

/** What only a test gives: the shell goes by the stores' own. */
type ForTests = 'gate' | 'focused' | 'menuGate' | 'pointer' | 'held';

/** All the shell gives a screen's message to work through: a field an area stops giving fails the typecheck, optional or not. */
export type ShellHears = Required<Omit<MessageParts, ForTests>>;

/** What a screen's message or a shortcut does, given the state of the current render. */
export function shellEvents(messages: MessageParts, actions: ActionContext): ShellEvents {
  const run = (action: Action) => {
    // A board key moves the board, so a right-click menu a screen opened (and nobody took up) mustn't stay over it.
    if (action !== 'context-menu') actions.closeMenu();
    runCanvasAction(action, actions);
  };
  const onMessage: ShellEvents['onMessage'] = (frameId, msg, from) => {
    // A snapshot's page is at an address of its own, so what it says of elements is put on the page the screen shows.
    const page = messages.boards.board?.frames.find((f) => f.id === frameId)?.path;
    handleInspectorMessage(frameId, page === undefined ? msg : onPage(msg, from, page), from, { ...messages, run });
  };
  return { run, onMessage, snapshotBack: (frameId) => snapshotBack(frameId, { ...messages, run }) };
}
