// A stand-in for a Storybook, for e2e/stories.spec.ts: its index and a story's page, as much of them as the canvas
// reads. node fixtures/storybook/serve.mjs [port]

import http from 'node:http';

const port = Number(process.argv[2] ?? 5230);

const button = (label, more = '') => `<button class="btn" ${more}>${label}</button>`;
const input = (error) =>
  `<label>Email <input class="field" value="a@b.test"></label>${error ? '<p class="error">Not an address</p>' : ''}`;

/** Each story: its component's title, its state's name, and what it renders; null where it fails to. */
const STORIES = {
  'forms-button--default': ['Forms/Button', 'Default', button('Save')],
  'forms-button--disabled': ['Forms/Button', 'Disabled', button('Save', 'disabled')],
  'forms-button--hidden': ['Forms/Button', 'Hidden', button('Hidden')],
  'forms-button--throws': ['Forms/Button', 'Throws', null],
  'forms-input--default': ['Forms/Input', 'Default', input(false)],
  'forms-input--error': ['Forms/Input', 'Error', input(true)],
};

const entry = (type, id, title, name, tags) => [
  id,
  {
    type,
    id,
    title,
    name,
    tags,
    importPath: `./src/${title.split('/').pop()}.stories.js`,
    // Said of the one whose own file is here, as Storybook does where it can tell.
    ...(title === 'Forms/Button' && { componentPath: './src/Button.jsx' }),
  },
];

const INDEX = {
  v: 5,
  entries: Object.fromEntries([
    entry('docs', 'forms-button--docs', 'Forms/Button', 'Docs', ['dev']),
    ...Object.entries(STORIES).map(([id, [title, name]]) =>
      // Hidden from the sidebar, as `!dev` leaves a story: listed, with no `dev` tag.
      entry('story', id, title, name, id.endsWith('--hidden') ? ['test'] : ['dev']),
    ),
  ]),
};

const STYLE = `
  body { margin: 0; padding: 1rem; font: 14px/1.4 system-ui, sans-serif; }
  .btn { padding: 8px 16px; border: 0; border-radius: 6px; background: #1d4ed8; color: #ffffff; font: inherit; }
  .btn:disabled { opacity: 0.5; }
  .error { color: #b91c1c; }
`;

/** A story's page. One that fails or isn't there shows Storybook's error in place of the root, still with a 200. */
function page(id) {
  const html = STORIES[id]?.[2] ?? null;
  const why = STORIES[id] ? 'This story threw as it rendered' : `Couldn't find story matching '${id}'`;
  const body = html === null ? 'sb-show-errordisplay' : 'sb-show-main sb-main-padded';
  const error = html === null ? `<div class="sb-errordisplay"><h1>${why.replace(/</g, '&lt;')}</h1></div>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Storybook</title><style>${STYLE}</style></head>
<body class="${body}"><div id="storybook-root">${html ?? ''}</div>${error}</body></html>`;
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/index.json')
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(INDEX));
    if (url.pathname === '/iframe.html' || url.pathname === '/') {
      const id = url.searchParams.get('id') ?? 'forms-button--default';
      return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(id));
    }
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  })
  .listen(port, () => console.log(`Storybook fixture on http://localhost:${port}`));
