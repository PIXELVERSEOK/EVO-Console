import {
  BrowserHardwareProbe,
  GameAvailabilityState,
  GameInstallState,
  GameItem,
  GameRecordType,
  GamePlayabilityState,
  GameSourceId,
  PerformanceProfileId,
  PerformanceProfileState,
} from './evo';

export type PlatformMode = 'demo' | 'linux' | 'windows';

export type ConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR';

export interface PlatformCapabilities {
  nativeSystemInfo: boolean;
  hardwareSensors: boolean;
  powerProfiles: boolean;
  emulatorDetection: boolean;
  dynamicLibrary: boolean;
  sourceDiscovery: boolean;
  gameAvailabilityCheck: boolean;
  nativeGameLaunch: boolean;
  saveManagement: boolean;
  atomicUpdates: boolean;
}

export interface PlatformConnectionState {
  status: ConnectionStatus;
  mode: PlatformMode;
  endpointUrl: string | null;
  lastCheckedIso: string | null;
  errorMessage: string | null;
  daemonVersion: string | null;
  osBase: string | null;
}

export type GameSourceStatus =
  | 'available'
  | 'unavailable'
  | 'not_detected'
  | 'demo'
  | 'error';

export type GameSourceKind =
  | 'demo'
  | 'pc_launcher'
  | 'native'
  | 'emulator_roms';

export interface GameSourceDescriptor {
  id: GameSourceId;
  label: string;
  kind: GameSourceKind;
  status: GameSourceStatus;
  gameCount: number;
  installedCount: number;
  supportsInstallCheck: boolean;
  supportsLaunch: boolean;
  reason: string;
}

export interface GameLibraryQuery {
  sourceId?: GameSourceId;
  recordType?: GameRecordType;
  platformId?: string;
  installedOnly?: boolean;
  search?: string;
}

export interface GameLibraryResult {
  mode: PlatformMode;
  origin: 'demo-catalog' | 'linux-daemon' | 'windows-native';
  syncedAtIso: string;
  games: GameItem[];
  sources: GameSourceDescriptor[];
  error: string | null;
}

/**
 * Extension point allowing new game sources (Steam, Heroic, Lutris, native Linux,
 * ROM scanners, or future launchers) to plug into an EvoPlatform without modifying core UI.
 */
export interface GameSourceProvider {
  readonly id: GameSourceId;
  getDescriptor(): Promise<GameSourceDescriptor>;
  listGames(query?: GameLibraryQuery): Promise<GameItem[]>;
}

export interface SystemStatusResult {
  mode: PlatformMode;
  connection: PlatformConnectionState;
  capabilities: PlatformCapabilities;
  installedEmulatorCount: number | null;
  libraryCount: number;
  sourceCount: number;
  notes: string;
}

export interface LinuxTelemetrySensors {
  cpuTempC: number | null;
  gpuTempC: number | null;
  cpuUsagePct: number | null;
  gpuUsagePct: number | null;
  powerTdpWatts: number | null;
  fanRpm: number | null;
}

export interface NativeWindowsSystemInfo {
  osName: string;
  osVersion: string;
  osBuild: string;
  architecture: string;
  cpuName: string | null;
  logicalProcessorCount: number | null;
  totalMemoryBytes: number | null;
  gpuNames: string[];
}

export interface NativeBatteryInfo {
  available: boolean;
  levelLabel: string | null;
  powerSource: 'wired' | 'wireless' | 'unknown';
  note: string;
}

export interface NativeConnectivityEvent {
  timestampMs: number;
  kind: string;
  deviceId: string;
  detail: string;
}

export interface NativeConnectivityStats {
  disconnectCount: number;
  reconnectCount: number;
  readErrors: number;
  hidErrors: number;
  xinputErrors: number;
  protocolChanges: number;
  events: NativeConnectivityEvent[];
}

export interface NativeVibrationResult {
  sent: boolean;
  commandLatencyMs: number;
  strong: number;
  weak: number;
  durationMs: number;
  error: string | null;
  note: string;
}

export interface NativeWindowsControllerDevice {
  id: string;
  modelId: string;
  modelName: string;
  family: string;
  manufacturer: string;
  product: string;
  serialNumber: string | null;
  firmwareVersion: string | null;
  vendorId: string | null;
  productId: string | null;
  instanceId: string;
  devicePath: string | null;
  hidInterfaces: string[];
  protocol: string;
  driverHint: string | null;
  status: string;
  readable: boolean;
  readError: string | null;
  xinputSlot: number | null;
  supportsRumble: boolean;
  supportsIndependentMotors: boolean;
  battery: NativeBatteryInfo;
  buttonCount: number;
  axisCount: number;
}

