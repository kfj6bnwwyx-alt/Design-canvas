// Questions to screens about the other instances of a component (`measure-at`), and their answers. One for the page.

import type { InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import { PageAnswers } from './pageAnswers.ts';

export type OthersMeasured = Extract<InspectorMessage, { type: 'measured-at' }>;
export type MeasureAt = Extract<ShellMessage, { type: 'measure-at' }>;

export const otherReads = new PageAnswers<OthersMeasured>('o');
