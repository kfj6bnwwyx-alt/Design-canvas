import { describe, expect, it } from 'vitest';
import { bootstrapScale } from './scaleBootstrap.ts';
import { rawCss } from './scaleCore.ts';
import { tailwindScale } from './scaleTailwind.ts';

const scope = { breakpoint: 'Tablet', media: '(min-width: 768px) and (max-width: 1279.98px)' };

describe('a token in each framework', () => {
  it('stays var() with no framework, and is never off its scale', () => {
    expect(rawCss.describe('background-color', 'var(--card)', null)).toBe('var(--card)');
    expect(rawCss.onScale('padding-top', 'var(--pad)')).toBe(true);
  });

  it('is Bootstrap’s raw value, since no utility is the page’s token', () => {
    expect(bootstrapScale.describe('padding-top', 'var(--pad)', null)).toBe('var(--pad)');
    expect(bootstrapScale.describe('background-color', 'var(--card)', null)).toBe('var(--card)');
  });
});

describe('a line-height token in Tailwind 4', () => {
  const tw = tailwindScale({ version: 4, leadings: ['tight'] });

  it('is the class the theme names it by, and arbitrary when the theme has no such name', () => {
    expect(tw.describe('line-height', 'var(--leading-tight)', null)).toBe('leading-tight');
    expect(tw.describe('line-height', 'var(--leading-loose)', null)).toBe('leading-(--leading-loose)');
    expect(tailwindScale({ version: 3 }).describe('line-height', 'var(--leading-tight)', null)).toBe(
      'leading-[var(--leading-tight)]',
    );
  });
});

describe('a token in Tailwind 4', () => {
  const tw = tailwindScale({
    version: 4,
    colors: ['brand', 'red-500'],
    radius: { lg: 8 },
  });

  it('is the class the theme names it by when the scale knows the token', () => {
    expect(tw.describe('background-color', 'var(--color-brand)', null)).toBe('bg-brand');
    expect(tw.describe('color', 'var(--color-brand)', null)).toBe('text-brand');
    expect(tw.describe('border-radius', 'var(--radius-lg)', null)).toBe('rounded-lg');
    expect(tw.describe('font-size', 'var(--text-sm)', null)).toBe('text-sm');
  });

  it('is the shorthand for a variable otherwise, with the type hint where a prefix has two uses', () => {
    expect(tw.describe('background-color', 'var(--surface)', null)).toBe('bg-(--surface)');
    expect(tw.describe('color', 'var(--ink)', null)).toBe('text-(--ink)');
    expect(tw.describe('font-size', 'var(--size)', null)).toBe('text-(length:--size)');
    expect(tw.describe('padding-top', 'var(--card-pad)', null)).toBe('pt-(--card-pad)');
    expect(tw.describe('margin-left', 'var(--m)', null)).toBe('ml-(--m)');
    expect(tw.describe('gap', 'var(--g)', null)).toBe('gap-(--g)');
    expect(tw.describe('border-radius', 'var(--r)', null)).toBe('rounded-(--r)');
    expect(tw.describe('width', 'var(--w)', null)).toBe('w-(--w)');
    expect(tw.describe('opacity', 'var(--o)', null)).toBe('opacity-(--o)');
  });

  it('escapes an underscore in a token’s name, which an arbitrary value would read as a space', () => {
    expect(tw.describe('padding-top', 'var(--my_token)', null)).toBe('pt-(--my\\_token)');
    expect(tw.describe('display', 'var(--my_token)', null)).toBe('[display:var(--my\\_token)]');
  });

  it('keeps a breakpoint’s variant in front, and calls none of it off the scale', () => {
    expect(tw.describe('padding-top', 'var(--card-pad)', scope)).toBe('md:max-xl:pt-(--card-pad)');
    expect(tw.onScale('padding-top', 'var(--card-pad)')).toBe(true);
    expect(tw.onScale('background-color', 'var(--surface)')).toBe(true);
  });

  it('writes a property with no utility as an arbitrary property', () => {
    expect(tw.describe('display', 'var(--d)', null)).toBe('[display:var(--d)]');
  });
});

