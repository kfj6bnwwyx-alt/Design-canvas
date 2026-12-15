// Reading a command's arguments for the person who typed them. `parseArgs` throws on an option it doesn't know, and left
// alone that is a stack trace from inside Node; here it is a line that says what to type instead.

import { type ParseArgsConfig, parseArgs } from 'node:util';

const OPTION = /--?[A-Za-z][\w-]*/;

/** The first option the message names, as typed: `--bogus`, `-x`. */
const optionIn = (message: string) => OPTION.exec(message)?.[0] ?? 'an option';

/** The long form where the message gives both (`-t, --target <value>`). */
const longOption = (message: string) => /--[A-Za-z][\w-]*/.exec(message)?.[0] ?? optionIn(message);

/** What was wrong with the arguments, in one line, or null when the error isn't one `parseArgs` makes for them. */
export function usageProblem(err: unknown, help: string): string | null {
  const said = complaint(err);
  return said === null ? null : `${said} ${help}`.trim();
}

/** The complaint alone, before what to do about it. */
function complaint(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code !== 'string' || !code.startsWith('ERR_PARSE_ARGS_')) return null;
  const message = err instanceof Error ? err.message : '';
  if (code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION') return `Unknown option ${optionIn(message)}.`;
  if (/does not take an argument/.test(message)) return `${longOption(message)} doesn't take a value.`;
  if (/argument missing|ambiguous/.test(message)) return `${longOption(message)} needs a value.`;
  return message.split('\n')[0];
}

export type Parsed<T extends ParseArgsConfig> = ReturnType<typeof parseArgs<T>> | { problem: string };

/** `parseArgs`, answering a refusal with the line to show instead of throwing. */
export function parseCommand<T extends ParseArgsConfig>(config: T, help: string): Parsed<T> {
  try {
    return parseArgs(config);
  } catch (err) {
    const problem = usageProblem(err, help);
    if (problem === null) throw err;
    return { problem };
  }
}

/** A port number, or null: whole, and with room above it for the ports that follow it. */
export function portFrom(text: string, roomAbove = 0): number | null {
  const port = Number(text);
  return /^\d+$/.test(text) && port >= 1 && port + roomAbove <= 65_535 ? port : null;
}

/** The canvas's port has the app's and the drafts' above it, unless those are named. */
const ROOM_ABOVE: Record<string, number> = { port: 2, 'app-port': 0, 'draft-port': 0 };

/** What is wrong with the ports given as flags, or null. */
export function portProblem(ports: Record<string, string | undefined>): string | null {
  for (const [flag, text] of Object.entries(ports)) {
    if (text === undefined || portFrom(text, ROOM_ABOVE[flag] ?? 0) !== null) continue;
    return `--${flag} is a port number from 1 to ${65_535 - (ROOM_ABOVE[flag] ?? 0)}, not ${text}`;
  }
  return null;
}
