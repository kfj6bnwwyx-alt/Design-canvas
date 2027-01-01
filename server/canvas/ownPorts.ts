/** The ports the canvas itself listens on: its own page and API, the app shown through it, and the drafts. */
export type ClosedPorts = readonly number[];

/** Read as they are when asked, since they're known for certain only once the canvas is listening. */
export const ownPorts =
  (shellPort: () => number, config: { appPort: number; draftPort: number }) => (): ClosedPorts => [
    shellPort(),
    config.appPort,
    config.draftPort,
  ];
