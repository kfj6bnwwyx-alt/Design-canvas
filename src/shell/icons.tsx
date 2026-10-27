// 16px stroke icons, drawn in currentColor.
import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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

export const CloseIcon = () => (
  <Icon>
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </Icon>
);
