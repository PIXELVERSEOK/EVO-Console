import { useEffect, useState } from 'react';
import { GameItem, GameVerificationStatus, Language } from '../types/evo';
import { CONSOLES_BY_ID } from '../data/consoles';
import { resolveGameMedia, MediaRole } from '../services/mediaResolver';

export type CoverMediaRole = MediaRole;

interface GameCoverProps {
  game: GameItem;
  role?: CoverMediaRole;
  priority?: boolean;
  className?: string;
  showFamilyEdge?: boolean;
  language?: Language;
  showClassification?: boolean;
}

const VERIFICATION_DISPLAY: Record<Language, Record<GameVerificationStatus, string>> = {
  es: {
    REAL: 'REAL',
    DEMO: 'DEMO',
    UNVERIFIED: 'NO VERIF.',
  },
  en: {
    REAL: 'REAL',
    DEMO: 'DEMO',
    UNVERIFIED: 'UNVERIF.',
  },
};

/**
 * Renders verified game artwork only; missing artwork is labeled rather than fabricated.
 */
export function GameCover({
  game,
  role = 'cover',
  priority = false,
  className = '',
  language = 'es',
  showClassification = true,
}: GameCoverProps) {
  const resolved = resolveGameMedia(game, role);
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgError(false);
    setImgLoaded(false);
  }, [resolved.url]);

  const platform = CONSOLES_BY_ID[game.platformId];
  const platformLabel = platform?.shortName || game.platformId.toUpperCase();
  const statusLabel = VERIFICATION_DISPLAY[language][resolved.verificationStatus];

  const showVerifiedImage = Boolean(resolved.verified && resolved.url) && !imgError;

  return (
    <div className={`relative overflow-hidden bg-[#0D0F12] ${className}`}>
      {showVerifiedImage && resolved.url ? (
        <>
          {!imgLoaded && <div aria-hidden="true" className="absolute inset-0 bg-[#181A22]" />}
          <img
            src={resolved.url}
            alt={game.title}
            referrerPolicy="no-referrer"
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgError(true)}
            className={`h-full w-full object-cover object-center transition-[opacity,transform] duration-500 ease-out group-hover:scale-[1.045] ${
              imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </>
      ) : (
        <div className="flex h-full w-full flex-col justify-between bg-[#0D0F12] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-tabular truncate text-[10px] font-bold tracking-[0.1em] text-[#087EFF]">
              {platformLabel}
            </span>
            {showClassification && (
              <span className="font-mono-tabular shrink-0 text-[9px] font-bold text-[#F5D400]">
                {statusLabel}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <p className="font-display line-clamp-2 text-xl leading-[0.95] font-bold text-white">
              {game.title}
            </p>
            <p className="mt-2 border-t border-[#252A30] pt-2 text-[9px] font-semibold tracking-[0.08em] text-[#A1A1AA] uppercase">
              {language === 'es' ? 'Carátula no disponible' : 'Artwork unavailable'}
            </p>
          </div>
        </div>
      )}

      {/* Soft glossy rim light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/[0.1]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.08] via-transparent to-black/35"
      />
    </div>
  );
}
