import path from 'node:path';
import type { GameItem } from '../../src/types/evo.ts';
import type { GameSourceDescriptor } from '../../src/types/platform.ts';
import {
  bytesToGb,
  isPathInsideBase,
  safeReadDirSync,
  safeStatSync,
  stableEntitySlug,
  titleFromFilename,
} from '../fsUtils.ts';
import type { DaemonGameProvider, DaemonScanContext, ProviderScanResult } from './types.ts';

interface PlatformRule {
  platformId: string;
  emulatorId: string;
  folderAliases: string[];
  extensions: string[];
}

const UNIQUE_EXT_MAP: Record<string, { platformId: string; emulatorId: string }> = {
  '.nes': { platformId: 'nes', emulatorId: 'retroarch' },
  '.unf': { platformId: 'nes', emulatorId: 'retroarch' },
  '.sfc': { platformId: 'snes', emulatorId: 'retroarch' },
  '.smc': { platformId: 'snes', emulatorId: 'retroarch' },
  '.gb': { platformId: 'gb', emulatorId: 'retroarch' },
  '.gbc': { platformId: 'gb', emulatorId: 'retroarch' },
  '.gba': { platformId: 'gba', emulatorId: 'retroarch' },
  '.n64': { platformId: 'n64', emulatorId: 'retroarch' },
  '.z64': { platformId: 'n64', emulatorId: 'retroarch' },
  '.v64': { platformId: 'n64', emulatorId: 'retroarch' },
  '.md': { platformId: 'genesis', emulatorId: 'retroarch' },
  '.gen': { platformId: 'genesis', emulatorId: 'retroarch' },
  '.sms': { platformId: 'mastersystem', emulatorId: 'retroarch' },
  '.a26': { platformId: 'atari', emulatorId: 'retroarch' },
  '.nds': { platformId: 'nds', emulatorId: 'melonds' },
  '.3ds': { platformId: '3ds', emulatorId: 'azahar' },
  '.cci': { platformId: '3ds', emulatorId: 'azahar' },
  '.cia': { platformId: '3ds', emulatorId: 'azahar' },
  '.nsp': { platformId: 'switch', emulatorId: 'ryujinx' },
  '.xci': { platformId: 'switch', emulatorId: 'ryujinx' },
  '.wua': { platformId: 'wiiu', emulatorId: 'cemu' },
  '.wud': { platformId: 'wiiu', emulatorId: 'cemu' },
  '.wux': { platformId: 'wiiu', emulatorId: 'cemu' },
  '.gcz': { platformId: 'gamecube', emulatorId: 'dolphin' },
  '.rvz': { platformId: 'gamecube', emulatorId: 'dolphin' },
  '.wbfs': { platformId: 'wii', emulatorId: 'dolphin' },
  '.wad': { platformId: 'wii', emulatorId: 'dolphin' },
  '.cso': { platformId: 'psp', emulatorId: 'ppsspp' },
  '.cdi': { platformId: 'dreamcast', emulatorId: 'flycast' },
  '.gdi': { platformId: 'dreamcast', emulatorId: 'flycast' },
  '.pbp': { platformId: 'ps1', emulatorId: 'duckstation' },
  '.vpk': { platformId: 'psvita', emulatorId: 'vita3k' },
  '.pkg': { platformId: 'ps3', emulatorId: 'rpcs3' },
  '.xex': { platformId: 'xbox360', emulatorId: 'xenia' },
};

