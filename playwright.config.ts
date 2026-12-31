import path from 'node:path';
import { defineConfig } from '@playwright/test';

// Every canvas here gets a stand-in for the `claude` command, so a flow never starts a real run.
process.env.CANVAS_CLAUDE_BIN = path.resolve('fixtures/fake-claude.mjs');
// And for the others, whichever of them is installed on this machine.
process.env.CANVAS_CODEX_BIN = path.resolve('fixtures/fake-codex.mjs');
process.env.CANVAS_DEVIN_BIN = path.resolve('fixtures/fake-devin.mjs');
// And a home of its own to look for the person's Claude settings in, never this machine's (e2e/ask-claude.spec.ts).
process.env.CANVAS_CLAUDE_HOME = path.resolve('test-results/claude-home');

// End-to-end flows: the built canvas in front of the React fixture, driven in
// the installed Google Chrome (no browser download). Ports differ from the dev
// defaults, and the fixture gets its own Vite cache, so a run never clashes
// with servers you have open. Each test gets a fresh context (empty storage).
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  // The specs share one canvas, and its project's .canvas/ folder, so they take turns.
  workers: 1,
  use: { baseURL: 'http://localhost:4410', channel: 'chrome', viewport: { width: 1400, height: 900 } },
  webServer: [
    {
      command: 'vite fixtures/vite-react --port 5174 --strictPort',
      env: { CANVAS_FIXTURE_CACHE: 'node_modules/.vite-fixture-e2e' },
      url: 'http://localhost:5174',
    },
    {
      // Each canvas also serves its app on its own origin (--app-port), kept clear of the other canvas,
      // and keeps its .canvas/ in the fixture (--project): the tests delete every thread, so they must
      // never share the folder a canvas you're using writes to.
      command:
        'npm run build && node bin/canvas.js --target http://localhost:5174 --port 4410 --app-port 4420 --draft-port 4430 --project fixtures/vite-react',
      url: 'http://localhost:4410/__canvas/',
      timeout: 120_000,
    },
    // A project detection reads as Tailwind 4, for scale snapping (e2e/tailwind.spec.ts).
    // Servers start in order, so this canvas uses the build made just above.
    {
      command: 'node fixtures/plain-html/serve.mjs 5176 fixtures/tailwind-html',
      url: 'http://localhost:5176',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5176 --port 4411 --app-port 4421 --draft-port 4431 --project fixtures/tailwind-html',
      url: 'http://localhost:4411/__canvas/',
    },
    // A project detection reads as Bootstrap 5, for class swaps (e2e/bootstrap.spec.ts).
    {
      command: 'node fixtures/plain-html/serve.mjs 5180 fixtures/bootstrap-html',
      url: 'http://localhost:5180',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5180 --port 4418 --app-port 4428 --draft-port 4438 --project fixtures/bootstrap-html',
      url: 'http://localhost:4418/__canvas/',
    },
    // A Bootstrap 5 project whose Sass can't be read, and a Tailwind 4 one whose palette isn't known whole: the canvas
    // asks the page (e2e/classProbes.spec.ts).
    {
      command: 'node fixtures/plain-html/serve.mjs 5192 fixtures/bootstrap-probe',
      url: 'http://localhost:5192',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5192 --port 4470 --app-port 4471 --draft-port 4472 --project fixtures/bootstrap-probe',
      url: 'http://localhost:4470/__canvas/',
    },
    {
      command: 'node fixtures/plain-html/serve.mjs 5181 fixtures/bootstrap-memory',
      url: 'http://localhost:5181',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5181 --port 4480 --app-port 4481 --draft-port 4482 --project fixtures/bootstrap-memory',
      url: 'http://localhost:4480/__canvas/',
    },
    {
      command: 'node fixtures/plain-html/serve.mjs 5193 fixtures/tailwind-probe',
      url: 'http://localhost:5193',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5193 --port 4473 --app-port 4474 --draft-port 4475 --project fixtures/tailwind-probe',
      url: 'http://localhost:4473/__canvas/',
    },
    // A theme with no numbered spacing steps, imported by an alias (e2e/tailwind.spec.ts).
    {
      command: 'node fixtures/plain-html/serve.mjs 5194 fixtures/tailwind-reset',
      url: 'http://localhost:5194',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5194 --port 4486 --app-port 4487 --draft-port 4488 --project fixtures/tailwind-reset',
      url: 'http://localhost:4486/__canvas/',
    },
    // A customised Bootstrap build and no Sass (e2e/bootstrap.spec.ts).
    {
      command: 'node fixtures/plain-html/serve.mjs 5209 fixtures/bootstrap-build',
      url: 'http://localhost:5209',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5209 --port 4489 --app-port 4490 --draft-port 4491 --project fixtures/bootstrap-build',
      url: 'http://localhost:4489/__canvas/',
    },
    // Nothing running yet: the flow in e2e/devserver.spec.ts starts this fixture's dev script from the canvas.
    {
      command:
        'node bin/canvas.js --target http://localhost:5177 --port 4412 --app-port 4422 --draft-port 4432 --project fixtures/dev-script',
      url: 'http://localhost:4412/__canvas/',
    },
    // The same, with a dev script that comes up on another port than --target's (e2e/devserver.spec.ts).
    {
      command:
        'node bin/canvas.js --target http://localhost:5178 --port 4483 --app-port 4484 --draft-port 4485 --project fixtures/dev-script-moved',
      url: 'http://localhost:4483/__canvas/',
    },
    // No app at all: only drafts (e2e/drafts.spec.ts).
    {
      command: 'node bin/canvas.js --no-app --port 4413 --app-port 4423 --draft-port 4433 --project fixtures/no-app',
      url: 'http://localhost:4413/__canvas/',
    },
    // A static file server with no live reload, so an edit applied to its stylesheet shows only once the page loads
    // again (e2e/staticReload.spec.ts).
    {
      command: 'node fixtures/plain-html/serve.mjs 5190 fixtures/static-edit',
      url: 'http://localhost:5190',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5190 --port 4460 --app-port 4461 --draft-port 4462 --project fixtures/static-edit',
      url: 'http://localhost:4460/__canvas/',
    },
    // Pages of one param route, which the project's code names (e2e/paramRoutes.spec.ts).
    {
      command: 'node fixtures/param-routes/serve.mjs 5210',
      url: 'http://localhost:5210/orders/1',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5210 --port 4492 --app-port 4493 --draft-port 4494 --project fixtures/param-routes',
      url: 'http://localhost:4492/__canvas/',
    },
    // Two apps the canvas writes class swaps in itself, and one it is told never to (e2e/directSwap.spec.ts). Each
    // project is only that canvas's, so nothing it writes reloads another flow's screens.
    {
      command: 'node fixtures/plain-html/serve.mjs 5211 fixtures/direct-swap',
      url: 'http://localhost:5211',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5211 --port 4520 --app-port 4521 --draft-port 4522 --project fixtures/direct-swap',
      url: 'http://localhost:4520/__canvas/',
    },
    {
      command: 'vite fixtures/direct-swap-vite --port 5212 --strictPort',
      url: 'http://localhost:5212',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5212 --port 4530 --app-port 4531 --draft-port 4532 --project fixtures/direct-swap-vite',
      url: 'http://localhost:4530/__canvas/',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5211 --port 4540 --app-port 4541 --draft-port 4542 --project fixtures/direct-swap-off --no-direct',
      url: 'http://localhost:4540/__canvas/',
    },
    // A Vite app whose elements say where they are written (adapters/vite.ts), for e2e/sourceMapping.spec.ts.
    {
      command: 'vite fixtures/source-map-vite --port 5224 --strictPort',
      url: 'http://localhost:5224',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5224 --port 4640 --app-port 4641 --draft-port 4642 --project fixtures/source-map-vite',
      url: 'http://localhost:4640/__canvas/',
    },
    // A Vite app of components and one-offs, for the component label (e2e/components.spec.ts).
    {
      command: 'vite fixtures/components --port 5232 --strictPort',
      url: 'http://localhost:5232',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5232 --port 4730 --app-port 4731 --draft-port 4732 --project fixtures/components',
      url: 'http://localhost:4730/__canvas/',
    },
    // The same without the source plugin, so elements are found by their classes and text.
    {
      command: 'vite fixtures/components-plain --port 5233 --strictPort',
      url: 'http://localhost:5233',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5233 --port 4740 --app-port 4741 --draft-port 4742 --project fixtures/components-plain',
      url: 'http://localhost:4740/__canvas/',
    },
    // A stand-in for a Storybook, for adding a component's states from its stories (e2e/stories.spec.ts).
    {
      command: 'node fixtures/storybook/serve.mjs 5230',
      url: 'http://localhost:5230/index.json',
    },
    {
      command:
        'node bin/canvas.js --target http://localhost:5230 --port 4710 --app-port 4711 --draft-port 4712 --project fixtures/storybook',
      url: 'http://localhost:4710/__canvas/',
    },
    // Boards published by `canvas publish` from fixtures/published into a temporary folder, and the site they show,
    // under names the publish specs' browser maps to this machine (e2e/publish.spec.ts).
    {
      command: 'node fixtures/published/serve.mjs',
      url: 'http://localhost:4440/__ready',
      timeout: 120_000,
    },
  ],
});
