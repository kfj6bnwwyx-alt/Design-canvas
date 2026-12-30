import type { ElementAsked } from '../../src/shared/components.ts';
import { str } from '../../src/shared/guards.ts';
import { fromOwnPage, json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, onBody, type Route } from './route.ts';

/** The longest of an element's markup and text that is looked at. */
const MAX_TEXT = 8000;

const textOf = (v: unknown): string => (str(v) ? v.slice(0, MAX_TEXT) : '');

const elementOf = (body: Record<string, unknown>): ElementAsked => ({
  classes: textOf(body.classes),
  html: textOf(body.html),
  text: textOf(body.text),
  source: textOf(body.source) || null,
});

/**
 * Which component a selected element is in (SPEC.md "The component label"). For the canvas's own page only, since it
 * answers with the names of the project's files, and not there at all where the screens don't show the project's source.
 */
export function componentRoutes({ components }: RouteOptions): Route[] {
  if (!components) return [];
  const owner = onBody((body, res) =>
    components.owner(elementOf(body)).then(
      (found) => json(res, found),
      // What went wrong may name a folder of the machine, which is nobody's to read here.
      () => json(res, { error: 'The project’s source couldn’t be read.' }, 500),
    ),
  );
  return [
    at(
      api('components/owner'),
      (req, res) => (fromOwnPage(req) ? owner(req, res) : json(res, { error: 'forbidden' }, 403)),
      'POST',
    ),
  ];
}
