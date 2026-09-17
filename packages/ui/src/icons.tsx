import type { CSSProperties, ReactNode } from 'react';

/**
 * The house icon set, verbatim from the design study (`Hearthscale App.dc.html`).
 *
 * One style only: 20×20 viewBox, stroked (1.5 default, heavier on large
 * buttons), round caps and joins, `currentColor` unless a call site passes a
 * stroke. Never mix a second icon vocabulary into a Hearthscale surface — add
 * missing glyphs here instead.
 */

export interface IconProps {
  /** Rendered width and height in px. Defaults to 14 (18 on sidebar rows). */
  size?: number;
  /** Stroke paint. Defaults to `currentColor`, so icons inherit the row's color. */
  stroke?: string;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
}

function icon(children: ReactNode, defaults?: Partial<IconProps>) {
  return function Icon({
    size = defaults?.size ?? 14,
    stroke = defaults?.stroke ?? 'currentColor',
    strokeWidth = defaults?.strokeWidth ?? 1.5,
    className,
    style,
  }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 20 20"
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        style={{ display: 'block', flexShrink: 0, ...style }}
        aria-hidden="true"
      >
        {children}
      </svg>
    );
  };
}

/** Settings. @category Icons */
export const GearIcon = icon(
  <>
    <circle cx="10" cy="10" r="2.7" />
    <circle cx="10" cy="10" r="6.2" />
    <g strokeWidth="2.4">
      <path d="M16.2 10h2.2M13.1 15.37l1.1 1.9M6.9 15.37l-1.1 1.9M3.8 10H1.6M6.9 4.63L5.8 2.73M13.1 4.63l1.1-1.9" />
    </g>
  </>,
);

/** A paired machine. @category Icons */
export const LaptopIcon = icon(<path d="M4.5 4.5h11v8h-11zM2.5 15.5h15" />);

/** Linked chain — pairing a device. @category Icons */
export const PairIcon = icon(
  <path d="M8.5 11.5l-2 2a2.8 2.8 0 01-4-4l2-2M11.5 8.5l2-2a2.8 2.8 0 014 4l-2 2M7.5 12.5l5-5" />,
);

/** Broken chain — unpairing a device. @category Icons */
export const UnpairIcon = icon(
  <path d="M8 12l-1.5 1.5a2.8 2.8 0 01-4-4L4 8M12 8l1.5-1.5a2.8 2.8 0 014 4L16 12M10 2.5V4M17.5 10H16M4 10H2.5M10 16v1.5" />,
);

/** Download the desktop client. @category Icons */
export const DownloadIcon = icon(<path d="M10 3v9M6.5 8.5L10 12l3.5-3.5M4 16h12" />);

/** @category Icons */
export const SignOutIcon = icon(<path d="M8 16.5H4.5v-13H8M12 6.5l3.5 3.5-3.5 3.5M7.5 10h8" />);

/** @category Icons */
export const RenameIcon = icon(<path d="M13.5 3.5l3 3L8 15H5v-3z" />);

/** Outlined pin — the "Pin" menu action. @category Icons */
export const PinIcon = icon(
  <path d="M10 2.5l2.2 4.8 5.3.6-3.9 3.5 1.1 5.2L10 14l-4.7 2.6 1.1-5.2L2.5 7.9l5.3-.6z" />,
);

/** The gold, filled pin shown on pinned conversation rows. @category Icons */
export function PinnedIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="url(#hsgpin)"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M10 2.5l2.2 4.8 5.3.6-3.9 3.5 1.1 5.2L10 14l-4.7 2.6 1.1-5.2L2.5 7.9l5.3-.6z" />
      <defs>
        <linearGradient
          id="hsgpin"
          x1="10"
          y1="2.5"
          x2="10"
          y2="16.6"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#ffd074" />
          <stop offset="1" stopColor="#ff9d2e" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** @category Icons */
export const ArchiveIcon = icon(<path d="M3 4.5h14V8H3zM4.5 8h11v7.5h-11zM8 11h4" />);

/** @category Icons */
export const DeleteIcon = icon(<path d="M4 6h12M8 6V4h4v2M5.5 6l.7 10h7.6l.7-10" />);

/** @category Icons */
export const SearchIcon = icon(
  <>
    <circle cx="9" cy="9" r="5.5" />
    <path d="M13.2 13.2 17 17" />
  </>,
  { strokeWidth: 1.6 },
);

/** @category Icons */
export const ChevronDownIcon = icon(<path d="M6 8.5l4 4 4-4" />, { strokeWidth: 1.7 });

/** @category Icons */
export const ChevronUpIcon = icon(<path d="M6 12l4-4 4 4" />, { strokeWidth: 1.6 });

/** @category Icons */
export const CloseIcon = icon(<path d="M5 5l10 10M15 5 5 15" />, { strokeWidth: 1.7 });

/** @category Icons */
export const NewChatIcon = icon(
  <>
    <path d="M10.5 3.5H4.5v12h12v-6" />
    <path d="M13.6 3.4l3 3L11 12H8.5V9.5z" />
  </>,
  { strokeWidth: 1.6 },
);

/** Recent history. @category Icons */
export const ClockIcon = icon(
  <>
    <circle cx="10" cy="10" r="6.8" />
    <path d="M10 6.4V10l2.6 1.8" />
  </>,
  { strokeWidth: 1.6 },
);

/** Panel with a rail down its **left** edge — the conversation sidebar's
 *  collapse control. @category Icons */
export const SidebarIcon = icon(
  <>
    <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
    <path d="M8 3.5v13" />
  </>,
);