export interface NativeControllerButtonState {
  pressed: boolean;
  value: number;
}

export interface NativeControllerState {
  id: string;
  connected: boolean;
  timestampMs: number;
  nativeTimestampUs: number;
  packetNumber: number | null;
  sourceKind: string;
  buttons: NativeControllerButtonState[];
  axes: number[];
  triggers: { left: number; right: number };
  dpad: { up: boolean; down: boolean; left: boolean; right: boolean };
  rawButtonCount: number;
  rawAxisCount: number;
}

export interface NativeControllerScanResult {
  devices: NativeWindowsControllerDevice[];
  scannedAtMs: number;
  connectivity: NativeConnectivityStats;
}

export interface HardwareDetectionResult {
  source: 'browser-only' | 'linux-daemon' | 'windows-native';
  browserProbe: BrowserHardwareProbe;
  sensors: LinuxTelemetrySensors;
  sensorsAvailable: boolean;
  unavailableReason: string | null;
  nativeSystemInfo?: NativeWindowsSystemInfo;
}

export interface EmulatorRuntimeStatus {
  emulatorId: string;
  installed: boolean;
  detectedVersion: string | null;
  executablePath: string | null;
  source: 'none' | 'flatpak' | 'system' | 'appimage' | 'configured';
  reason: string;
}

export interface GameEngineSession {
  id: string;
  gameId: string;
  title: string;
  sourceId: GameSourceId;
  processId: number | null;
  startedAtIso: string;
  endedAtIso: string | null;
  durationSeconds: number | null;
  exitCode: number | null;
  launchMethod: 'direct' | 'delegated' | 'emulator';
  result:
    | 'running'
    | 'completed'
    | 'exited'
    | 'interrupted'
    | 'handoff_requested'
    | 'handoff_completed'
    | 'handoff_failed';
}

export interface NativeGameEngineCatalog {
  games: GameItem[];
  sources: GameSourceDescriptor[];
  emulators: EmulatorRuntimeStatus[];
  favoriteIds: string[];
  collections: Record<string, string[]>;
  sessions: GameEngineSession[];
  romDirs: string[];
  emulatorPaths: Record<string, string>;
  emulatorConfigPaths: Record<string, string>;
  scanErrors: string[];
  scannedAtIso: string | null;
  scanning: boolean;
  metadataCacheCount: number;
}

export interface GameMetadataCacheEntry {
  gameId: string;
  providerId: string;
  externalId: string;
  title: string;
  platformId: string;
  coverPath: string | null;
  logoPath: string | null;
  backgroundPath: string | null;
  screenshotPaths: string[];
  verified: boolean;
  confirmedByUser: boolean;
  cachedAtIso: string;
}

export interface MetadataProviderStatus {
  id: 'igdb' | 'screenscraper' | 'steamgriddb';
  configured: boolean;
  ready: boolean;
  authenticated: boolean;
  lastQueryIso: string | null;
  lastResultCount: number | null;
  lastError: string | null;
  reason: string;
}

export interface MetadataCredentials {
  providerId: 'igdb' | 'screenscraper' | 'steamgriddb';
  fields: Record<string, string>;
}

export interface GameAvailabilityResult {
  gameId: string;
  existsInCatalog: boolean;
  recordType: GameRecordType | null;
  sourceId: GameSourceId | null;
  installState: GameInstallState;
  availabilityState: GameAvailabilityState;
  available: boolean;
  resolvedPath: string | null;
  emulatorId: string | null;
  playabilityState?: GamePlayabilityState;
  reason: string;
}

export type LaunchErrorCode =
  | 'GAME_NOT_FOUND'
  | 'DEMO_RECORD_NOT_LAUNCHABLE'
  | 'LINUX_MODE_REQUIRED'
  | 'DAEMON_DISCONNECTED'
  | 'GAME_UNAVAILABLE'
  | 'EMULATOR_NOT_ASSIGNED'
  | 'EMULATOR_NOT_INSTALLED'
  | 'OPENER_NOT_FOUND'
  | 'ALREADY_RUNNING'
  | 'INVALID_PATH'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'LAUNCH_REJECTED'
  | 'CONFIGURATION_REQUIRED'
  | 'NOT_COMPATIBLE'
  | 'WINDOWS_NATIVE_LAUNCH_NOT_IMPLEMENTED';

