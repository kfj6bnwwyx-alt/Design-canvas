import { describe, expect, it } from 'vitest';
import { namesItself } from './ownMentions.ts';

const BUTTON = 'export function Button() {\n  return <button />;\n}\n';
const names = (more: string) => namesItself(BUTTON + more, 'Button', 1, 3);

describe('namesItself', () => {
  it('is no for a file that only declares and exports it', () => {
    expect(names('')).toBe(false);
    expect(names('Button.displayName = "Button";\nexport { Button, other };\nexport default Button;\n')).toBe(false);
    expect(names('// a Button\nexport const ButtonRow = 1;\nconst s = "Button";\n')).toBe(false);
  });

  it('is yes where another part of the file may use it, however it does', () => {
    expect(names('export const Save = () => <Button>Save</Button>;\n')).toBe(true);
    expect(names('export const Save = styled(Button);\n')).toBe(true);
  });
});
