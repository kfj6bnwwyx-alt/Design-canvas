// An image in a document being written, drawn as the reader draws one (`Picture` in Markdown.tsx): a button saying
// where it would come from, and the image only once that's clicked. Opening or pasting a document asks no other site
// for anything.

import type { NodeViewRenderer } from '@tiptap/core';

/** The host an image would come from, for its button. */
export function imageHost(src: string): string {
  try {
    return new URL(src).host;
  } catch {
    return '';
  }
}

function showButton(src: string, alt: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'md-picture';
  button.title = src;
  button.append(`Show image${alt ? `: ${alt}` : ''} `);
  const from = document.createElement('span');
  from.className = 'md-picture-from';
  from.textContent = `from ${imageHost(src)}`;
  button.append(from);
  return button;
}

function picture(src: string, alt: string): HTMLImageElement {
  const img = document.createElement('img');
  // The policy before the address: the request goes as soon as `src` is set.
  img.referrerPolicy = 'no-referrer';
  img.alt = alt;
  img.loading = 'lazy';
  img.src = src;
  return img;
}

export const imageView: NodeViewRenderer = ({ node }) => {
  const dom = document.createElement('span');
  dom.className = 'md-image';
  dom.contentEditable = 'false';
  const src = String(node.attrs.src ?? '');
  const alt = String(node.attrs.alt ?? '');
  const button = showButton(src, alt);
  button.addEventListener('click', (e) => {
    e.preventDefault();
    button.replaceWith(picture(src, alt));
  });
  dom.append(button);
  return {
    dom,
    // The click is the button's, not a selection of the node.
    stopEvent: (e) => e.target === button && (e.type === 'click' || e.type === 'mousedown'),
    ignoreMutation: () => true,
  };
};