export interface GameLaunchRequest {
  gameId: string;
  emulatorId?: string;
  fullscreen?: boolean;
  profileOverride?: PerformanceProfileId;
}

export type GameLaunchResult =
  | {
      ok: true;
      launched: boolean;
      mode: 'linux' | 'windows';
      gameId: string;
      sourceId: GameSourceId;
      emulatorId: string | null;
      launchMethod: 'direct' | 'delegated' | 'emulator';
      launchState: 'process_started' | 'handoff_requested' | 'emulator_started';
      command: string;
      pid: number | null;
      startedAtIso: string;
      sessionId?: string;
    }
  | {
      ok: false;
      launched: false;
      mode: PlatformMode;
      gameId: string;
      errorCode: LaunchErrorCode;
      message: string;
      missingRequirements: string[];
    };

export interface PerformanceProfileResult {
  applied: boolean;
  persistedLocally: boolean;
  activeProfile: PerformanceProfileId;
  state: PerformanceProfileState;
  message: string;
  error: string | null;
}

/**
 * Central platform contract decoupling EVO Launcher UI from runtime backends and game sources.
 * Implementations:
 * - DemoPlatformAdapter (browser demo catalog)
 * - LinuxPlatformAdapter (local HTTP daemon via linuxBridge)
 * - WindowsPlatformAdapter (Tauri native system information; game integration pending)
 */
export interface EvoPlatform {
  readonly mode: PlatformMode;
  getConnectionState(): PlatformConnectionState;
  connect(): Promise<PlatformConnectionState>;
  disconnect(): void;
  getCapabilities(): Promise<PlatformCapabilities>;
  getSystemStatus(): Promise<SystemStatusResult>;
  detectHardware(): Promise<HardwareDetectionResult>;
  getInstalledEmulators(): Promise<EmulatorRuntimeStatus[]>;
  getGameLibrary(query?: GameLibraryQuery): Promise<GameLibraryResult>;
  getGameSources(): Promise<GameSourceDescriptor[]>;
  getGameById(gameId: string): Promise<GameItem | null>;
  registerGameSourceProvider(provider: GameSourceProvider): void;
  checkGameAvailability(gameId: string): Promise<GameAvailabilityResult>;
  launchGame(request: GameLaunchRequest): Promise<GameLaunchResult>;
  rescanLibrary?(): Promise<{ ok: boolean; error: string | null }>;
  getEngineCatalog?(): Promise<NativeGameEngineCatalog>;
  getMetadataProviders?(): Promise<MetadataProviderStatus[]>;
  getMetadataForGame?(gameId: string): Promise<GameMetadataCacheEntry[]>;
  setMetadataCredentials?(credentials: MetadataCredentials): Promise<MetadataProviderStatus[]>;
  searchMetadata?(gameId: string, providerId: 'igdb' | 'screenscraper' | 'steamgriddb'): Promise<GameMetadataCacheEntry[]>;
  confirmMetadata?(gameId: string, providerId: 'igdb' | 'screenscraper' | 'steamgriddb', externalId: string): Promise<void>;
  setGameFavorite?(gameId: string, favorite: boolean): Promise<string[]>;
  setCollection?(
    name: string,
    gameIds: string[]
  ): Promise<Record<string, string[]>>;
  setRomDirectories?(directories: string[]): Promise<NativeGameEngineCatalog>;
  setEmulatorPath?(
    emulatorId: string,
    executablePath: string | null
  ): Promise<NativeGameEngineCatalog>;
  setEmulatorConfigPath?(
    emulatorId: string,
    configPath: string | null
  ): Promise<NativeGameEngineCatalog>;
  cancelLibraryScan?(): Promise<void>;
  getNativeControllers?(): Promise<NativeWindowsControllerDevice[]>;
  scanNativeControllers?(): Promise<NativeControllerScanResult>;
  startNativeControllerStream?(): Promise<void>;
  stopNativeControllerStream?(): Promise<void>;
  vibrateNativeController?(
    deviceId: string,
    strong: number,
    weak: number,
    durationMs: number
  ): Promise<NativeVibrationResult>;
  getPerformanceProfile(): Promise<PerformanceProfileState>;
  setPerformanceProfile(next: PerformanceProfileState): Promise<PerformanceProfileResult>;
}
