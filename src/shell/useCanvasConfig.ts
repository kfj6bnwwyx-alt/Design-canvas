import { useEffect, useState } from 'react';
import { type CodexNote, readCodexNote } from '../shared/codexNote.ts';
import type { ProjectContext } from '../shared/context.ts';
import { type ProjectInfo, UNKNOWN_PROJECT } from '../shared/project.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { leaveOutStore } from './leaveOutStore.ts';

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
  deployed?: boolean;
  noApp?: boolean;
  direct?: boolean;
  componentsOn?: boolean;
  codeHeard?: boolean;
  canMarkSource?: boolean;
  /** Your name in comments (the project's git user name). */
  person?: string;
  notice?: string | null;
  /** More lines to tell, each one to dismiss. */
  notices?: unknown;
  codexNote?: unknown;
  /** What the project leaves out of every copy of a page (leaveOutStore.ts). */
  leaveOut?: unknown;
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
  /** The screens show a site on another machine, reviewed or not: a change shows only once it's deployed. */
  deployed: boolean;
  /** The canvas has no app (`--no-app`): there are no pages, only drafts. */
  noApp: boolean;
  /** The canvas may write simple class swaps itself (not `--no-direct`, and the source is what the screens show). */
  direct: boolean;
  /** The canvas says which component an element is in (the screens show the project's own source). */
  componentsOn: boolean;
  /** Every change to the project's code is heard of (`code-changed`). */
  codeHeard: boolean;
  /** The project's dev build could mark its elements with where they are written, if it had the plugin. */
  canMarkSource: boolean;
  /** Your name, for @mentions. */
  me: string;
  project: ProjectInfo;
  context: ProjectContext | null;
  /** Something to tell the person on opening, such as a saved board that couldn't be read. */
  notice: string | null;
  /** More to tell on opening, each dismissible: another canvas on this project, a folder the system clears. */
  notices: string[];
  /** More for one of those to say while Codex is the agent. */
  codexNote: CodexNote | null;
  /** The project's id from the server (`projectKey`), or null until it's known. */
  projectKey: string | null;
}

/** The lines of text in a list from the server, and nothing else. */
export const textsOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string' && t.length > 0).slice(0, 10) : [];

/** What the server says about this canvas and the project behind it, read once on load. */
export function useCanvasConfig(): ShellConfig {
  const [target, setTarget] = useState<string | null>(null);
  // Where screens load from: the shell's host, on ports of their own (separate origins).
  const [origins, setOrigins] = useState<FrameOrigins | null>(null);
  const [safe, setSafe] = useState<{ allow: string[] } | null>(null);
  const [review, setReview] = useState(false);
  const [deployed, setDeployed] = useState(false);
  const [noApp, setNoApp] = useState(false);
  const [direct, setDirect] = useState(false);
  const [componentsOn, setComponentsOn] = useState(false);
  const [codeHeard, setCodeHeard] = useState(false);
  const [canMarkSource, setCanMarkSource] = useState(false);
  // Your name, for @mentions.
  const [me, setMe] = useState('');
  const [project, setProject] = useState<ProjectInfo>(UNKNOWN_PROJECT);
  const [context, setContext] = useState<ProjectContext | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [codexNote, setCodexNote] = useState<CodexNote | null>(null);
  const [projectKey, setProjectKey] = useState<string | null>(null);

  useEffect(() => {
    fetch('/__canvas/api/config')
      .then((r) => r.json())
      .then((c: CanvasConfig) => {
        // Before the origins, without which no page is answered.
        leaveOutStore.take(c.leaveOut);
        setTarget(c.target);
        const on = (port: number) => `${location.protocol}//${location.hostname}:${port}`;
        setOrigins({ app: on(c.appPort), draft: on(c.draftPort) });
        setSafe(c.safe ? { allow: c.allow ?? [] } : null);
        setReview(!!c.review);
        setDeployed(!!c.deployed);
        setNoApp(!!c.noApp);
        setDirect(c.direct === true);
        setComponentsOn(c.componentsOn === true);
        setCodeHeard(c.codeHeard === true);
        setCanMarkSource(c.canMarkSource === true);
        setMe(c.person ?? '');
        setNotice(c.notice ?? null);
        setNotices(textsOf(c.notices));
        setCodexNote(readCodexNote(c.codexNote));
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

  return {
    target,
    origins,
    safe,
    review,
    deployed,
    noApp,
    direct,
    componentsOn,
    codeHeard,
    canMarkSource,
    me,
    project,
    context,
    notice,
    notices,
    codexNote,
    projectKey,
  };
}
