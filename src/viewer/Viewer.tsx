import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { OutlinePanel } from '../shell/OutlinePanel.tsx';
import { focusOutlineToggle } from '../shell/outlineKeys.ts';
import { StepThroughAt } from '../shell/StepThrough.tsx';
import { useCamera, useView } from '../shell/useCamera.ts';
import { quotedLink } from './commentDraft.ts';
import { DocReader } from './DocReader.tsx';
import { panelFor, pictureNote } from './elementPanel.ts';
import { screenOfThread } from './followedPins.ts';
import { viewerKeyActions } from './keyActions.ts';
import { boardKeyRuns, type ViewerKey } from './keys.ts';
import { noticeText } from './noticeText.ts';
import { numberThreads } from './pinSpots.ts';
import { screenRegistry } from './registry.ts';
import { ToolSwitch } from './ToolSwitch.tsx';
import { TopBar } from './TopBar.tsx';
import { openCount, orderThreads } from './threadOrder.ts';
import { commentOff, shieldFor, toolOffered } from './tools.ts';
import { useBoardClicks } from './useBoardClicks.ts';
import { useBoardKeys } from './useBoardKeys.ts';
import { useInspecting } from './useInspecting.ts';
import { useNotice } from './useNotice.ts';
import { useOpenDoc } from './useOpenDoc.ts';
import { useOpenScreen } from './useOpenScreen.ts';
import { usePictureTool } from './usePictureTool.ts';
import { usePins } from './usePins.ts';
import { useViewerFocus } from './useViewerFocus.ts';
import { useViewerOutline } from './useViewerOutline.ts';
import { useViewerState } from './useViewerState.ts';
import { useViewerSteps } from './useViewerSteps.ts';
import { useViewerZoom } from './useViewerZoom.ts';
import { ViewerPopover } from './ViewerPopover.tsx';
import { ViewerSide } from './ViewerSide.tsx';
import { ViewerStage } from './ViewerStage.tsx';
import { chosenScreen } from './viewerFocus.ts';
import { escapeStep, type ViewerTool } from './viewerState.ts';

/** Wide enough that the list beside the board leaves room for the board. */
const ROOMY = 900;

