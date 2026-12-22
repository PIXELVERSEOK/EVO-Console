import path from 'node:path';
import type { EmulatorRuntimeStatus } from '../../src/types/platform.ts';
import { isExecutableFileSync, safeStatSync } from '../fsUtils.ts';
import type { CommandRunner, DaemonEmulatorProvider, DaemonScanContext } from './types.ts';

export interface EmulatorSpec {
  id: string;
  name: string;
  flatpakIds: string[];
  binaries: string[];
  supportedPlatforms: string[];
}

export const EMULATOR_SPECS: readonly EmulatorSpec[] = [
  {
    id: 'retroarch',
    name: 'RetroArch',
    flatpakIds: ['org.libretro.RetroArch'],
    binaries: ['retroarch'],
    supportedPlatforms: ['atari', 'nes', 'snes', 'gb', 'gba', 'n64', 'mastersystem', 'genesis', 'saturn'],
  },
  {
    id: 'pcsx2',
    name: 'PCSX2',
    flatpakIds: ['net.pcsx2.PCSX2'],
    binaries: ['pcsx2-qt', 'pcsx2', 'PCSX2'],
    supportedPlatforms: ['ps2'],
  },
  {
    id: 'dolphin',
    name: 'Dolphin',
    flatpakIds: ['org.DolphinEmu.dolphin-emu'],
    binaries: ['dolphin-emu', 'dolphin-emu-nogui'],
    supportedPlatforms: ['gamecube', 'wii'],
  },
  {
    id: 'ppsspp',
    name: 'PPSSPP',
    flatpakIds: ['org.ppsspp.PPSSPP'],
    binaries: ['PPSSPPSDL', 'ppsspp', 'ppsspp-qt'],
    supportedPlatforms: ['psp'],
  },
  {
    id: 'rpcs3',
    name: 'RPCS3',
    flatpakIds: ['net.rpcs3.RPCS3'],
    binaries: ['rpcs3'],
    supportedPlatforms: ['ps3'],
  },
  {
    id: 'cemu',
    name: 'Cemu',
    flatpakIds: ['info.cemu.Cemu'],
    binaries: ['cemu', 'Cemu'],
    supportedPlatforms: ['wiiu'],
  },
  {
    id: 'duckstation',
    name: 'DuckStation',
    flatpakIds: ['org.duckstation.DuckStation'],
    binaries: ['duckstation-qt', 'duckstation'],
    supportedPlatforms: ['ps1'],
  },
  {
    id: 'flycast',
    name: 'Flycast',
    flatpakIds: ['org.flycast.Flycast'],
    binaries: ['flycast'],
    supportedPlatforms: ['dreamcast'],
  },
  {
    id: 'melonds',
    name: 'melonDS',
    flatpakIds: ['net.kuribo64.melonDS'],
    binaries: ['melonDS', 'melonds'],
    supportedPlatforms: ['nds'],
  },
  {
    id: 'xemu',
    name: 'xemu',
    flatpakIds: ['app.xemu.xemu'],
    binaries: ['xemu'],
    supportedPlatforms: ['xbox'],
  },
  {
    id: 'azahar',
    name: 'Azahar',
    flatpakIds: ['org.azahar_emu.Azahar'],
    binaries: ['azahar', 'azahar-qt'],
    supportedPlatforms: ['3ds'],
  },
  {
    id: 'vita3k',
    name: 'Vita3K',
    flatpakIds: ['org.vita3k.Vita3K'],
    binaries: ['Vita3K', 'vita3k'],
    supportedPlatforms: ['psvita'],
  },
  {
    id: 'ryujinx',
    name: 'Ryujinx',
    flatpakIds: ['org.ryujinx.Ryujinx'],
    binaries: ['Ryujinx', 'ryujinx'],
    supportedPlatforms: ['switch'],
  },
  {
    id: 'shadps4',
    name: 'shadPS4',
    flatpakIds: ['net.shadps4.shadPS4'],
    binaries: ['shadps4', 'shadPS4'],
    supportedPlatforms: ['ps4'],
  },
  {
    id: 'xenia',
    name: 'Xenia',
    flatpakIds: [],
    binaries: ['xenia_canary', 'xenia'],
    supportedPlatforms: ['xbox360'],
  },
];

