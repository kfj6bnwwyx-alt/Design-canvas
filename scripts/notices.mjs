// The licence notices of the code bundled into the package: dist/THIRD-PARTY-NOTICES.txt. The list is what the bundlers
// say they included (bundled.mjs), not package.json's. A package with no licence file fails the build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRecords, shippedPackages } from './bundled.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const LICENCE = /^(licen[cs]e|copying)/i;
/** An Apache package's NOTICE goes with its licence. */
const NOTICE = /^notice/i;

const HEADING = `The canvas holds code from these packages, each under its own licence, given here as the package gives it.
`;

/** A package's section, or null when it has no licence file. */
function sectionOf({ name, version, folder }, root) {
  const at = path.resolve(root, folder);
  const files = fs
    .readdirSync(at, { withFileTypes: true })
    .filter((entry) => entry.isFile() && (LICENCE.test(entry.name) || NOTICE.test(entry.name)))
    .map((entry) => entry.name)
    .sort();
  if (!files.some((file) => LICENCE.test(file))) return null;
  const texts = files.map((file) => fs.readFileSync(path.join(at, file), 'utf8').trim());
  return `${'-'.repeat(72)}\n${name} ${version}\n\n${texts.join('\n\n')}\n`;
}

/** The notices of these packages. Throws, naming them, where any has no licence file. */
export function noticesOf(packages, root = ROOT) {
  if (!packages.length) throw new Error('The build records name no package at all.');
  const sections = packages.map((pkg) => sectionOf(pkg, root));
  const bare = packages.filter((_, i) => sections[i] === null).map((p) => `${p.name} ${p.version}`);
  if (bare.length) throw new Error(`Bundled with no licence file: ${bare.join(', ')}`);
  return [HEADING, ...sections].join('\n');
}

export async function writeNotices(file) {
  const packages = shippedPackages(await readRecords());
  await fs.promises.writeFile(path.resolve(ROOT, file), noticesOf(packages));
}
