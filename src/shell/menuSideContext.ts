import { createContext } from 'react';
import type { MenuSide } from './menuSpot.ts';

/** The side a list opened in here should take: the bar at an element says the one away from it. None elsewhere. */
export const PreferredSide = createContext<MenuSide | undefined>(undefined);
