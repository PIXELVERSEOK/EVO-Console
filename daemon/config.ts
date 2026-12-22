import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PerformanceProfileState } from '../src/types/evo.ts';

export const DEFAULT_DAEMON_HOST = '127.0.0.1';
export const DEFAULT_DAEMON_PORT = 47610;

export interface RomDirConfig {
  path: string;
  platformId?: string;
}

export interface EvoDaemonConfig {
  host: string;
  port: number;
  configVersion: number;
  romDirs: RomDirConfig[];
  nativeGameDirs: string[];
  steamDirs: string[];
  heroicDirs: string[];
  lutrisDirs: string[];
  allowedOrigins: string[];
  logFilePath: string;
  performanceProfile: PerformanceProfileState;
}

export function getDefaultConfigPath(): string {
  if (process.env.EVO_DAEMON_CONFIG && process.env.EVO_DAEMON_CONFIG.trim()) {
    return path.resolve(process.env.EVO_DAEMON_CONFIG.trim());
  }
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdgConfig, 'evo-console-os', 'daemon.json');
}

export function getDefaultLogPath(): string {
  if (process.env.EVO_DAEMON_LOG && process.env.EVO_DAEMON_LOG.trim()) {
    return path.resolve(process.env.EVO_DAEMON_LOG.trim());
  }
  const xdgState = process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state');
  return path.join(xdgState, 'evo-console-os', 'daemon.log');
}

export function createDefaultConfig(): EvoDaemonConfig {
  const home = os.homedir();
  return {
    host: DEFAULT_DAEMON_HOST,
    port: DEFAULT_DAEMON_PORT,
    configVersion: 1,
    romDirs: [
      { path: path.join(home, 'EVO', 'roms') },
      { path: path.join(home, 'Games', 'roms') },
    ],
    nativeGameDirs: [
      path.join(home, 'Applications'),
      path.join(home, 'Games', 'native'),
      path.join(home, 'EVO', 'native'),
    ],
    steamDirs: [
      path.join(home, '.local', 'share', 'Steam'),
      path.join(home, '.steam', 'steam'),
      path.join(home, '.steam', 'root'),
      path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'),
    ],
    heroicDirs: [
      path.join(home, '.config', 'heroic'),
      path.join(home, '.var', 'app', 'com.heroicgameslauncher.hgl', 'config', 'heroic'),
    ],
    lutrisDirs: [
      path.join(home, '.config', 'lutris'),
      path.join(home, '.var', 'app', 'net.lutris.Lutris', 'config', 'lutris'),
    ],
    allowedOrigins: [
      'http://127.0.0.1:3000',
      'http://localhost:3000',
      'http://127.0.0.1:4173',
      'http://localhost:4173',
      'http://127.0.0.1:5173',
      'http://localhost:5173',
    ],
    logFilePath: getDefaultLogPath(),
    performanceProfile: {
      activeProfile: 'balanced',
      customTdpWatts: 25,
      customFpsCap: 60,
      customGovernor: 'schedutil',
      customFanCurve: 'standard',
    },
  };
}

function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1' || host === '::1' || host === 'localhost';
}

function sanitizeStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

function sanitizeRomDirs(value: unknown, fallback: RomDirConfig[]): RomDirConfig[] {
  if (!Array.isArray(value)) return fallback.map((d) => ({ ...d }));
  const result: RomDirConfig[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) {
      result.push({ path: item.trim() });
    } else if (
      item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      typeof (item as Record<string, unknown>).path === 'string' &&
      ((item as Record<string, unknown>).path as string).trim()
    ) {
      const rec = item as Record<string, unknown>;
      result.push({
        path: (rec.path as string).trim(),
        platformId:
          typeof rec.platformId === 'string' && rec.platformId.trim()
            ? rec.platformId.trim()
            : undefined,
      });
    }
  }
  return result;
}

