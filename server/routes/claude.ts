import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { type AskRequest, parseAskRequest, parsePrompt } from '../../src/shared/claude.ts';
import { optionsTitle } from '../../src/shared/componentOptions.ts';
import { ALL_PAGE, NEEDS_STORYBOOK, sheetAt } from '../../src/shared/componentSheet.ts';
import { isObject } from '../../src/shared/guards.ts';
import { nameTaken } from '../../src/shared/makeComponent.ts';
import { samePage } from '../../src/shared/paths.ts';
import { BAD_CHOICE, parseRunChoice } from '../../src/shared/runChoice.ts';
import type { Approvals } from '../claude/approvals.ts';
import type { ClaudeRuns } from '../claude/runs.ts';
import type { ComponentReader } from '../components/componentReader.ts';
import type { ComponentSheets } from '../components/sheets.ts';
import { json, readJson, refuse } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, fromBody, type Handler, onBody, type Route } from './route.ts';

/** Only a plain `true` is a yes, for something that runs on someone's machine. */
export function answerFrom(approvals: Pick<Approvals, 'answer'>, body: unknown): { answered: boolean } {
  const { id, allow, forRun } = (body ?? {}) as { id?: unknown; allow?: unknown; forRun?: unknown };
  return {
    answered: typeof id === 'string' && approvals.answer(id, allow === true, allow === true && forRun === true),
  };
}

/** "Don't allow", which needs no page's key (keyless.ts): it takes a request's name and nothing else, so it can't be a yes. */
export const refuseFrom = (approvals: Pick<Approvals, 'refuse'>, { id }: { id?: unknown }): { answered: boolean } => ({
  answered: typeof id === 'string' && approvals.refuse(id),
});

/** Stop the turn named, or everything when none is: one that's named badly stops nothing. */
export function stopFrom(runs: Pick<ClaudeRuns, 'stop'>, { id }: { id?: unknown }, res: ServerResponse) {
  if (id !== undefined && typeof id !== 'string') return json(res, { error: 'id must be a turn' }, 400);
  runs.stop(id);
  // It needs no page's key, so it answers nothing of the conversation (keyless.ts); the page hears that of an event.
  json(res, { ok: true });
}

/**
 * A request to make a component, or to use one, by its name, and with where the project keeps them, or why it can't be made: its name was free when it
 * was typed, and may not be by now. Any other request as it is.
 */
export async function toMake(
  request: AskRequest,
  components: Pick<ComponentReader, 'names'> | null,
): Promise<AskRequest | string> {
  const { make, using } = request;
  if (using) return { ...request, title: `Use ${using.name}` };
  if (!make) return request;
  const known = await components?.names().catch(() => null);
  const taken = nameTaken(make.name, known?.names ?? []);
  if (taken) return `The project already has ${taken}.`;
  const told = { ...(!known?.complete && { unsure: true as const }), ...(known?.folder && { folder: known.folder }) };
  return { ...request, title: `Make ${make.name}`, make: { ...make, ...told } };
}

/** A request to make a sheet, with what the project says it would have, or why it can't be made. Any other as it is. */
export async function toSheet(
  request: AskRequest,
  sheets: Pick<ComponentSheets, 'request'> | null,
): Promise<AskRequest | string> {
  if (!request.sheet) return request;
  if (!sheets) return NEEDS_STORYBOOK;
  const sheet = await sheets.request(request.sheet).catch(() => 'The project’s source couldn’t be read.');
  return typeof sheet === 'string' ? sheet : { ...request, title: `Make the ${sheet.title}`, sheet };
}

/**
 * A request about a component's options, with what the project says of the component: a tab names it by its id, so it
 * can name no other file. Why it can't be made, or any other request as it is.
 */
export async function toComponent(
  request: AskRequest,
  sheets: Pick<ComponentSheets, 'examples'> | null,
): Promise<AskRequest | string> {
  const { component, pick, target } = request;
  if (!component) return request;
  const found = await sheets?.examples(component.id).catch(() => 'The project’s source couldn’t be read.');
  if (typeof found === 'string') return found;
  if (!found) return 'That component isn’t in the project.';
  const { name, file, cells, path } = found;
  if (!pick && target && !target.element && !samePage(target.page, path)) {
    return `That screen isn’t the sheet of ${name}.`;
  }
  const title = pick ? `Change ${name} to the option “${pick.name}”` : optionsTitle(name, request.prompt);
  return { ...request, title, component: { ...component, name, file, cells } };
}

const ALL_EXAMPLES =
  'This sheet has an example of each component. Open one component in the Components view and explore options there.';
const NO_COMPONENT =
  'The canvas couldn’t tell which component this sheet is of. Explore options from the component in the Components view.';

/**
 * Options asked for in the ask box with a sheet's screen selected: they are of the sheet's component, as they are from
 * its own page, or why they can't be. Any other request as it is.
 */