/** The board, the bar over it and the panel beside it. */
export function Viewer({ published }: { published: PublishedBoard }) {
  const viewport = useRef<HTMLElement>(null);
  const camera = useCamera(viewport, () => 0);
  const view = useView(camera.store);
  const state = useViewerState();
  const { openScreen, setOpenScreen, askToOpen } = useOpenScreen(published.sources);
  const [commentsOpen, setCommentsOpen] = useState(
    () => innerWidth >= ROOMY && published.threads.some((t) => !t.resolved),
  );
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [copySignal, setCopySignal] = useState(0);
  const notice = useNotice();
  const docs = useOpenDoc();
  const frames = published.board.frames;
  const outline = useViewerOutline(published, camera, docs.open);
  const { zoom, fitAll } = useViewerZoom(camera, published.board);

  const numbers = useMemo(() => numberThreads(published.threads), [published.threads]);
  const ordered = useMemo(() => orderThreads(published.threads, numbers), [published.threads, numbers]);

  useEffect(() => {
    document.title = `${published.title} · Canvas`;
  }, [published.title]);

  const chooseTool = useCallback(
    (tool: ViewerTool) => {
      const offered = toolOffered(tool, published.issues);
      state.setTool(offered);
      notice.clear();
      if (offered !== 'look') setOpenScreen(null);
    },
    [state, notice, published.issues, setOpenScreen],
  );

  const {
    step,
    canStep,
    toggle: toggleSteps,
    showScreen,
  } = useViewerSteps({
    published,
    entries: outline.entries,
    stage: viewport,
    camera,
    selected: chosenScreen(openScreen, state.element) ?? outline.pickedId,
    closeOthers: () => {
      docs.close();
      state.setDraft(null);
      setOpenScreen(null);
    },
    mark: outline.mark,
  });

  // Keys come from the board and, forwarded, from screens; the hook below answers both through this.
  const runKey = useRef<(key: ViewerKey) => void>(() => {});
  const inspecting = useInspecting({
    published,
    state,
    registry: screenRegistry,
    viewport,
    setView: camera.setView,
    stepping: step.open,
    runKey: (key) => runKey.current(key),
    setSpaceHeld,
    onInspected: () => notice.clear(),
  });
  const { bridge, pages, pinRects, clearElement } = inspecting;
  const { send } = bridge;
  // The open screen, or the one an element was picked in, scrolls with the wheel; the rest pan.
  useViewerFocus(chosenScreen(openScreen, state.element), send, bridge.links);
  const pictures = usePictureTool({
    published,
    state,
    notice,
    clearElement,
    deselectScreen: useCallback((screen: string) => send(screen, { type: 'deselect' }), [send]),
  });
  // A picked element is walked by whoever drew it: its screen's inspector, or the board for a picture.
  const walk = (to: 'select-parent' | 'select-child') =>
    state.element?.from === 'picture' ? pictures.walk(to) : inspecting.walk(to);

  const leave = () => {
    const step = escapeStep(state, openScreen);
    if (step === 'draft') state.setDraft(null);
    else if (step === 'element') clearElement();
    else if (step === 'screen') setOpenScreen(null);
    else if (step === 'thread') state.selectThread(null);
  };
  const keyActions = viewerKeyActions({
    zoom,
    fitAll,
    leave,
    chooseTool,
    walk,
    copyName: () => state.element && setCopySignal((n) => n + 1),
    stepThrough: toggleSteps,
  });
  // While a document is open its dialog has the keys: the board's would zoom or change the tool behind it.
  const run = (key: ViewerKey) => {
    if (!docs.openDoc) keyActions[key]();
    else if (key === 'leave') docs.close();
  };
  // While stepping, nothing from a screen's page does anything, and the board's own keys do nothing.
  runKey.current = (key) => {
    if (!step.open) run(key);
  };
  const boardKey = useRef<(key: ViewerKey) => boolean>(() => true);
  boardKey.current = (key) => {
    const what = boardKeyRuns(key, step.open, docs.openDoc !== null);
    if (what === 'run') run(key);
    return what !== 'step';
  };
  useBoardKeys(boardKey);

  const placed = usePins({ published, numbers, pages, pinRects, thread: state.thread, camera, viewport });
  const clicks = useBoardClicks({
    published,
    state,
    notice,
    pictures,
    pages,
    noInspector: useCallback((screen: string) => bridge.bare.has(screen), [bridge.bare]),
    askToOpen,
    clearElement,
    showComments: useCallback(() => setCommentsOpen(true), []),
  });
  const { setDraft } = state;
  const closeDraft = useCallback(() => setDraft(null), [setDraft]);

  const shieldOf = (id: string) =>
    shieldFor(state.tool, published.sources[id], id in bridge.links, openScreen === id, pictures.recorded(id));

  const noticeOf = (id: string) =>
    notice.current?.screen === id
      ? noticeText(notice.current, {
          linked: id in bridge.links,
          bare: bridge.bare.has(id),
          source: published.sources[id],
          recorded: pictures.recorded(id),
        })
      : null;

  const panel = panelFor(state.element, frames, published.sources);
  const saved = pictureNote(state.element, published.sources, pictures.cut);

  return (
    <div className="viewer">
      <p className="visually-hidden" role="status">
        {panel ? `Inspecting ${panel.label}, ${panel.size}` : ''}
      </p>
      <TopBar
        title={published.title}
        publishedAt={published.publishedAt}
        tools={<ToolSwitch tool={state.tool} commentOff={commentOff(published.issues)} onTool={chooseTool} />}
        zoom={view.z}
        openThreads={openCount(published.threads)}
        commentsOpen={commentsOpen}
        onZoomOut={() => zoom('zoom-out')}
        onZoomIn={() => zoom('zoom-in')}
        onFit={fitAll}
        onToggleComments={() => setCommentsOpen((o) => !o)}
        outlineOpen={outline.open}
        onToggleOutline={() => outline.setOpen(!outline.open)}
        stepping={step.open}
        canStep={canStep}
        onStepThrough={toggleSteps}
      />
      <div className="viewer-main">
        <div className="stage-wrap">
          <ViewerStage
            inert={step.open}
            published={published}
            viewport={viewport}
            view={view}
            setView={camera.setView}
            registry={screenRegistry}
            pictures={pictures.view}
            tool={state.tool}
            openScreen={openScreen}
            shieldOf={shieldOf}
            noticeOf={noticeOf}
            onShield={clicks.onShield}
            onFrameLoad={bridge.frameLoaded}
            onBackgroundClick={clicks.onBackgroundClick}
            onUnheard={clicks.onUnheard}
            spaceHeld={spaceHeld}
            numbers={numbers}
            pages={pages}
            pinRects={pinRects}
            selectedThread={state.thread}
            onSelectThread={clicks.onPin}
            onOpenDoc={docs.open}
            onCommentDoc={clicks.onDoc}
            overlay={
              <ViewerPopover
                published={published}
                draft={state.draft}
                view={view}
                viewport={viewport}
                onClose={closeDraft}
              />
            }
          />
          {outline.open && (
            <OutlinePanel
              entries={outline.entries}
              selectedId={outline.pickedId}
              onPick={outline.pick}
              onClose={() => {
                outline.setOpen(false);
                focusOutlineToggle();
              }}
            />
          )}
          {/* Not modal: the bar above and the panel beside stay usable, and the board behind is inert. */}
          {step.open && <StepThroughAt step={step} store={camera.store} modal={false} />}
        </div>
        {docs.openDoc && published.docs[docs.openDoc.slug] && (
          <DocReader
            slug={docs.openDoc.slug}
            doc={published.docs[docs.openDoc.slug]}
            comment={quotedLink(published, docs.openDoc)}
            onClose={docs.close}
          />
        )}
        <ViewerSide
          panel={panel}
          saved={saved}
          copySignal={copySignal}
          onParent={() => walk('select-parent')}
          onChild={() => walk('select-child')}
          onClearElement={clearElement}
          commentsOpen={commentsOpen}
          threads={ordered}
          numbers={numbers}
          placed={placed}
          selectedThread={state.thread}
          onSelectThread={(thread) => {
            state.selectThread(thread);
            if (thread) showScreen(screenOfThread(published, numbers, pages, pinRects.get(), thread));
          }}
        />
      </div>
    </div>
  );
}
