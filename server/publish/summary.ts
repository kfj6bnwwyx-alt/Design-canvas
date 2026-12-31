// What `canvas publish` tells the person: what will be copied out, before anything is, and how to look at it after.

import { type Board, frameLabel } from '../../src/model/board.ts';
import { screenSize } from '../../src/model/publishedBoard.ts';
import { BOARD_ATTRIBUTE, PUBLISHED_INSPECTOR } from '../../src/shared/published.ts';
import { plural } from '../../src/shared/text.ts';
import { describeLeftOut, type LeftOut } from './hidden.ts';
import { describePrivate, type LeftPrivate } from './private.ts';
import { describePlan, type Plan } from './sources.ts';
import { describeUnsent, type UnsentLine } from './unsentSummary.ts';

export interface SummaryInput {
  out: string;
  title: string;
  board: Board;
  plans: Map<string, Plan>;
  threads: number;
  /** How many documents will be published: those with a card on the board that could be read. */
  docs: number;
  /** How many of the project's own images those documents show, which are copied beside the board. */
  images?: number;
  /** How many files of the app the drafts link, copied beside the board. */
  appFiles?: number;
  /** Where in the app they came from. */
  appPaths?: string[];
  /** SVGs of the app put inside drafts and stylesheets. */
  appSvgs?: string[];
  issues?: string;
  notices: string[];
  /** With `--without-hidden`: what that left out. */
  left?: LeftOut;
  /** With `--unsent-edits`: where they were shown. */
  unsent?: UnsentLine;
}

function screenLines(board: Board, plans: Map<string, Plan>): string[] {
  return board.frames.map((f) => {
    const plan = plans.get(f.id);
    const how = plan ? describePlan(plan, screenSize(f)) : 'not shown';
    return `  ${frameLabel(f)} ${f.path}\n      ${how}`;
  });
}

const SHOWN_PATHS = 8;

const shownPaths = (paths: string[]) => {
  const more = paths.length > SHOWN_PATHS ? `, and ${paths.length - SHOWN_PATHS} more` : '';
  return `${paths.slice(0, SHOWN_PATHS).join(', ')}${more}`;
};

const appSvgsLine = (paths: string[]): string =>
  `${plural(paths.length, 'SVG image')} of the app (${shownPaths(paths)}) ` +
  `${paths.length === 1 ? 'is' : 'are'} put inside the drafts that show them, and public with them. `;

/** The files of the app copied for drafts: how many, from where, and that they're public. */
function appFilesLine(count: number, paths: string[]): string {
  return (
    `${plural(count, 'file')} of the app that drafts link (stylesheets, images and fonts: ${shownPaths(paths)}) ` +
    'are copied from the dev server beside the board, in app/, and are public with it. '
  );
}

/** What will be published, said before anything is written. */
export function describePublish(s: SummaryInput): string {
  const { board } = s;
  const counts = [
    plural(board.frames.length, 'screen'),
    plural(board.notes.length, 'note'),
    ...(board.headings?.length ? [plural(board.headings.length, 'heading')] : []),
    plural(s.docs, 'document'),
    ...(s.images ? [`${plural(s.images, 'image')} from the project in them`] : []),
    plural(board.connectors.length, 'line'),
    plural(s.threads, 'comment thread'),
  ].join(', ');
  const issues = s.issues ? `\nComments from people looking at it go to ${s.issues}/issues.` : '';
  const notices = s.notices.map((n) => `\nNote: ${n}`).join('');
  const hidden = s.left
    ? ` ${describeLeftOut(s.left)}`
    : ' Notes and documents marked Hide from AI are published too: --without-hidden leaves them out.';
  return (
    `\nPublishing “${s.title}” to ${s.out}\n\n${screenLines(board, s.plans).join('\n')}\n\n${counts}.${issues}${notices}\n\n` +
    'It’s public: anyone with the folder’s address can read all of it, every note, document, line and comment thread ' +
    `with the names on them included.${hidden} ` +
    'What pages mark private, and what .canvas/private.json names, is covered in pictures and left out of drafts, ' +
    'elements and comments; fields are shown with nothing in them; an address goes without the values in its query, unless its page is framed live. ' +
    'Anything else a page shows is published as it is. ' +
    'A document’s frontmatter goes out as its title and about lines only. Only documents with a card on ' +
    'the board are published; the rest of .canvas/docs/ isn’t. ' +
    `${s.images ? 'The project’s images those documents show are copied beside the board, and are public with it. ' : ''}` +
    `${s.appFiles ? appFilesLine(s.appFiles, s.appPaths ?? []) : ''}` +
    `${s.appSvgs?.length ? appSvgsLine(s.appSvgs) : ''}` +
    `${s.unsent ? describeUnsent(s.unsent) : 'Edits not yet sent to Claude aren’t published: --unsent-edits shows them on pictures and drafts.'}\n`
  );
}

export interface DoneInput {
  out: string;
  site?: string;
  /** Whether the inspector was built, so drafts and tagged sites can be inspected. */
  inspector: boolean;
  /** Whether what records a picture's elements was built. Without it pictures can't be inspected. Taken as built if left out. */
  capture?: boolean;
  /** What was left out as private. */
  left?: LeftPrivate;
  /** Screens that couldn't be shown, by label, with why. */
  notShown: string[];
}

const SITE_TAG = `<script src="<board address>/${PUBLISHED_INSPECTOR}" ${BOARD_ATTRIBUTE}="<board origin>" defer></script>`;

function siteHint(site: string | undefined, inspector: boolean): string {
  if (!site || !inspector) return '';
  return (
    `\nTo let people inspect ${site} on the board, add this to its pages, with the address you put this folder at ` +
    `(e.g. https://you.github.io/board) and its origin (https://you.github.io):\n\n  ${SITE_TAG}\n\n` +
    'It does nothing unless the page is framed by a board at that origin.\n'
  );
}

/** What was published, and how to look at it. */
export function describeDone(d: DoneInput): string {
  const missing = d.notShown.length ? `\nNot shown:\n${d.notShown.map((n) => `  ${n}`).join('\n')}\n` : '';
  const noInspector = d.inspector ? '' : '\nThe inspector isn’t built, so nothing on this board can be inspected.\n';
  const noCapture =
    d.capture === false
      ? '\nThe picture recorder isn’t built, so the pictures on this board can’t be inspected.\n'
      : '';
  return (
    `\nPublished to ${d.out}\n${missing}${noInspector}${noCapture}${d.left ? describePrivate(d.left) : ''}\n` +
    `Look at it here first: npx serve ${d.out}, then open the address it prints. Put the folder on any static ` +
    'host, GitHub Pages included, to share it.\n' +
    siteHint(d.site, d.inspector)
  );
}
