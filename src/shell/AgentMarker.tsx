import type { Marker, Placing } from './agent.ts';

/** One mark of Claude's, where it was placed; nothing when its page isn't on the board. */
export function AgentMarker({ marker, placed, beside }: { marker: Marker; placed: Placing; beside: boolean }) {
  if ('error' in placed) throw placed.error;
  const { at } = placed;
  if (!at) return null;
  return (
    <div
      className={beside ? 'agent-marker is-beside' : 'agent-marker'}
      style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
      aria-hidden="true"
    >
      <span className="agent-avatar">{marker.label}</span>
    </div>
  );
}
