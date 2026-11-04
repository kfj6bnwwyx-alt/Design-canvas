// Two touches on top of a page that works without them: the size on the selection, and copy buttons on commands.

const ICONS = `
  <svg class="idle" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="5.25" y="5.25" width="8.5" height="8.5" rx="1.5"/><path d="M10.75 5.25v-1.5a1.5 1.5 0 0 0-1.5-1.5h-5.5a1.5 1.5 0 0 0-1.5 1.5v5.5a1.5 1.5 0 0 0 1.5 1.5h1.5"/></svg>
  <svg class="done" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.25 3.25L13 4.75"/></svg>`;

const COPIED_FOR = 1600;

/** Keeps a tag on the selection saying what it measures, as the inspector's does. */
function tagSelection(selection) {
  const tag = document.createElement('span');
  tag.className = 'sel-tag';
  tag.setAttribute('aria-hidden', 'true');
  selection.append(tag);
  const measure = () => {
    const { width, height } = selection.getBoundingClientRect();
    tag.textContent = `span ${Math.round(width)}×${Math.round(height)}`;
  };
  new ResizeObserver(measure).observe(selection);
}

function makeStatus() {
  const status = document.createElement('span');
  status.className = 'vh';
  status.setAttribute('role', 'status');
  document.body.append(status);
  return status;
}

/** Without clipboard access, selects the command so it only takes a keypress. */
async function copy(text, code) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    getSelection()?.selectAllChildren(code);
    return false;
  }
}

function addCopyButton(pre, status) {
  const code = pre.querySelector('code');
  const wrap = document.createElement('div');
  wrap.className = 'cmd';
  pre.replaceWith(wrap);
  pre.tabIndex = 0;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy';
  button.setAttribute('aria-label', 'Copy command');
  button.innerHTML = ICONS;
  wrap.append(pre, button);

  let timer;
  button.addEventListener('click', async () => {
    const copied = await copy(code.textContent, code);
    status.textContent = copied ? 'Copied' : 'Selected. Press Command or Control C to copy.';
    if (!copied) return;
    button.dataset.copied = '';
    clearTimeout(timer);
    timer = setTimeout(() => delete button.dataset.copied, COPIED_FOR);
  });
}

// A diagram scrolls sideways on a phone, which a keyboard has to be able to do too.
for (const diagram of document.querySelectorAll('.diagram')) diagram.tabIndex = 0;
for (const selection of document.querySelectorAll('.sel')) tagSelection(selection);
const status = makeStatus();
for (const pre of document.querySelectorAll('pre')) addCopyButton(pre, status);
