// The start page: which project, and what to show of it. It asks the app to start the canvas, then goes to its board.
const { invoke } = window.__TAURI__.core;

const form = document.getElementById('start');
const project = document.getElementById('project');
const target = document.getElementById('target');
const status = document.getElementById('status');
const open = document.getElementById('open');
const LAST = 'canvas:last-start';

const mode = () => new FormData(form).get('mode');

function say(text, error = false) {
  status.textContent = text;
  status.classList.toggle('is-error', error);
}

function showTarget() {
  target.hidden = mode() !== 'target';
  target.required = !target.hidden;
}

/** What was opened last time, offered again. */
function restore() {
  try {
    const last = JSON.parse(localStorage.getItem(LAST) ?? 'null');
    if (!last) return;
    project.value = last.project ?? '';
    target.value = last.target ?? '';
    const radio = form.querySelector(`input[name="mode"][value="${last.mode}"]`);
    if (radio) radio.checked = true;
  } catch {
    // nothing remembered
  }
}

async function choose() {
  const picked = await invoke('plugin:dialog|open', { options: { directory: true, multiple: false } });
  if (typeof picked === 'string') project.value = picked;
}

async function start(event) {
  event.preventDefault();
  open.disabled = true;
  say('Starting the canvas…');
  const chosen = { project: project.value.trim(), target: target.value.trim(), mode: mode() };
  try {
    const url = await invoke('start_canvas', {
      project: chosen.project,
      target: chosen.mode === 'target' ? chosen.target : '',
      noApp: chosen.mode === 'none',
    });
    localStorage.setItem(LAST, JSON.stringify(chosen));
    location.replace(url);
  } catch (why) {
    say(String(why), true);
    open.disabled = false;
  }
}

/** A canvas already running is shown as it is. */
async function attach() {
  const url = await invoke('canvas_running');
  if (url) location.replace(url);
}

/** A folder the app was opened with comes before the one remembered. */
async function offerOpened() {
  const folder = await invoke('opened_with');
  if (folder) project.value = folder;
}

restore();
offerOpened();
showTarget();
form.addEventListener('change', showTarget);
form.addEventListener('submit', start);
document.getElementById('choose').addEventListener('click', choose);
attach();
