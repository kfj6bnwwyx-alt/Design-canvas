import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts, whose root is the shell.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'scripts/**/*.test.ts'],
    globalSetup: ['./scripts/ensureInspector.ts'],
  },
});
