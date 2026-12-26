/** An address a dev script announced that the canvas doesn't follow, and why. */
export interface NotFollowed {
  address: string;
  /** `protocol`: not the target's. `canvas`: one of the canvas's own ports. */
  why: 'protocol' | 'canvas';
}

/** A script started beside the app's because the person asked for it (`--also`). */
export interface AlsoStatus {
  /** Its name in the project's package.json. */
  script: string;
  /** What the canvas runs, like `npm run api`. */
  command: string;
  /** What that runs, as package.json has it: the project's code, so people should see it. */
  runs: string | null;
  /** A file in the project that can change what really runs, whatever that says. */
  overriddenBy: string | null;
  /** `idle` not started, `running` going, `ended` stopped without an error, `failed` stopped with one. */
  state: 'idle' | 'running' | 'ended' | 'failed';
  /** The last line it printed. */
  output: string;
  /** The local port named for it (`--also api@4000`), which the app waits for. */
  port?: number;
  /** The path on that port that must answer (`--also api@4000/health`). */
  path?: string;
  /** The app was started without this having said where it is, or its port (or path) having answered, after waiting. */
  unheard?: boolean;
}

/** Whether the app the canvas shows is running, and whether the canvas can start it. */
export interface AppStatus {
  up: boolean;
  /** The project's dev command, when the canvas can run it for a target on this machine. */
  command: string | null;
  /** What that command runs, as the project's package.json has it: it's the project's code, so people should see it. */
  runs: string | null;
  /** A file in the project that can change what really runs, whatever that says. */
  overriddenBy: string | null;
  /** The folder it runs in: without --project that's wherever the canvas was started, so people need to see it. */
  folder: string;
  /** The canvas started the command, and it's still going. */
  starting: boolean;
  /** The last line it printed, to explain a wait or a failure. */
  output: string;
  /** It stopped before the app came up. */
  failed: boolean;
  /**
   * The origin the app is shown from, when the dev script the canvas started came up on another port than the target's
   * (Vite takes 5174 when 5173 is busy). The target keeps its name everywhere else; only connections go there.
   */
  shownFrom: string | null;
  /** Which move that is, so a notice someone closed stays closed for it, and the next one still shows. */
  moveId: string | null;
  /** Where the dev script says the app is, while it's down, when the canvas doesn't follow it there. */
  notFollowed: NotFollowed | null;
  /** The scripts started with it, in the order they start. Empty unless the person asked for some. */
  also: AlsoStatus[];
}
