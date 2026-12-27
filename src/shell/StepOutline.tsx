// The list of screens beside the one being stepped through, under the headings they're under on the board.

import { Fragment, useEffect, useRef } from 'react';
import type { Step } from './steps.ts';

interface Props {
  steps: Step[];
  currentId: string | undefined;
  onPick: (id: string) => void;
}

export function StepOutline({ steps, currentId, onPick }: Props) {
  const list = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the step changing
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);
  return (
    <nav ref={list} className="step-outline" aria-label="Screens">
      {steps.map((s, i) => (
        <Fragment key={s.id}>
          {s.group !== null && s.group !== steps[i - 1]?.group && <h2>{s.group}</h2>}
          <button type="button" aria-current={s.id === currentId ? 'step' : undefined} onClick={() => onPick(s.id)}>
            <span className="step-name">{s.label}</span>
            {s.detail && <span className="step-detail">{s.detail}</span>}
          </button>
        </Fragment>
      ))}
    </nav>
  );
}
