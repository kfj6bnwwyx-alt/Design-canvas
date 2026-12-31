import { useState } from 'react';
import { deviceOf, type FrameModel, MAX_FRAME_NAME, MAX_VARIANT_NAME } from '../model/board.ts';
import type { HeightSource } from '../model/fit.ts';
import { DEVICES } from '../model/viewport.ts';
import { draftFile, draftSlug } from '../shared/drafts.ts';
import { useAgentName } from './agentName.ts';
import { CopyName } from './CopyName.tsx';
import type { CopyAsk } from './copyAsk.ts';
import { HeightField } from './HeightField.tsx';
import { ReloadIcon } from './icons.tsx';
import { usePageName } from './pageName.ts';
import { RouteTag, type RouteTagProps } from './RouteTag.tsx';
import { useSeenPages } from './seenPages.ts';

interface FrameProps {
  frame: FrameModel;
  /** Its readable name, copyable (SPEC.md section 1b). */
  name: string;
  copySignal: CopyAsk | null;
  host: string;
  connected: boolean;
  /** The param route its page is on, and whether its edits are shared by it. */
  route: RouteTagProps;
  canDelete: boolean;
  onDevice: (name: string) => void;
  onNavigate: (path: string) => void;
  onReady: (ready: boolean) => void;
  /** How tall it's drawn, and what decides that. */
  height: number;
  heightSource: HeightSource;
  /** How long the page is, when it's more than the screen follows. */
  fullHeight: number | undefined;
  /** Give it a height of its own. */
  onHeight: (height: number) => void;
  /** Go back to following the page's height. */
  onFit: () => void;
  onDelete: () => void;
  /** A plain copy beside it (⌘D), or why there can't be one now (duplicates.ts). */
  onDuplicate: (() => void) | string;
  onDuplicateVariant: () => void;
  /** The sizes this screen's page isn't shown at; empty when there are none to add. */
  missingSizes: string[];
  /** Or why they can't be added now (sizeSets.ts). */
  onAddSizes: (() => void) | string;
  onRenameVariant: (name: string) => void;
  onRename: (name: string) => void;
  /** Versions of this page with edits; with more than one, this frame's can be sent on its own. */
  versions: number;
  onSendVersion: () => Promise<void>;
}

/** Properties of the selected frame (screen): its size and the page it shows. */
export function FramePanel(props: FrameProps) {
  const { frame, name, copySignal, height } = props;
  const device = deviceOf(frame);

  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">{frame.variant ? 'Variant' : 'Screen'}</span>
        <span className="dims">
          {device.width}×{height}
        </span>
      </header>
      <CopyName key={name} name={name} signal={copySignal} />
      <NameGroup {...props} />
      <PageGroup {...props} />
      <SizeGroup {...props} />
      <HandoffGroup {...props} />
      <FrameFoot {...props} />
    </section>
  );
}

/** A screen's own name, or a variant's: the two are kept apart on the frame. */
function NameGroup({ frame, onRename, onRenameVariant }: Pick<FrameProps, 'frame' | 'onRename' | 'onRenameVariant'>) {
  if (frame.variant) {
    return (
      <div className="group">
        <h3>Name</h3>
        <label className="field wide">
          <input
            value={frame.variant.name}
            onChange={(e) => onRenameVariant(e.target.value)}
            maxLength={MAX_VARIANT_NAME}
            spellCheck={false}
            aria-label="Variant name"
          />
        </label>
        <p className="hint">Edits made here stay in this variant: they don't reach other screens.</p>
      </div>
    );
  }
  return (
    <div className="group">
      <h3>Name</h3>
      <label className="field wide">
        <input
          value={frame.name ?? ''}
          placeholder="Name of screen"
          onChange={(e) => onRename(e.target.value)}
          maxLength={MAX_FRAME_NAME}
          spellCheck={false}
          aria-label="Name of screen"
        />
      </label>
    </div>
  );
}

