import type { ProjectInfo } from '../shared/project.ts';
import { bootstrapScale } from './scaleBootstrap.ts';
import { type CssScale, rawCss } from './scaleCore.ts';
import { tailwindScale } from './scaleTailwind.ts';

/** The scale for a detected project. */
export function scaleFor(project: ProjectInfo): CssScale {
  if (project.css === 'tailwind') return tailwindScale(project.tailwind ?? { version: 4 });
  if (project.css === 'bootstrap') return bootstrapScale;
  return rawCss;
}
