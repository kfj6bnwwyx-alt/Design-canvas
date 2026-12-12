// How a document's image of the project's own (`![shot](docs/shot.png)`) gets its address. The canvas serves the
// project's images and says so by providing this; the published viewer has none to serve, so provides nothing and a
// document shows such an image's alt text.

import { createContext } from 'react';

/** The address to draw an image of the project's from, given its path; none where there's no such file to serve. */
export const ProjectImages = createContext<((path: string) => string) | null>(null);