const PLATFORM_RULES: PlatformRule[] = [
  { platformId: 'atari', emulatorId: 'retroarch', folderAliases: ['atari', 'atari2600'], extensions: ['.a26', '.bin'] },
  { platformId: 'nes', emulatorId: 'retroarch', folderAliases: ['nes', 'famicom'], extensions: ['.nes', '.unf', '.zip'] },
  { platformId: 'snes', emulatorId: 'retroarch', folderAliases: ['snes', 'sfc', 'supernintendo'], extensions: ['.sfc', '.smc', '.zip'] },
  { platformId: 'gb', emulatorId: 'retroarch', folderAliases: ['gb', 'gbc', 'gameboy'], extensions: ['.gb', '.gbc', '.zip'] },
  { platformId: 'gba', emulatorId: 'retroarch', folderAliases: ['gba', 'gameboyadvance'], extensions: ['.gba', '.zip'] },
  { platformId: 'n64', emulatorId: 'retroarch', folderAliases: ['n64', 'nintendo64'], extensions: ['.n64', '.z64', '.v64', '.zip'] },
  { platformId: 'mastersystem', emulatorId: 'retroarch', folderAliases: ['mastersystem', 'sms'], extensions: ['.sms', '.zip'] },
  { platformId: 'genesis', emulatorId: 'retroarch', folderAliases: ['genesis', 'megadrive', 'md'], extensions: ['.md', '.gen', '.bin', '.zip'] },
  { platformId: 'saturn', emulatorId: 'retroarch', folderAliases: ['saturn', 'segasaturn'], extensions: ['.chd', '.cue', '.iso'] },
  { platformId: 'ps1', emulatorId: 'duckstation', folderAliases: ['ps1', 'psx', 'playstation'], extensions: ['.chd', '.cue', '.iso', '.pbp'] },
  { platformId: 'ps2', emulatorId: 'pcsx2', folderAliases: ['ps2', 'playstation2'], extensions: ['.iso', '.chd', '.bin', '.gz'] },
  { platformId: 'psp', emulatorId: 'ppsspp', folderAliases: ['psp', 'playstationportable'], extensions: ['.iso', '.cso', '.pbp'] },
  { platformId: 'ps3', emulatorId: 'rpcs3', folderAliases: ['ps3', 'playstation3'], extensions: ['.iso', '.pkg'] },
  { platformId: 'gamecube', emulatorId: 'dolphin', folderAliases: ['gamecube', 'gc', 'ngc'], extensions: ['.iso', '.rvz', '.gcz', '.ciso'] },
  { platformId: 'wii', emulatorId: 'dolphin', folderAliases: ['wii'], extensions: ['.iso', '.rvz', '.wbfs', '.wad'] },
  { platformId: 'wiiu', emulatorId: 'cemu', folderAliases: ['wiiu', 'wii-u'], extensions: ['.wua', '.wud', '.wux', '.rpx'] },
  { platformId: 'dreamcast', emulatorId: 'flycast', folderAliases: ['dreamcast', 'dc'], extensions: ['.chd', '.cdi', '.gdi'] },
  { platformId: 'nds', emulatorId: 'melonds', folderAliases: ['nds', 'ds', 'nintendods'], extensions: ['.nds', '.zip'] },
  { platformId: '3ds', emulatorId: 'azahar', folderAliases: ['3ds', 'nintendo3ds'], extensions: ['.3ds', '.cci', '.cia'] },
  { platformId: 'xbox', emulatorId: 'xemu', folderAliases: ['xbox'], extensions: ['.iso', '.xiso'] },
  { platformId: 'xbox360', emulatorId: 'xenia', folderAliases: ['xbox360', 'x360'], extensions: ['.iso', '.xex', '.god'] },
  { platformId: 'psvita', emulatorId: 'vita3k', folderAliases: ['psvita', 'vita'], extensions: ['.vpk'] },
  { platformId: 'switch', emulatorId: 'ryujinx', folderAliases: ['switch', 'ns'], extensions: ['.nsp', '.xci'] },
];

const RULES_BY_PLATFORM: Record<string, PlatformRule> = Object.fromEntries(
  PLATFORM_RULES.map((rule) => [rule.platformId, rule])
);

const MAX_SCAN_DEPTH = 4;

function inferPlatformFromPath(
  filePath: string,
  baseDir: string,
  explicitPlatformId?: string
): { platformId: string; emulatorId: string } | null {
  const ext = path.extname(filePath).toLowerCase();

  if (explicitPlatformId && RULES_BY_PLATFORM[explicitPlatformId]) {
    const rule = RULES_BY_PLATFORM[explicitPlatformId];
    if (rule.extensions.includes(ext) || UNIQUE_EXT_MAP[ext]) {
      return { platformId: rule.platformId, emulatorId: rule.emulatorId };
    }
    return null;
  }

  // Check relative ancestor folder names first (handles shared extensions like .iso/.chd/.cue)
  const rel = path.relative(baseDir, path.dirname(filePath));
  const segments = rel
    .split(path.sep)
    .concat(path.basename(baseDir))
    .map((s) => s.toLowerCase().replace(/[\s_-]+/g, ''));

  for (const segment of segments) {
    for (const rule of PLATFORM_RULES) {
      if (rule.folderAliases.includes(segment) && rule.extensions.includes(ext)) {
        return { platformId: rule.platformId, emulatorId: rule.emulatorId };
      }
    }
  }

  // Fallback to unambiguous file extension
  if (UNIQUE_EXT_MAP[ext]) {
    return UNIQUE_EXT_MAP[ext];
  }

  return null;
}

