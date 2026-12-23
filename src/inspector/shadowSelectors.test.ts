import { describe, expect, it } from 'vitest';
import { composeNested, readHost, readSlotted } from './shadowSelectors.ts';

describe('readHost', () => {
  it('reads the host’s condition', () => {
    expect(readHost(':host')).toEqual({ host: ':is(*)', rest: '', child: false });
    expect(readHost(':host(.a:hover)')).toEqual({ host: ':is(.a:hover)', rest: '', child: false });
    expect(readHost(':host-context(.dark)')?.host).toBe(':is(.dark, .dark *)');
  });

  it('reads what comes after the host, inside its root', () => {
    expect(readHost(':host(.a) .title')).toEqual({ host: ':is(.a)', rest: '.title', child: false });
    expect(readHost(':host > p')).toEqual({ host: ':is(*)', rest: 'p', child: true });
    expect(readHost(':host>p')).toEqual({ host: ':is(*)', rest: 'p', child: true });
  });

  it('leaves out what can’t match, or isn’t certain', () => {
    for (const s of [
      // Chrome applies no rule with a pseudo-class after the host.
      ':host:hover',
      ':host(.a):hover',
      ':host:first-child .t',
      '.plain',
      ':hostile',
      ':host.on',
      ':host[x]',
      ':host::before',
      ':host:has(.a)',
      ':host ~ p',
      ':host + p',
      ':host >',
      '.a :host',
      ':host(.a',
    ])
      expect(readHost(s), s).toBeNull();
  });
});

describe('readSlotted', () => {
  it('reads the slot and what is slotted', () => {
    expect(readSlotted('::slotted(span)')).toEqual({ slot: '*', arg: 'span' });
    expect(readSlotted('slot[name="a"]::slotted(.x)')).toEqual({ slot: 'slot[name="a"]', arg: '.x' });
    expect(readSlotted('.wrap ::slotted(p)')).toEqual({ slot: '.wrap *', arg: 'p' });
    expect(readSlotted(':host ::slotted(p)')).toEqual({ slot: ':host *', arg: 'p' });
    expect(readSlotted('.wrap > ::slotted(p:not(.y))')).toEqual({ slot: '.wrap > *', arg: 'p:not(.y)' });
  });

  it('leaves out a slotted rule that goes on past the element', () => {
    for (const s of ['::slotted(p)::before', '::slotted(p):hover', '::slotted(p) .x', 'p', '::slotted(p'])
      expect(readSlotted(s), s).toBeNull();
  });
});

describe('composeNested', () => {
  it('writes a rule nested in a :host rule as the whole selector', () => {
    expect(composeNested(':host(.a)', '.t')).toBe(':host(.a) .t');
    expect(composeNested(':host', '.title, > p')).toBe(':host .title, :host > p');
    expect(composeNested(':host, :host(.b)', '&.x')).toBe(':host.x, :host(.b).x');
    expect(composeNested(':host', '::slotted(p)')).toBe(':host ::slotted(p)');
  });
});
