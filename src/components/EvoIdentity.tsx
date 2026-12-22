import { ConsoleFamily } from '../types/evo';

/**
 * EVO KINETIC brand mark — geometric triple-dot + pill monogram paired with bold condensed wordmark.
 */
export function EvoBrandMark({
  compact = false,
  showTagline = false,
}: {
  compact?: boolean;
  showTagline?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="28" height="28" rx="9" fill="#F5D400" />
        <rect x="6.5" y="8" width="10" height="3.2" rx="1.6" fill="#FFFFFF" />
        <rect x="6.5" y="12.6" width="15" height="3.2" rx="1.6" fill="#050607" />
        <rect x="6.5" y="17.2" width="12" height="3.2" rx="1.6" fill="#FFFFFF" />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[28px] leading-[0.82] font-extrabold tracking-[0.14em] text-[#FFFFFF]">
            EVO
          </span>
          {showTagline && (
            <span className="font-mono-tabular mt-0.5 text-[8px] font-semibold tracking-[0.22em] text-[#F5D400]">
              CONSOLE OS
            </span>
          )}
        </span>
      )}
    </span>
  );
}

/**
 * Original geometric emblems representing each console manufacturer family.
 */
export function FamilyGlyph({
  family,
  color = 'currentColor',
  className = 'h-5 w-5',
}: {
  family: ConsoleFamily;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {family === 'atari' && (
        <>
          <line x1="12" y1="4" x2="12" y2="20" />
          <path d="M8 5C8 11 6.5 15.5 4 19" />
          <path d="M16 5C16 11 17.5 15.5 20 19" />
        </>
      )}
      {family === 'nintendo' && (
        <>
          <rect x="3.5" y="7" width="17" height="10" rx="5" />
          <line x1="8.8" y1="10" x2="8.8" y2="14" />
          <line x1="6.8" y1="12" x2="10.8" y2="12" />
          <circle cx="15.5" cy="11" r="0.95" fill={color} stroke="none" />
          <circle cx="17.3" cy="13.2" r="0.95" fill={color} stroke="none" />
        </>
      )}
      {family === 'sega' && (
        <>
          <path d="M5 17C5 10.5 9.5 6 16 6H19" />
          <path d="M9.5 18C9.5 13 12.5 10.5 17.5 10.5H19" />
        </>
      )}
      {family === 'playstation' && (
        <>
          <polygon points="12,4 20,18 4,18" />
          <line x1="12" y1="9.5" x2="12" y2="15" />
        </>
      )}
      {family === 'xbox' && (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M7.5 7.5L16.5 16.5" />
          <path d="M16.5 7.5L7.5 16.5" />
        </>
      )}
      {family === 'arcade' && (
        <>
          <path d="M7 3.5h10l2 5v12H5v-12l2-5Z" />
          <path d="M7 8.5h10" />
          <circle cx="10" cy="12" r="1" fill={color} stroke="none" />
          <circle cx="15" cy="12" r="1" fill={color} stroke="none" />
          <path d="M12.5 15.5h4" />
        </>
      )}
      {family === 'snk' && (
        <>
          <rect x="4" y="6" width="16" height="12" rx="3" />
          <path d="M8 10v4M6 12h4" />
          <circle cx="15" cy="10" r="1" fill={color} stroke="none" />
          <circle cx="17.5" cy="13.5" r="1" fill={color} stroke="none" />
        </>
      )}
    </svg>
  );
}

/**
 * Rich, distinct editorial hardware palette per manufacturer family.
 */
export const FAMILY_VISUAL_THEME: Record<
  ConsoleFamily,
  { accent: string; softGlow: string; deepBg: string; label: string }
> = {
  atari: {
    accent: '#F5D400',
    softGlow: 'rgba(245, 212, 0, 0.16)',
    deepBg: '#0D0F12',
    label: 'Atari',
  },
  nintendo: {
    accent: '#F5D400',
    softGlow: 'rgba(245, 212, 0, 0.16)',
    deepBg: '#0D0F12',
    label: 'Nintendo',
  },
  sega: {
    accent: '#087EFF',
    softGlow: 'rgba(8, 126, 255, 0.16)',
    deepBg: '#0D0F12',
    label: 'Sega',
  },
  playstation: {
    accent: '#087EFF',
    softGlow: 'rgba(8, 126, 255, 0.16)',
    deepBg: '#0D0F12',
    label: 'PlayStation',
  },
  xbox: {
    accent: '#087EFF',
    softGlow: 'rgba(8, 126, 255, 0.16)',
    deepBg: '#0D0F12',
    label: 'Xbox',
  },
  arcade: {
    accent: '#F5D400',
    softGlow: 'rgba(245, 212, 0, 0.16)',
    deepBg: '#0D0F12',
    label: 'Arcade',
  },
  snk: {
    accent: '#087EFF',
    softGlow: 'rgba(8, 126, 255, 0.16)',
    deepBg: '#0D0F12',
    label: 'SNK',
  },
};

