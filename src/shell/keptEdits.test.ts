import { describe, expect, it } from 'vitest';
import { editsFileText } from './keptEdits.ts';

describe('editsFileText', () => {
  it('warns, takes the warning back, and names the file a save kept', () => {
    const warned = editsFileText({ kind: 'unreadable' }, null);
    expect(warned).toContain("can't be read");
    expect(editsFileText({ kind: 'readable' }, warned)).toBeNull();
    const kept = editsFileText({ kind: 'kept', kept: '.canvas/tracked-edits.json.2.unreadable' }, warned);
    expect(kept).toContain('.canvas/tracked-edits.json.2.unreadable');
    // What was kept is still news once the new file reads.
    expect(editsFileText({ kind: 'readable' }, kept)).toBe(kept);
  });

  it('takes no name from anywhere else', () => {
    expect(editsFileText({ kind: 'kept', kept: '../secrets' }, null)).toBeNull();
    expect(editsFileText(null, null)).toBeNull();
  });
});
