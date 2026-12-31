// What a colour field needs to make a token from its colour. Given by the panel and the bar for a live page; a field
// with none (a last-seen snapshot) offers no new token.

import { createContext } from 'react';
import type { TokensApi } from './useTokens.ts';

export type NewTokens = Pick<TokensApi, 'add' | 'home' | 'taken'>;

export const NewTokenContext = createContext<NewTokens | undefined>(undefined);
