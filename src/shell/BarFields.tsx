import type { ReactNode } from 'react';
import type { StyleProp } from '../shared/protocol.ts';
import type { BarAsk } from './AskBar.tsx';
import { useAgentName } from './agentName.ts';
import { writtenColor } from './colorFormat.ts';
import { type BarField, shownSpace, spaceMarks } from './elementBar.ts';
import { fieldName } from './fieldName.ts';
import { AskIcon, ControlsIcon } from './icons.tsx';
import { NumberField } from './NumberField.tsx';
import { RadiusInput } from './RadiusField.tsx';
import { SpaceMenu } from './SpaceMenu.tsx';
import { ColorControl } from './StyleFields.tsx';
import { type GroupProps, WeightField } from './StyleGroups.tsx';

interface LengthProps {
  group: GroupProps;
  prop: StyleProp;
  label: string;
}

/** A length, as the panel's field is, with a title of its own so the two can be told apart. */
function Length({ group, prop, label }: LengthProps) {
  const { el } = group;
  return (
    <NumberField
      label={label}
      title={`${label}, ${prop}`}
      name={fieldName(prop)}
      value={el.styles[prop]}
      onChange={(css) => group.onChange(prop, css)}
      step={group.step(prop)}
      changed={group.changed.has(prop)}
      warn={group.warn(prop)}
      token={el.tokens?.[prop]}
      choices={group.sizes}
      prop={prop}
    />
  );
}

interface ColourProps {
  group: GroupProps;
  prop: 'color' | 'background-color';
  label: string;
}

function Colour({ group, prop, label }: ColourProps) {
  return (
    <ColorControl
      prop={`${label}, ${prop}`}
      alpha={label}
      label={label}
      value={group.el.styles[prop]}
      token={group.el.tokens?.[prop]}
      written={writtenColor(prop, group.el.classes)}
      changed={group.changed.has(prop)}
      warning={group.warn(prop)}
      colors={group.colors}
      sets={prop}
      onValue={(css) => group.onChange(prop, css)}
    />
  );
}

const FIELDS: Record<BarField, (group: GroupProps) => ReactNode> = {
  'font-size': (group) => <Length group={group} prop="font-size" label="Size" />,
  'font-weight': (group) => <WeightField {...group} label="Weight" title="Weight, font-weight" />,
  color: (group) => <Colour group={group} prop="color" label="Colour" />,
  'background-color': (group) => <Colour group={group} prop="background-color" label="Fill" />,
  'border-radius': (group) => <RadiusInput group={group} label="Radius" title="Radius, border-radius" />,
  space: (group) => <SpaceMenu group={group} shown={shownSpace(group.el.styles)} marks={spaceMarks(group)} />,
};

interface Props {
  fields: BarField[];
  group: GroupProps;
  ask: BarAsk | null;
  onAllControls: () => void;
}

/** What the bar holds: the element's few fields, the way to the rest, and asking Claude. */
export function BarFields({ fields, group, ask, onAllControls }: Props) {
  const agent = useAgentName();
  return (
    <>
      {fields.map((field) => (
        <div className="bar-field" key={field}>
          {FIELDS[field](group)}
        </div>
      ))}
      <button type="button" className="icon" aria-label="All controls" title="All controls" onClick={onAllControls}>
        <ControlsIcon />
      </button>
      {ask && (
        <button type="button" className="bar-ask" ref={ask.button} title={`Ask ${agent} about this`} onClick={ask.open}>
          <AskIcon />
          Ask
        </button>
      )}
    </>
  );
}
