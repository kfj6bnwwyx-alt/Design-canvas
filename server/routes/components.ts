import { type ElementAsked, isContents } from '../../src/shared/components.ts';
import { str } from '../../src/shared/guards.ts';
import { fromOwnPage, json } from '../http.ts';
import { usedInOwnFile } from '../ownMentions.ts';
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
 * Which component a selected element is in, the project's components, and what one is made of (SPEC.md "The component
 * label" and "The Components view"). For the canvas's own page only, since they answer with the names of the project's
 * files, and not there at all where the screens don't show the project's source. All are posts, so that a browser says
 * which page asks.
 */
export function componentRoutes({ components, root, sheets }: RouteOptions): Route[] {
  if (!components) return [];
  const answered = (name: string, read: (body: Record<string, unknown>) => Promise<unknown>): Route => {
    const handle = onBody((body, res) =>
      read(body).then(
        (found) => (found === null ? json(res, { error: 'not found' }, 404) : json(res, found)),
        // What went wrong may name a folder of the machine, which is nobody's to read here.
        () => json(res, { error: 'The project’s source couldn’t be read.' }, 500),
      ),
    );
    return at(
      api(name),
      (req, res) => (fromOwnPage(req) ? handle(req, res) : json(res, { error: 'forbidden' }, 403)),
      'POST',
    );
  };
  const one = async (id: string) => {
    const detail = await components.detail(id);
    return detail && { ...detail, usedInside: await usedInOwnFile(root, detail) };
  };
  return [
    answered('components/owner', (body) => components.owner(elementOf(body))),
    answered('components/list', () => components.list()),
    answered('components/names', () => components.names()),
    answered('components/made', (body) => components.madeBy(elementOf(body), textOf(body.around) || null)),
    answered('components/sheet-way', async () => sheets?.way() ?? null),
    // Null is a sheet of them all; anything else that isn't an id is no component's.
    answered('components/sheet', async ({ id }) => sheets?.plan(id === null || str(id) ? id : '') ?? null),
    // The id is looked up in the index, and never used as a path.
    answered('components/one', (body) => one(str(body.id) ? body.id : '')),
    answered('components/slots', (body) =>
      isContents(body.contents) ? components.slots(str(body.id) ? body.id : '', body.contents) : Promise.resolve(null),
    ),
  ];
}
