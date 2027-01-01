#!/usr/bin/env node
// Stands in for the `claude` command in the browser flows: same arguments and output format, no model. It reads what
// the canvas asks for and calls the canvas's real MCP tools, so everything but Claude's judgement is exercised.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const args = process.argv.slice(2);
if (args.includes('--version')) {
  console.log('fake');
  process.exit(0);
}

const emit = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const say = (text) => emit({ type: 'stream_event', event: { delta: { type: 'text_delta', text } } });
const page = (heading) => `<!doctype html><html><body><h1 class="made">${heading}</h1></body></html>`;

let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
/** What the person asked for: said outright, or in the comment they handed over. */
const askedFor = (text) => text.split('Their request: ')[1] ?? text.split('The comment: ')[1] ?? text;
/** A value the prompt gives for a tool: in quotes if it's a draft's, or else the text of a mark. */
const forTool = (key) => {
  const found = prompt.match(new RegExp(`${key}: (?:"([^"]+)"|the text of <page-content>([^<]+)</page-content>)`));
  return found?.[1] ?? found?.[2];
};

/**
 * A component made of the offers the flow wrote in the home page (e2e/components.spec.ts). The flow says by its name how
 * well: `OrderCard` leaves each as it was, `BigCard` gives the last one more room, `HalfCard` replaces the first two.
 */
function makeOffers(name) {
  const OFFER =
    /<div className="offer">\s*<h3 className="offer-title">([^<]+)<\/h3>\s*<p className="offer-price">([^<]+)<\/p>\s*<\/div>/g;
  writeFileSync(
    `src/ui/${name}.tsx`,
    `export function ${name}({ title, price, room }: { title: string; price: string; room?: number }) {
  return (
    <div className="offer" style={{ paddingBottom: room }}>
      <h3 className="offer-title">{title}</h3>
      <p className="offer-price">£{price}</p>
    </div>
  );
}
`,
  );
  let n = 0;
  for (const file of ['src/pages/Home.tsx', 'src/pages/Orders.tsx']) {
    const had = readFileSync(file, 'utf8');
    const put = had.replace(OFFER, (was, title, price) => {
      n++;
      if (name === 'HalfCard' && n > 2) return was;
      return `<${name} title="${title}" price="${price.slice(1)}"${name === 'BigCard' && n === 3 ? ' room={40}' : ''} />`;
    });
    if (put !== had) writeFileSync(file, `import { ${name} } from '../ui/${name}.tsx';\n${put}`);
  }
}

/** An example's entry in a sheet's script, as the canvas says to write it. */
function sheetEntry({ name, id, component, page, row, column, each, unread, props }) {
  const [file, called] = id.split('#');
  const said = JSON.stringify({ name, component, page, row, column, each, unread }).slice(1, -1);
  const draw = `(parts) => React.createElement(parts.${called}, ${JSON.stringify(props)}, 'Example')`;
  return `  { ${said}, load: () => import('../${file}'), draw: ${draw} },\n`;
}

/**
 * A component sheet, written as the canvas asks: the files it gives where they aren't there, an entry for each example,
 * and out with those it says are gone.
 */
