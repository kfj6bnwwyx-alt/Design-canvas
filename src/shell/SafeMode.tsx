import './SafeMode.css';
import { type BlockedNotice, describeBlocked } from './blocked.ts';

interface Props {
  allow: string[];
  notices: BlockedNotice[];
  /** Reviewing a deployed site rather than a dev server. */
  review: boolean;
}

/** The safe-mode badge over the canvas, and a notice for each write it refused. */
export function SafeMode({ allow, notices, review }: Props) {
  const allowed = allow.length ? `\nAllowed: ${allow.join(', ')}` : '';
  return (
    <>
      <div
        className="safe-badge"
        title={
          review
            ? `Reviewing a deployed site, with its writes refused. Comments and edits collect in .canvas/; someone with the repo applies them, and they show here once it's deployed again.${allowed}`
            : `Safe mode: the app's writes (POST, PUT, PATCH, DELETE and its own websockets) are refused, so clicking around can't change your data.${allowed}`
        }
      >
        {review ? 'Review' : 'Safe mode'}
      </div>
      <div className="safe-notices" role="status" aria-live="polite">
        {notices.map((n) => (
          <div key={describeBlocked(n)} className="safe-notice">
            <span>Blocked a write</span>
            <code>{describeBlocked(n)}</code>
            {n.count > 1 && <span className="count">×{n.count}</span>}
          </div>
        ))}
      </div>
    </>
  );
}