function SizeGroup({
  frame,
  height,
  heightSource,
  fullHeight,
  onDevice,
  onHeight,
  onFit,
  missingSizes,
  onAddSizes,
}: Pick<
  FrameProps,
  'frame' | 'height' | 'heightSource' | 'fullHeight' | 'onDevice' | 'onHeight' | 'onFit' | 'missingSizes' | 'onAddSizes'
>) {
  return (
    <div className="group">
      <h3>Size</h3>
      <label className="field wide">
        <select value={frame.device} onChange={(e) => onDevice(e.target.value)} aria-label="Screen size">
          {DEVICES.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name} {d.width}
            </option>
          ))}
        </select>
      </label>
      <HeightField
        key={height}
        height={height}
        source={heightSource}
        full={fullHeight}
        onHeight={onHeight}
        onFit={onFit}
      />
      {missingSizes.length > 0 && (
        <button
          type="button"
          className="text-btn"
          onClick={() => typeof onAddSizes === 'function' && onAddSizes()}
          disabled={typeof onAddSizes === 'string'}
          title={
            typeof onAddSizes === 'string'
              ? onAddSizes
              : `Show this page at ${missingSizes.join(', ')} beside it; they move with it as a set`
          }
        >
          Add other sizes
        </button>
      )}
    </div>
  );
}

function DraftHint({ path }: { path: string }) {
  const slug = draftSlug(path);
  if (!slug) return null;
  return (
    <p className="hint draft-hint">
      A draft, not in your app yet. Double-click text to change it. It's kept in <code>{draftFile(slug)}</code>. Comment
      with @Claude to change more, or ask Claude to build it for real.
    </p>
  );
}

function PageGroup({
  frame,
  host,
  connected,
  route,
  onNavigate,
}: Pick<FrameProps, 'frame' | 'host' | 'connected' | 'route' | 'onNavigate'>) {
  // The parent keys the panel by frame and path, so the draft starts fresh when either changes.
  const [draft, setDraft] = useState(frame.path);
  const seenPages = useSeenPages();
  return (
    <div className="group">
      <h3>Page</h3>
      <form
        className="field wide page-field"
        onSubmit={(e) => {
          e.preventDefault();
          onNavigate(draft);
        }}
      >
        <span
          className={`dot${connected ? ' on' : ''}`}
          title={connected ? `Connected to ${host}` : 'Waiting for the page'}
        />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
          aria-label="Page path"
          list="seen-pages"
          title={host}
        />
        <button
          type="button"
          className="icon"
          onClick={() => onNavigate(draft)}
          title="Load / reload"
          aria-label="Reload"
        >
          <ReloadIcon />
        </button>
        <datalist id="seen-pages">
          {seenPages.map((page) => (
            <option key={page} value={page} />
          ))}
        </datalist>
      </form>
      <RouteTag {...route} />
      <DraftHint path={frame.path} />
    </div>
  );
}

/** What tells the agent this screen is done, and sending its version on its own. */
function HandoffGroup({
  frame,
  versions,
  onReady,
  onSendVersion,
}: Pick<FrameProps, 'frame' | 'versions' | 'onReady' | 'onSendVersion'>) {
  const agent = useAgentName();
  const nameOf = usePageName();
  return (
    <div className="group">
      <h3>Handoff</h3>
      <label className="check-row" title={`Tells ${agent} this screen is signed off for building`}>
        <input type="checkbox" checked={!!frame.ready} onChange={(e) => onReady(e.target.checked)} />
        Ready for dev
      </label>
      {versions > 1 && (
        <>
          <button type="button" className="primary wide" onClick={onSendVersion}>
            Send this version to Claude
          </button>
          <p className="hint">The other versions of {nameOf(frame.path)} are kept but marked not chosen.</p>
        </>
      )}
    </div>
  );
}

function FrameFoot({
  frame,
  canDelete,
  onDelete,
  onDuplicate,
  onDuplicateVariant,
}: Pick<FrameProps, 'frame' | 'canDelete' | 'onDelete' | 'onDuplicate' | 'onDuplicateVariant'>) {
  return (
    <footer className="panel-foot">
      <button
        type="button"
        className="text-btn"
        onClick={() => typeof onDuplicate === 'function' && onDuplicate()}
        disabled={typeof onDuplicate === 'string'}
        title={typeof onDuplicate === 'string' ? onDuplicate : 'Copy this screen beside it  ⌘D'}
      >
        Duplicate
      </button>
      <button
        type="button"
        className="text-btn"
        onClick={onDuplicateVariant}
        title="Copy this screen with its edits, to try another version side by side"
      >
        Duplicate as variant
      </button>
      <button
        type="button"
        className="text-btn danger"
        onClick={onDelete}
        disabled={!canDelete}
        title={
          !canDelete
            ? 'The last screen stays'
            : frame.variant
              ? 'Discard this variant and its edits  ⌫'
              : 'Delete screen  ⌫'
        }
      >
        {frame.variant ? 'Discard variant' : 'Delete screen'}
      </button>
    </footer>
  );
}