export const EMULATOR_SPECS_BY_ID: Record<string, EmulatorSpec> = Object.fromEntries(
  EMULATOR_SPECS.map((spec) => [spec.id, spec])
);

function parseFlatpakOutput(stdout: string): Map<string, string | null> {
  const installed = new Map<string, string | null>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\t+/);
    const appId = parts[0]?.trim();
    if (!appId) continue;
    const version = parts[1]?.trim() || null;
    installed.set(appId, version);
  }
  return installed;
}

function getPathDirs(override?: string[]): string[] {
  if (override) return override;
  const raw = process.env.PATH || '';
  return raw
    .split(path.delimiter)
    .map((p) => p.trim())
    .filter(Boolean);
}

function findBinaryInPath(binaries: string[], pathDirs: string[]): string | null {
  const extensions = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];
  for (const dir of pathDirs) {
    const dirStat = safeStatSync(dir);
    if (!dirStat || !dirStat.isDirectory()) continue;
    for (const bin of binaries) {
      for (const ext of extensions) {
        const candidate = path.join(dir, `${bin}${ext}`);
        if (isExecutableFileSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  return null;
}

async function detectVersionForBinary(
  commandRunner: CommandRunner,
  binaryPath: string
): Promise<string | null> {
  const res = await commandRunner.run(binaryPath, ['--version'], 1500);
  if (!res.ok) return null;
  const firstLine = (res.stdout || res.stderr)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  return firstLine ? firstLine.slice(0, 64) : null;
}

export class SystemEmulatorProvider implements DaemonEmulatorProvider {
  public async detect(ctx: DaemonScanContext): Promise<EmulatorRuntimeStatus[]> {
    const pathDirs = getPathDirs(ctx.pathDirs);

    // Query Flatpak once per scan; gracefully empty if Flatpak is absent (e.g. Windows/minimal Linux)
    let flatpakApps = new Map<string, string | null>();
    const flatpakRes = await ctx.commandRunner.run(
      'flatpak',
      ['list', '--app', '--columns=application,version'],
      4000
    );
    if (flatpakRes.ok && flatpakRes.stdout) {
      flatpakApps = parseFlatpakOutput(flatpakRes.stdout);
      ctx.logger.info('emulators', `Flatpak detectó ${flatpakApps.size} aplicación(es).`);
    } else if (!flatpakRes.ok) {
      ctx.logger.info('emulators', 'Flatpak no disponible o sin respuesta; solo se comprobará PATH.');
    }

    const results: EmulatorRuntimeStatus[] = [];

    for (const spec of EMULATOR_SPECS) {
      // 1. Check Flatpak match
      let matchedFlatpakId: string | null = null;
      let matchedFlatpakVer: string | null = null;
      for (const fpId of spec.flatpakIds) {
        if (flatpakApps.has(fpId)) {
          matchedFlatpakId = fpId;
          matchedFlatpakVer = flatpakApps.get(fpId) ?? null;
          break;
        }
      }

      if (matchedFlatpakId) {
        results.push({
          emulatorId: spec.id,
          installed: true,
          detectedVersion: matchedFlatpakVer,
          executablePath: `flatpak:${matchedFlatpakId}`,
          source: 'flatpak',
          reason: `Detectado vía Flatpak (${matchedFlatpakId}).`,
        });
        continue;
      }

      // 2. Check PATH binary match
      const binaryPath = findBinaryInPath(spec.binaries, pathDirs);
      if (binaryPath) {
        const version = await detectVersionForBinary(ctx.commandRunner, binaryPath);
        results.push({
          emulatorId: spec.id,
          installed: true,
          detectedVersion: version,
          executablePath: binaryPath,
          source: 'system',
          reason: `Detectado en PATH (${binaryPath}).`,
        });
        continue;
      }

      // 3. Not installed (never fabricate installed status)
      results.push({
        emulatorId: spec.id,
        installed: false,
        detectedVersion: null,
        executablePath: null,
        source: 'none',
        reason: 'No encontrado en Flatpak ni en PATH del sistema.',
      });
    }

    return results;
  }
}
