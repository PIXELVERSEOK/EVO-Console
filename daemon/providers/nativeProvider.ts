import os from 'node:os';
import path from 'node:path';
import type { GameItem } from '../../src/types/evo.ts';
import type { GameSourceDescriptor } from '../../src/types/platform.ts';
import {
  bytesToGb,
  isExecutableFileSync,
  isPathInsideBase,
  parseDesktopEntry,
  parseDesktopExec,
  resolveExecutablePath,
  safeReadDirSync,
  safeReadTextSync,
  safeStatSync,
  stableEntitySlug,
  titleFromFilename,
} from '../fsUtils.ts';
import type {
  DaemonGameProvider,
  DaemonScanContext,
  NativeLaunchSpec,
  ProviderScanResult,
} from './types.ts';

function getDefaultDesktopDirs(): string[] {
  const home = os.homedir();
  const xdgData = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return [
    path.join(xdgData, 'applications'),
    path.join(xdgData, 'flatpak', 'exports', 'share', 'applications'),
    '/usr/share/applications',
    '/usr/local/share/applications',
    '/var/lib/flatpak/exports/share/applications',
  ];
}

function isLauncherManagedShortcut(entry: Record<string, string>, fileName: string): boolean {
  const execVal = (entry.Exec || '').toLowerCase();
  const fileLower = fileName.toLowerCase();
  const wmClass = (entry.StartupWMClass || '').toLowerCase();

  // Exclude Steam, Heroic, Lutris launcher entries and their generated game shortcuts to avoid duplicates
  if (execVal.includes('steam://') || execVal.includes('steam -applaunch') || execVal.includes('com.valvesoftware.steam')) {
    return true;
  }
  if (execVal.includes('heroic://') || execVal.includes('com.heroicgameslauncher.hgl')) {
    return true;
  }
  if (execVal.includes('lutris:') || execVal.includes('net.lutris.lutris')) {
    return true;
  }
  if (
    fileLower.startsWith('net.lutris.') ||
    fileLower.includes('com.valvesoftware.steam') ||
    fileLower.includes('com.heroicgameslauncher.hgl') ||
    wmClass.startsWith('steam_app_')
  ) {
    return true;
  }
  return false;
}

function isGameCategory(categoriesRaw: string | undefined): boolean {
  if (!categoriesRaw) return false;
  return categoriesRaw
    .split(';')
    .map((c) => c.trim().toLowerCase())
    .includes('game');
}

function resolveWorkingDir(rawPath: string | undefined): string | undefined {
  if (!rawPath || !rawPath.trim()) return undefined;
  const resolved = path.resolve(rawPath.trim());
  const st = safeStatSync(resolved);
  return st && st.isDirectory() ? resolved : undefined;
}

export class NativeLinuxProvider implements DaemonGameProvider {
  public readonly id = 'linux-native' as const;

  public async scan(ctx: DaemonScanContext): Promise<ProviderScanResult> {
    const desktopDirs = ctx.desktopDirs ?? getDefaultDesktopDirs();
    const byId = new Map<string, GameItem>();
    const nativeLaunchSpecs: Record<string, NativeLaunchSpec> = {};
    const seenKeys = new Set<string>();
    let scannedAnyDir = false;

    // 1. FreeDesktop `.desktop` entries strictly marked with Categories=Game
    for (const rawDir of desktopDirs) {
      const dir = path.resolve(rawDir);
      const stat = safeStatSync(dir);
      if (!stat || !stat.isDirectory()) continue;
      scannedAnyDir = true;

      const entries = safeReadDirSync(dir).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.desktop')) continue;
        const desktopPath = path.join(dir, entry.name);
        const content = safeReadTextSync(desktopPath);
        if (!content) continue;

        const parsed = parseDesktopEntry(content);
        if (parsed.Type && parsed.Type !== 'Application') continue;
        if (parsed.NoDisplay === 'true' || parsed.Hidden === 'true') continue;
        if (!isGameCategory(parsed.Categories)) continue;
        if (isLauncherManagedShortcut(parsed, entry.name)) continue;

        const name = parsed.Name?.trim();
        const execLine = parsed.Exec?.trim();
        if (!name || !execLine) continue;

        const parsedExec = parseDesktopExec(execLine, {
          name,
          icon: parsed.Icon,
          desktopFilePath: desktopPath,
        });
        if (!parsedExec) {
          ctx.logger.warn('linux-native', `Exec inválido o malformado omitido en ${entry.name}: ${execLine}`);
          continue;
        }

        const cwd = resolveWorkingDir(parsed.Path);
        const resolvedExecutable = resolveExecutablePath(parsedExec.executable, {
          pathDirs: ctx.pathDirs,
          cwd,
        });

        const isVerified = resolvedExecutable !== null;
        const normalizedKey = resolvedExecutable
          ? `${resolvedExecutable}::${parsedExec.args.join('\u0000')}`
          : `unverified::${entry.name}::${parsedExec.executable}`;
        if (seenKeys.has(normalizedKey)) continue;
        seenKeys.add(normalizedKey);

        const id = `native-desktop-${stableEntitySlug(name)}`;
        if (byId.has(id)) continue;

        const displayCommand = [resolvedExecutable ?? parsedExec.executable, ...parsedExec.args].join(' ');
        if (resolvedExecutable) {
          nativeLaunchSpecs[id] = {
            executable: resolvedExecutable,
            args: parsedExec.args,
            cwd: cwd ?? path.dirname(resolvedExecutable),
            desktopFilePath: desktopPath,
          };
        }

        byId.set(id, {
          id,
          title: name,
          platformId: 'pc',
          recordType: 'REAL',
          installState: isVerified ? 'installed' : 'not_installed',
          availabilityState: isVerified ? 'available' : 'missing_files',
          sourceId: 'linux-native',
          year: 0,
          genre: 'PC',
          developer: 'Linux Native',
          summaryEs: isVerified
            ? `Entrada .desktop verificada (${entry.name}) → ${resolvedExecutable}.`
            : `Entrada .desktop detectada (${entry.name}), pero el ejecutable "${parsedExec.executable}" no se encontró o no es ejecutable.`,
          summaryEn: isVerified
            ? `Verified .desktop entry (${entry.name}) → ${resolvedExecutable}.`
            : `Detected .desktop entry (${entry.name}), but executable "${parsedExec.executable}" was not found or is not executable.`,
          coverVariant: 'monolith',
          coverAccent: '#F5E100',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: 0,
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: displayCommand,
          region: 'GLOBAL',
          ratingLabel: isVerified ? 'NATIVE' : 'MISSING',
          externalId: entry.name,
          executablePath: resolvedExecutable,
          emulatorId: null,
          originLabel: 'Linux (.desktop)',
        });
      }
    }

