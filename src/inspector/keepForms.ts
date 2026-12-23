// A form of a site under review that posts to the site's full address would send the write to the site itself, past
// the canvas and safe mode, and leave the screen. Its `action` is pointed at the canvas's origin before it goes, and a
// target that would open a new window is set to this one.

import { canvasAddress, openedAddress } from './reviewedSite.ts';

/** The attribute that decides, on the button that sent the form if it has one, else on the form. */
function holder(form: HTMLFormElement, button: Element | null, name: string, own: string) {
  const on = button?.hasAttribute(own) ? button : form;
  return { on, name: on === form ? name : own, value: on.getAttribute(on === form ? name : own) };
}

export function keepForm(win: Window, form: HTMLFormElement, button: Element | null, reviewed: string): void {
  const canvas = win.location.origin;
  if (holder(form, button, 'method', 'formmethod').value?.toLowerCase() === 'dialog') return;
  const action = holder(form, button, 'action', 'formaction');
  const base = win.document.baseURI;
  const address = action.value || win.location.href;
  const full = openedAddress(address, base, reviewed, canvas);
  if (!full) return;
  const moved = canvasAddress(new URL(address, base).href, reviewed, canvas);
  if (moved) action.on.setAttribute(action.name, moved);
  const target = holder(form, button, 'target', 'formtarget');
  const named = target.value ?? win.document.querySelector('base[target]')?.getAttribute('target');
  if (named && named !== '_self') target.on.setAttribute(target.name, '_self');
}

export function keepForms(win: Window & typeof globalThis, reviewed: string): void {
  const keep = (form: HTMLFormElement, button: Element | null) => {
    try {
      keepForm(win, form, button, reviewed);
    } catch {
      // A form that has made itself strange goes where it says.
    }
  };
  win.addEventListener(
    'submit',
    (event) => keep(event.target as HTMLFormElement, (event as SubmitEvent).submitter),
    true,
  );
  // `submit()` tells nobody, so it's asked first.
  const proto = win.HTMLFormElement.prototype;
  const submit = proto.submit;
  proto.submit = function (this: HTMLFormElement) {
    keep(this, null);
    submit.call(this);
  };
}
