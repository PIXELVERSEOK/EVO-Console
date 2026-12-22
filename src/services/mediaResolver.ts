import { GameItem, GameVerificationStatus } from '../types/evo';

export type MediaRole = 'cover' | 'banner' | 'thumb';
export type MediaAspect = 'portrait' | 'landscape';
export type GameMediaSource = 'official_local' | 'linux_scanner' | 'metadata_provider' | 'none';

/**
 * Decoupled media record mapping a gameId to verified artwork locations.
 * Keeps game metadata (`GameItem`) free from hardcoded image paths so the
 * future Linux local scanner can plug in real covers without touching UI code.
 */
export interface GameMediaEntry {
  gameId: string;
  coverUrl?: string;
  coverAspect?: MediaAspect;
  heroUrl?: string;
  heroAspect?: MediaAspect;
  source: Exclude<GameMediaSource, 'none'>;
  verified: boolean;
  originNote?: string;
  verifiedAtIso?: string;
}

export interface ResolvedGameMedia {
  url: string | null;
  source: GameMediaSource;
  verified: boolean;
  aspect: MediaAspect | 'none';
  verificationStatus: GameVerificationStatus;
}

/**
 * Optional EVO decorative brand backdrop asset (NOT official cover art for any game).
 * Kept strictly separated from per-game artwork resolution.
 */
export const EVO_BRAND_AMBIENT_ASSET =
  '/src/assets/images/hero_evo_apex_1797663416733.jpg';

/**
 * Registry of statically verified official local artwork.
 * Intentionally empty: none of the current sample entries are real commercial
 * games, and no AI-generated image is permitted to masquerade as official box art.
 */
const VERIFIED_LOCAL_MEDIA: Record<string, GameMediaEntry> = {};

/**
 * Dynamic runtime registry populated by the future EVO Linux daemon / scanner
 * when verified local artwork matching game + edition is discovered on disk.
 */
const scannedMediaRegistry = new Map<string, GameMediaEntry>();

/**
 * Returns the explicit verification classification of a catalog entry.
 */
export function getGameVerificationStatus(
  game: Pick<GameItem, 'verificationStatus' | 'isDemoData'>
): GameVerificationStatus {
  if (game.verificationStatus) return game.verificationStatus;
  return game.isDemoData ? 'DEMO' : 'UNVERIFIED';
}

/**
 * Registers or updates verified local artwork supplied by a future scanner.
 * Callers must mark `verified: true` only when artwork matches game & edition.
 */
export function registerScannedGameMedia(entries: GameMediaEntry[]): void {
  for (const entry of entries) {
    if (!entry.gameId) continue;
    scannedMediaRegistry.set(entry.gameId, entry);
  }
}

/**
 * Clears dynamically registered scanner artwork (e.g. on Linux disconnect or reset).
 */
export function clearScannedGameMedia(): void {
  scannedMediaRegistry.clear();
}

/**
 * Returns the number of currently registered verified artwork entries.
 */
export function getRegisteredVerifiedMediaCount(): number {
  let count = 0;
  for (const entry of Object.values(VERIFIED_LOCAL_MEDIA)) {
    if (entry.verified && (entry.coverUrl || entry.heroUrl)) count += 1;
  }
  for (const entry of scannedMediaRegistry.values()) {
    if (entry.verified && (entry.coverUrl || entry.heroUrl)) count += 1;
  }
  return count;
}

/**
 * Resolves verified artwork for a given game and slot proportion.
 * Enforces strict honesty & aspect-ratio hygiene:
 * - Unverified artwork is never returned for display as official cover art.
 * - Landscape hero images are rejected for vertical `cover` / `thumb` slots.
 * - Portrait cover images are rejected for horizontal `banner` slots.
 */
export function resolveGameMedia(
  game: GameItem,
  role: MediaRole
): ResolvedGameMedia {
  const verificationStatus = getGameVerificationStatus(game);
  const entry =
    scannedMediaRegistry.get(game.id) ?? VERIFIED_LOCAL_MEDIA[game.id];

  if (!entry || !entry.verified) {
    return {
      url: null,
      source: 'none',
      verified: false,
      aspect: 'none',
      verificationStatus,
    };
  }

  if (role === 'banner') {
    if (entry.heroUrl && entry.heroAspect !== 'portrait') {
      return {
        url: entry.heroUrl,
        source: entry.source,
        verified: true,
        aspect: 'landscape',
        verificationStatus,
      };
    }
    return {
      url: null,
      source: 'none',
      verified: false,
      aspect: 'none',
      verificationStatus,
    };
  }

  // Portrait `cover` and `thumb` roles reject landscape panoramic assets
  if (entry.coverUrl && entry.coverAspect !== 'landscape') {
    return {
      url: entry.coverUrl,
      source: entry.source,
      verified: true,
      aspect: 'portrait',
      verificationStatus,
    };
  }

  return {
    url: null,
    source: 'none',
    verified: false,
    aspect: 'none',
    verificationStatus,
  };
}
