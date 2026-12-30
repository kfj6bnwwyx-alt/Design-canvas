// A corner radius: one field for all four, and a field for each corner under it.

import { useState } from 'react';
import { CORNERS, type Corner, cornersOf } from '../shared/corners.ts';
import { cornersOpen, isMixed, isOval, withCorner } from './cornerFields.ts';
import { fieldName } from './fieldName.ts';
import type { Named } from './fieldValue.ts';
import { CornerIcon, CornersIcon } from './icons.tsx';
import { NumberField } from './NumberField.tsx';
import type { GroupProps } from './StyleGroups.tsx';

/** A corner radius this big is as round as it gets: Tailwind's `rounded-full`, whatever a browser reports. */
export const FULL_RADIUS: Named = { at: 9999, word: 'full' };

/** The corners as they are seen, so that Tab goes along the top and then the bottom. */
const SEEN: [Corner, string][] = [
  ['border-top-left-radius', 'Top left radius'],
  ['border-top-right-radius', 'Top right radius'],
  ['border-bottom-left-radius', 'Bottom left radius'],
  ['border-bottom-right-radius', 'Bottom right radius'],
];

interface InputProps {
  group: GroupProps;
  label: string;
  title: string;
}

/** The one field, for the whole radius: it reads Mixed where the corners differ, and arrows leave those alone. */
export function RadiusInput({ group, label, title }: InputProps) {
  const { el } = group;
  const value = el.styles['border-radius'];
  return (
    <NumberField
      label={label}
      title={title}
      name={fieldName('border-radius')}
      value={value}
      mixed={isMixed(value)}
      stepless={isOval(value)}
      named={FULL_RADIUS}
      onChange={(css) => group.onChange('border-radius', css)}
      step={group.step('border-radius')}
      changed={group.changed.has('border-radius')}
      warn={group.warn('border-radius')}
      token={el.tokens?.['border-radius']}
      choices={group.sizes}
      prop="border-radius"
    />
  );
}

/** Whether the element's four corner fields show, and showing or closing them. */
export function useCornersOpen({ id, styles }: GroupProps['el']) {
  const value = styles['border-radius'];
  const [state, setState] = useState(() => cornersOpen(null, id, isMixed(value)));
  const now = cornersOpen(state, id, isMixed(value));
  if (now !== state) setState(now);
  return { open: now.open && !!cornersOf(value), toggle: () => setState({ ...now, open: !now.open }) };
}

interface FieldProps extends GroupProps {
  open: boolean;
  onToggle: () => void;
}

/** The radius's one field, with the button that shows a field for each corner. */
export function RadiusField({ open, onToggle, ...group }: FieldProps) {
  const oval = isOval(group.el.styles['border-radius']);
  return (
    <div className="radius-cell">
      <RadiusInput group={group} label="Rad" title="border-radius" />
      <button
        type="button"
        className="icon"
        aria-label="Set each corner"
        aria-pressed={open}
        disabled={oval}
        title={oval ? 'Oval corners are changed in code' : 'Set each corner'}
        onClick={onToggle}
      >
        <CornersIcon />
      </button>
    </div>
  );
}

function CornerField({ corner, name, ...group }: GroupProps & { corner: Corner; name: string }) {
  const { el } = group;
  const value = cornersOf(el.styles['border-radius'])?.[CORNERS.indexOf(corner)] ?? '';
  return (
    <NumberField
      label=""
      icon={<CornerIcon corner={corner} />}
      title={corner}
      name={name}
      value={value}
      named={FULL_RADIUS}
      onChange={(css) => group.onChange('border-radius', withCorner(el, corner, css))}
      step={group.step('border-radius')}
      changed={group.changed.has('border-radius')}
      warn={group.warn('border-radius')}
      token={el.cornerTokens?.[corner] ?? el.tokens?.['border-radius']}
      choices={group.sizes}
      prop="border-radius"
    />
  );
}

/** A field for each corner, top ones above bottom ones. */
export function CornerFields(group: GroupProps) {
  return (
    <div className="row corners spaced">
      {SEEN.map(([corner, name]) => (
        <CornerField key={corner} {...group} corner={corner} name={name} />
      ))}
    </div>
  );
}