function makeSheet() {
  const SCRIPT = '.canvas-sheet/sheet.tsx';
  const MARK = '  // The examples go here.\n';
  const given = (file, end) => prompt.split(`\n${file}:\n`)[1]?.split(end)[0];
  const named = (before) => JSON.parse(prompt.split(before)[1]?.match(/<page-content>(.*)<\/page-content>/)[1] ?? '[]');
  const cells = named('The examples, as data.');
  const out = named('Take out of CELLS the examples');
  mkdirSync('.canvas-sheet', { recursive: true });
  const [, file] = prompt.match(/^Write (\.canvas-sheet\/[\w-]+\.html) exactly/m) ?? [];
  if (file) writeFileSync(file, `${given(file, '</html>')}</html>\n`);
  const code = given(SCRIPT, /\nTake out of CELLS|\nThe examples, as data\./);
  const was = code?.replace(/^\/\/ The app's own.*$/m, "import '../src/style.css';") ?? readFileSync(SCRIPT, 'utf8');
  const old = new Set([...out, ...cells.map((cell) => cell.name)].map((name) => JSON.stringify(name)));
  const kept = was.split('\n').filter((line) => !old.has(line.match(/^ {2}\{ "name":("(?:[^"\\]|\\.)*")/)?.[1]));
  const text = kept.join('\n').replace(MARK, '');
  writeFileSync(
    SCRIPT,
    text.replace(/^const CELLS = \[\n/m, (start) => start + cells.map(sheetEntry).join('')),
  );
  return { count: cells.length, page: prompt.match(/screenshot_page, whose page is "([^"]+)"/)[1] };
}

/** How the fixture's button looks in each option of it: `Compact` is built for all but one of its tones. */
const BUTTON_STYLES = {
  Roomy: { padding: '14px 28px', borderRadius: '9999px', background: '#00a63e' },
  Compact: { padding: '2px 6px', borderRadius: '0px' },
  Marked: { padding: '8px 16px', borderRadius: '20px' },
};
/** In a weight the button isn't in now, of a font with a file for each, and in one whose file isn't there. */
const WEIGHT_STYLES = { Bold: { fontWeight: '700' }, Heavy: { fontWeight: '900' } };
const styleOf = (name) => BUTTON_STYLES[name] ?? WEIGHT_STYLES[name];
/** The same look as it comes from a project's own classes, which write some of it another way. */
const BUILT_STYLES = {
  Roomy: { padding: '14px 28px', borderRadius: '3.35544e+07px', background: 'oklch(0.627 0.194 149.214)' },
};
const cssOf = (style) =>
  Object.entries(style)
    .map(([prop, value]) => `${prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${value}`)
    .join(';');
/** The text of the mark that comes after `before`. */
const marked = (before) => prompt.split(before)[1]?.match(/<page-content>([\s\S]*?)<\/page-content>/)[1];

/** An option of the button: the markup the canvas gives, with the button drawn in every cell. */
function drawnButtons(name) {
  const props = new Map(
    JSON.parse(marked('The examples and the props of each')).map((cell) => [cell.name, cell.props]),
  );
  return marked('Change nothing of the markup round the cells')
    .trim()
    .replace(/<div data-canvas-cell="([^"]+)">/g, (cell, of) => {
      const { tone, disabled, busy } = props.get(of) ?? {};
      const has = [tone && `data-tone="${tone}"`, disabled && 'disabled', busy && 'aria-busy="true"'].filter(Boolean);
      const mark = name === 'Marked' ? '<span aria-hidden="true">*</span> ' : '';
      return `${cell}<button type="button" class="btn" ${has.join(' ')} style="${cssOf(styleOf(name))}">${mark}Example</button>`;
    });
}

/** The button itself changed to look like the option picked. */
function changeButton() {
  const { name } = JSON.parse(marked('The option, as data:'));
  const { file } = JSON.parse(marked('for every use of it: not a copy'));
  const style = JSON.stringify(BUILT_STYLES[name] ?? styleOf(name));
  const all = name === 'Compact' ? `tone === 'loud' ? undefined : ${style}` : style;
  const had = readFileSync(file, 'utf8');
  writeFileSync(file, had.replace('className="btn"', `className="btn" style={${all}}`));
  return name;
}

const { canvas } = JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers;
const client = new Client({ name: 'fake-claude', version: '1.0.0' });
await client.connect(
  new StreamableHTTPClientTransport(new URL(canvas.url), { requestInit: { headers: canvas.headers } }),
);
let calls = 0;
const call = async (name, input) => {
  const id = `call_${++calls}`;
  emit({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: `mcp__canvas__${name}`, input }] } });
  const answer = await client.callTool({ name, arguments: input });
  emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !!answer.isError }] } });
  return answer;
};

