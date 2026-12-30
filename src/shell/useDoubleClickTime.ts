import { useEffect, useState } from 'react';

/** How long the second press of a double-click may take to follow the first. */
const DOUBLE_CLICK_MS = 400;

/** True from mounting for as long as a double-click that brought this up may still be going. */
export function useDoubleClickTime(): boolean {
  const [going, setGoing] = useState(true);
  useEffect(() => {
    const done = setTimeout(() => setGoing(false), DOUBLE_CLICK_MS);
    return () => clearTimeout(done);
  }, []);
  return going;
}
