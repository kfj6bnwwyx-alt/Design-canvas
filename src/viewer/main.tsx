// The shell's tokens and controls first, so the viewer's own styles come after them.
import '../shell/styles/base.css';
import '../shell/styles/controls.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { watchPointerSpot } from '../shell/pointerSpot.ts';
import { App } from './App.tsx';
import { viewerPointer } from './viewerWheel.ts';
import './viewer.css';

watchPointerSpot(viewerPointer);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