export async function ofSheet(
  request: AskRequest,
  sheets: Pick<ComponentSheets, 'examples' | 'componentOf'> | null,
): Promise<AskRequest | string> {
  const { target, mode } = request;
  const page = target && sheetAt(target.page.split(/[?#]/)[0]);
  if (!target || !page || mode !== 'explore' || request.component) return request;
  if (page === ALL_PAGE) return ALL_EXAMPLES;
  const id = await sheets?.componentOf(page).catch(() => null);
  if (!id) return NO_COMPONENT;
  // Every example is drawn and compared, so what was picked in one of them isn't all that changes, though it may be
  // what the request is about.
  const { element: selected, ...whole } = target;
  const key = `options-${randomUUID()}`.slice(0, 40);
  const component = { key, id, name: '', file: '', cells: [], ...(selected && { selected }) };
  return toComponent({ ...request, target: whole, component }, sheets);
}

/** What a request asks, with what only the project can say of it, or why it can't be asked. */
async function filledIn(
  request: AskRequest,
  { components, sheets }: Pick<RouteOptions, 'components' | 'sheets'>,
): Promise<AskRequest | string> {
  if (request.sheet) return toSheet(request, sheets);
  const from = await ofSheet(request, sheets);
  if (from !== request) return from;
  return request.component ? toComponent(request, sheets) : toMake(request, components);
}

/**
 * Claude working from the board: what it's doing, asking it for something, answering it, and stopping it. All but the
 * first are the person's to do, so they are the canvas's own page's alone, as any route that acts is (`mayAct`): not a
 * command's that found the port.
 */
export function claudeRoutes({ runs, components, sheets }: RouteOptions): Route[] {
  /** Ask for what a body says: what's wrong with it, or why it can't be, with its status; null when it's asked. */
  const askFor = async (body: unknown): Promise<[string, number] | null> => {
    const parsed = parseAskRequest(body);
    if (!parsed) return ['need a prompt', 400];
    const run = parseRunChoice(isObject(body) ? body.run : undefined);
    if (!run) return [BAD_CHOICE, 400];
    const request = await filledIn(parsed, { components, sheets });
    const why = typeof request === 'string' ? request : runs.ask({ ...request, run });
    return why ? [why, 409] : null;
  };
  const ask: Handler = (req, res) =>
    readJson(req)
      .then(askFor)
      .then((not) => (not ? json(res, { error: not[0] }, not[1]) : json(res, runs.state())))
      .catch((err: Error) => refuse(res, err));
  const answerApproval = fromBody((body) => answerFrom(runs.approvals, body));
  const refuseApproval = onBody((body, res) => json(res, refuseFrom(runs.approvals, body)));
  // Like a yes, this is the person's to say: it decides what runs on their machine next.
  const choose: Handler = (req, res) =>
    readJson(req)
      .then(async (body) => {
        const { id } = (body ?? {}) as { id?: unknown };
        const why = await runs.choose(typeof id === 'string' ? id : '');
        json(res, why ? { error: why } : runs.state(), why ? 409 : 200);
      })
      .catch((err: Error) => refuse(res, err));
  const answerQuestion = onBody((body, res) => {
    const answered = typeof body.id === 'string' && runs.answerQuestion(body.id, body.answers);
    json(res, { answered });
  });
  /** A change to the queue, which is the person's to make: `use` says why not, or null. */
  const queued = (use: (id: string, body: Record<string, unknown>) => string | null): Handler =>
    onBody((body, res) => {
      const why = use(typeof body.id === 'string' ? body.id : '', body);
      json(res, why ? { error: why } : runs.state(), why ? 409 : 200);
    });
  const reword = queued((id, body) => {
    const prompt = parsePrompt(body.prompt);
    return prompt ? runs.reword(id, prompt) : 'A request needs some text.';
  });
  const doing =
    (act: () => void): Handler =>
    (_req, res) => {
      act();
      json(res, runs.state());
    };
  return [
    at(api('claude'), (_req, res) => json(res, runs.state()), 'GET'),
    at(api('claude/ask'), ask, 'POST'),
    at(api('claude/approve'), answerApproval, 'POST'),
    at(api('claude/refuse'), refuseApproval, 'POST'),
    at(api('claude/answer'), answerQuestion, 'POST'),
    at(api('claude/agent'), choose, 'POST'),
    at(
      api('claude/stop'),
      onBody((body, res) => stopFrom(runs, body, res)),
      'POST',
    ),
    at(api('claude/queue/edit'), reword, 'POST'),
    at(
      api('claude/queue/remove'),
      queued((id) => runs.remove(id)),
      'POST',
    ),
    at(
      api('claude/clear'),
      doing(() => runs.clear()),
      'POST',
    ),
  ];
}
