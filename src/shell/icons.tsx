// 16px stroke icons, drawn in currentColor.
import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const CursorIcon = () => (
  <Icon>
    <path d="M4 2.5v10l2.8-2.6 1.9 4.1 1.6-.7-1.9-4.1H12L4 2.5z" />
  </Icon>
);

export const HandIcon = () => (
  <Icon>
    <path d="M5.5 8V3.5a1 1 0 0 1 2 0V7.5M7.5 7V2.8a1 1 0 0 1 2 0V7.5M9.5 7.5V3.8a1 1 0 0 1 2 0v5.4c0 2.6-1.8 4.3-4.2 4.3-1.6 0-2.6-.8-3.4-2.1L2.6 9a1 1 0 0 1 1.6-1.2l1.3 1.4" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon>
    <path d="M5 3.5v9l7-4.5-7-4.5z" />
  </Icon>
);

export const CommentIcon = () => (
  <Icon>
    <path d="M3 12.8V4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5A1.5 1.5 0 0 1 11.5 11H5.2L3 12.8z" />
  </Icon>
);

export const ComponentsIcon = () => (
  <Icon>
    <path d="M8 2.2 10.2 4.4 8 6.6 5.8 4.4zM8 9.4l2.2 2.2L8 13.8l-2.2-2.2zM4.4 5.8 6.6 8l-2.2 2.2L2.2 8zM11.6 5.8 13.8 8l-2.2 2.2L9.4 8z" />
  </Icon>
);

export const ReloadIcon = () => (
  <Icon>
    <path d="M12.5 8a4.5 4.5 0 1 1-1.4-3.3M12.5 2.5v3h-3" />
  </Icon>
);

export const ParentIcon = () => (
  <Icon>
    <path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7" />
  </Icon>
);

export const ResetIcon = () => (
  <Icon>
    <path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3M3.5 2.5v3h3" />
  </Icon>
);

export const LinkIcon = () => (
  <Icon>
    <path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1" />
  </Icon>
);

export const CopyIcon = () => (
  <Icon>
    <rect x="5.5" y="5.5" width="7" height="7" rx="1.5" />
    <path d="M10.5 5.5v-1A1.5 1.5 0 0 0 9 3H4.5A1.5 1.5 0 0 0 3 4.5V9a1.5 1.5 0 0 0 1.5 1.5h1" />
  </Icon>
);

/** A window with its left or right part marked: the panel on that side. */
export const LeftPanelIcon = () => (
  <Icon>
    <path d="M3 3h10v10H3zM6.5 3v10" />
  </Icon>
);

export const RightPanelIcon = () => (
  <Icon>
    <path d="M3 3h10v10H3zM9.5 3v10" />
  </Icon>
);

export const ClockIcon = () => (
  <Icon>
    <path d="M13.5 8a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0zM8 5v3l2 1.5" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </Icon>
);

export const FrameIcon = () => (
  <Icon>
    <path d="M5 2.5v11M11 2.5v11M2.5 5h11M2.5 11h11" />
  </Icon>
);

export const PagesIcon = () => (
  <Icon>
    <path d="M5.5 5.5h8v8h-8zM2.5 10.5v-8h8" />
  </Icon>
);

export const StatesIcon = () => (
  <Icon>
    <path d="M2.5 3h11v4h-11zM2.5 9.5h11v4h-11z" />
  </Icon>
);

export const DraftIcon = () => (
  <Icon>
    <path d="M9 3H3v10h10V7" />
    <path d="m7 9 6-6 1 1-6 6-1.5.5z" />
  </Icon>
);

export const UndoIcon = () => (
  <Icon>
    <path d="M6 3.5 3 6.5l3 3" />
    <path d="M3 6.5h6.5a3 3 0 0 1 0 6H7" />
  </Icon>
);

export const RedoIcon = () => (
  <Icon>
    <path d="m10 3.5 3 3-3 3" />
    <path d="M13 6.5H6.5a3 3 0 0 0 0 6H9" />
  </Icon>
);

export const EyeIcon = () => (
  <Icon>
    <path d="M1.8 8s2.3-4.2 6.2-4.2S14.2 8 14.2 8s-2.3 4.2-6.2 4.2S1.8 8 1.8 8z" />
    <circle cx="8" cy="8" r="1.8" />
  </Icon>
);

export const NoteIcon = () => (
  <Icon>
    <rect x="3" y="4" width="10" height="8" rx="2" transform="rotate(-15 8 8)" />
    <path d="M5.8 7.6l4-1.1M6.4 9.8l2.6-.7" />
  </Icon>
);

