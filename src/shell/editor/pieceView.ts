// Draws a piece of a line kept as written (`mdPiece`): as its characters, or, for a footnote's marker and a reference,
// as the number or the link it is in the document (`drawnPieces.ts`), its characters then in its title and read out. It
// stays one thing that isn't typed into. What it's drawn as depends on the whole document, so it comes to it as a
// decoration.

import { Extension, type NodeViewRenderer } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { MdInline, PieceKind } from '../../shared/markdown.ts';
import { type Drawn, drawnPieces } from './drawnPieces.ts';
import { pieceText } from './pieces.ts';

/** What a piece says it is, pointed at. */
export const PIECE_TITLES: Record<PieceKind, string> = {
  html: 'HTML, kept as written',
  note: 'A footnote, kept as written',
  ref: 'A reference, kept as written',
  short: 'A reference, kept as written',
  titled: 'A link or image with a title, kept as written',
  link: 'A link the canvas doesn’t follow, kept as written',
  image: 'An image the editor doesn’t show, kept as written',
};

const TAGS = { em: 'em', strong: 'strong', del: 'del', link: 'span' } as const;

function element(tag: string, ...inside: (globalThis.Node | string)[]): HTMLElement {
  const el = document.createElement(tag);
  el.append(...inside);
  return el;
}

function inlineDom(node: MdInline): globalThis.Node | string {
  switch (node.t) {
    case 'text':
      return node.text;
    case 'code':
      return element('code', node.text);
    case 'image':
      return node.alt;
    case 'note':
      return element('sup', String(node.n));
    case 'em':
    case 'strong':
    case 'del':
    case 'link':
      return element(TAGS[node.t], ...node.children.map(inlineDom));
    default:
      return ' ';
  }
}

/** The piece's element filled in: its characters, or what it's drawn as. */
function draw(dom: HTMLElement, node: PmNode, drawn: Drawn | null) {
  const kind = node.attrs.kind as PieceKind;
  const md = pieceText(node);
  dom.className = `md-piece md-piece-${kind}${drawn ? ' is-drawn' : ''}`;
  dom.title = drawn ? `${PIECE_TITLES[kind]}: ${md}` : PIECE_TITLES[kind];
  if (!drawn) {
    dom.removeAttribute('role');
    dom.removeAttribute('aria-label');
    dom.replaceChildren(md);
    return;
  }
  const note = drawn.t === 'note';
  dom.replaceChildren(...(note ? [element('sup', String(drawn.n))] : drawn.children.map(inlineDom)));
  dom.setAttribute('role', note ? 'doc-noteref' : 'link');
  dom.setAttribute('aria-label', `${note ? `Footnote ${drawn.n}` : dom.textContent}, written ${md}`);
}

type Specs = readonly { spec?: { drawn?: string } }[];

/** What the decorations on a piece say it's drawn as, as JSON, so an unchanged one isn't drawn again. */
const saidBy = (decorations: Specs): string | null => decorations.find((d) => d.spec?.drawn)?.spec?.drawn ?? null;

export const pieceView: NodeViewRenderer = ({ node, decorations }) => {
  const dom = document.createElement('span');
  dom.contentEditable = 'false';
  let shown = node;
  let said = saidBy(decorations as Specs);
  const drawNow = () => draw(dom, shown, said ? (JSON.parse(said) as Drawn) : null);
  drawNow();
  return {
    dom,
    update: (next, nextDecorations) => {
      if (next.type !== shown.type) return false;
      const nextSaid = saidBy(nextDecorations as Specs);
      if (next.eq(shown) && nextSaid === said) return true;
      shown = next;
      said = nextSaid;
      drawNow();
      return true;
    },
    ignoreMutation: () => true,
  };
};

const decorated = (doc: PmNode): DecorationSet =>
  DecorationSet.create(
    doc,
    drawnPieces(doc).map(({ pos, drawn }) => Decoration.node(pos, pos + 1, {}, { drawn: JSON.stringify(drawn) })),
  );

const key = new PluginKey<DecorationSet>('drawnPieces');

const drawnPlugin = () =>
  new Plugin<DecorationSet>({
    key,
    state: {
      init: (_, state) => decorated(state.doc),
      apply: (tr, was) => (tr.docChanged ? decorated(tr.doc) : was),
    },
    props: { decorations: (state) => key.getState(state) },
  });

export const DrawnPieces = Extension.create({
  name: 'canvasDrawnPieces',
  addProseMirrorPlugins: () => [drawnPlugin()],
});
