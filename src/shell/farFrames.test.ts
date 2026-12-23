import { describe, expect, it } from 'vitest';
import { type FarFrameFacts, HEAVY_ELEMENTS, HEAVY_SNAPSHOT, mayLeaveFrameOut } from './farFrames.ts';

const heavy: FarFrameFacts = { resting: true, followed: false, appUp: true, size: HEAVY_SNAPSHOT };

describe('mayLeaveFrameOut', () => {
  it('lets a resting screen with a heavy saved page go without a frame', () => {
    expect(mayLeaveFrameOut(heavy)).toBe(true);
    expect(mayLeaveFrameOut({ ...heavy, appUp: null })).toBe(true);
  });

  it('keeps the frame of a light page, and of one whose size is not said', () => {
    expect(mayLeaveFrameOut({ ...heavy, size: HEAVY_SNAPSHOT - 1 })).toBe(false);
    expect(mayLeaveFrameOut({ ...heavy, size: undefined })).toBe(false);
  });

  it('counts a page of many elements as heavy though it saves small', () => {
    const many = { ...heavy, size: 30_000, elements: HEAVY_ELEMENTS };
    expect(mayLeaveFrameOut(many)).toBe(true);
    expect(mayLeaveFrameOut({ ...many, elements: HEAVY_ELEMENTS - 1 })).toBe(false);
    expect(mayLeaveFrameOut({ ...many, followed: true })).toBe(false);
  });

  it('keeps it while the screen is live, followed, or the app is down', () => {
    expect(mayLeaveFrameOut({ ...heavy, resting: false })).toBe(false);
    expect(mayLeaveFrameOut({ ...heavy, followed: true })).toBe(false);
    expect(mayLeaveFrameOut({ ...heavy, appUp: false })).toBe(false);
  });
});
