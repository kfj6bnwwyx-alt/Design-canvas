import { describe, expect, it } from 'vitest';
import { parseCommand, portFrom, portProblem, usageProblem } from './cliArgs.ts';

const config = (args: string[]) => ({
  args,
  allowPositionals: true,
  options: { target: { type: 'string' as const, short: 't' }, safe: { type: 'boolean' as const } },
});
const HELP = 'See canvas --help.';

describe('parseCommand', () => {
  it('gives the values of arguments it knows', () => {
    const parsed = parseCommand(config(['--safe', 'localhost:3000']), HELP);
    expect('problem' in parsed).toBe(false);
    expect(parsed).toMatchObject({ values: { safe: true }, positionals: ['localhost:3000'] });
  });

  it('says which option it does not know, without a stack trace or Node’s advice on positionals', () => {
    expect(parseCommand(config(['--version']), HELP)).toEqual({
      problem: 'Unknown option --version. See canvas --help.',
    });
    expect(parseCommand(config(['-x']), HELP)).toEqual({ problem: 'Unknown option -x. See canvas --help.' });
  });

  it('says when an option wants a value and has none, or has one it should not', () => {
    const needs = { problem: '--target needs a value. See canvas --help.' };
    expect(parseCommand(config(['--target']), HELP)).toEqual(needs);
    expect(parseCommand(config(['-t']), HELP)).toEqual(needs);
    expect(parseCommand(config(['--target', '--safe']), HELP)).toEqual(needs);
    expect(parseCommand(config(['--safe=1']), HELP)).toEqual({
      problem: "--safe doesn't take a value. See canvas --help.",
    });
  });
});

describe('usageProblem', () => {
  it('ends on no space when there is nothing to add', () => {
    expect(parseCommand(config(['--nope']), '')).toEqual({ problem: 'Unknown option --nope.' });
  });

  it('leaves an error that is not about the arguments to be thrown', () => {
    expect(usageProblem(new Error('disk full'), HELP)).toBeNull();
    expect(usageProblem(undefined, HELP)).toBeNull();
  });
});

describe('portFrom', () => {
  it('takes a whole number of a port, with room for the ports that follow it', () => {
    expect(portFrom('4400')).toBe(4400);
    expect(portFrom('65535')).toBe(65_535);
    expect(portFrom('65534', 2)).toBeNull();
    expect(portFrom('65533', 2)).toBe(65_533);
  });

  it('names the flag whose port is wrong, leaving room for the ports above the canvas’s', () => {
    expect(portProblem({ port: '4400', 'app-port': undefined, 'draft-port': '5000' })).toBeNull();
    expect(portProblem({ port: 'abc' })).toBe('--port is a port number from 1 to 65533, not abc');
    expect(portProblem({ port: '65535' })).toBe('--port is a port number from 1 to 65533, not 65535');
    expect(portProblem({ 'app-port': '70000' })).toBe('--app-port is a port number from 1 to 65535, not 70000');
  });

  it('refuses what is not a port', () => {
    for (const bad of ['abc', '', '0', '-1', '4400.5', '1e3', ' 80', '65536']) expect(portFrom(bad)).toBeNull();
  });
});
