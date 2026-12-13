import { useState } from 'react';
import { type EventHold, eventHold } from './eventHold.ts';

/** One `eventHold` for the life of the component, taking `apply` as it is on each render. */
export function useEventHold<T>(apply: (event: T) => void): EventHold<T> {
  const [hold] = useState(() => eventHold<T>(apply));
  hold.use(apply);
  return hold;
}
