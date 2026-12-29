/** A small set of line icons (24 × 24, stroke = currentColor). */
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

function I({ children, ...p }: P) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" {...p}>
      {children}
    </svg>
  );
}

/** The sidebar's icons, drawn on a 20 x 20 grid. */
function N({ children, ...p }: P) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" {...p}>
      {children}
    </svg>
  );
}

/** osu! coach's mark: a disc, a ring and a dot (the sidebar's brand, the setup guide's header). */
export const BrandMark = (p: P) => (
  <svg className="brand__mark" viewBox="0 0 256 256" aria-hidden="true" {...p}>
    <circle cx="128" cy="128" r="120" className="brand__disc" />
    <circle cx="128" cy="128" r="85" className="brand__ring" />
    <circle cx="128" cy="128" r="36" className="brand__dot" />
  </svg>
);

/** A star rating's star, after its number: filled, in the text's colour. */
export const IconStar = (p: P) => (
  <svg className="star" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" {...p}>
    <path d="M10 1.2L12.7 7L19 7.8L14.3 12.1L15.6 18.4L10 15.2L4.4 18.4L5.7 12.1L1 7.8L7.3 7Z" />
  </svg>
);

export const IconFolder = (p: P) => (
  <N {...p}><path d="M2.5 4.5H8L10 7h7.5v8.5h-15z" /></N>
);
export const IconGear = (p: P) => (
  <I {...p}>
    <path d="M10.74 4.81 L11.02 2.45 L12.98 2.45 L13.26 4.81 L16.20 6.03 L18.06 4.56 L19.44 5.94 L17.97 7.80 L19.19 10.74 L21.55 11.02 L21.55 12.98 L19.19 13.26 L17.97 16.20 L19.44 18.06 L18.06 19.44 L16.20 17.97 L13.26 19.19 L12.98 21.55 L11.02 21.55 L10.74 19.19 L7.80 17.97 L5.94 19.44 L4.56 18.06 L6.03 16.20 L4.81 13.26 L2.45 12.98 L2.45 11.02 L4.81 10.74 L6.03 7.80 L4.56 5.94 L5.94 4.56 L7.80 6.03Z" />
    <circle cx="12" cy="12" r="3" />
  </I>
);
export const IconSearch = (p: P) => (
  <I {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></I>
);
export const IconMagnify = (p: P) => (
  <N {...p}><circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.7 12.7 17 17M8.5 6.3v4.4M6.3 8.5h4.4" /></N>
);
export const IconGauge = (p: P) => (
  <N {...p}><path d="M3.5 15a7.5 7.5 0 1 1 13 0M10 12l3-4" /></N>
);
export const IconTrend = (p: P) => (
  <N {...p}><path d="M2.5 14 8 8.5l3 3L17.5 5M13 5h4.5v4.5" /></N>
);
export const IconTarget = (p: P) => (
  <N {...p}><circle cx="10" cy="10" r="7.5" /><circle cx="10" cy="10" r="3.5" /></N>
);
export const IconKeys = (p: P) => (
  <N {...p}><rect x="2" y="5" width="16" height="10.5" rx="1.5" /><path d="M5.5 8.5h.1M8.5 8.5h.1M11.5 8.5h.1M14.5 8.5h.1M6.5 12h7" /></N>
);
export const IconWave = (p: P) => (
  <N {...p}><path d="M2 10c2.5-6 5-6 8 0s5.5 6 8 0" /></N>
);
export const IconBulb = (p: P) => (
  <I {...p}><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" /></I>
);
export const IconMap = (p: P) => (
  <I {...p}><path d="m9 4-6 2v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" /></I>
);
/** Font Awesome Free 6.6.0, trophy (solid), Fonticons, Inc.; CC BY 4.0.
 * https://fontawesome.com/icons/trophy https://fontawesome.com/license/free */
export const IconTrophy = (p: P) => (
  <svg viewBox="0 0 576 512" fill="currentColor" aria-hidden="true" {...p}>
    <path d="M400 0L176 0c-26.5 0-48.1 21.8-47.1 48.2c.2 5.3 .4 10.6 .7 15.8L24 64C10.7 64 0 74.7 0 88c0 92.6 33.5 157 78.5 200.7c44.3 43.1 98.3 64.8 138.1 75.8c23.4 6.5 39.4 26 39.4 45.6c0 20.9-17 37.9-37.9 37.9L192 448c-17.7 0-32 14.3-32 32s14.3 32 32 32l192 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-26.1 0C337 448 320 431 320 410.1c0-19.6 15.9-39.2 39.4-45.6c39.9-11 93.9-32.7 138.2-75.8C542.5 245 576 180.6 576 88c0-13.3-10.7-24-24-24L446.4 64c.3-5.2 .5-10.4 .7-15.8C448.1 21.8 426.5 0 400 0zM48.9 112l84.4 0c9.1 90.1 29.2 150.3 51.9 190.6c-24.9-11-50.8-26.5-73.2-48.3c-32-31.1-58-76-63-142.3zM464.1 254.3c-22.4 21.8-48.3 37.3-73.2 48.3c22.7-40.3 42.8-100.5 51.9-190.6l84.4 0c-5.1 66.3-31.1 111.2-63 142.3z" />
  </svg>
);
export const IconStairs = (p: P) => (
  <I {...p}><path d="M3 20h5v-5h5v-5h5V5h3" /></I>
);
export const IconInfo = (p: P) => (
  <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></I>
);
export const IconHelp = (p: P) => (
  <I strokeWidth={3} {...p}><path d="M8.2 8.6a3.9 3.9 0 1 1 5.6 3.5c-1.1.6-1.8 1.2-1.8 2.6M12 19h.01" /></I>
);
export const IconWarn = (p: P) => (
  <I {...p}><path d="M12 4 2.5 20h19z" /><path d="M12 10v4M12 17h.01" /></I>
);
export const IconCheck = (p: P) => (
  <I {...p}><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></I>
);
export const IconX = (p: P) => (
  <I {...p}><path d="M6 6l12 12M18 6 6 18" /></I>
);
export const IconWinMinimize = (p: P) => (
  <I {...p} strokeWidth={1.4}><path d="M6 12h12" /></I>
);
export const IconWinMaximize = (p: P) => (
  <I {...p} strokeWidth={1.4}><rect x="6.5" y="6.5" width="11" height="11" rx="1.5" /></I>
);
export const IconWinRestore = (p: P) => (
  <I {...p} strokeWidth={1.4}><rect x="5.5" y="9.5" width="9" height="9" rx="1.5" /><path d="M9.5 9.5v-2a1.5 1.5 0 0 1 1.5-1.5h6a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-2" /></I>
);
export const IconMenu = (p: P) => (
  <I {...p}><path d="M4 7h16M4 12h16M4 17h16" /></I>
);
export const IconDownload = (p: P) => (
  <I {...p}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></I>
);
export const IconChevronDown = (p: P) => (
  <I {...p}><path d="m6 9 6 6 6-6" /></I>
);
/** Six dots: a row that can be dragged. */
export const IconGrip = (p: P) => (
  <I fill="currentColor" stroke="none" {...p}>
    <circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" />
    <circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" />
  </I>
);
/** Corners and a pointer: something can be dropped here. */
export const IconDropTarget = (p: P) => (
  <I {...p}><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M4 15v4a1 1 0 0 0 1 1h4" /><path d="m11 11 9 3.5-4 1.5-1.5 4z" /></I>
);
export const IconFolderAdd = (p: P) => (
  <N {...p}><path d="M17.5 9.5v-3H10L8 4H2.5v11.5h7M14.5 12v6M11.5 15h6" /></N>
);
export const IconFileAdd = (p: P) => (
  <N {...p}><path d="M10 17.5H4.5v-15H11L15.5 7v1.5M11 2.5V7h4.5M14.5 12v6M11.5 15h6" /></N>
);
/** A music note: a map without a background image. */
export const IconMusic = (p: P) => (
  <I {...p}><path d="M9 18V6l11-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></I>
);
export const IconUpload = (p: P) => (
  <I {...p}><path d="M12 20V9M7 14l5-5 5 5M5 4h14" /></I>
);
export const IconPlay = (p: P) => (
  <I {...p}><circle cx="12" cy="12" r="9" /><path d="m10 8.5 6 3.5-6 3.5z" /></I>
);
export const IconPause = (p: P) => (
  <I {...p}><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7M14 8.5v7" /></I>
);
export const IconSun = (p: P) => (
  <I {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></I>
);
export const IconMoon = (p: P) => (
  <I {...p}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></I>
);
export const IconMonitor = (p: P) => (
  <I {...p}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></I>
);
export const IconBook = (p: P) => (
  <I {...p}><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5M9 7h6" /></I>
);
export const IconExternal = (p: P) => (
  <I {...p}><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></I>
);
export const IconPalette = (p: P) => (
  <I {...p}><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4.1-4-7.4-9-7.4z" /><circle cx="7.5" cy="11.5" r="1" /><circle cx="10" cy="7.5" r="1" /><circle cx="14.5" cy="7.5" r="1" /><circle cx="17" cy="11" r="1" /></I>
);
export const IconVolume = (p: P) => (
  <I {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></I>
);
export const IconMute = (p: P) => (
  <I {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></I>
);
export const IconExpand = (p: P) => (
  <I {...p}><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></I>
);
export const IconShrink = (p: P) => (
  <I {...p}><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" /></I>
);
export const IconPlus = (p: P) => (
  <I {...p}><path d="M12 5v14M5 12h14" /></I>
);
export const IconTrash = (p: P) => (
  <I {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></I>
);
export const IconRefresh = (p: P) => (
  <I {...p}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></I>
);
export const IconSliders = (p: P) => (
  <N {...p}><path d="M3 6h6.5M14.5 6H17M3 14h2.5M10.5 14H17" /><circle cx="12" cy="6" r="2.3" /><circle cx="8" cy="14" r="2.3" /></N>
);
export const IconSidebar = (p: P) => (
  <I {...p}><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></I>
);
export const IconArrowLeft = (p: P) => (
  <I {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></I>
);
export const IconArrowRight = (p: P) => (
  <I {...p}><path d="M5 12h14M13 6l6 6-6 6" /></I>
);
export const IconChevronLeft = (p: P) => (
  <I {...p}><path d="m15 6-6 6 6 6" /></I>
);
export const IconChevronRight = (p: P) => (
  <I {...p}><path d="m9 6 6 6-6 6" /></I>
);
export const IconCalendar = (p: P) => (
  <I {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></I>
);
export const IconMouse = (p: P) => (
  <I {...p}><rect x="6" y="3" width="12" height="18" rx="6" /><path d="M12 7v3.5" /></I>
);
export const IconPen = (p: P) => (
  <I {...p}><path d="M15.5 4.5 19.5 8.5 9 19H5v-4z" /><path d="m13 7 4 4" /></I>
);
export const IconBolt = (p: P) => (
  <I {...p}><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z" /></I>
);
export const IconKeypad = (p: P) => (
  <I {...p}><rect x="3" y="6" width="18" height="12" rx="3" /><rect x="6.5" y="9.5" width="4.5" height="5" rx="1" /><rect x="13" y="9.5" width="4.5" height="5" rx="1" /></I>
);
export const IconCompass = (p: P) => (
  <I {...p}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></I>
);
export const IconOsu = (p: P) => (
  <I {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /></I>
);
export const IconTriangles = (p: P) => (
  <I {...p}><path d="M12 3.5 21 19H3z" /><path d="m12 11 3.5 6h-7z" /></I>
);
export const IconLock = (p: P) => (
  <I {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></I>
);
export const IconPractice = (p: P) => (
  <N {...p}><path d="M6 3.5 16 10 6 16.5z" /></N>
);
export const IconFlag = (p: P) => (
  <N {...p}><path d="M5 17.5v-14h10.5L13 7l2.5 3.5H5" /></N>
);
export const IconTablet = (p: P) => (
  <N {...p}><rect x="2" y="4" width="16" height="12" rx="1.5" /><path d="M5.5 7h7v6h-7zM15.3 10h.1" /></N>
);
