import { useEffect, useState } from 'react';
import type { ProjectContext } from '../shared/context.ts';
import { type ProjectInfo, UNKNOWN_PROJECT } from '../shared/project.ts';
import type { FrameOrigins } from './frameOrigins.ts';

/** `/__canvas/api/config`, as served by server/canvas.ts. */
interface CanvasConfig {
  target: string;
  /** The proxied app's port: its own origin, on the shell's host. */
  appPort: number;
  /** Where drafts are served: a third origin, on the same host. */
  draftPort: number;
  safe?: boolean;
  allow?: string[];
  review?: boolean;
  /** Your name in comments (the project's git user name). */
  person?: string;
  notice?: string | null;
  /** Which project this is, for what's kept in browser storage, which every project on the same port shares. */
  project?: string;
}

export interface ShellConfig {
  target: string | null;
  /** Where screens load from. */
  origins: FrameOrigins | null;
  /** Safe mode, when it's on: what it lets through. */
  safe: { allow: string[] } | null;
  review: boolean;
  /** Your name, for @mentions. */
  me: string;
  project: ProjectInfo;
  context: ProjectContext | null;
  /** Something to tell the person on opening, such as a saved board that couldn't be read. */
  notice: string | null;
  /** The project's id from the server (`projectKey`), or null until it's known. */
  projectKey: string | null;
}

/** What the server says about this canvas and the project behind it, read once on load. */
export function useCanvasConfig(): ShellConfig {
  const [target, setTarget] = useState<string | null>(null);
  // Where screens load from: the shell's host, on ports of their own (separate origins).
  const [origins, setOrigins] = useState<FrameOrigins | null>(null);
  const [safe, setSafe] = useState<{ allow: string[] } | null>(null);
  const [review, setReview] = useState(false);
  // Your name, for @mentions.
  const [me, setMe] = useState('');
  const [project, setProject] = useState<ProjectInfo>(UNKNOWN_PROJECT);
  const [context, setContext] = useState<ProjectContext | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [projectKey, setProjectKey] = useState<string | null>(null);

  useEffect(() => {
    fetch('/__canvas/api/config')
      .then((r) => r.json())
      .then((c: CanvasConfig) => {
        setTarget(c.target);
        const on = (port: number) => `${location.protocol}//${location.hostname}:${port}`;
        setOrigins({ app: on(c.appPort), draft: on(c.draftPort) });
        setSafe(c.safe ? { allow: c.allow ?? [] } : null);
        setReview(!!c.review);
        setMe(c.person ?? '');
        setNotice(c.notice ?? null);
        setProjectKey(typeof c.project === 'string' && c.project ? c.project : null);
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

  return { target, origins, safe, review, me, project, context, notice, projectKey };
}
