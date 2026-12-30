// What each bundler put into what it built, kept for what has to know which packages ship: `npm run audit:shipped`
// (scripts/shippedAudit.ts) and the package's licence notices (scripts/notices.mjs). Each record is shaped as the
// outputs of esbuild's metafile, so `shippedPackages` reads them all. JavaScript, since the build runs it and not every
// Node the canvas allows runs TypeScript.
import { existsSync, readFileSync } from 'node:fs';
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

/** Every record a whole build leaves, as one metafile's outputs. */
export async function readRecords() {
  const outputs = {};
  for (const name of RECORDS) {
    const text = await fs.readFile(path.join(BUNDLED, `${name}.json`), 'utf8').catch(() => {
      throw new Error(`No record of what the ${name} build holds: run \`npm run build\` first.`);
    });
    for (const [out, built] of Object.entries(JSON.parse(text).outputs)) outputs[`${name}/${out}`] = built;
  }
  return { inputs: {}, outputs };
}

const MODULES = 'node_modules/';

/** The folder of the package a bundled file is from, the innermost where packages are nested, or null. */
function packageFolder(file) {
  const at = file.lastIndexOf(MODULES);
  if (at < 0) return null;
  const start = at + MODULES.length;
  const parts = file.slice(start).split('/');
  return file.slice(0, start) + parts.slice(0, parts[0]?.startsWith('@') ? 2 : 1).join('/');
}

/** A bundler reads more than it keeps. A stylesheet is kept though it may be counted as nothing. */
const kept = (file, bytes) => bytes > 0 || file.endsWith('.css');

function packageFolders(metafile) {
  const folders = new Set();
  for (const output of Object.values(metafile.outputs)) {
    for (const [file, { bytesInOutput }] of Object.entries(output.inputs)) {
      const folder = kept(file, bytesInOutput) ? packageFolder(file) : null;
      if (folder) folders.add(folder);
    }
  }
  return folders;
}

const byNameAndVersion = (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version);

/**
 * Each package whose code is in the outputs, once for each version, with where it's installed (its version read from
 * there). The one list of what ships, for the audit and the notices.
 */
export function shippedPackages(metafile, root = ROOT) {
  const found = new Map();
  for (const folder of packageFolders(metafile)) {
    const { name, version } = JSON.parse(readFileSync(path.resolve(root, folder, 'package.json'), 'utf8'));
    found.set(`${name}@${version}`, { name, version, folder });
  }
  return [...found.values()].sort(byNameAndVersion);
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
