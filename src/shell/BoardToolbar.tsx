import type { NewScreen } from './addPages.ts';
import type { BoardDomain, OutlineDomain, SelectionDomain, ViewDomain } from './domains.ts';
import type { Ready } from './ready.ts';
import { Toolbar } from './Toolbar.tsx';
import { useView } from './useCamera.ts';

interface BoardToolbarProps {
  ready: Ready;
  view: Pick<
    ViewDomain,
    | 'store'
    | 'toolbar'
    | 'tool'
    | 'setTool'
    | 'uiHidden'
    | 'canUndo'
    | 'canRedo'
    | 'theme'
    | 'themeChoice'
    | 'setThemeChoice'
    | 'layers'
    | 'show'
    | 'toggleLayer'
    | 'allMotion'
    | 'toggleAllMotion'
    | 'keepLive'
    | 'toggleKeepLive'
    | 'run'
  >;
  selection: Pick<SelectionDomain, 'selected'>;
  outline: Pick<OutlineDomain, 'open' | 'toggle'>;
  onAddScreens: (screens: NewScreen[]) => void;
  newScreen: BoardDomain['newScreen'];
}

/** The floating toolbar, which follows the zoom. */
export function BoardToolbar({ ready, view, selection, outline, onAddScreens, newScreen }: BoardToolbarProps) {
  const zoom = useView(view.store).z;
  return (
    <Toolbar
      ref={view.toolbar}
      tool={view.tool}
      zoom={zoom}
      frames={ready.board.frames}
      device={ready.active.device}
      onAddScreens={onAddScreens}
      onAddAtSize={newScreen.addPageAtSize}
      canTidy={ready.board.frames.length > 1}
      canUndo={view.canUndo}
      canRedo={view.canRedo}
      canZoomToSelection={!!selection.selected}
      hidden={view.uiHidden}
      theme={view.theme}
      themeChoice={view.themeChoice}
      onTheme={view.setThemeChoice}
      onTool={(t) => {
        if (t === 'comment') view.show('comments');
        if (t === 'connect') view.show('connectors');
        view.setTool(t);
      }}
      layers={view.layers}
      onToggleLayer={view.toggleLayer}
      allMotion={view.allMotion}
      onToggleAllMotion={view.toggleAllMotion}
      keepLive={view.keepLive}
      onToggleKeepLive={view.toggleKeepLive}
      outlineOpen={outline.open}
      onToggleOutline={outline.toggle}
      run={view.run}
    />
  );
}
