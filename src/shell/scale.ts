import type { ProjectInfo } from '../shared/project.ts';
import type { ProbedBootstrap } from './classProbes.ts';
import { withProbed } from './classProbes.ts';
import { bootstrapScale, bootstrapScaleFor } from './scaleBootstrap.ts';
import { type CssScale, rawCss } from './scaleCore.ts';
import { tailwindScale } from './scaleTailwind.ts';

/** What the live page said of the project's classes, where its source couldn't be read (`useClassProbes.ts`). */
export interface Probed {
  bootstrap?: ProbedBootstrap;
  colors?: ReadonlyMap<string, boolean>;
}

/** The scale for a detected project. */
export function scaleFor(project: ProjectInfo, probed: Probed = {}): CssScale {
  if (project.css === 'tailwind') return tailwindScale(project.tailwind ?? { version: 4 }, probed.colors);
  if (project.css === 'bootstrap') {
    if (!project.bootstrap) return bootstrapScale;
    return bootstrapScaleFor(withProbed(project.bootstrap, probed.bootstrap ?? {}));
  }
  return rawCss;
}
