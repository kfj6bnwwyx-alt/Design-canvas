// The project's `.canvas/private.json` (src/shared/privateSelectors.ts): a person writes it by hand, and open screens
// leave out what it names from the moment it's saved.

import {
  PRIVATE_FILE,
  type PrivateSetting,
  parsePrivateSetting,
  unfollowedSetting,
  unreadableSetting,
} from '../src/shared/privateSelectors.ts';
import { unfollowedSelector } from './privateSelect.ts';
import { readSettingFile, watchSetting } from './settingFile.ts';

/** The setting as it is on disk. A file that's there but can't be read, or is a link, is a problem, not "no setting". */
export const readPrivateSetting = (root: string): Promise<PrivateSetting> =>
  readSettingFile(root, PRIVATE_FILE, (text) => followed(parsePrivateSetting(text)), unreadableSetting);

/** A selector only an open page could answer (`:hover`) would be passed over in a copy, so it stops them all, named. */
function followed(setting: PrivateSetting): PrivateSetting {
  const bad = unfollowedSelector(setting.selectors);
  return bad === undefined ? setting : unfollowedSetting(bad);
}

/** Call `changed` when what the setting says changes. Returns a function that stops listening. */
export const watchPrivateSetting = (root: string, changed: () => void, wait?: number): (() => void) =>
  watchSetting(root, () => readPrivateSetting(root), changed, wait);
