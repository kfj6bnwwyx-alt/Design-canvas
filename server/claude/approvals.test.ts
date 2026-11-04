import { describe, expect, it, vi } from 'vitest';
import { Approvals, approvalDetail, isDraftChange } from './approvals.ts';

const ROOT = '/project';

describe('isDraftChange', () => {
  it('is a file tool writing inside the drafts folder', () => {
    expect(isDraftChange('Edit', { file_path: '.canvas/drafts/a.html' }, ROOT)).toBe(true);
    expect(isDraftChange('Write', { file_path: '/project/.canvas/drafts/a.html' }, ROOT)).toBe(true);
  });

  it('is nothing else, however the path is written', () => {
    expect(isDraftChange('Edit', { file_path: 'src/a.ts' }, ROOT)).toBe(false);
    expect(isDraftChange('Edit', { file_path: '.canvas/drafts/../../src/a.ts' }, ROOT)).toBe(false);
    expect(isDraftChange('Edit', { file_path: '.canvas/drafts' }, ROOT)).toBe(false);
    expect(isDraftChange('Bash', { file_path: '.canvas/drafts/a.html' }, ROOT)).toBe(false);
    expect(isDraftChange('Edit', {}, ROOT)).toBe(false);
  });
});

describe('approvalDetail', () => {
  it('shows the command, the file or the address', () => {
    expect(approvalDetail({ command: 'rm -rf x' }, ROOT)).toBe('rm -rf x');
    expect(approvalDetail({ file_path: '/project/src/a.ts' }, ROOT)).toBe('src/a.ts');
    expect(approvalDetail({ url: 'https://x.dev' }, ROOT)).toBe('https://x.dev');
  });
});

describe('Approvals', () => {
  it('holds a request until the person answers', async () => {
    const onChange = vi.fn();
    const approvals = new Approvals(ROOT, onChange);
    const decision = approvals.request('Edit', { file_path: 'src/a.ts' });
    const [waiting] = approvals.list();
    expect(waiting).toMatchObject({ tool: 'Edit', detail: 'src/a.ts' });
    expect(onChange).toHaveBeenCalledTimes(1);

    expect(approvals.answer(waiting.id, true)).toBe(true);
    await expect(decision).resolves.toEqual({ behavior: 'allow', updatedInput: { file_path: 'src/a.ts' } });
    expect(approvals.list()).toEqual([]);
    expect(approvals.answer(waiting.id, true)).toBe(false);
  });

  it('passes on a no', async () => {
    const approvals = new Approvals(ROOT, () => {});
    const decision = approvals.request('Bash', { command: 'ls' });
    approvals.answer(approvals.list()[0].id, false);
    await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
  });

  it('needs no answer for a draft', async () => {
    const approvals = new Approvals(ROOT, () => {});
    await expect(approvals.request('Edit', { file_path: '.canvas/drafts/a.html' })).resolves.toMatchObject({
      behavior: 'allow',
    });
    expect(approvals.list()).toEqual([]);
  });

  it('refuses everything waiting once nobody can answer', async () => {
    const approvals = new Approvals(ROOT, () => {});
    const decision = approvals.request('Bash', { command: 'ls' });
    approvals.denyAll('The run ended.');
    await expect(decision).resolves.toEqual({ behavior: 'deny', message: 'The run ended.' });
  });
});