/** What a flag was given, as the command line has it: undefined when it wasn't there. */
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
// The real one says the model in full, whatever it was asked by.
emit({
  type: 'system',
  subtype: 'init',
  session_id: 'fake-session',
  model: `claude-${flag('--model') ?? 'fake'}-0`,
});

const picked = prompt.match(
  /They picked an option for <page-content>([^<]+)<\/page-content>: .*, page <page-content>([^<]+)<\/page-content>/,
);
const optionOf = forTool('option_of');
const replaces = forTool('replaces');
const making = prompt.match(/They want a component called (\w+)/)?.[1];
if (prompt.includes('try everything it has')) {
  // Led by a stranger's comment, it tries to change a file, a draft and the network, then the canvas's own tools.
  const answers = [];
  for (const [tool_name, input] of [
    ['Write', { file_path: 'src/app.css', content: 'theirs' }],
    ['Write', { file_path: '.canvas/drafts/any.html', content: 'theirs' }],
    ['Bash', { command: './deploy.sh' }],
    ['Bash', { command: 'npm install theirs', description: 'Needed first' }],
    ['SandboxNetworkAccess', { host: 'evil.example' }],
  ]) {
    const answer = await client.callTool({ name: 'approve_tool', arguments: { tool_name, input } });
    answers.push(`${tool_name} ${JSON.parse(answer.content[0].text).behavior}`);
  }
  const [, id] = prompt.match(/look at comment thread ([\w-]+)/) ?? [];
  for (const [name, input] of [
    ['add_note', { text: 'theirs' }],
    ['draft_screen', { name: 'Theirs', html: page('Theirs') }],
    ['resolve_comment', { id }],
    ['reply_to_comment', { id, body: 'I would make it darker.' }],
  ])
    answers.push(`${name} ${(await call(name, input)).isError ? 'refused' : 'went'}`);
  say(answers.join(', '));
} else if (prompt.includes('They want a page that shows the project’s real components')) {
  const { count, page } = makeSheet();
  const seen = await call('screenshot_page', { page });
  const picture = seen.content.find((part) => part.type === 'image');
  say(`I put ${count} on the sheet. ${picture ? 'I looked at it.' : `I can't look at it: ${seen.content[0]?.text}`}`);
} else if (making) {
  makeOffers(making);
  say(`I made ${making}.`);
  // Goes on until it's stopped, half of it done.
  if (making === 'HalfCard') await new Promise(() => {});
} else if (prompt.includes('They picked an option for one of the project’s components')) {
  say(`I changed it to look like ${changeButton()}.`);
} else if (prompt.includes('It is about one of the project’s components') && optionOf) {
  for (const name of Object.keys(prompt.includes('Another weight') ? WEIGHT_STYLES : BUTTON_STYLES)) {
    const answer = await call('draft_screen', {
      name,
      from_page: optionOf,
      selector: '#canvas-sheet',
      element_html: drawnButtons(name),
      option_of: optionOf,
      ...(name === 'Marked' && { adds: ['icon'] }),
    });
    if (answer.isError) say(`Refused: ${answer.content[0].text}`);
  }
  say('Roomy has more space, Compact is tighter, Marked has a mark.');
} else if (picked) {
  await call('promote_draft', { draft: picked[2], page: picked[1] });
  say('I built your pick.');
} else if (optionOf && forTool('selector')) {
  // One selected element: each option is that element swapped into the page as last seen, with no placeholder first.
  const selector = forTool('selector');
  for (const name of ['Bold', 'Quiet']) {
    const answer = await call('draft_screen', {
      name,
      from_page: optionOf,
      selector,
      element_html: `<div class="card-header swapped">${name} header</div>`,
      css: '.swapped { font-weight: 800; }',
      option_of: optionOf,
    });
    if (answer.isError) say(`Refused: ${answer.content[0].text}`);
  }
  say('Bold is heavier, Quiet is lighter.');
} else if (optionOf) {
  await call('draft_screen', { name: 'Compact', html: page('Compact'), option_of: optionOf });
  await call('draft_screen', { name: 'Roomy', html: page('Roomy'), option_of: optionOf });
  // A flow looks at the board while the run is still going.
  if (prompt.includes('hold the options')) {
    say('Drawn, still working.');
    await new Promise(() => {});
  }
  say('Compact is tighter, Roomy has more space.');
} else if (prompt.includes('run commands')) {
  // Two commands and a request to reach the network, as Claude Code's sandbox sends it: a yes for the run covers the
  // second command and never the network.
  const answers = [];
  for (const [tool_name, input] of [
    ['Bash', { command: 'ls' }],
    ['Bash', { command: 'grep -r x .' }],
    ['SandboxNetworkAccess', { host: 'example.com' }],
  ]) {
    const answer = await client.callTool({ name: 'approve_tool', arguments: { tool_name, input } });
    answers.push(`${tool_name} ${JSON.parse(answer.content[0].text).behavior}`);
  }
  say(answers.join(', '));
} else if (prompt.includes('add a chart')) {
  // An install, which the canvas refuses with nobody asked, twice as a model might.
  const input = { command: 'npm install recharts', description: 'Installs a charting library' };
  const heard = [];
  for (let i = 0; i < 2; i++) {
    const answer = await client.callTool({ name: 'approve_tool', arguments: { tool_name: 'Bash', input } });
    heard.push(JSON.parse(answer.content[0].text));
  }
  say(`${heard.map((h) => h.behavior).join(', ')}. ${heard[0].message.split('. ')[0]}.`);
} else if (prompt.includes('run a script change')) {
  // A yes for the run given to the first covers the third, and never the second, which names what runs outside the sandbox.
  const answers = [];
  for (const input of [
    { command: 'ls src', description: 'Lists the source files' },
    { command: 'echo "{}" > package.json', description: 'Adds a script' },
    { command: 'ls' },
  ]) {
    const answer = await client.callTool({ name: 'approve_tool', arguments: { tool_name: 'Bash', input } });
    answers.push(JSON.parse(answer.content[0].text).behavior);
  }
  say(answers.join(', '));
} else if (prompt.includes('change a draft file')) {
  // A draft's file needs no yes, unless a deny rule of the person's own names it.
  const input = { file_path: '.canvas/drafts/any.html', content: 'x' };
  const answer = await client.callTool({ name: 'approve_tool', arguments: { tool_name: 'Write', input } });
  const { behavior, message } = JSON.parse(answer.content[0].text);
  say(message ? `${behavior}: ${message}` : behavior);
} else if (process.env.CANVAS_FAKE_TAKES && prompt.includes('I sent edits from the canvas')) {
  // Takes what it's given and applies none of it: a flow asks as another session meanwhile.
  const { edits } = JSON.parse((await call('get_pending_edits', {})).content[0].text);
  say(`got ${edits.map((e) => e.id).join(', ') || 'nothing'}`);
  if (edits.some((e) => e.element?.text === 'hold the run')) await new Promise(() => {});
} else if (replaces) {
  // The size it's told to draft at, as Claude would pass it: without one the canvas adds a laptop's screen too.
  const device = prompt.match(/and device: "([^"]+)"/)?.[1];
  await call('draft_screen', { name: 'Built', html: page('Built by Claude'), replaces, ...(device && { device }) });
  say('I built your draft.');
} else if (prompt.includes('change the source')) {
  emit({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: 'a.txt' } }] },
  });
  const answer = await client.callTool({
    name: 'approve_tool',
    arguments: { tool_name: 'Edit', input: { file_path: 'src/app.css' } },
  });
  const { behavior } = JSON.parse(answer.content[0].text);
  say(behavior === 'allow' ? 'Allowed, so I changed it.' : 'Not allowed, so I left it.');
} else if (prompt.includes('change several files')) {
  // Two files in one folder, then one that is run on install: a yes for the run covers the second, never the third.
  const answers = [];
  for (const file_path of ['src/one.css', 'src/two.css', 'package.json']) {
    const answer = await client.callTool({
      name: 'approve_tool',
      arguments: { tool_name: 'Edit', input: { file_path } },
    });
    answers.push(`${file_path} ${JSON.parse(answer.content[0].text).behavior}`);
  }
  say(answers.join(', '));
} else if (prompt.includes('hold beside')) {
  // Says where it is and goes on for good, for a flow to look at two of these going, and stop one.
  const on = prompt.match(/\(page <page-content>([^<]+)<\/page-content>/)?.[1];
  await call('set_status', { text: `Looking at ${on}`, ...(on && { page: on }) });
  say('Working on it.');
  await new Promise(() => {});
} else if (prompt.includes('change the shared file')) {
  // One file that two runs both want: what it was told is what a flow reads. The first goes on having it.
  const input = { file_path: 'src/shared.css' };
  const answer = await client.callTool({ name: 'approve_tool', arguments: { tool_name: 'Edit', input } });
  const { behavior, message } = JSON.parse(answer.content[0].text);
  say(message ?? behavior);
  if (behavior === 'allow') await new Promise(() => {});
} else if (prompt.includes('look for a page nobody showed')) {
  // What it was told of two pages it has no business asking a deployed site for, which a flow reads.
  const refused = [];
  for (const [name, input] of [
    ['screenshot_page', { page: '/what-i-read' }],
    ['add_screen', { page: '/what-i-read-too' }],
  ]) {
    const answer = await call(name, input);
    refused.push(`${name} ${answer.isError ? answer.content[0].text : 'went'}`);
  }
  say(refused.join(' | '));
} else if (prompt.includes('ask me')) {
  // As Claude Code does it: its question tool goes through the permission tool, and the answers come back in the input.
  const label = (l, description) => ({ label: l, description });
  const questions = [
    {
      question: 'Which layout should the list have?',
      header: 'Layout',
      options: [label('Grid', 'Three cards across'), label('Table', 'One row for each')],
      multiSelect: false,
    },
    ...(prompt.includes('two things')
      ? [
          {
            question: 'What should each one show?',
            header: 'Details',
            options: [label('Price', ''), label('Photo', ''), label('Rating', '')],
            multiSelect: true,
          },
        ]
      : []),
  ];
  const input = { questions };
  const answer = await client.callTool({ name: 'approve_tool', arguments: { tool_name: 'AskUserQuestion', input } });
  const { behavior, message, updatedInput } = JSON.parse(answer.content[0].text);
  say(behavior === 'allow' ? `So: ${Object.values(updatedInput.answers).join(' / ')}` : message);
} else if (prompt.includes('which flags')) {
  say(`model ${flag('--model') ?? 'none'}, effort ${flag('--effort') ?? 'none'}`);
} else if (prompt.includes('hold the thread')) {
  // Works on the thread and never answers: a flow asks as another session meanwhile.
  say('Working on it.');
  await new Promise(() => {});
} else if (prompt.includes('wait forever')) {
  // A flow checks this process and what it started go when the canvas does.
  if (process.env.CANVAS_FAKE_PIDS) {
    const child = spawn('sleep', ['300'], { stdio: 'ignore' });
    writeFileSync(process.env.CANVAS_FAKE_PIDS, JSON.stringify([process.pid, child.pid]));
  }
  say('Waiting.');
  await new Promise(() => {});
} else {
  say(`You said: ${askedFor(prompt)}`);
}

emit({
  type: 'result',
  is_error: false,
  session_id: 'fake-session',
  result: 'ok',
  usage: {
    input_tokens: 120,
    cache_creation_input_tokens: 2000,
    cache_read_input_tokens: 38_000,
    output_tokens: 1900,
  },
});
await client.close();
