# Tests and ports

Browser flows use `fixtures/fake-claude.mjs` in place of the command. The published board's flows (`e2e/publish.spec.ts`, `publish-security.spec.ts`, helpers in `e2e/published.ts`) read boards that `fixtures/published/serve.mjs` publishes with the real `canvas publish` and serves on ports 4440 and 4441 (Playwright starts it), from sub-paths, one framing the fixture site from another origin, one with pictures, one from the board's own origin.

Install without a clone (prepared, nothing released or on npm): `npm pack` builds (`prepare`) a tarball of `bin` and `dist` that installs with no build and no dev dependency, since everything but the optional `playwright-core` is bundled into `dist` (so a new package goes in `devDependencies`). `npm run test:pack` (`scripts/testPack.ts`, its processes in `packRun.ts`, what the tarball must hold in `packList.ts`; about 20 s, needs the network, not in `npm test`) installs it in a temporary prefix, cache and home, by `npm install -g` of an address and by `npx`, and runs setup, the board and `publish`; a file the canvas reads from its own folder goes in `REQUIRED`. `isClone` (`server/install.ts`: a `tsconfig.json` beside `package.json`) is what setup's advice and `--dev` go by. `.github/workflows/release.yml` attaches the tarball, also as `design-canvas.tgz`, to a tag's release. `version.ts` finds the package by its name, `visual-canvas`.

E2e helpers `inspectorStarted`, `screenSettled` and `draftReady` in `e2e/helpers.ts` wait for a screen's inspector, its stillness and a new draft's ask box, and `waitShown` in `e2e/fitLoops.spec.ts` for the record of heights. Tests that assert a CPU-time budget set `testTimeout: NO_CLOCK_LIMIT` (`scripts/cpuTime.ts`).

Shared small helpers: `clip` and `plural` in `src/shared/text.ts`, `str` in `src/shared/guards.ts`.

A flow that starts a canvas of its own takes ports no fixture canvas in `playwright.config.ts` has (`shutdown` 4414 to 4416, `homeFolder` 4415, 4425, 4435).
