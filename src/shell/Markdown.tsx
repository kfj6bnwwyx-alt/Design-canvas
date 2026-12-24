// A document's Markdown shown as React elements built from the parsed tree, never as an HTML string. The published
// viewer imports this too, so it leans on nothing but its own stylesheet.

import { Component, Fragment, type ReactNode, useContext, useState } from 'react';
import {
  isRemoteImage,
  type MdAlign,
  type MdBlock,
  type MdInline,
  type MdItem,
  type MdNote,
} from '../shared/markdown.ts';
import { ProjectImages } from './markdownImages.ts';
import { idOfHref, jumpTo } from './markdownJump.ts';
import { useBlocks } from './markdownReading.ts';
import './Markdown.css';

function Inlines({ nodes }: { nodes: MdInline[] }) {
  return (
    <>
      {nodes.map((n, i) => (
        // The tree never changes in place, so a position is a stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <Inline key={i} node={n} />
      ))}
    </>
  );
}

function Inline({ node }: { node: MdInline }): ReactNode {
  switch (node.t) {
    case 'text':
      return node.text;
    case 'code':
      return <code>{node.text}</code>;
    case 'em':
      return (
        <em>
          <Inlines nodes={node.children} />
        </em>
      );
    case 'strong':
      return (
        <strong>
          <Inlines nodes={node.children} />
        </strong>
      );
    case 'del':
      return (
        <del>
          <Inlines nodes={node.children} />
        </del>
      );
    case 'link':
      return (
        <Link href={node.href}>
          <Inlines nodes={node.children} />
        </Link>
      );
    case 'image':
      return <Picture src={node.src} alt={node.alt} />;
    // Only what the editor reads has one (`parseForEditor`), and nothing here draws that.
    case 'piece':
      return node.md;
    case 'br':
      return <br />;
    case 'note':
      return (
        <sup className="md-fnref" data-md-id={noteRefId(node.id, node.k)}>
          <Link href={`#${noteId(node.id)}`} label={`Footnote ${node.n}`}>
            {node.n}
          </Link>
        </sup>
      );
  }
}

/** Where a footnote is at the foot of the document, and where its `k`th marker is: ids the links within it go to. */
const noteId = (id: string) => `fn:${id}`;
const noteRefId = (id: string, k: number) => (k === 1 ? `fnref:${id}` : `fnref:${id}:${k}`);

/** A link: another site's in a new tab, or one within the document (`#id`), which scrolls to where it points. */
function Link({ href, label, children }: { href: string; label?: string; children: ReactNode }) {
  if (!href.startsWith('#')) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  return (
    <a
      href={href}
      aria-label={label}
      onClick={(e) => {
        // Not the address bar's own `#`, which the board has no use for.
        e.preventDefault();
        jumpTo(e.currentTarget.closest('.md'), idOfHref(href));
      }}
    >
      {children}
    </a>
  );
}

/**
 * An image from another site, loaded only when the person asks. Showing it at once would ask that site for it the
 * moment a document is drawn, and an address can carry anything: a document Claude wrote after reading a hostile page
 * could send what it knows that way with nobody clicking.
 */
function Picture({ src, alt }: { src: string; alt: string }) {
  if (!isRemoteImage(src)) return <ProjectPicture path={src} alt={alt} />;
  return <RemotePicture src={src} alt={alt} />;
}

/**
 * An image of the project's own. Where the page can reach the project's files (the canvas) it's drawn at once, since it
 * asks no other site for anything; where it can't (a published board), or the file isn't there, its alt text is shown.
 */
function ProjectPicture({ path, alt }: { path: string; alt: string }) {
  const urlOf = useContext(ProjectImages);
  const [failed, setFailed] = useState(false);
  const src = urlOf?.(path);
  if (!src || failed) return <span className="md-picture-alt">{alt}</span>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}

function RemotePicture({ src, alt }: { src: string; alt: string }) {
  const [shown, setShown] = useState(false);
  if (shown) return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" />;
  return (
    <button type="button" className="md-picture" title={src} onClick={() => setShown(true)}>
      Show image{alt ? `: ${alt}` : ''} <span className="md-picture-from">from {new URL(src).host}</span>
    </button>
  );
}

const HEADINGS = { 1: 'h1', 2: 'h2', 3: 'h3', 4: 'h4', 5: 'h5', 6: 'h6' } as const;

function Item({ item }: { item: MdItem }) {
  return (
    <li className={item.checked === null ? undefined : 'md-task'}>
      {item.checked === null ? null : <input type="checkbox" checked={item.checked} disabled readOnly />}
      <Blocks blocks={item.children} />
    </li>
  );
}

