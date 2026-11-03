import { useEffect, useState } from 'react';
import type { ProjectContext } from '../shared/context.ts';
import { type ProjectInfo, UNKNOWN_PROJECT } from '../shared/project.ts';

/** `/__canvas/api/config`, as served by server/canvas.ts. */
interface CanvasConfig {
  target: string;
  /** The proxied app's port: its own origin, on the shell's host. */
  appPort: number;
  safe?: boolean;
  allow?: string[];
  review?: boolean;
  /** Your name in comments (the project's git user name). */
  person?: string;
}

/** What the server says about this canvas and the project behind it, read once on load. */
export function useCanvasConfig() {
  const [target, setTarget] = useState<string | null>(null);
  // Where screens load the app from: the shell's host, the app's own port (a separate origin).
  const [appOrigin, setAppOrigin] = useState<string | null>(null);
  const [safe, setSafe] = useState<{ allow: string[] } | null>(null);
  const [review, setReview] = useState(false);
  // Your name, for @mentions.
  const [me, setMe] = useState('');
  const [project, setProject] = useState<ProjectInfo>(UNKNOWN_PROJECT);
  const [context, setContext] = useState<ProjectContext | null>(null);

  useEffect(() => {
    fetch('/__canvas/api/config')
      .then((r) => r.json())
      .then((c: CanvasConfig) => {
        setTarget(c.target);
        setAppOrigin(`${location.protocol}//${location.hostname}:${c.appPort}`);
        setSafe(c.safe ? { allow: c.allow ?? [] } : null);
        setReview(!!c.review);
        setMe(c.person ?? '');
      })
      .catch(() => setTarget('unknown'));
    fetch('/__canvas/api/project')
      .then((r) => r.json())
      .then((p: ProjectInfo) => setProject(p))
      .catch(() => setProject(UNKNOWN_PROJECT));
    fetch('/__canvas/api/context')
      .then((r) => r.json())
      .then((c: ProjectContext) => setContext(c))
      .catch(() => {});
  }, []);

  return { target, appOrigin, safe, review, me, project, context };
}
