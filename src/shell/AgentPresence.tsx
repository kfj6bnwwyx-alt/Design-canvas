import { useEffect, useState, useSyncExternalStore } from 'react';
import { type AgentStatus, parseAgentStatus } from '../shared/agentStatus.ts';
import { markerAt } from './agent.ts';
import { useAgentName } from './agentName.ts';
import type { Board } from './board.ts';
import type { Size } from './camera.ts';
import type { PinRectStore } from './pins.ts';
import { useServerEvent } from './serverEvents.ts';
import { useShownBoard, useShownSizes } from './useItemDragView.ts';

/** What Claude is doing, from the server: current when the canvas opens, then live. */
export function useAgentStatus(): AgentStatus | null {
  const [status, setStatus] = useState<AgentStatus | null>(null);
  useEffect(() => {
    fetch('/__canvas/api/agent')
      .then((res) => res.json())
      .then((data: unknown) => setStatus(parseAgentStatus(data)))
      .catch(() => {});
  }, []);
  useServerEvent('agent', (data) => setStatus(parseAgentStatus(data)));
  return status;
}

/** A line over the canvas, seen wherever the camera is. */
export function AgentStatusLine({ status }: { status: AgentStatus | null }) {
  const agent = useAgentName();
  return (
    <div className="agent-line" role="status">
      {status && (
        <>
          <span className="agent-avatar" aria-hidden="true">
            C
          </span>
          <span className="agent-line-text">
            {agent} · {status.text}
          </span>
        </>
      )}
    </div>
  );
}

/**
 * Claude on the board, at the corner of the element it's working on, or of the screen when that isn't found. It moves
 * between tool calls rather than following a real pointer, gliding from one place to the next.
 */
export function AgentMarker({
  status,
  board,
  sizes,
  rects,
}: {
  status: AgentStatus | null;
  board: Board | null;
  sizes: Record<string, Size>;
  /** Where each screen sees the elements it follows, the one Claude is working on among them. */
  rects: PinRectStore;
}) {
  // It stays on its screen while the screen is dragged.
  const shown = useShownBoard(board);
  const shownSizes = useShownSizes(sizes);
  const found = useSyncExternalStore(rects.subscribe, rects.get);
  const at = shown && markerAt(status, shown.frames, shownSizes, found);
  if (!at) return null;
  return (
    <div className="agent-marker" style={{ transform: `translate(${at.x}px, ${at.y}px)` }} aria-hidden="true">
      <span className="agent-avatar">C</span>
    </div>
  );
}
