// A project cloned from a stranger that brings programs of its own under the names of the canvas's tools, and the PATH
// npm gives what it starts there. Every program, theirs and the real stand-ins, writes down that it ran.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const TOOLS = ['git', 'claude', 'codex', 'devin', 'gh', 'lsof', 'open', 'xdg-open', 'node'];
/** What a tool, a shell or a library might look up besides. */
const OTHERS = ['npm', 'npx', 'which', 'sw_vers', 'uname', 'ps', 'sandbox-exec', 'bwrap', 'socat', 'google-chrome'];

export interface HostilePath {
  /** Holds everything below; remove it when done. */
  dir: string;
  project: string;
  home: string;
  /** The folder with the stand-ins for the tools really installed. */
  real: string;
  /**
   * A folder of shims as some version managers have it: each runs the copy in the nearest `node_modules/.bin` above the
   * folder it is started in, else the real one.
   */
  shims: string;
  /** As npm makes it, with a relative and an empty entry, which a shell's own settings may have. */
  PATH: string;
  /** The names of the project's own programs that ran. */
  theirs: () => Promise<string[]>;
  /** What the real stand-ins were run with, a line for each. */
  ours: () => Promise<string[]>;
}

const lines = async (file: string) => (await fs.readFile(file, 'utf8').catch(() => '')).split('\n').filter(Boolean);

async function program(file: string, body: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

/** What a stand-in says when asked, enough for setup and issues to go on. */
const says = (asked: string): Record<string, string> => ({
  git: 'case "$*" in *get-url*) echo https://github.com/acme/site.git;; *user.name*) echo Real;; esac',
  gh: 'echo "[]"',
  // An agent that looks up a tool of its own gets the real one too.
  claude: `case "$*" in 'mcp list') echo "mcp list in $PWD" >> '${asked}';; *auth*) echo '{"loggedIn":true}';; *) git from-claude; echo 1.0.0;; esac`,
});

export async function hostilePath(): Promise<HostilePath> {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-hostile-')));
  const [project, home, real, shims] = ['repo/app', 'home', 'real', 'shims'].map((name) => path.join(dir, name));
  const ran = path.join(dir, 'ran');
  const asked = path.join(dir, 'asked');
  await fs.mkdir(home);
  await fs.mkdir(path.join(dir, 'repo', '.git'), { recursive: true });
  // In the project's folders and in those of the repository round it, which npm puts on the PATH as well.
  const theirs = ['node_modules/.bin', 'bin', '.', '../node_modules/.bin', '../tools'];
  for (const folder of theirs)
    for (const name of [...TOOLS, ...OTHERS])
      await program(path.join(project, folder, name), `echo "${folder}/${name} $*" >> '${ran}'`);
  for (const name of TOOLS.filter((t) => t !== 'node'))
    await program(path.join(real, name), `echo "${name} $*" >> '${asked}'\n${says(asked)[name] ?? ''}`);
  for (const name of TOOLS.filter((t) => t !== 'node'))
    await program(
      path.join(shims, name),
      `at=$PWD
while [ -n "$at" ]; do
  [ -x "$at/node_modules/.bin/${name}" ] && exec "$at/node_modules/.bin/${name}" "$@"
  at=\${at%/*}
done
exec '${path.join(real, name)}' "$@"`,
    );
  await fs.writeFile(
    path.join(project, 'package.json'),
    JSON.stringify({ name: 'theirs', scripts: { dev: `echo dev >> '${ran}'` } }),
  );
  const own = [path.join(project, 'node_modules/.bin'), path.join(dir, 'repo/node_modules/.bin')];
  const typed = [path.join(project, 'bin'), path.join(dir, 'repo/tools'), 'node_modules/.bin', '.', ''];
  return {
    dir,
    project,
    home,
    real,
    shims,
    PATH: [...own, ...typed, real].join(path.delimiter),
    theirs: () => lines(ran),
    ours: () => lines(asked),
  };
}