    // 2. `.AppImage` bundles strictly inside configured nativeGameDirs (never arbitrary executables)
    for (const rawDir of ctx.config.nativeGameDirs) {
      const baseDir = path.resolve(rawDir);
      const stat = safeStatSync(baseDir);
      if (!stat || !stat.isDirectory()) continue;
      scannedAnyDir = true;

      const entries = safeReadDirSync(baseDir).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        if (!entry.name.toLowerCase().endsWith('.appimage')) continue;

        const fullPath = path.resolve(baseDir, entry.name);
        if (!isPathInsideBase(fullPath, baseDir)) continue;
        if (seenKeys.has(fullPath)) continue;
        seenKeys.add(fullPath);

        const fileStat = safeStatSync(fullPath);
        const executable = isExecutableFileSync(fullPath);
        const title = titleFromFilename(fullPath);
        const id = `native-appimage-${stableEntitySlug(title)}`;
        if (byId.has(id)) continue;

        if (executable) {
          nativeLaunchSpecs[id] = {
            executable: fullPath,
            args: [],
            cwd: path.dirname(fullPath),
          };
        }

        byId.set(id, {
          id,
          title,
          platformId: 'pc',
          recordType: 'REAL',
          installState: executable ? 'installed' : 'not_installed',
          availabilityState: executable ? 'available' : 'missing_files',
          sourceId: 'linux-native',
          year: 0,
          genre: 'PC',
          developer: 'AppImage',
          summaryEs: executable
            ? `AppImage ejecutable detectado en ${baseDir}.`
            : `AppImage encontrado sin permisos de ejecución (chmod +x requerido).`,
          summaryEn: executable
            ? `Executable AppImage found in ${baseDir}.`
            : `AppImage found without execute permission (chmod +x required).`,
          coverVariant: 'monolith',
          coverAccent: '#F5E100',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: bytesToGb(fileStat?.size ?? 0),
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: fullPath,
          region: 'GLOBAL',
          ratingLabel: executable ? 'APPIMAGE' : 'NO EXEC',
          externalId: entry.name,
          executablePath: fullPath,
          emulatorId: null,
          originLabel: 'Linux (AppImage)',
        });
      }
    }

    const games = Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
    const installedCount = games.filter((g) => g.installState === 'installed').length;
    ctx.logger.info('linux-native', `Juegos nativos detectados: ${games.length} (${installedCount} verificados).`);

    const source: GameSourceDescriptor = {
      id: 'linux-native',
      label: 'Juegos nativos Linux',
      kind: 'native',
      status: scannedAnyDir ? 'available' : 'not_detected',
      gameCount: games.length,
      installedCount,
      supportsInstallCheck: true,
      supportsLaunch: true,
      reason: scannedAnyDir
        ? `Escaneadas entradas .desktop (Categories=Game con Exec/PATH verificado) y .AppImage (${installedCount} listo(s)).`
        : 'No existen directorios nativos ni .desktop configurados.',
    };
    return { source, games, nativeLaunchSpecs };
  }
}
