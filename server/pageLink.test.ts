import { expect, it } from 'vitest';
import { linkPrinter } from './pageLink.ts';

const out = (isTTY?: boolean) => {
  const said: string[] = [];
  return { said, isTTY, write: (text: string) => said.push(text) };
};

it('prints the link that lets a page act in a terminal', () => {
  const terminal = out(true);
  linkPrinter(terminal)?.('http://localhost:4400/__canvas/#page-key=x');
  expect(terminal.said.join('')).toContain('http://localhost:4400/__canvas/#page-key=x\n');
});

it('has nothing to print it with into a log or a pipe, which an agent that started the canvas reads', () => {
  for (const isTTY of [false, undefined]) {
    const log = out(isTTY);
    expect(linkPrinter(log)).toBeUndefined();
    expect(log.said).toEqual([]);
  }
});
