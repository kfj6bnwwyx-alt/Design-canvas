// What each bundler put into what it built, kept for what has to know which packages ship: `npm run audit:shipped`
// (scripts/shippedAudit.ts) and whatever writes the package's licence notices. Each record is shaped as the outputs
// of esbuild's metafile, so `shippedIn` reads them all. JavaScript, since the build runs on Node 20 too.
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Where the records are, and which a whole build leaves. Out of `dist`, so none is packed. */
export const BUNDLED = path.join(ROOT, 'node_modules/.cache/canvas-bundled');
export const RECORDS = ['shell', 'viewer', 'scripts'];

export async function writeRecord(name, outputs) {
  await fs.mkdir(BUNDLED, { recursive: true });
  await fs.writeFile(path.join(BUNDLED, `${name}.json`), JSON.stringify({ inputs: {}, outputs }));
}

/** The package that made a module up, named at the start of its id (`\0vite/preload-helper.js`), or null. */
function madeUpBy(id) {
  const name = id.slice(1).match(/^(@[^/]+\/)?[^/:]+(?=\/)/)?.[0];
  return name && existsSync(path.join(ROOT, 'node_modules', name, 'package.json')) ? name : null;
}

/**
 * A module's id as a path from the repository. One a bundler or plugin made up is put under the package it names, since
 * its code ships and is that package's; null where it names none.
 */
export function fileOf(id) {
  if (id.startsWith('\0')) return madeUpBy(id) ? `node_modules/${id.slice(1)}` : null;
  if (!path.isAbsolute(id)) return null;
  return path.relative(ROOT, id.split('?')[0]).split(path.sep).join('/');
}

function inputsOf(chunk) {
  const inputs = {};
  for (const [id, module] of Object.entries(chunk.modules ?? {})) {
    const file = fileOf(id);
    if (file) inputs[file] = { bytesInOutput: module.renderedLength };
  }
  return inputs;
}

/** For a Vite build: `plugin` among its plugins, `worker()` among its workers', which are bundled apart and first. */
export function viteBundled(name) {
  const outputs = {};
  const gather = (bundle) => {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type === 'chunk') outputs[chunk.fileName] = { inputs: inputsOf(chunk) };
    }
  };
  const worker = () => ({ name: 'canvas-bundled-worker', generateBundle: (_options, bundle) => gather(bundle) });
  const plugin = {
    name: 'canvas-bundled',
    apply: 'build',
    generateBundle: (_options, bundle) => gather(bundle),
    closeBundle: () => writeRecord(name, outputs),
  };
  return { plugin, worker };
}