/**
 * Clean geometric console OS navigation symbols.
 */
export function EvoNavGlyph({
  section,
  active = false,
  className = 'h-4.5 w-4.5',
}: {
  section:
    | 'home'
    | 'library'
    | 'consoles'
    | 'emulators'
    | 'pc-games'
    | 'performance'
    | 'captures'
    | 'controller-lab'
    | 'settings';
  active?: boolean;
  className?: string;
}) {
  const stroke = active ? '#050607' : 'currentColor';
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth={active ? '2.1' : '1.8'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {section === 'home' && (
        <>
          <path d="M4 11L12 4L20 11V19A1 1 0 0 1 19 20H5A1 1 0 0 1 4 19V11Z" />
          <path d="M9.5 20V14H14.5V20" />
        </>
      )}
      {section === 'library' && (
        <>
          <rect x="4" y="5" width="4.5" height="14" rx="1" />
          <rect x="10" y="5" width="4.5" height="14" rx="1" />
          <path d="M16.5 6L20 18.5" />
          <line x1="4" y1="19" x2="20" y2="19" />
        </>
      )}
      {section === 'consoles' && (
        <>
          <path d="M4 9.5C4 7.5 5.5 6 7.5 6H16.5C18.5 6 20 7.5 20 9.5V15.5C20 17.2 18.6 18.5 17 18.5H15L13.5 16.5H10.5L9 18.5H7C5.4 18.5 4 17.2 4 15.5V9.5Z" />
          <line x1="8" y1="10" x2="8" y2="14" />
          <line x1="6" y1="12" x2="10" y2="12" />
          <circle cx="15.5" cy="11" r="0.9" fill={stroke} stroke="none" />
          <circle cx="17.2" cy="13.2" r="0.9" fill={stroke} stroke="none" />
        </>
      )}
      {section === 'emulators' && (
        <>
          <rect x="5" y="5" width="14" height="14" rx="2.5" />
          <rect x="9" y="9" width="6" height="6" rx="1" />
          <line x1="9" y1="2.5" x2="9" y2="5" />
          <line x1="15" y1="2.5" x2="15" y2="5" />
          <line x1="9" y1="19" x2="9" y2="21.5" />
          <line x1="15" y1="19" x2="15" y2="21.5" />
        </>
      )}
      {section === 'pc-games' && (
        <>
          <rect x="3.5" y="4.5" width="17" height="11.5" rx="2" />
          <line x1="12" y1="16" x2="12" y2="19.5" />
          <line x1="8" y1="19.5" x2="16" y2="19.5" />
          <path d="M9.5 10.25H14.5M12 7.75V12.75" />
        </>
      )}
      {section === 'performance' && (
        <>
          <path d="M4.5 17A8.5 8.5 0 1 1 19.5 17" />
          <line x1="12" y1="13" x2="16.2" y2="8.8" />
          <circle cx="12" cy="13.5" r="1.4" fill={stroke} stroke="none" />
        </>
      )}
      {section === 'captures' && (
        <>
          <rect x="3.5" y="6" width="17" height="12.5" rx="2" />
          <circle cx="12" cy="12.25" r="3" />
          <line x1="7" y1="6" x2="8.5" y2="4" />
          <line x1="17" y1="6" x2="15.5" y2="4" />
        </>
      )}
      {section === 'controller-lab' && (
        <>
          <path d="M7.5 8.5H16.5C18.7 8.5 20.5 10.3 20.5 12.5V15C20.5 16.7 18.5 17.4 17.4 16.2L15.7 14.5H8.3L6.6 16.2C5.5 17.4 3.5 16.7 3.5 15V12.5C3.5 10.3 5.3 8.5 7.5 8.5Z" />
          <line x1="8" y1="10.5" x2="8" y2="13.5" />
          <line x1="6.5" y1="12" x2="9.5" y2="12" />
          <circle cx="15.5" cy="11.5" r="0.7" fill={stroke} stroke="none" />
          <circle cx="17.5" cy="13.2" r="0.7" fill={stroke} stroke="none" />
        </>
      )}
      {section === 'settings' && (
        <>
          <line x1="4" y1="7" x2="20" y2="7" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="17" x2="20" y2="17" />
          <circle cx="9" cy="7" r="2" fill="#050607" />
          <circle cx="15.5" cy="12" r="2" fill="#050607" />
          <circle cx="10.5" cy="17" r="2" fill="#050607" />
        </>
      )}
    </svg>
  );
}