function List({ block }: { block: Extract<MdBlock, { t: 'list' }> }) {
  const items = block.items.map((item, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the tree never changes in place
    <Item key={i} item={item} />
  ));
  return block.ordered ? <ol start={block.start}>{items}</ol> : <ul>{items}</ul>;
}

/** The marks at the end of a note that lead back to where it was cited, one for each time. */
function Backlinks({ note }: { note: MdNote }) {
  return Array.from({ length: note.refs }, (_, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: one for each citation, in order
    <Link key={i} href={`#${noteRefId(note.id, i + 1)}`} label={`Back to where footnote ${note.n} is cited`}>
      {i === 0 ? '↩' : `↩${i + 1}`}
    </Link>
  ));
}

function Note({ note }: { note: MdNote }) {
  const last = note.children.at(-1);
  const before = last?.t === 'paragraph' ? note.children.slice(0, -1) : note.children;
  return (
    <li data-md-id={noteId(note.id)}>
      <Blocks blocks={before} />
      <p>
        {last?.t === 'paragraph' && <Inlines nodes={last.children} />} <Backlinks note={note} />
      </p>
    </li>
  );
}

function Notes({ items }: { items: MdNote[] }) {
  return (
    <section className="md-notes" aria-label="Footnotes">
      <ol>
        {items.map((note) => (
          <Note key={note.id} note={note} />
        ))}
      </ol>
    </section>
  );
}

const alignStyle = (a: MdAlign) => (a ? { textAlign: a } : undefined);

function Table({ block }: { block: Extract<MdBlock, { t: 'table' }> }) {
  const cell = (c: MdInline[], i: number, Tag: 'th' | 'td') => (
    <Tag key={i} style={alignStyle(block.align[i] ?? null)}>
      <Inlines nodes={c} />
    </Tag>
  );
  return (
    <div className="md-table">
      <table>
        <thead>
          <tr>{block.head.map((c, i) => cell(c, i, 'th'))}</tr>
        </thead>
        <tbody>
          {block.rows.map((row, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the tree never changes in place
            <tr key={r}>{row.map((c, i) => cell(c, i, 'td'))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ block }: { block: MdBlock }): ReactNode {
  switch (block.t) {
    case 'heading': {
      const Tag = HEADINGS[block.depth];
      return (
        <Tag data-md-id={block.id}>
          <Inlines nodes={block.children} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p>
          <Inlines nodes={block.children} />
        </p>
      );
    case 'code':
      return (
        <pre>
          <code data-lang={block.lang || undefined}>{block.text}</code>
        </pre>
      );
    case 'quote':
      return (
        <blockquote>
          <Blocks blocks={block.children} />
        </blockquote>
      );
    case 'list':
      return <List block={block} />;
    case 'table':
      return <Table block={block} />;
    // Only what the editor reads has one, and nothing here draws that.
    case 'html':
      return <p>{block.md}</p>;
    case 'hr':
      return <hr />;
    case 'notes':
      return <Notes items={block.items} />;
  }
}

function Blocks({ blocks }: { blocks: MdBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the tree never changes in place
        <Fragment key={i}>
          <BlockView block={b} />
        </Fragment>
      ))}
    </>
  );
}

function Rendered({ text, className }: { text: string; className: string }) {
  const { blocks, reading } = useBlocks(text);
  return (
    <div className={className} aria-busy={reading || undefined}>
      <Blocks blocks={blocks} />
    </div>
  );
}

interface GuardProps {
  text: string;
  className: string;
  children: ReactNode;
}

/**
 * Parsing never throws, but drawing what it returned still could. If it does, this shows the document's text as it
 * was written, here, instead of the error climbing to the app's own boundary and replacing the whole board, or
 * blanking the published viewer, which has none.
 */
class Guard extends Component<GuardProps, { failed: string | null }> {
  state = { failed: null as string | null };

  static getDerivedStateFromError() {
    return { failed: 'failed' };
  }

  componentDidUpdate(prev: GuardProps) {
    // A new text gets another try.
    if (prev.text !== this.props.text && this.state.failed) this.setState({ failed: null });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <pre className={`${this.props.className} md-plain`}>{this.props.text}</pre>;
  }
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const classes = className ? `md ${className}` : 'md';
  return (
    <Guard text={text} className={classes}>
      <Rendered text={text} className={classes} />
    </Guard>
  );
}
