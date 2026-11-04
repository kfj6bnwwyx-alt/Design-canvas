import { z } from 'zod';
import { isPath } from '../../src/shared/paths.ts';

/** A page on the app, as a tool's input. The server fetches these, so one that leaves the app must not get through. */
export const pagePath = () => z.string().min(1).refine(isPath, 'A path on the app, starting with a single /');