export const HeadingIcon = () => (
  <Icon>
    <path d="M4 3.5v9M12 3.5v9M4 8h8" />
  </Icon>
);

export const DocIcon = () => (
  <Icon>
    <path d="M4 2.5h5.5L12 5v8.5H4z" />
    <path d="M9.5 2.5V5H12M6 8h4M6 10.5h4" />
  </Icon>
);

export const ConnectorIcon = () => (
  <Icon>
    <circle cx="3.5" cy="12.5" r="1.5" />
    <circle cx="12.5" cy="3.5" r="1.5" />
    <path d="M4.6 11.4l6.8-6.8" />
  </Icon>
);

export const DrawScreenIcon = () => (
  <Icon>
    <path d="M13.5 7V3.5a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H7M11.5 9.5v5M9 12h5" />
  </Icon>
);

export const TidyIcon = () => (
  <Icon>
    <rect x="2.5" y="4" width="3" height="8" rx=".5" />
    <rect x="6.5" y="4" width="3" height="8" rx=".5" />
    <rect x="10.5" y="4" width="3" height="8" rx=".5" />
  </Icon>
);

export const AskIcon = () => (
  <Icon>
    <path d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12 6.6 8.4 3 7l3.6-1.4L8 2zM12.5 11l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4z" />
  </Icon>
);

/** Sliders: the rest of an element's controls. */
export const ControlsIcon = () => (
  <Icon>
    <path d="M3 4.5h4.5M10.5 4.5H13M9 3v3M3 11.5h2.5M8.5 11.5H13M7 10v3" />
  </Icon>
);

// The other agents' marks, the canvas's own drawings and no one's logo: a prompt for Codex, a D for Devin.
export const CodexIcon = () => (
  <Icon>
    <path d="M3 4.5 6.5 8 3 11.5M8.5 11.5H13" />
  </Icon>
);

export const DevinIcon = () => (
  <Icon>
    <path d="M5 3.5h2.5a4.5 4.5 0 0 1 0 9H5z" />
  </Icon>
);

export const ChevronIcon = () => (
  <Icon>
    <path d="M6 4.5 9.5 8 6 11.5" />
  </Icon>
);

export const BoxIcon = () => (
  <Icon>
    <rect x="3" y="3" width="10" height="10" rx="1.5" />
  </Icon>
);

export const TextIcon = () => (
  <Icon>
    <path d="M4 5V3.5h8V5M8 3.5v9M6.5 12.5h3" />
  </Icon>
);

export const ImageIcon = () => (
  <Icon>
    <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
    <path d="m3 11.5 3.5-3.5 2.5 2.5L11 8.5l2.5 2.5" />
    <circle cx="6" cy="6" r=".8" />
  </Icon>
);

export const ControlIcon = () => (
  <Icon>
    <rect x="2.5" y="5" width="11" height="6" rx="3" />
    <path d="M6 8h4" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon>
    <path d="M8 3.5v9M3.5 8h9" />
  </Icon>
);

export const HelpIcon = () => (
  <Icon>
    <path d="M6 6.2a2 2 0 1 1 3 1.7c-.6.4-1 .8-1 1.6M8 11.9v.1" />
    <circle cx="8" cy="8" r="6" />
  </Icon>
);

/** A screen with a way on either side of it. */
export const StepIcon = () => (
  <Icon>
    <rect x="5" y="3.5" width="6" height="9" rx="1" />
    <path d="M2.8 6 1.2 8l1.6 2M13.2 6l1.6 2-1.6 2" />
  </Icon>
);

const CORNER_PATHS = {
  'border-top-left-radius': 'M3.5 13V8a4.5 4.5 0 0 1 4.5-4.5h5',
  'border-top-right-radius': 'M12.5 13V8A4.5 4.5 0 0 0 8 3.5H3',
  'border-bottom-right-radius': 'M12.5 3v5A4.5 4.5 0 0 1 8 12.5H3',
  'border-bottom-left-radius': 'M3.5 3v5A4.5 4.5 0 0 0 8 12.5h5',
};

/** One corner of a box, for that corner's radius. */
export const CornerIcon = ({ corner }: { corner: keyof typeof CORNER_PATHS }) => (
  <Icon>
    <path d={CORNER_PATHS[corner]} />
  </Icon>
);

/** The four corners of a box. */
export const CornersIcon = () => (
  <Icon>
    <path d="M2.5 6V4.5a2 2 0 0 1 2-2H6M10 2.5h1.5a2 2 0 0 1 2 2V6M13.5 10v1.5a2 2 0 0 1-2 2H10M6 13.5H4.5a2 2 0 0 1-2-2V10" />
  </Icon>
);
