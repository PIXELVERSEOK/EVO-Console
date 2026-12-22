import fs from 'node:fs';
import path from 'node:path';
import type { GameItem } from '../../src/types/evo.ts';
import type { GameSourceDescriptor } from '../../src/types/platform.ts';
import {
  bytesToGb,
  isPathInsideBase,
  parseVdf,
  safeExistsSync,
  safeReadDirSync,
  safeReadTextSync,
  safeStatSync,
  type VdfObject,
} from '../fsUtils.ts';
import type { DaemonGameProvider, DaemonScanContext, ProviderScanResult } from './types.ts';

const SKIP_TITLE_PATTERNS = [
  'steamworks common redistributables',
  'proton ',
  'steam linux runtime',
  'steamvr',
];

function shouldSkipSteamApp(appId: string, name: string): boolean {
  if (appId === '228980') return true; // Steamworks Common Redistributables
  const lower = name.toLowerCase();
  return SKIP_TITLE_PATTERNS.some((pattern) => lower.includes(pattern));
}

function getStringField(obj: VdfObject, key: string): string | null {
  const value = obj[key.toLowerCase()];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function canonicalDirKey(dirPath: string): string {
  try {
    return fs.realpathSync(dirPath);
  } catch {
    return path.resolve(dirPath);
  }
}

function collectSteamLibraries(steamRoots: string[]): { rootFound: boolean; libraryDirs: string[] } {
  const libraries = new Map<string, string>();
  let rootFound = false;

  for (const root of steamRoots) {
    const resolvedRoot = path.resolve(root);
    const steamapps = path.join(resolvedRoot, 'steamapps');
    const steamappsStat = safeStatSync(steamapps);
    if (!steamappsStat || !steamappsStat.isDirectory()) {
      continue;
    }
    rootFound = true;
    const key = canonicalDirKey(steamapps);
    if (!libraries.has(key)) {
      libraries.set(key, steamapps);
    }

    // Inspect libraryfolders.vdf for secondary Steam libraries (SSDs, SD cards, etc.)
    const vdfPath = path.join(steamapps, 'libraryfolders.vdf');
    const vdfContent = safeReadTextSync(vdfPath);
    if (!vdfContent) continue;

    const parsed = parseVdf(vdfContent);
    const foldersObj = (parsed.libraryfolders || parsed.librarybasefolders) as VdfObject | undefined;
    if (!foldersObj || typeof foldersObj !== 'object') continue;

    for (const value of Object.values(foldersObj)) {
      let extraRoot: string | null = null;
      if (typeof value === 'string' && value.trim()) {
        extraRoot = value.trim();
      } else if (value && typeof value === 'object') {
        extraRoot = getStringField(value, 'path');
      }
      if (!extraRoot) continue;
      const extraSteamApps = path.join(path.resolve(extraRoot), 'steamapps');
      const stat = safeStatSync(extraSteamApps);
      if (stat && stat.isDirectory()) {
        const extraKey = canonicalDirKey(extraSteamApps);
        if (!libraries.has(extraKey)) {
          libraries.set(extraKey, extraSteamApps);
        }
      }
    }
  }

  return { rootFound, libraryDirs: Array.from(libraries.values()) };
}

export class SteamProvider implements DaemonGameProvider {
  public readonly id = 'steam' as const;

  public async scan(ctx: DaemonScanContext): Promise<ProviderScanResult> {
    const { rootFound, libraryDirs } = collectSteamLibraries(ctx.config.steamDirs);
    if (!rootFound) {
      const source: GameSourceDescriptor = {
        id: 'steam',
        label: 'Steam',
        kind: 'pc_launcher',
        status: 'not_detected',
        gameCount: 0,
        installedCount: 0,
        supportsInstallCheck: true,
        supportsLaunch: true,
        reason: 'No se encontró instalación de Steam nativa ni Flatpak en las rutas configuradas.',
      };
      return { source, games: [] };
    }

    const byId = new Map<string, GameItem>();

    for (const steamappsDir of libraryDirs) {
      const commonDir = path.join(steamappsDir, 'common');
      const entries = safeReadDirSync(steamappsDir).sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of entries) {
        if (!entry.isFile()) continue;
        if (!entry.name.startsWith('appmanifest_') || !entry.name.endsWith('.acf')) continue;

        const manifestPath = path.join(steamappsDir, entry.name);
        const content = safeReadTextSync(manifestPath);
        if (!content) continue;

        const parsed = parseVdf(content);
        const appState = parsed.appstate as VdfObject | undefined;
        if (!appState || typeof appState !== 'object') continue;

        const appId = getStringField(appState, 'appid');
        const name = getStringField(appState, 'name');
        const installDirName = getStringField(appState, 'installdir');
        if (!appId || !/^\d+$/.test(appId) || !name) continue;
        if (shouldSkipSteamApp(appId, name)) continue;

        const stateFlagsRaw = getStringField(appState, 'stateflags');
        const stateFlags = stateFlagsRaw ? Number.parseInt(stateFlagsRaw, 10) : 0;
        const flagInstalled = Number.isFinite(stateFlags) && (stateFlags & 4) === 4;

        let resolvedInstallPath: string | null = null;
        let pathExists = false;
        if (installDirName) {
          const candidate = path.resolve(commonDir, installDirName);
          if (isPathInsideBase(candidate, commonDir)) {
            resolvedInstallPath = candidate;
            pathExists = safeExistsSync(candidate);
          }
        }

        const isInstalled = flagInstalled && pathExists;
        const sizeOnDiskRaw = getStringField(appState, 'sizeondisk');
        const sizeBytes = sizeOnDiskRaw ? Number.parseInt(sizeOnDiskRaw, 10) : 0;
        const lastUpdatedRaw = getStringField(appState, 'lastupdated');
        const lastUpdatedSec = lastUpdatedRaw ? Number.parseInt(lastUpdatedRaw, 10) : 0;
        const lastPlayedIso =
          Number.isFinite(lastUpdatedSec) && lastUpdatedSec > 0
            ? new Date(lastUpdatedSec * 1000).toISOString()
            : null;

        const id = `steam-${appId}`;
        // Deduplicate symlinks / overlapping Steam root dirs; prefer installed record
        const existing = byId.get(id);
        if (existing && existing.installState === 'installed' && !isInstalled) {
          continue;
        }

        byId.set(id, {
          id,
          title: name,
          platformId: 'pc',
          recordType: 'REAL',
          installState: isInstalled ? 'installed' : 'not_installed',
          availabilityState: isInstalled ? 'available' : 'missing_files',
          sourceId: 'steam',
          year: 0,
          genre: 'PC',
          developer: 'Steam',
          summaryEs: isInstalled
            ? `Instalado en biblioteca Steam (AppID ${appId}).`
            : `Manifiesto Steam detectado, pero los archivos no están completamente instalados (AppID ${appId}).`,
          summaryEn: isInstalled
            ? `Installed in Steam library (AppID ${appId}).`
            : `Steam manifest detected, but game files are not fully installed (AppID ${appId}).`,
          coverVariant: 'monolith',
          coverAccent: '#0EA5FF',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: bytesToGb(sizeBytes),
          playTimeMinutes: 0,
          lastPlayedIso,
          plannedCommand: `steam://rungameid/${appId}`,
          region: 'GLOBAL',
          ratingLabel: 'STEAM',
          externalId: appId,
          executablePath: resolvedInstallPath,
          emulatorId: null,
          originLabel: 'Steam',
        });
      }
    }

    const games = Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
    const installedCount = games.filter((g) => g.installState === 'installed').length;
    ctx.logger.info(
      'steam',
      `Bibliotecas: ${libraryDirs.length} · juegos: ${games.length} (${installedCount} instalados).`
    );

    const source: GameSourceDescriptor = {
      id: 'steam',
      label: 'Steam',
      kind: 'pc_launcher',
      status: 'available',
      gameCount: games.length,
      installedCount,
      supportsInstallCheck: true,
      supportsLaunch: true,
      reason: `Detectadas ${libraryDirs.length} biblioteca(s) Steam (${installedCount} juego(s) instalados).`,
    };
    return { source, games };
  }
}