describe('a token in Tailwind 3', () => {
  const tw = tailwindScale({ version: 3 });

  it('is the arbitrary form, with the type hint where a prefix has two uses', () => {
    expect(tw.describe('background-color', 'var(--surface)', null)).toBe('bg-[var(--surface)]');
    expect(tw.describe('color', 'var(--ink)', null)).toBe('text-[color:var(--ink)]');
    expect(tw.describe('font-size', 'var(--size)', null)).toBe('text-[length:var(--size)]');
    expect(tw.describe('padding-top', 'var(--card-pad)', null)).toBe('pt-[var(--card-pad)]');
    expect(tw.describe('border-radius', 'var(--r)', null)).toBe('rounded-[var(--r)]');
  });

  it('escapes an underscore in a token’s name, which an arbitrary value would read as a space', () => {
    expect(tw.describe('padding-top', 'var(--my_token)', null)).toBe('pt-[var(--my\\_token)]');
    expect(tw.describe('display', 'var(--my_token)', null)).toBe('[display:var(--my\\_token)]');
  });

  it('does not take a v4 theme name for a class it has', () => {
    expect(tw.describe('background-color', 'var(--color-brand)', null)).toBe('bg-[var(--color-brand)]');
  });
});

describe('an opacity token', () => {
  it('is opacity-(--name) in Tailwind 4, the bracket form in 3, and var() with no framework', () => {
    expect(tailwindScale({ version: 4 }).describe('opacity', 'var(--fade)', null)).toBe('opacity-(--fade)');
    expect(tailwindScale({ version: 3 }).describe('opacity', 'var(--fade)', null)).toBe('opacity-[var(--fade)]');
    expect(rawCss.describe('opacity', 'var(--fade)', null)).toBe('var(--fade)');
    expect(bootstrapScale.describe('opacity', 'var(--fade)', null)).toBe('var(--fade)');
    expect(tailwindScale({ version: 4 }).onScale('opacity', 'var(--fade)')).toBe(true);
  });
});

describe('a theme spacing token in Tailwind 4', () => {
  const tw = tailwindScale({ version: 4, spacingTokens: ['gutter', 'my_gap'], spacingNames: { wide: 75 } });

  it('is the class the theme names it by, whatever its value, on every spacing utility', () => {
    expect(tw.describe('padding-top', 'var(--spacing-gutter)', null)).toBe('pt-gutter');
    expect(tw.describe('margin-left', 'var(--spacing-gutter)', null)).toBe('ml-gutter');
    expect(tw.describe('gap', 'var(--spacing-gutter)', null)).toBe('gap-gutter');
    expect(tw.describe('width', 'var(--spacing-gutter)', null)).toBe('w-gutter');
    expect(tw.describe('padding-top', 'var(--spacing-wide)', null)).toBe('pt-wide');
  });

  it('is -m*-name for a negated margin', () => {
    expect(tw.describe('margin-top', 'calc(var(--spacing-gutter) * -1)', null)).toBe('-mt-gutter');
    expect(tw.describe('padding-top', 'calc(var(--spacing-gutter) * -1)', null)).not.toBe('-pt-gutter');
  });

  it('keeps the arbitrary form for a name the theme does not declare, one that is no class part, and Tailwind 3', () => {
    expect(tw.describe('padding-top', 'var(--spacing-unread)', null)).toBe('pt-(--spacing-unread)');
    expect(tw.describe('padding-top', 'var(--spacing-my_gap)', null)).toBe('pt-(--spacing-my\\_gap)');
    expect(tailwindScale({ version: 3 }).describe('padding-top', 'var(--spacing-gutter)', null)).toBe(
      'pt-[var(--spacing-gutter)]',
    );
  });
});
