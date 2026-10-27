import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// A sample target app for the canvas. Uses the repo's root node_modules.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
