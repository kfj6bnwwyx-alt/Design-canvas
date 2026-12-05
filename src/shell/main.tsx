// Global styles first, so component styles (imported by each component) come after them.
import './styles/base.css';
import './styles/controls.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { shellPointer } from './boardWheel.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { screenPointer, watchFramePointer } from './framePointer.ts';
import { screenGate, watchOwnInput } from './frameShortcuts.ts';
import { watchPointerSpot } from './pointerSpot.ts';

watchOwnInput(screenGate);
watchFramePointer(screenPointer);
watchPointerSpot(shellPointer);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
