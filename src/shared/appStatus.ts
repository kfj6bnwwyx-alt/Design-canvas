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
}
