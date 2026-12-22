import path from 'node:path';
import type { GameItem } from '../../src/types/evo.ts';
import type { GameSourceDescriptor } from '../../src/types/platform.ts';
import {
  bytesToGb,
  isPathInsideBase,
  safeExistsSync,
  safeReadJsonSync,
  safeStatSync,
  stableEntitySlug,
} from '../fsUtils.ts';
import type { DaemonGameProvider, DaemonScanContext, ProviderScanResult } from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key];
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

function readNumber(obj: Record<string, unknown>, key: string): number {
  const val = obj[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

export class HeroicProvider implements DaemonGameProvider {
  public readonly id = 'heroic' as const;

  public async scan(ctx: DaemonScanContext): Promise<ProviderScanResult> {
    const existingRoots = ctx.config.heroicDirs
      .map((d) => path.resolve(d))
      .filter((d) => {
        const st = safeStatSync(d);
        return Boolean(st && st.isDirectory());
      });

    if (existingRoots.length === 0) {
      const source: GameSourceDescriptor = {
        id: 'heroic',
        label: 'Heroic Games Launcher',
        kind: 'pc_launcher',
        status: 'not_detected',
        gameCount: 0,
        installedCount: 0,
        supportsInstallCheck: true,
        supportsLaunch: true,
        reason: 'No se encontró configuración de Heroic nativa ni Flatpak en las rutas configuradas.',
      };
      return { source, games: [] };
    }

    const byId = new Map<string, GameItem>();

    for (const root of existingRoots) {
      // 1. Epic / Legendary metadata
      const legendaryPaths = [
        path.join(root, 'legendaryConfig', 'legendary', 'installed.json'),
        path.join(root, 'installed.json'),
      ];
      for (const installedPath of legendaryPaths) {
        const data = safeReadJsonSync(installedPath);
        if (!isRecord(data)) continue;

        for (const [key, rawEntry] of Object.entries(data)) {
          if (!isRecord(rawEntry)) continue;
          const appName = readString(rawEntry, 'app_name') || key;
          const title = readString(rawEntry, 'title') || appName;
          const installPathRaw = readString(rawEntry, 'install_path');
          const executableRel = readString(rawEntry, 'executable');
          const sizeBytes = readNumber(rawEntry, 'install_size');

          let resolvedTarget: string | null = installPathRaw ? path.resolve(installPathRaw) : null;
          let exists = Boolean(resolvedTarget && safeExistsSync(resolvedTarget));

          if (resolvedTarget && executableRel) {
            const candidateExe = path.isAbsolute(executableRel)
              ? path.resolve(executableRel)
              : path.resolve(resolvedTarget, executableRel);
            const insideInstall = isPathInsideBase(candidateExe, resolvedTarget, true);
            const exeStat = insideInstall ? safeStatSync(candidateExe) : null;
            if (insideInstall && exeStat && exeStat.isFile()) {
              resolvedTarget = candidateExe;
              exists = true;
            } else {
              // Explicit executable missing, not a file, or escapes install_path -> never report installed
              resolvedTarget = insideInstall ? candidateExe : null;
              exists = false;
            }
          }

          const id = `heroic-legendary-${stableEntitySlug(appName)}`;
          const existing = byId.get(id);
          if (existing && (existing.installState === 'installed' || !exists)) continue;

          byId.set(id, {
            id,
            title,
            platformId: 'pc',
            recordType: 'REAL',
            installState: exists ? 'installed' : 'not_installed',
            availabilityState: exists ? 'available' : 'missing_files',
            sourceId: 'heroic',
            year: 0,
            genre: 'PC',
            developer: 'Epic / Heroic',
            summaryEs: exists
              ? `Juego Epic detectado por Heroic Games Launcher (${appName}).`
              : `Entrada Heroic/Epic registrada, pero la ruta de instalación no existe (${appName}).`,
            summaryEn: exists
              ? `Epic title detected via Heroic Games Launcher (${appName}).`
              : `Heroic/Epic entry found, but install path is missing (${appName}).`,
            coverVariant: 'monolith',
            coverAccent: '#F5E100',
            verificationStatus: 'REAL',
            isDemoData: false,
            installedDemo: false,
            estimatedSizeGb: bytesToGb(sizeBytes),
            playTimeMinutes: 0,
            lastPlayedIso: null,
            plannedCommand: `heroic://launch/legendary/${appName}`,
            region: 'GLOBAL',
            ratingLabel: 'HEROIC',
            externalId: `legendary:${appName}`,
            executablePath: resolvedTarget,
            emulatorId: null,
            originLabel: 'Heroic (Epic)',
          });
        }
      }

      // 2. GOG metadata
      const gogInstalledPath = path.join(root, 'gog_store', 'installed.json');
      const gogData = safeReadJsonSync(gogInstalledPath);
      const gogList: Record<string, unknown>[] = [];
      if (Array.isArray(gogData)) {
        for (const item of gogData) {
          if (isRecord(item)) gogList.push(item);
        }
      } else if (isRecord(gogData) && Array.isArray(gogData.installed)) {
        for (const item of gogData.installed) {
          if (isRecord(item)) gogList.push(item);
        }
      }

      for (const entry of gogList) {
        const appName = readString(entry, 'appName') || readString(entry, 'app_name');
        if (!appName) continue;
        const title = readString(entry, 'title') || `GOG ${appName}`;
        const installPathRaw = readString(entry, 'install_path');
        const resolvedPath = installPathRaw ? path.resolve(installPathRaw) : null;
        const gogStat = resolvedPath ? safeStatSync(resolvedPath) : null;
        const exists = Boolean(gogStat && (gogStat.isDirectory() || gogStat.isFile()));
        const sizeBytes = readNumber(entry, 'install_size');

        const id = `heroic-gog-${stableEntitySlug(appName)}`;
        const existingGog = byId.get(id);
        if (existingGog && (existingGog.installState === 'installed' || !exists)) continue;

        byId.set(id, {
          id,
          title,
          platformId: 'pc',
          recordType: 'REAL',
          installState: exists ? 'installed' : 'not_installed',
          availabilityState: exists ? 'available' : 'missing_files',
          sourceId: 'heroic',
          year: 0,
          genre: 'PC',
          developer: 'GOG / Heroic',
          summaryEs: exists
            ? `Juego GOG detectado por Heroic Games Launcher (${appName}).`
            : `Entrada Heroic/GOG registrada, pero la ruta de instalación no existe (${appName}).`,
          summaryEn: exists
            ? `GOG title detected via Heroic Games Launcher (${appName}).`
            : `Heroic/GOG entry found, but install path is missing (${appName}).`,
          coverVariant: 'monolith',
          coverAccent: '#F5E100',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: bytesToGb(sizeBytes),
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: `heroic://launch/gog/${appName}`,
          region: 'GLOBAL',
          ratingLabel: 'HEROIC',
          externalId: `gog:${appName}`,
          executablePath: resolvedPath,
          emulatorId: null,
          originLabel: 'Heroic (GOG)',
        });
      }
    }

    const games = Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
    const installedCount = games.filter((g) => g.installState === 'installed').length;
    ctx.logger.info('heroic', `Rutas: ${existingRoots.length} · juegos: ${games.length} (${installedCount} instalados).`);

    const source: GameSourceDescriptor = {
      id: 'heroic',
      label: 'Heroic Games Launcher',
      kind: 'pc_launcher',
      status: 'available',
      gameCount: games.length,
      installedCount,
      supportsInstallCheck: true,
      supportsLaunch: true,
      reason: `Heroic detectado en ${existingRoots.length} ruta(s) (${installedCount} juego(s) instalados).`,
    };
    return { source, games };
  }
}
