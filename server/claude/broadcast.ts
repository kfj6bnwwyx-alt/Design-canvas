/** Text arrives in small pieces; the shell hears about them at most this often. */
const BROADCAST_EVERY = 80;

/** Telling the shell, straight away or a moment from now, with one telling covering whatever's waited. */
export class Broadcast {
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly send: () => void) {}

  now() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.send();
  }

  soon() {
    this.timer ??= setTimeout(() => this.now(), BROADCAST_EVERY).unref();
  }

  /** Drop whatever's waiting: the canvas is closing. */
  cancel() {
    clearTimeout(this.timer);
  }
}
