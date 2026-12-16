import { useRef } from 'react';
import { sizeOf } from './sizeTokens.ts';
import type { TokenChoice } from './tokenRows.ts';
import { familyMembers, familyOf, stepToken } from './tokenStepping.ts';

/**
 * What a number field does with the tokens it takes: giving one, and the token its arrows go through. A token it was
 * just given counts as the field's until the value is another size, since the page names it only after its next read.
 */
export function useFieldToken(
  choices: readonly TokenChoice[],
  token: string | undefined,
  value: string,
  onChange: (css: string) => void,
) {
  const given = useRef<{ name: string; size: number | null } | null>(null);
  const give = (name: string) => {
    given.current = { name, size: sizeOf(choices.find((c) => c.name === name)?.value ?? '') };
    onChange(`var(${name})`);
  };
  const g = given.current;
  const held = token ?? (g && sizeOf(value) === g.size ? g.name : undefined);
  const family = held && familyMembers(choices, held).length ? familyOf(held) : null;
  return {
    give,
    /** A plain value was sent: the field has no token of its own to go on from. */
    forget: () => {
      given.current = null;
    },
    /** The token family the arrows go through, for the field's title; null when they step the value. */
    family,
    /** An arrow `dir` (1 larger, -1 smaller) through the family: true when it was taken, even at the family's end. */
    along: (dir: 1 | -1): boolean => {
      if (!held) return false;
      const step = stepToken(choices, held, dir);
      if (!step.steps) return false;
      if (step.to) give(step.to.name);
      return true;
    },
  };
}
