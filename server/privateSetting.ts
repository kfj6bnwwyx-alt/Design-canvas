// The project's `.canvas/private.json` (src/shared/privateSelectors.ts): a person writes it by hand, and open screens
// leave out what it names from the moment it's saved.

import {
  PRIVATE_FILE,
  type PrivateSetting,
  parsePrivateSetting,
  unreadableSetting,
} from '../src/shared/privateSelectors.ts';
import { readSettingFile, watchSetting } from './settingFile.ts';

/** The setting as it is on disk. A file that's there but can't be read, or is a link, is a problem, not "no setting". */
export const readPrivateSetting = (root: string): Promise<PrivateSetting> =>
  readSettingFile(root, PRIVATE_FILE, parsePrivateSetting, unreadableSetting);

/** Call `changed` when what the setting says changes. Returns a function that stops listening. */
export const watchPrivateSetting = (root: string, changed: () => void, wait?: number): (() => void) =>
  watchSetting(root, () => readPrivateSetting(root), changed, wait);
