// A token to show in the Tokens list, asked for from elsewhere in the panel. The list takes it as it is drawn.

let wanted: string | null = null;

export const askTokenJump = (name: string): void => {
  wanted = name;
};

export function takeTokenJump(): string | null {
  const name = wanted;
  wanted = null;
  return name;
}
