// Global styles first, so component styles (imported by each component) come after them.
import './styles/base.css';
import './styles/controls.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { measureWith } from '../model/headingMeasure.ts';
import { projectImageUrl } from '../shared/projectImage.ts';
import { App } from './App.tsx';
import { shellPointer } from './boardWheel.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { screenPointer, watchFramePointer } from './framePointer.ts';
import { screenGate, watchOwnInput } from './frameShortcuts.ts';
import { ProjectImages } from './markdownImages.ts';
import { measuredHeading } from './measureHeadings.ts';
import { PageGate } from './PageGate.tsx';
import { reportCaught } from './PartBoundary.tsx';
import { watchPointerSpot } from './pointerSpot.ts';

measureWith(measuredHeading);
watchOwnInput(screenGate);
watchFramePointer(screenPointer);
watchPointerSpot(shellPointer);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root, { onCaughtError: reportCaught }).render(
  <StrictMode>
    <ErrorBoundary>
      <ProjectImages.Provider value={projectImageUrl}>
        <PageGate>
          <App />
        </PageGate>
      </ProjectImages.Provider>
    </ErrorBoundary>
  </StrictMode>,
);
