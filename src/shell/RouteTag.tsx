import './RouteTag.css';

export interface RouteTagProps {
  /** What the panel says of the page's param route (routeSay.ts); null when it's on none. */
  said: string | null;
  /** The route, and whether its pages share their edits; null where there's nothing to choose. */
  choice: { route: string; shared: boolean } | null;
  onShare: (route: string, shared: boolean) => void;
}

/** A screen's param route, under its page: whether an edit here shows on every page of it. */
export function RouteTag({ said, choice, onShare }: RouteTagProps) {
  return (
    <>
      {said && <p className="hint route-said">{said}</p>}
      {choice && (
        <label className="check-row route-switch" title="Kept in .canvas/routes.json, for everyone on the project">
          <input
            type="checkbox"
            role="switch"
            aria-checked={choice.shared}
            checked={choice.shared}
            onChange={(e) => onShare(choice.route, e.target.checked)}
          />
          <span>
            Edits apply to every <code>{choice.route}</code> page
          </span>
        </label>
      )}
    </>
  );
}
