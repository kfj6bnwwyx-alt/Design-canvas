import { useEffect, useRef } from 'react';

/**
 * Reads the page's tokens again when the theme the board shows changes, since a theme changes what the page computes
 * and which of a token's declarations is in force. Call it after the hook that sends the theme to the screens, so a
 * read goes out behind the switch and not before it.
 */
export function useRefreshOnTheme(refresh: () => void, themeChoice: string | null): void {
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a change of theme reads again, not a new `refresh`
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    refresh();
  }, [themeChoice]);
}
