import { describe, expect, it } from 'vitest';
import { DEFAULT_DEVICE, DEVICE_NAMES, DEVICES, deviceByName } from './devices.ts';

describe('devices', () => {
  it('lists one device for each name, widest first', () => {
    expect(DEVICES.map((d) => d.name)).toEqual([...DEVICE_NAMES]);
    const widths = DEVICES.map((d) => d.width);
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
  });

  it('finds a device by name', () => {
    expect(deviceByName('Tablet')).toMatchObject({ name: 'Tablet', width: 768 });
  });

  it('gives the default for an unknown or missing name, as an older saved board may hold', () => {
    expect(deviceByName('Watch')).toBe(DEFAULT_DEVICE);
    expect(deviceByName(undefined)).toBe(DEFAULT_DEVICE);
    expect(DEFAULT_DEVICE.name).toBe('Laptop');
  });

  it('ends each range just under the width of the device before it, so a width is in one range', () => {
    expect(DEVICES[0].media).toBe('(min-width: 1440px)');
    for (let i = 1; i < DEVICES.length; i++) {
      expect(DEVICES[i].media).toContain(`(max-width: ${DEVICES[i - 1].width - 0.02}px)`);
    }
  });
});
