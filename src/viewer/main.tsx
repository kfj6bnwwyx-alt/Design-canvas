// The shell's tokens and controls first, so the viewer's own styles come after them.
import '../shell/styles/base.css';
import '../shell/styles/controls.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { measureWith } from '../model/headingMeasure.ts';
import { ErrorBoundary } from '../shell/ErrorBoundary.tsx';
import { measuredHeading } from '../shell/measureHeadings.ts';
import { watchPointerSpot } from '../shell/pointerSpot.ts';
import { App } from './App.tsx';
import { viewerPointer } from './viewerWheel.ts';
import './viewer.css';

measureWith(measuredHeading);
watchPointerSpot(viewerPointer);

const CRASHED = {
  title: 'This board stopped drawing',
  text: 'Something went wrong while showing the board. Reload the page to look at it again.',
  reload: 'Reload the page',
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary words={CRASHED}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
