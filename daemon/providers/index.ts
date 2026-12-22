import { execFile } from 'node:child_process';
import type { GameItem } from '../../src/types/evo.ts';
import type { EmulatorRuntimeStatus, GameSourceDescriptor } from '../../src/types/platform.ts';
import { SystemEmulatorProvider } from './emulatorProvider.ts';
import { HeroicProvider } from './heroicProvider.ts';
import { LutrisProvider } from './lutrisProvider.ts';
import { NativeLinuxProvider } from './nativeProvider.ts';
import { RomScannerProvider } from './romProvider.ts';
import { SteamProvider } from './steamProvider.ts';
import type {
  CommandResult,
  CommandRunner,
  DaemonEmulatorProvider,
  DaemonGameProvider,
  DaemonScanContext,
} from './types.ts';

export const DEFAULT_GAME_PROVIDERS: readonly DaemonGameProvider[] = [
  new SteamProvider(),
  new HeroicProvider(),
  new LutrisProvider(),
  new NativeLinuxProvider(),
  new RomScannerProvider(),
];

export const defaultEmulatorProvider: DaemonEmulatorProvider = new SystemEmulatorProvider();

/**
 * Runs a command safely without invoking a shell (`shell: false`).
 */
export function createNodeCommandRunner(): CommandRunner {
  return {
    run(command: string, args: string[], timeoutMs = 4000): Promise<CommandResult> {
      return new Promise((resolve) => {
        execFile(
          command,
          args,
          { shell: false, timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
          (error, stdout, stderr) => {
            if (error) {
              const exitCode =
                typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === 'number'
                  ? ((error as unknown) as { code: number }).code
                  : null;
              resolve({
                ok: false,
                stdout: typeof stdout === 'string' ? stdout : '',
                stderr: typeof stderr === 'string' ? stderr : error.message,
                code: exitCode,
              });
              return;
            }
            resolve({
              ok: true,
              stdout: typeof stdout === 'string' ? stdout : '',
              stderr: typeof stderr === 'string' ? stderr : '',
              code: 0,
            });
          }
        );
      });
    },
  };
}

export interface FullLibraryScanResult {
  scannedAtIso: string;
  emulators: EmulatorRuntimeStatus[];
  games: GameItem[];
  sources: GameSourceDescriptor[];
  nativeLaunchSpecs: Record<string, import('./types.ts').NativeLaunchSpec>;
}

export async function runFullLibraryScan(
  ctx: Omit<DaemonScanContext, 'emulators'>,
  options?: {
    emulatorProvider?: DaemonEmulatorProvider;
    gameProviders?: readonly DaemonGameProvider[];
  }
): Promise<FullLibraryScanResult> {
  const emulatorProvider = options?.emulatorProvider ?? defaultEmulatorProvider;
  const gameProviders = options?.gameProviders ?? DEFAULT_GAME_PROVIDERS;

  const emulators = await emulatorProvider.detect({ ...ctx, emulators: [] });
  const scanCtx: DaemonScanContext = { ...ctx, emulators };

  const games: GameItem[] = [];
  const seenIds = new Set<string>();
  const sources: GameSourceDescriptor[] = [];
  const nativeLaunchSpecs: Record<string, import('./types.ts').NativeLaunchSpec> = {};

  for (const provider of gameProviders) {
    try {
      const result = await provider.scan(scanCtx);
      sources.push(result.source);
      if (result.nativeLaunchSpecs) {
        Object.assign(nativeLaunchSpecs, result.nativeLaunchSpecs);
      }
      for (const game of result.games) {
        if (!seenIds.has(game.id)) {
          seenIds.add(game.id);
          games.push(game);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      ctx.logger.error(provider.id, `Error al escanear proveedor: ${message}`);
      sources.push({
        id: provider.id,
        label: provider.id,
        kind: provider.id === 'roms-emulator' ? 'emulator_roms' : provider.id === 'linux-native' ? 'native' : 'pc_launcher',
        status: 'error',
        gameCount: 0,
        installedCount: 0,
        supportsInstallCheck: true,
        supportsLaunch: true,
        reason: `Error al escanear: ${message}`,
      });
    }
  }

  return {
    scannedAtIso: new Date().toISOString(),
    emulators,
    games,
    sources,
    nativeLaunchSpecs,
  };
}