/**
 * The same panel mirrored, rail down its **right** edge — the task panel's
 * collapse control. A separate glyph rather than `SidebarIcon` under a CSS
 * flip: which side the rail sits on is the entire meaning of this icon, and an
 * icon that means the opposite of what it draws is worse than no icon.
 * @category Icons
 */
export const PanelRightIcon = icon(
  <>
    <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
    <path d="M12 3.5v13" />
  </>,
);

/** Shield — the operator surface. Reserved for admin-only affordances. @category Icons */
export const ShieldIcon = icon(
  <path d="M10 2.6l6 2.2v4.9c0 3.4-2.4 6.2-6 7.7-3.6-1.5-6-4.3-6-7.7V4.8z" />,
  {
    strokeWidth: 1.6,
  },
);

/** Two stripes — the phone header's sidebar trigger. @category Icons */
export const MenuIcon = icon(<path d="M3 7h14M3 13h14" />, { strokeWidth: 1.7 });

/** @category Icons */
export const CopyIcon = icon(
  <>
    <rect x="7" y="3" width="10" height="12" rx="2" />
    <path d="M13 17H5a2 2 0 0 1-2-2V7" />
  </>,
);

/** @category Icons */
export const RegenerateIcon = icon(
  <>
    <path d="M16 10a6 6 0 1 1-2-4.5" />
    <path d="M16 3v3h-3" />
  </>,
);

/** @category Icons */
export const EditIcon = icon(<path d="M4 16h4l8-8-4-4-8 8z" />);

/** @category Icons */
export const AttachIcon = icon(
  <path d="M12.8 7.2 8.2 11.8a2 2 0 1 0 2.8 2.8l4.6-4.6a3.6 3.6 0 0 0-5.1-5.1L5.6 9.8a5.2 5.2 0 0 0 7.4 7.4l1.1-1.1" />,
);

/**
 * The permission-mode glyph: a hand held up, palm out. Paths verbatim from the
 * agent-surface design handoff — it is the one place the product needs
 * "guard", and no existing house glyph says it. @category Icons
 */
export const GuardIcon = icon(
  <>
    <path d="M7.1 9.4V5.2a1.05 1.05 0 0 1 2.1 0v3.6" />
    <path d="M9.2 8.9V4.3a1.05 1.05 0 0 1 2.1 0v4.5" />
    <path d="M11.3 9.1V5.6a1.05 1.05 0 0 1 2.1 0v5.1" />
    <path d="M7.1 9.4V7.9a1.05 1.05 0 0 0-2.1 0v3.6c0 2.7 1.9 5 4.6 5h1.2c2.4 0 4.6-1.6 4.6-4.4" />
  </>,
);

/**
 * A toolbox — what the agent can reach in a conversation. Distinct from
 * `PairIcon`, which means pairing a device and nothing else, and from
 * `ArchiveIcon`, which is a folder of files. @category Icons
 */
export const ToolsIcon = icon(
  <>
    <rect x="2.5" y="7" width="15" height="9" rx="1.5" />
    <path d="M7 7V5.8A1.3 1.3 0 0 1 8.3 4.5h3.4A1.3 1.3 0 0 1 13 5.8V7" />
    <path d="M2.5 11.2h15" />
    <path d="M8.6 11.2v1.5h2.8v-1.5" />
  </>,
);

/** A plug — one connected MCP server, or the network a tool reaches over.
 *  @category Icons */
export const PlugIcon = icon(
  <>
    <path d="M7.5 2.5v4M12.5 2.5v4" />
    <path d="M5 6.5h10v3a5 5 0 0 1-10 0z" />
    <path d="M10 14.5v3" />
  </>,
);

/** The composer's add-context control. @category Icons */
export const PlusIcon = icon(<path d="M10 4.5v11M4.5 10h11" />, { strokeWidth: 1.6 });

/** @category Icons */
export const SendIcon = icon(
  <>
    <path d="M10 15.5V5" />
    <path d="M5.5 9.5 10 5l4.5 4.5" />
  </>,
  { strokeWidth: 2.1 },
);

/** @category Icons */
export const CheckIcon = icon(<path d="M4 10.5l4 4 8-8.5" />, { strokeWidth: 2.2 });

/** Filled square — the stop-generating control. @category Icons */
export function StopIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <rect x="5" y="5" width="10" height="10" rx="1.5" />
    </svg>
  );
}

/** Question mark in a ring — the inline "what is this?" trigger. @category Icons */
export function HelpIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M7.8 8.1c0-1.25 1-2.1 2.2-2.1s2.2.82 2.2 2c0 .9-.5 1.35-1.2 1.85-.63.44-1 .78-1 1.55v.3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="10" cy="14.4" r="1" fill="currentColor" />
    </svg>
  );
}

/** Three dots — the per-row overflow menu trigger (14×14 viewBox). @category Icons */
export function OverflowIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="currentColor"
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <circle cx="2.4" cy="7" r="1.35" />
      <circle cx="7" cy="7" r="1.35" />
      <circle cx="11.6" cy="7" r="1.35" />
    </svg>
  );
}

export interface StatusDotProps {
  size?: number;
  /** Gold when on, muted grey when off. */
  on?: boolean;
  /** Adds the soft gold halo used on "online" rows. */
  ring?: boolean;
}

/** The gold status dot, with its soft ring on "online" rows. @category Icons */
export function StatusDot({ size = 8, on = true, ring = false }: StatusDotProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: '50%',
        background: on ? 'var(--accent-grad)' : 'var(--dim)',
        boxShadow: on && ring ? '0 0 0 3px rgba(255,157,46,.18)' : undefined,
      }}
    />
  );
}
