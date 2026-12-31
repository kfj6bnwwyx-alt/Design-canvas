import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Board } from '../model/board.ts';
import type { Size } from '../model/viewport.ts';
import { type AgentSaying, type AgentStatus, parseAgentSayings, parseAgentStatus } from '../shared/agentStatus.ts';
import type { Turn } from '../shared/claude.ts';
import { clip } from '../shared/text.ts';
import { besideAnother, markerAt, markersOf } from './agent.ts';
import { useAgentName } from './agentName.ts';
import type { PinRectStore } from './pins.ts';
import type { RunRow } from './runsView.ts';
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

/** What each run and session says it's doing, which only tells more than the latest while several runs go. */
export function useAgentSayings(): AgentSaying[] {
  const [sayings, setSayings] = useState<AgentSaying[]>([]);
  useServerEvent('agents', (data) => setSayings(parseAgentSayings(data)));
  return sayings;
}

/** More than this of a request leaves its row no room for what's being done. */
const ABOUT = 40;

function StatusRow({ label, text }: { label: string; text: string }) {
  return (
    <>
      <span className="agent-avatar" aria-hidden="true">
        {label}
      </span>
      <span className="agent-line-text">{text}</span>
    </>
  );
}

/** A line over the canvas, seen wherever the camera is; with several runs going, one for each. */
export function AgentStatusLine({ status, runs }: { status: AgentStatus | null; runs: RunRow[] }) {
  const agent = useAgentName();
  if (runs.length)
    return (
      <div className="agent-line is-several" role="status">
        {runs.map(({ id, number, about, status: its }) => (
          <div key={id} className="agent-line-row">
            <StatusRow
              label={String(number)}
              text={[agent, clip(about, ABOUT), ...(its ? [its.text] : [])].join(' · ')}
            />
          </div>
        ))}
      </div>
    );
  return (
    <div className="agent-line" role="status">
      {status && <StatusRow label="C" text={`${agent} · ${status.text}`} />}
    </div>
  );
}

/**
 * Claude on the board, at the corner of the element it's working on, or of the screen when that isn't found. It moves
 * between tool calls rather than following a real pointer, gliding from one place to the next. With several runs going
 * there's one for each, with its number.
 */
export function AgentMarkers({
  status,
  sayings,
  turns,
  board,
  sizes,
  rects,
}: {
  status: AgentStatus | null;
  sayings: AgentSaying[];
  turns: Turn[];
  board: Board | null;
  sizes: Record<string, Size>;
  /** Where each screen sees the elements it follows, the one Claude is working on among them. */
  rects: PinRectStore;
}) {
  // It stays on its screen while the screen is dragged.
  const shown = useShownBoard(board);
  const shownSizes = useShownSizes(sizes);
  const found = useSyncExternalStore(rects.subscribe, rects.get);
  if (!shown) return null;
  const markers = markersOf(turns, status, sayings);
  const spots = markers.map((m) => markerAt(m.status, shown.frames, shownSizes, found));
  const beside = besideAnother(spots);
  return markers.map(({ key, label }, i) => {
    const at = spots[i];
    if (!at) return null;
    return (
      <div
        key={key}
        className={beside[i] ? 'agent-marker is-beside' : 'agent-marker'}
        style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
        aria-hidden="true"
      >
        <span className="agent-avatar">{label}</span>
      </div>
    );
  });
}
