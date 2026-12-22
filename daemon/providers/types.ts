import type { GameItem, GameSourceId } from '../../src/types/evo.ts';
import type { EmulatorRuntimeStatus, GameSourceDescriptor } from '../../src/types/platform.ts';
import type { EvoDaemonConfig } from '../config.ts';
import type { DaemonLogger } from '../logger.ts';

export type DaemonLaunchState =
  | 'available'
  | 'not_installed'
  | 'missing_emulator'
  | 'invalid_path'
  | 'launch_failed'
  | 'running';

export interface CommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
}

export interface CommandRunner {
  run(command: string, args: string[], timeoutMs?: number): Promise<CommandResult>;
}

export interface SpawnedProcessHandle {
  pid: number | null;
}

export interface ProcessLauncher {
  launch(command: string, args: string[], cwd?: string): Promise<SpawnedProcessHandle>;
}

export interface NativeLaunchSpec {
  executable: string;
  args: string[];
  cwd?: string;
  desktopFilePath?: string;
}

export interface ProviderScanResult {
  source: GameSourceDescriptor;
  games: GameItem[];
  nativeLaunchSpecs?: Record<string, NativeLaunchSpec>;
}

export interface DaemonGameProvider {
  readonly id: Exclude<GameSourceId, 'demo-catalog'>;
  scan(ctx: DaemonScanContext): Promise<ProviderScanResult>;
}

export interface DaemonEmulatorProvider {
  detect(ctx: DaemonScanContext): Promise<EmulatorRuntimeStatus[]>;
}

export interface DaemonScanContext {
  config: EvoDaemonConfig;
  logger: DaemonLogger;
  commandRunner: CommandRunner;
  emulators: EmulatorRuntimeStatus[];
  /** Optional explicit desktop dirs override for isolated testing. */
  desktopDirs?: string[];
  /** Optional explicit PATH override for isolated binary detection tests. */
  pathDirs?: string[];
}