function collectRomFiles(rootDir: string, currentDir: string, depth: number, out: string[]): void {
  if (depth > MAX_SCAN_DEPTH) return;
  const entries = safeReadDirSync(currentDir).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.resolve(currentDir, entry.name);
    if (!isPathInsideBase(full, rootDir)) continue;
    if (entry.isDirectory()) {
      collectRomFiles(rootDir, full, depth + 1, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
}

export class RomScannerProvider implements DaemonGameProvider {
  public readonly id = 'roms-emulator' as const;

  public async scan(ctx: DaemonScanContext): Promise<ProviderScanResult> {
    const validRoots = ctx.config.romDirs
      .map((entry) => ({
        path: path.resolve(entry.path),
        platformId: entry.platformId,
      }))
      .filter((entry) => {
        const st = safeStatSync(entry.path);
        return Boolean(st && st.isDirectory());
      });

    if (validRoots.length === 0) {
      const source: GameSourceDescriptor = {
        id: 'roms-emulator',
        label: 'ROMs y emuladores',
        kind: 'emulator_roms',
        status: 'not_detected',
        gameCount: 0,
        installedCount: 0,
        supportsInstallCheck: true,
        supportsLaunch: true,
        reason: 'No existen directorios ROM accesibles en la configuración actual.',
      };
      return { source, games: [] };
    }

    const emulatorMap = new Map(ctx.emulators.map((emu) => [emu.emulatorId, emu]));
    const byId = new Map<string, GameItem>();
    const seenPaths = new Set<string>();
    const seenLogical = new Set<string>();
    let missingEmulatorCount = 0;

    for (const root of validRoots) {
      const files: string[] = [];
      collectRomFiles(root.path, root.path, 0, files);

      for (const filePath of files) {
        const normalizedPath = process.platform === 'win32' ? filePath.toLowerCase() : filePath;
        if (seenPaths.has(normalizedPath)) continue;

        const match = inferPlatformFromPath(filePath, root.path, root.platformId);
        if (!match) continue;

        const title = titleFromFilename(filePath);
        const titleSlug = stableEntitySlug(title);
        const logicalKey = `${match.platformId}::${titleSlug}`;
        if (seenLogical.has(logicalKey)) continue;

        seenPaths.add(normalizedPath);
        seenLogical.add(logicalKey);

        const emuStatus = emulatorMap.get(match.emulatorId);
        const emuInstalled = emuStatus?.installed === true;
        if (!emuInstalled) {
          missingEmulatorCount += 1;
        }

        const stat = safeStatSync(filePath);
        const id = `rom-${match.platformId}-${titleSlug}`;

        byId.set(id, {
          id,
          title,
          platformId: match.platformId,
          recordType: 'REAL',
          installState: 'installed',
          availabilityState: 'available',
          sourceId: 'roms-emulator',
          year: 0,
          genre: 'ROM',
          developer: emuInstalled ? match.emulatorId.toUpperCase() : `${match.emulatorId.toUpperCase()} (faltante)`,
          summaryEs: emuInstalled
            ? `ROM detectada para ${match.platformId.toUpperCase()}. Emulador ${match.emulatorId} listo.`
            : `ROM detectada para ${match.platformId.toUpperCase()}. Falta instalar el emulador ${match.emulatorId} (missing_emulator).`,
          summaryEn: emuInstalled
            ? `ROM detected for ${match.platformId.toUpperCase()}. Emulator ${match.emulatorId} ready.`
            : `ROM detected for ${match.platformId.toUpperCase()}. Required emulator ${match.emulatorId} is missing (missing_emulator).`,
          coverVariant: 'monolith',
          coverAccent: emuInstalled ? '#0EA5FF' : '#F5E100',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: bytesToGb(stat?.size ?? 0),
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: `${match.emulatorId} ${filePath}`,
          region: 'GLOBAL',
          ratingLabel: emuInstalled ? match.platformId.toUpperCase() : 'NO EMU',
          externalId: path.basename(filePath),
          executablePath: filePath, // Preserve exact original absolute path
          emulatorId: match.emulatorId,
          originLabel: emuInstalled ? `ROM · ${match.emulatorId}` : `ROM · falta ${match.emulatorId}`,
        });
      }
    }

    const games = Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
    ctx.logger.info(
      'roms',
      `Directorios: ${validRoots.length} · ROMs detectadas: ${games.length} (${missingEmulatorCount} sin emulador instalado).`
    );

    const source: GameSourceDescriptor = {
      id: 'roms-emulator',
      label: 'ROMs y emuladores',
      kind: 'emulator_roms',
      status: 'available',
      gameCount: games.length,
      installedCount: games.length,
      supportsInstallCheck: true,
      supportsLaunch: true,
      reason:
        missingEmulatorCount > 0
          ? `${games.length} ROM(s) detectada(s); ${missingEmulatorCount} sin emulador instalado.`
          : `${games.length} ROM(s) detectada(s) en ${validRoots.length} directorio(s).`,
    };
    return { source, games };
  }
}
