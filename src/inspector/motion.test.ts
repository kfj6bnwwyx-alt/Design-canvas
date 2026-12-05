import { describe, expect, it, vi } from 'vitest';
import { MotionHold, type Moving, type Playing } from './motion.ts';

const animation = (over: Partial<Moving> & { endTime?: number } = {}): Moving => ({
  playState: 'running',
  playbackRate: 1,
  effect: { getComputedTiming: () => ({ endTime: over.endTime ?? Number.POSITIVE_INFINITY }) },
  ...over,
});

function video(over: Partial<Playing> = {}): Playing {
  const v: Playing = {
    paused: false,
    muted: true,
    loop: true,
    isConnected: true,
    pause: vi.fn(() => {
      v.paused = true;
    }),
    play: vi.fn(async () => {
      v.paused = false;
    }),
    ...over,
  };
  return v;
}

const holding = (animations: Moving[], videos: Playing[] = []) =>
  new MotionHold(
    () => animations,
    () => videos,
  );

describe('MotionHold', () => {
  it('stops an endless animation and gives it its rate back', () => {
    const spin = animation({ playbackRate: 2 });
    const motion = holding([spin]);
    motion.hold();
    expect(spin.playbackRate).toBe(0);
    motion.release();
    expect(spin.playbackRate).toBe(2);
  });

  it('says whether it is holding anything', () => {
    const spin = animation();
    const motion = holding([spin]);
    expect(motion.holding).toBe(false);
    motion.hold();
    expect(motion.holding).toBe(true);
    motion.release();
    expect(motion.holding).toBe(false);
    const fadeIn = holding([animation({ endTime: 300 })]);
    fadeIn.hold();
    expect(fadeIn.holding).toBe(false);
  });

  it('leaves an animation that will finish by itself, so a page still animates in', () => {
    const fadeIn = animation({ endTime: 300 });
    holding([fadeIn]).hold();
    expect(fadeIn.playbackRate).toBe(1);
  });

  it('leaves what the app has paused or stopped itself', () => {
    const paused = animation({ playState: 'paused' });
    const still = animation({ playbackRate: 0 });
    const motion = holding([paused, still]);
    motion.hold();
    motion.release();
    expect(paused.playbackRate).toBe(1);
    expect(still.playbackRate).toBe(0);
  });

  it('holds motion that started after the first time', () => {
    const list = [animation()];
    const motion = holding(list);
    motion.hold();
    const later = animation();
    list.push(later);
    motion.hold();
    expect(later.playbackRate).toBe(0);
    motion.release();
    expect(list.map((a) => a.playbackRate)).toEqual([1, 1]);
  });

  it('keeps the rate from before when held twice', () => {
    const spin = animation({ playbackRate: 3 });
    const motion = holding([spin]);
    motion.hold();
    motion.hold();
    motion.release();
    expect(spin.playbackRate).toBe(3);
  });

  it('keeps a rate the app set while it was held', () => {
    const spin = animation();
    const motion = holding([spin]);
    motion.hold();
    spin.playbackRate = 0.5;
    motion.release();
    expect(spin.playbackRate).toBe(0.5);
  });

  it('forgets an animation the page removed', () => {
    const gone = animation();
    const list = [gone];
    const motion = holding(list);
    motion.hold();
    list.length = 0;
    motion.hold();
    motion.release();
    expect(gone.playbackRate).toBe(0);
  });

  it('pauses a silent looping video and plays it again', () => {
    const v = video();
    const motion = holding([], [v]);
    motion.hold();
    expect(v.paused).toBe(true);
    motion.release();
    expect(v.play).toHaveBeenCalledOnce();
  });

  it('leaves a video with sound, one that ends, and one already paused', () => {
    const videos = [video({ muted: false }), video({ loop: false }), video({ paused: true })];
    const motion = holding([], videos);
    motion.hold();
    motion.release();
    for (const v of videos) {
      expect(v.pause).not.toHaveBeenCalled();
      expect(v.play).not.toHaveBeenCalled();
    }
  });

  it("doesn't restart a video the app started again or took away", () => {
    const resumed = video();
    const removed = video();
    const motion = holding([], [resumed, removed]);
    motion.hold();
    resumed.paused = false;
    removed.isConnected = false;
    motion.release();
    expect(resumed.play).not.toHaveBeenCalled();
    expect(removed.play).not.toHaveBeenCalled();
  });

  it('lets everything go when the page’s play() returns nothing or throws', () => {
    const quiet = video({ play: vi.fn(() => undefined as unknown as Promise<void>) });
    const broken = video({
      play: vi.fn(() => {
        throw new Error('page bug');
      }),
    });
    const fine = video();
    const spin = animation({ playbackRate: 2 });
    const motion = holding([spin], [quiet, broken, fine]);
    motion.hold();
    expect(() => motion.release()).not.toThrow();
    expect(fine.play).toHaveBeenCalledOnce();
    expect(spin.playbackRate).toBe(2);
    expect(motion.holding).toBe(false);
  });

  it('holds what it can when the page’s pause() throws or a rate can’t be set', () => {
    const stuck = video({
      pause: vi.fn(() => {
        throw new Error('page bug');
      }),
    });
    const fine = video();
    const odd = animation();
    Object.defineProperty(odd, 'playbackRate', {
      get: () => 1,
      set: () => {
        throw new Error('page bug');
      },
    });
    const spin = animation();
    const motion = holding([odd, spin], [stuck, fine]);
    expect(() => motion.hold()).not.toThrow();
    expect(spin.playbackRate).toBe(0);
    expect(fine.paused).toBe(true);
    expect(() => motion.release()).not.toThrow();
    expect(spin.playbackRate).toBe(1);
    expect(fine.play).toHaveBeenCalledOnce();
    expect(motion.holding).toBe(false);
  });

  it('holds the videos even when the page’s animations can’t be listed', () => {
    const v = video();
    const motion = new MotionHold(
      () => {
        throw new Error('page bug');
      },
      () => [v],
    );
    expect(() => motion.hold()).not.toThrow();
    expect(v.paused).toBe(true);
  });
});
