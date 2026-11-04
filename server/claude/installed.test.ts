import { describe, expect, it } from 'vitest';
import { whyNoSandbox } from './installed.ts';

describe('whyNoSandbox', () => {
  const having =
    (...bins: string[]) =>
    (bin: string) =>
      Promise.resolve(bins.includes(bin));

  it('says nothing where the sandbox can run', async () => {
    expect(await whyNoSandbox('darwin', having('sandbox-exec'))).toBeNull();
    expect(await whyNoSandbox('linux', having('bwrap', 'socat'))).toBeNull();
  });

  it('says so where part of it is missing, or there is none', async () => {
    expect(await whyNoSandbox('linux', having('bwrap'))).toContain('no sandbox');
    expect(await whyNoSandbox('win32', having())).toContain('no sandbox');
  });
});
