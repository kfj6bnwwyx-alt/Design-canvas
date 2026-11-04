/** The device sizes screens use. */
export interface Device {
  name: string;
  width: number;
  height: number;
  /** The viewport range this device stands for, for breakpoint-scoped edits. */
  media: string;
}

export const DEVICE_NAMES = ['Desktop', 'Laptop', 'Tablet', 'Mobile'] as const;

export const DEVICES: (Device & { name: (typeof DEVICE_NAMES)[number] })[] = [
  { name: 'Desktop', width: 1440, height: 900, media: '(min-width: 1440px)' },
  { name: 'Laptop', width: 1280, height: 800, media: '(min-width: 1280px) and (max-width: 1439.98px)' },
  { name: 'Tablet', width: 768, height: 1024, media: '(min-width: 768px) and (max-width: 1279.98px)' },
  { name: 'Mobile', width: 390, height: 844, media: '(max-width: 767.98px)' },
];

/** New screens start at this size. */
export const DEFAULT_DEVICE: Device = DEVICES[1];

/** A device by name; unknown names (e.g. from an older saved board) get the default. */
export function deviceByName(name: string | undefined): Device {
  return DEVICES.find((d) => d.name === name) ?? DEFAULT_DEVICE;
}
