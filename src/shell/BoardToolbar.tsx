import type { NewScreen } from '../model/addPages.ts';
import type { StoryScreen } from '../model/storySheet.ts';
import { landingSpot } from './chooserSpot.ts';
import type { BoardDomain, SelectionDomain, ViewDomain } from './domains.ts';
import type { Ready } from './ready.ts';
import { Toolbar } from './Toolbar.tsx';
import { useView } from './useCamera.ts';
import type { SpotFor } from './useSpotOver.ts';

interface BoardToolbarProps {
  ready: Ready;
  view: Pick<
    ViewDomain,
    | 'store'
    | 'viewport'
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
    | 'elementBar'
    | 'toggleElementBar'
    | 'run'
    | 'panels'
  >;
  selection: Pick<SelectionDomain, 'selected'>;
  onAddScreens: (screens: NewScreen[]) => void;
  onAddStories: (screens: StoryScreen[]) => void;
  newScreen: BoardDomain['newScreen'];
}

/** The floating toolbar, which follows the zoom. */
export function BoardToolbar({ ready, view, selection, onAddScreens, onAddStories, newScreen }: BoardToolbarProps) {
  const zoom = useView(view.store).z;
  // Where the screen will land, at the size the form opens on, if that's in view (chooserSpot.ts).
  const spotFor: SpotFor = (form) => {
    const stage = view.viewport.current?.getBoundingClientRect();
    const box = newScreen.landing({ device: ready.active.device });
    const spot = stage && box && landingSpot(box, view.store.get(), stage, form);
    return spot ? { left: stage.left + spot.left, top: stage.top + spot.top } : null;
  };
  return (
    <Toolbar
      ref={view.toolbar}
      tool={view.tool}
      zoom={zoom}
      frames={ready.board.frames}
      device={ready.active.device}
      onAddScreens={onAddScreens}
      onAddStories={onAddStories}
      newScreen={newScreen}
      spotFor={spotFor}
      canTidy={ready.board.frames.length > 1}
      canUndo={view.canUndo}
      canRedo={view.canRedo}
      canZoomToSelection={!!selection.selected}
      hidden={view.uiHidden}
      theme={view.theme}
      themeChoice={view.themeChoice}
      onTheme={view.setThemeChoice}
      onTool={(t) => {
        if (t === 'comment') {
          view.show('comments');
          // Every press: the tool already chosen changes no state.
          view.panels.commentToolOn();
        }
        if (t === 'connect') view.show('connectors');
        view.setTool(t);
      }}
      layers={view.layers}
      onToggleLayer={view.toggleLayer}
      allMotion={view.allMotion}
      onToggleAllMotion={view.toggleAllMotion}
      keepLive={view.keepLive}
      onToggleKeepLive={view.toggleKeepLive}
      elementBar={view.elementBar}
      onToggleElementBar={view.toggleElementBar}
      run={view.run}
    />
  );
}
