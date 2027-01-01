import type { NotFollowed } from '../src/shared/appStatus.ts';
import type { AppAddress } from './appAddress.ts';
import type { Announced } from './devAddress.ts';
import { sortOut } from './devFollow.ts';

export interface Probes {
  /** Whether anything accepts a connection on the address's port. */
  answers(url: URL): Promise<boolean>;
  /** Whether it answers this page with HTML (or sends it on), as an app would and an API wouldn't, within `timeout`. */
  servesPage(url: URL, timeout?: number): Promise<boolean>;
}

interface FollowerOptions {
  /** How long the target's port may stay empty after the script first says where it is, or after going back to it. */
  grace: number;
  /** The canvas's own ports, which the app is never followed to. */
  ownPorts?: () => readonly number[];
  now?: () => number;
}

/**
 * How long a server that took the request for a page may hold it before the canvas settles for one that answers but
 * isn't a page server. A first compile holds the request open for this long and more; an API answers at once.
 */
export const PATIENCE = 20_000;
/** Checks in a row the target's own port must serve the page on before the app is shown from there again. */
const HOME_AGAIN = 2;

interface Look {
  /** What the last finished check found. */
  html: boolean | null;
  /** When the check under way began, if one is. */
  since: number | null;
  /** That check finishing. */
  done?: Promise<void>;
}

/** How long a status waits for a page check to finish: an API, or a warm page, answers well within it. */
const QUICK = 500;

/** The page checks under way and done, one at a time per address, so a held request isn't asked again. */
class PageWatch {
  private looks = new Map<string, Look>();

  constructor(
    private readonly probes: Probes,
    private readonly now: () => number,
  ) {}

  /**
   * What's known of `url`, starting a check unless one is under way or it has served a page, and waiting a moment for
   * the check to finish. One that takes longer goes on: the next look finds what it found.
   */
  async look(url: URL): Promise<Look> {
    const look = this.looks.get(url.href) ?? { html: null, since: null };
    this.looks.set(url.href, look);
    if (look.since === null && look.html !== true) {
      look.since = this.now();
      look.done = this.probes.servesPage(url, PATIENCE).then(
        (html) => this.done(url, look, html),
        () => this.done(url, look, false),
      );
    }
    if (look.since !== null) await Promise.race([look.done, new Promise((r) => setTimeout(r, QUICK))]);
    return look;
  }

  private done(url: URL, look: Look, html: boolean): void {
    if (this.looks.get(url.href) !== look) return;
    look.html = html;
    look.since = null;
  }

  clear(): void {
    this.looks.clear();
  }
}

/**
 * Which of the servers a dev script announced shows the app, while the target's own port doesn't. A page server wins,
 * and once one is chosen it stays. Without one, a server still working on its first page is waited for, up to
 * `PATIENCE`, and then the first that answers is shown for now, and the others keep being asked. The target's port
 * takes over again only once it serves the page, twice running, and then the grace starts over.
 */
export class Follower {
  private heardAt: number | null = null;
  private returnedAt = 0;
  /** The address shown was chosen for serving a page, so it stays. */
  private settled = false;
  private homeStreak = 0;
  private readonly watch: PageWatch;
  private readonly now: () => number;
  notFollowed: NotFollowed | null = null;

  constructor(
    private readonly address: AppAddress,
    private readonly probes: Probes,
    private readonly options: FollowerOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.watch = new PageWatch(probes, this.now);
  }

  /** The script has said where it is, for the first time this run. */
  heard(): void {
    this.heardAt ??= this.now();
  }

  /** A new run, or none: look where the target says. */
  reset(): void {
    this.address.reset();
    this.heardAt = null;
    this.returnedAt = 0;
    this.settled = false;
    this.homeStreak = 0;
    this.notFollowed = null;
    this.watch.clear();
  }

  private page(origin: URL): URL {
    const { pathname, search } = this.address.named;
    return new URL(pathname + search, origin);
  }

  /** Whether the app answers, following it where `found` says when the target's port doesn't. */
  async reach(found: Announced[] | null): Promise<boolean> {
    if (this.address.movedTo && (await this.backHome())) return true;
    if (found && this.address.movedTo && !this.settled) await this.choose(found, true);
    if (await this.probes.answers(this.address.live)) return true;
    return !!found && this.graceOver() && this.choose(found, false);
  }

  private graceOver(): boolean {
    if (this.heardAt === null) return false;
    return this.now() - Math.max(this.heardAt, this.returnedAt) >= this.options.grace;
  }

  /** Back to the target's own port, once it has served the page there on enough checks in a row. */
  private async backHome(): Promise<boolean> {
    const named = this.address.named;
    const home = (await this.probes.answers(named)) && (await this.probes.servesPage(this.page(named)));
    this.homeStreak = home ? this.homeStreak + 1 : 0;
    if (this.homeStreak < HOME_AGAIN) return false;
    this.address.reset();
    this.returnedAt = this.now();
    this.homeStreak = 0;
    this.settled = false;
    this.watch.clear();
    return true;
  }

  /** Move to the best of what's announced; with `pagesOnly`, only to a page server. Whether it moved. */
  private async choose(found: Announced[], pagesOnly: boolean): Promise<boolean> {
    const { urls, notFollowed } = sortOut(found, this.address.named, this.options.ownPorts?.() ?? []);
    const up = await Promise.all(urls.map((url) => this.probes.answers(url)));
    const answering = urls.filter((_, i) => up[i]);
    const looks = await Promise.all(answering.map((url) => this.watch.look(this.page(url))));
    const page = answering[looks.findIndex((look) => look.html === true)];
    if (page) return this.moveTo(page, true);
    this.notFollowed = answering.length ? null : notFollowed;
    if (pagesOnly || !answering.length) return false;
    const now = this.now();
    const compiling = looks.some((look) => look.html === null && look.since !== null && now - look.since < PATIENCE);
    return !compiling && this.moveTo(answering[0], false);
  }

  private moveTo(to: URL, page: boolean): boolean {
    this.address.moveTo(to);
    this.settled = page;
    this.notFollowed = null;
    return true;
  }
}