export function normalizeConfig(raw: unknown, base: EvoDaemonConfig = createDefaultConfig()): EvoDaemonConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  const rawHost = typeof obj.host === 'string' ? obj.host.trim() : base.host;
  // Strictly keep daemon bound to loopback interface only
  const host = isLoopbackHost(rawHost) ? rawHost : DEFAULT_DAEMON_HOST;
  const rawPort = typeof obj.port === 'number' && Number.isInteger(obj.port) ? obj.port : base.port;
  const port = rawPort >= 1024 && rawPort <= 65535 ? rawPort : DEFAULT_DAEMON_PORT;

  const rawPerf = obj.performanceProfile as Record<string, unknown> | undefined;
  const perf: PerformanceProfileState =
    rawPerf && typeof rawPerf === 'object' && !Array.isArray(rawPerf)
      ? {
          activeProfile:
            rawPerf.activeProfile === 'silent' ||
            rawPerf.activeProfile === 'balanced' ||
            rawPerf.activeProfile === 'performance' ||
            rawPerf.activeProfile === 'custom'
              ? rawPerf.activeProfile
              : base.performanceProfile.activeProfile,
          customTdpWatts:
            typeof rawPerf.customTdpWatts === 'number' && Number.isFinite(rawPerf.customTdpWatts)
              ? Math.max(5, Math.min(120, Math.round(rawPerf.customTdpWatts)))
              : base.performanceProfile.customTdpWatts,
          customFpsCap:
            typeof rawPerf.customFpsCap === 'number' && Number.isFinite(rawPerf.customFpsCap)
              ? Math.max(15, Math.min(240, Math.round(rawPerf.customFpsCap)))
              : base.performanceProfile.customFpsCap,
          customGovernor:
            rawPerf.customGovernor === 'powersave' ||
            rawPerf.customGovernor === 'schedutil' ||
            rawPerf.customGovernor === 'performance'
              ? rawPerf.customGovernor
              : base.performanceProfile.customGovernor,
          customFanCurve:
            rawPerf.customFanCurve === 'quiet' ||
            rawPerf.customFanCurve === 'standard' ||
            rawPerf.customFanCurve === 'aggressive'
              ? rawPerf.customFanCurve
              : base.performanceProfile.customFanCurve,
        }
      : { ...base.performanceProfile };

  return {
    host,
    port,
    configVersion: 1,
    romDirs: sanitizeRomDirs(obj.romDirs, base.romDirs),
    nativeGameDirs: sanitizeStringArray(obj.nativeGameDirs, base.nativeGameDirs),
    steamDirs: sanitizeStringArray(obj.steamDirs, base.steamDirs),
    heroicDirs: sanitizeStringArray(obj.heroicDirs, base.heroicDirs),
    lutrisDirs: sanitizeStringArray(obj.lutrisDirs, base.lutrisDirs),
    allowedOrigins: sanitizeStringArray(obj.allowedOrigins, base.allowedOrigins),
    logFilePath:
      typeof obj.logFilePath === 'string' && obj.logFilePath.trim()
        ? path.resolve(obj.logFilePath.trim())
        : base.logFilePath,
    performanceProfile: perf,
  };
}

export function loadDaemonConfig(configPath: string = getDefaultConfigPath()): EvoDaemonConfig {
  const defaults = createDefaultConfig();
  try {
    if (!fs.existsSync(configPath)) {
      return defaults;
    }
    const content = fs.readFileSync(configPath, 'utf8');
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      console.warn(
        `[EVO] ADVERTENCIA: ${configPath} no contiene un objeto JSON válido; se usan valores por defecto sin sobrescribir el archivo.`
      );
      return defaults;
    }
    return normalizeConfig(parsed, defaults);
  } catch (err) {
    console.warn(
      `[EVO] ADVERTENCIA: no se pudo leer/parsear ${configPath} (${err instanceof Error ? err.message : String(err)}); se usan valores por defecto sin sobrescribir el archivo.`
    );
    return defaults;
  }
}

export function saveDaemonConfig(
  config: EvoDaemonConfig,
  configPath: string = getDefaultConfigPath()
): void {
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}
