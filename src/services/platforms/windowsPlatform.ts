import { invoke } from '@tauri-apps/api/core';
import { EMULATORS } from '../../data/emulators';
import { GameItem, GameSourceId, PerformanceProfileState } from '../../types/evo';
import {
  EmulatorRuntimeStatus,
  EvoPlatform,
  GameAvailabilityResult,
  GameLaunchRequest,
  GameLaunchResult,
  GameLibraryQuery,
  GameLibraryResult,
  GameSourceDescriptor,
  GameSourceProvider,
  HardwareDetectionResult,
  GameEngineSession,
  NativeBatteryInfo,
  NativeConnectivityStats,
  NativeControllerScanResult,
  NativeGameEngineCatalog,
  NativeVibrationResult,
  NativeWindowsControllerDevice,
  NativeWindowsSystemInfo,
  MetadataProviderStatus,
  GameMetadataCacheEntry,
  MetadataCredentials,
  PerformanceProfileResult,
  PlatformCapabilities,
  PlatformConnectionState,
  SystemStatusResult,
} from '../../types/platform';
import { emptyLinuxSensors, probeBrowserHardware } from '../linuxBridge';
import { loadUserPreferences, saveUserPreferences, StorageLike } from '../storage';

const EMPTY_CAPABILITIES: PlatformCapabilities = {
  nativeSystemInfo: false,
  hardwareSensors: false,
  powerProfiles: false,
  emulatorDetection: false,
  dynamicLibrary: false,
  sourceDiscovery: false,
  gameAvailabilityCheck: false,
  nativeGameLaunch: false,
  saveManagement: false,
  atomicUpdates: false,
};

export type WindowsCommandInvoker = (
  command: string,
  args?: Record<string, unknown>
) => Promise<unknown>;

export interface WindowsPlatformOptions {
  storage?: StorageLike | null;
  invokeImpl?: WindowsCommandInvoker;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseWindowsSystemInfo(value: unknown): NativeWindowsSystemInfo | null {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.osName) ||
    !isNonEmptyString(value.osVersion) ||
    !isNonEmptyString(value.osBuild) ||
    !isNonEmptyString(value.architecture) ||
    !(value.cpuName === null || isNonEmptyString(value.cpuName)) ||
    !(
      value.logicalProcessorCount === null ||
      (typeof value.logicalProcessorCount === 'number' &&
        Number.isInteger(value.logicalProcessorCount) &&
        value.logicalProcessorCount > 0)
    ) ||
    !(
      value.totalMemoryBytes === null ||
      (typeof value.totalMemoryBytes === 'number' &&
        Number.isFinite(value.totalMemoryBytes) &&
        value.totalMemoryBytes > 0)
    ) ||
    !Array.isArray(value.gpuNames) ||
    !value.gpuNames.every(isNonEmptyString)
  ) {
    return null;
  }

  return {
    osName: value.osName,
    osVersion: value.osVersion,
    osBuild: value.osBuild,
    architecture: value.architecture,
    cpuName: value.cpuName,
    logicalProcessorCount: value.logicalProcessorCount,
    totalMemoryBytes: value.totalMemoryBytes,
    gpuNames: value.gpuNames,
  };
}

const GAME_SOURCES = [
  'demo-catalog',
  'steam',
  'epic',
  'gog',
  'heroic',
  'lutris',
  'linux-native',
  'roms-emulator',
] as const;
const PLAYABILITY_STATES = [
  'available',
  'not_installed',
  'emulator_missing',
  'file_missing',
  'not_compatible',
  'configuration_required',
  'unknown',
] as const;

function parseGameItem(value: unknown): GameItem | null {
  if (!isRecord(value)) return null;
  const requiredStrings = [
    'id',
    'title',
    'platformId',
    'recordType',
    'installState',
    'availabilityState',
    'sourceId',
    'genre',
    'developer',
    'summaryEs',
    'summaryEn',
    'coverVariant',
    'coverAccent',
    'verificationStatus',
    'plannedCommand',
    'region',
    'ratingLabel',
  ];
  if (!requiredStrings.every((key) => isNonEmptyString(value[key]))) return null;
  if (
    value.recordType !== 'REAL' ||
    (value.installState !== 'installed' && value.installState !== 'not_installed') ||
    !GAME_SOURCES.includes(value.sourceId as (typeof GAME_SOURCES)[number]) ||
    !['available', 'missing_files', 'unavailable_offline', 'demo_virtual', 'unknown'].includes(
      String(value.availabilityState)
    ) ||
    !['signal', 'circuit', 'horizon', 'monolith', 'strata', 'vector'].includes(
      String(value.coverVariant)
    ) ||
    !['REAL', 'DEMO', 'UNVERIFIED'].includes(String(value.verificationStatus)) ||
    typeof value.year !== 'number' ||
    typeof value.estimatedSizeGb !== 'number' ||
    typeof value.playTimeMinutes !== 'number' ||
    typeof value.isDemoData !== 'boolean' ||
    typeof value.installedDemo !== 'boolean' ||
    !(value.lastPlayedIso === null || typeof value.lastPlayedIso === 'string') ||
    !(value.externalId === null || value.externalId === undefined || typeof value.externalId === 'string') ||
    !(value.executablePath === null || value.executablePath === undefined || typeof value.executablePath === 'string') ||
    !(value.emulatorId === null || value.emulatorId === undefined || typeof value.emulatorId === 'string') ||
    !(value.originLabel === null || value.originLabel === undefined || typeof value.originLabel === 'string') ||
    !(value.launchMethod === null || value.launchMethod === undefined || typeof value.launchMethod === 'string') ||
    !(value.launchId === null || value.launchId === undefined || typeof value.launchId === 'string') ||
    !(value.launcherPath === null || value.launcherPath === undefined || typeof value.launcherPath === 'string') ||
    !(value.romPaths === undefined || (Array.isArray(value.romPaths) && value.romPaths.every(isNonEmptyString))) ||
    !(value.canLaunch === undefined || typeof value.canLaunch === 'boolean') ||
    !(value.playabilityState === undefined || PLAYABILITY_STATES.includes(value.playabilityState as (typeof PLAYABILITY_STATES)[number])) ||
    !(value.emulatorOptions === undefined || (Array.isArray(value.emulatorOptions) && value.emulatorOptions.every(isNonEmptyString))) ||
    !(value.romSetId === undefined || value.romSetId === null || typeof value.romSetId === 'string') ||
    !(value.romSetVersion === undefined || value.romSetVersion === null || typeof value.romSetVersion === 'string') ||
    !(value.compatibilityStatus === undefined || ['verified', 'unknown', 'not_compatible'].includes(String(value.compatibilityStatus))) ||
    !(value.compatibilityWarning === undefined || value.compatibilityWarning === null || typeof value.compatibilityWarning === 'string') ||
    !(value.systemConfigRequired === undefined || typeof value.systemConfigRequired === 'boolean')
  ) {
    return null;
  }
  return {
    id: value.id as string,
    title: value.title as string,
    platformId: value.platformId as string,
    recordType: value.recordType,
    installState: value.installState,
    availabilityState: value.availabilityState as GameItem['availabilityState'],
    sourceId: value.sourceId as GameItem['sourceId'],
    year: value.year,
    genre: value.genre as string,
    developer: value.developer as string,
    summaryEs: value.summaryEs as string,
    summaryEn: value.summaryEn as string,
    coverVariant: value.coverVariant as GameItem['coverVariant'],
    coverAccent: value.coverAccent as string,
    verificationStatus: value.verificationStatus as GameItem['verificationStatus'],
    isDemoData: value.isDemoData,
    installedDemo: value.installedDemo,
    estimatedSizeGb: value.estimatedSizeGb,
    playTimeMinutes: value.playTimeMinutes,
    lastPlayedIso: value.lastPlayedIso,
    plannedCommand: value.plannedCommand as string,
    region: value.region as string,
    ratingLabel: value.ratingLabel as string,
    externalId: value.externalId as string | null | undefined,
    executablePath: value.executablePath as string | null | undefined,
    emulatorId: value.emulatorId as string | null | undefined,
    originLabel: value.originLabel as string | undefined,
    launchMethod: value.launchMethod as string | null | undefined,
    launchId: value.launchId as string | null | undefined,
    launcherPath: value.launcherPath as string | null | undefined,
    romPaths: value.romPaths as string[] | undefined,
    canLaunch: value.canLaunch as boolean | undefined,
    playabilityState: value.playabilityState as GameItem['playabilityState'],
    emulatorOptions: value.emulatorOptions as string[] | undefined,
    romSetId: value.romSetId as string | null | undefined,
    romSetVersion: value.romSetVersion as string | null | undefined,
    compatibilityStatus: value.compatibilityStatus as GameItem['compatibilityStatus'],
    compatibilityWarning: value.compatibilityWarning as string | null | undefined,
    systemConfigRequired: value.systemConfigRequired as boolean | undefined,
  };
}

function parseSource(value: unknown): GameSourceDescriptor | null {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.label) ||
    !isNonEmptyString(value.kind) ||
    !['available', 'unavailable', 'not_detected', 'demo', 'error'].includes(String(value.status)) ||
    typeof value.gameCount !== 'number' ||
    typeof value.installedCount !== 'number' ||
    typeof value.supportsInstallCheck !== 'boolean' ||
    typeof value.supportsLaunch !== 'boolean' ||
    typeof value.reason !== 'string'
  ) {
    return null;
  }
  if (!['demo', 'pc_launcher', 'native', 'emulator_roms'].includes(String(value.kind))) return null;
  return {
    id: value.id as GameSourceId,
    label: value.label,
    kind: value.kind as GameSourceDescriptor['kind'],
    status: value.status as GameSourceDescriptor['status'],
    gameCount: value.gameCount,
    installedCount: value.installedCount,
    supportsInstallCheck: value.supportsInstallCheck,
    supportsLaunch: value.supportsLaunch,
    reason: value.reason,
  };
}

function parseEmulator(value: unknown): EmulatorRuntimeStatus | null {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.emulatorId) ||
    typeof value.installed !== 'boolean' ||
    !(value.detectedVersion === null || typeof value.detectedVersion === 'string') ||
    !(value.executablePath === null || typeof value.executablePath === 'string') ||
    !['none', 'flatpak', 'system', 'appimage', 'configured'].includes(String(value.source)) ||
    typeof value.reason !== 'string'
  ) {
    return null;
  }
  return {
    emulatorId: value.emulatorId,
    installed: value.installed,
    detectedVersion: value.detectedVersion,
    executablePath: value.executablePath,
    source: value.source as EmulatorRuntimeStatus['source'],
    reason: value.reason,
  };
}

function parseSession(value: unknown): GameEngineSession | null {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.gameId) ||
    !isNonEmptyString(value.title) ||
    !GAME_SOURCES.includes(value.sourceId as (typeof GAME_SOURCES)[number]) ||
    !(value.processId === null || typeof value.processId === 'number') ||
    !isNonEmptyString(value.startedAtIso) ||
    !(value.endedAtIso === null || typeof value.endedAtIso === 'string') ||
    !(value.durationSeconds === null || typeof value.durationSeconds === 'number') ||
    !(value.exitCode === null || typeof value.exitCode === 'number') ||
    !['direct', 'delegated', 'emulator'].includes(String(value.launchMethod)) ||
    ![
      'running',
      'completed',
      'exited',
      'interrupted',
      'handoff_requested',
      'handoff_completed',
      'handoff_failed',
    ].includes(String(value.result))
  ) {
    return null;
  }
  return {
    id: value.id,
    gameId: value.gameId,
    title: value.title,
    sourceId: value.sourceId as GameSourceId,
    processId: value.processId,
    startedAtIso: value.startedAtIso,
    endedAtIso: value.endedAtIso,
    durationSeconds: value.durationSeconds,
    exitCode: value.exitCode,
    launchMethod: value.launchMethod as GameEngineSession['launchMethod'],
    result: value.result as GameEngineSession['result'],
  };
}

function parseMetadataProviderStatus(value: unknown): MetadataProviderStatus | null {
  if (
    !isRecord(value) ||
    !['igdb', 'screenscraper', 'steamgriddb'].includes(String(value.id)) ||
    typeof value.configured !== 'boolean' ||
    typeof value.ready !== 'boolean' ||
    typeof value.authenticated !== 'boolean' ||
    !(value.lastQueryIso === null || typeof value.lastQueryIso === 'string') ||
    !(value.lastResultCount === null || Number.isInteger(value.lastResultCount)) ||
    !(value.lastError === null || typeof value.lastError === 'string') ||
    typeof value.reason !== 'string'
  ) {
    return null;
  }
  return {
    id: value.id as MetadataProviderStatus['id'],
    configured: value.configured,
    ready: value.ready,
    authenticated: value.authenticated,
    lastQueryIso: value.lastQueryIso,
    lastResultCount: value.lastResultCount as number | null,
    lastError: value.lastError,
    reason: value.reason,
  };
}

function parseEngineCatalog(value: unknown): NativeGameEngineCatalog | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.games) ||
    !Array.isArray(value.sources) ||
    !Array.isArray(value.emulators) ||
    !Array.isArray(value.favoriteIds) ||
    !isRecord(value.collections) ||
    !Array.isArray(value.sessions) ||
    !Array.isArray(value.romDirs) ||
    !isRecord(value.emulatorPaths) ||
    !isRecord(value.emulatorConfigPaths) ||
    !Array.isArray(value.scanErrors) ||
    !(value.scannedAtIso === null || typeof value.scannedAtIso === 'string') ||
    typeof value.scanning !== 'boolean' ||
    typeof value.metadataCacheCount !== 'number'
  ) {
    return null;
  }
  const games = value.games.map(parseGameItem);
  const sources = value.sources.map(parseSource);
  const emulators = value.emulators.map(parseEmulator);
  const sessions = value.sessions.map(parseSession);
  const parsedGames = games.filter((item): item is GameItem => item !== null);
  const parsedSources = sources.filter((item): item is GameSourceDescriptor => item !== null);
  const parsedEmulators = emulators.filter((item): item is EmulatorRuntimeStatus => item !== null);
  const parsedSessions = sessions.filter((item): item is GameEngineSession => item !== null);
  const favoriteIds = value.favoriteIds.filter(isNonEmptyString);
  const collections = Object.fromEntries(
    Object.entries(value.collections).filter(
      (entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) && entry[1].every(isNonEmptyString)
    )
  );
  const romDirs = value.romDirs.filter(isNonEmptyString);
  const scanErrors = value.scanErrors.filter((item): item is string => typeof item === 'string');
  const emulatorPaths = Object.fromEntries(
    Object.entries(value.emulatorPaths).filter((entry): entry is [string, string] => isNonEmptyString(entry[1]))
  );
  const emulatorConfigPaths = Object.fromEntries(
    Object.entries(value.emulatorConfigPaths).filter(
      (entry): entry is [string, string] => isNonEmptyString(entry[1])
    )
  );
  if (
    parsedGames.length !== value.games.length ||
    parsedSources.length !== value.sources.length ||
    parsedEmulators.length !== value.emulators.length ||
    parsedSessions.length !== value.sessions.length ||
    favoriteIds.length !== value.favoriteIds.length ||
    Object.keys(collections).length !== Object.keys(value.collections).length ||
    romDirs.length !== value.romDirs.length ||
    scanErrors.length !== value.scanErrors.length ||
    Object.keys(emulatorPaths).length !== Object.keys(value.emulatorPaths).length ||
    Object.keys(emulatorConfigPaths).length !== Object.keys(value.emulatorConfigPaths).length
  ) {
    return null;
  }
  return {
    games: parsedGames,
    sources: parsedSources,
    emulators: parsedEmulators,
    favoriteIds,
    collections,
    sessions: parsedSessions,
    romDirs,
    emulatorPaths,
    emulatorConfigPaths,
    scanErrors,
    scannedAtIso: value.scannedAtIso as string | null,
    scanning: value.scanning,
    metadataCacheCount: value.metadataCacheCount,
  };
}

function parseMetadataCacheEntry(value: unknown): GameMetadataCacheEntry | null {
  if (
    !isRecord(value) ||
    !['igdb', 'screenscraper', 'steamgriddb', 'local'].includes(String(value.providerId)) ||
    !isNonEmptyString(value.gameId) ||
    !isNonEmptyString(value.externalId) ||
    !isNonEmptyString(value.title) ||
    !isNonEmptyString(value.platformId) ||
    !(value.coverPath === null || typeof value.coverPath === 'string') ||
    !(value.logoPath === null || typeof value.logoPath === 'string') ||
    !(value.backgroundPath === null || typeof value.backgroundPath === 'string') ||
    !Array.isArray(value.screenshotPaths) ||
    !value.screenshotPaths.every((item) => typeof item === 'string') ||
    typeof value.verified !== 'boolean' ||
    typeof value.confirmedByUser !== 'boolean' ||
    !isNonEmptyString(value.cachedAtIso)
  ) {
    return null;
  }
  return {
    gameId: value.gameId,
    providerId: value.providerId as GameMetadataCacheEntry['providerId'],
    externalId: value.externalId,
    title: value.title,
    platformId: value.platformId,
    coverPath: value.coverPath,
    logoPath: value.logoPath,
    backgroundPath: value.backgroundPath,
    screenshotPaths: value.screenshotPaths,
    verified: value.verified,
    confirmedByUser: value.confirmedByUser,
    cachedAtIso: value.cachedAtIso,
  };
}

function filterGames(games: GameItem[], query?: GameLibraryQuery): GameItem[] {
  if (!query) return [...games];
  const search = query.search?.trim().toLowerCase() ?? '';
  return games.filter((game) => {
    if (query.sourceId && game.sourceId !== query.sourceId) return false;
    if (query.recordType && game.recordType !== query.recordType) return false;
    if (query.platformId && game.platformId !== query.platformId) return false;
    if (query.installedOnly && game.installState !== 'installed') return false;
    return !search || `${game.title} ${game.platformId} ${game.genre} ${game.developer}`.toLowerCase().includes(search);
  });
}

export class WindowsPlatformAdapter implements EvoPlatform {
  public readonly mode = 'windows' as const;
  private readonly storage?: StorageLike | null;
  private readonly invokeImpl: WindowsCommandInvoker;
  private readonly extraProviders = new Map<string, GameSourceProvider>();
  private nativeSystemInfo: NativeWindowsSystemInfo | null = null;
  private engineReady = false;
  private engineError: string | null = null;
  private connection: PlatformConnectionState = {
    status: 'DISCONNECTED',
    mode: 'windows',
    endpointUrl: null,
    lastCheckedIso: null,
    errorMessage: null,
    daemonVersion: null,
    osBase: null,
  };

  constructor(options: WindowsPlatformOptions = {}) {
    this.storage = options.storage;
    this.invokeImpl = options.invokeImpl ?? ((command, args) => invoke<unknown>(command, args));
  }

  private async querySystemInfo(): Promise<NativeWindowsSystemInfo> {
    const info = parseWindowsSystemInfo(await this.invokeImpl('get_windows_system_info'));
    if (!info) {
      throw new Error('El comando nativo devolvió información del sistema Windows inválida.');
    }
    this.nativeSystemInfo = info;
    return info;
  }

  public registerGameSourceProvider(provider: GameSourceProvider): void {
    this.extraProviders.set(provider.id, provider);
  }

  public getConnectionState(): PlatformConnectionState {
    return { ...this.connection };
  }

  public async connect(): Promise<PlatformConnectionState> {
    this.connection = {
      ...this.connection,
      status: 'CONNECTING',
      errorMessage: null,
      lastCheckedIso: new Date().toISOString(),
    };
    try {
      const info = await this.querySystemInfo();
      this.connection = {
        ...this.connection,
        status: 'CONNECTED',
        lastCheckedIso: new Date().toISOString(),
        errorMessage: null,
        osBase: `${info.osName} ${info.osVersion} (build ${info.osBuild})`,
      };
      try {
        await this.invokeEngineCatalog('engine_rescan');
        this.engineReady = true;
        this.engineError = null;
      } catch (error) {
        this.engineReady = false;
        this.engineError = error instanceof Error ? error.message : String(error);
      }
    } catch (error) {
      this.nativeSystemInfo = null;
      this.engineReady = false;
      this.engineError = null;
      this.connection = {
        ...this.connection,
        status: 'ERROR',
        lastCheckedIso: new Date().toISOString(),
        errorMessage: error instanceof Error ? error.message : String(error),
        osBase: null,
      };
    }
    return this.getConnectionState();
  }

  public disconnect(): void {
    this.nativeSystemInfo = null;
    this.engineReady = false;
    this.connection = {
      ...this.connection,
      status: 'DISCONNECTED',
      lastCheckedIso: new Date().toISOString(),
      errorMessage: null,
      osBase: null,
    };
  }

  public async getCapabilities(): Promise<PlatformCapabilities> {
    return {
      ...EMPTY_CAPABILITIES,
      nativeSystemInfo: this.connection.status === 'CONNECTED' && this.nativeSystemInfo !== null,
      emulatorDetection: this.engineReady,
      dynamicLibrary: this.engineReady,
      sourceDiscovery: this.engineReady,
      gameAvailabilityCheck: this.engineReady,
      nativeGameLaunch: this.engineReady,
    };
  }

  public async getSystemStatus(): Promise<SystemStatusResult> {
    const [capabilities, library] = await Promise.all([
      this.getCapabilities(),
      this.getGameLibrary(),
    ]);
    return {
      mode: 'windows',
      connection: this.getConnectionState(),
      capabilities,
      installedEmulatorCount: this.engineReady
        ? (await this.getInstalledEmulators()).filter((item) => item.installed).length
        : null,
      libraryCount: library.games.length,
      sourceCount: library.sources.length,
      notes:
        this.connection.status === 'CONNECTED' && this.engineReady
          ? 'Motor nativo activo: Steam, emuladores configurados y carpetas ROM autorizadas.'
          : this.connection.status === 'CONNECTED'
            ? this.engineError || 'El motor nativo no respondió; no se habilita el lanzamiento.'
          : this.connection.errorMessage || 'La consulta nativa de Windows no está conectada.',
    };
  }

  public async detectHardware(): Promise<HardwareDetectionResult> {
    if (this.connection.status !== 'CONNECTED') {
      return {
        source: 'browser-only',
        browserProbe: probeBrowserHardware(),
        sensors: emptyLinuxSensors(),
        sensorsAvailable: false,
        unavailableReason:
          this.connection.errorMessage ||
          'El backend nativo de Windows no está conectado; se muestran solo datos del navegador.',
      };
    }

    let info = this.nativeSystemInfo;
    if (!info) {
      try {
        info = await this.querySystemInfo();
      } catch (error) {
        return {
          source: 'browser-only',
          browserProbe: probeBrowserHardware(),
          sensors: emptyLinuxSensors(),
          sensorsAvailable: false,
          unavailableReason: error instanceof Error ? error.message : String(error),
        };
      }
    }

    return {
      source: 'windows-native',
      browserProbe: probeBrowserHardware(),
      sensors: emptyLinuxSensors(),
      sensorsAvailable: false,
      unavailableReason:
        'La consulta nativa identifica el sistema y el hardware; las métricas de temperatura, carga, TDP y ventiladores aún no están implementadas.',
      nativeSystemInfo: info,
    };
  }

  public async getInstalledEmulators(): Promise<EmulatorRuntimeStatus[]> {
    try {
      return (await this.getEngineCatalog()).emulators;
    } catch (error) {
      return EMULATORS.map((emulator) => ({
        emulatorId: emulator.id,
        installed: false,
        detectedVersion: null,
        executablePath: null,
        source: 'none',
        reason: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  public async getGameLibrary(query?: GameLibraryQuery): Promise<GameLibraryResult> {
    try {
      const catalog = await this.getEngineCatalog();
      return {
        mode: 'windows',
        origin: 'windows-native',
        syncedAtIso: catalog.scannedAtIso ?? new Date().toISOString(),
        games: filterGames(catalog.games, query),
        sources: catalog.sources,
        error: catalog.scanErrors.length ? catalog.scanErrors.join('\n') : null,
      };
    } catch (error) {
      return {
        mode: 'windows',
        origin: 'windows-native',
        syncedAtIso: new Date().toISOString(),
        games: [],
        sources: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  public async getGameSources(): Promise<GameSourceDescriptor[]> {
    return (await this.getEngineCatalog()).sources;
  }

  public async getGameById(gameId: string): Promise<GameItem | null> {
    return (await this.getEngineCatalog()).games.find((item) => item.id === gameId) ?? null;
  }

  public async checkGameAvailability(gameId: string): Promise<GameAvailabilityResult> {
    let response: unknown;
    try {
      response = await this.invokeImpl('engine_check_availability', { gameId });
    } catch (error) {
      return {
        gameId,
        existsInCatalog: false,
        recordType: null,
        sourceId: null,
        installState: 'unknown',
        availabilityState: 'unknown',
        available: false,
        resolvedPath: null,
        emulatorId: null,
        playabilityState: 'unknown',
        reason: error instanceof Error ? error.message : String(error),
      };
    }
    if (
      !isRecord(response) ||
      typeof response.gameId !== 'string' ||
      typeof response.existsInCatalog !== 'boolean' ||
      !(response.recordType === null || response.recordType === 'REAL' || response.recordType === 'DEMO') ||
      !(response.sourceId === null || GAME_SOURCES.includes(response.sourceId as (typeof GAME_SOURCES)[number])) ||
      typeof response.installState !== 'string' ||
      typeof response.availabilityState !== 'string' ||
      typeof response.available !== 'boolean' ||
      !(response.resolvedPath === null || typeof response.resolvedPath === 'string') ||
      !(response.emulatorId === null || typeof response.emulatorId === 'string') ||
      !PLAYABILITY_STATES.includes(response.playabilityState as (typeof PLAYABILITY_STATES)[number]) ||
      typeof response.reason !== 'string'
    ) {
      return {
        gameId,
        existsInCatalog: false,
        recordType: null,
        sourceId: null,
        installState: 'unknown',
        availabilityState: 'unknown',
        available: false,
        resolvedPath: null,
        emulatorId: null,
        playabilityState: 'unknown',
        reason: 'Respuesta inválida al comprobar disponibilidad del juego.',
      };
    }
    return {
      gameId: response.gameId,
      existsInCatalog: response.existsInCatalog,
      recordType: response.recordType,
      sourceId: response.sourceId as GameAvailabilityResult['sourceId'],
      installState: response.installState as GameAvailabilityResult['installState'],
      availabilityState: response.availabilityState as GameAvailabilityResult['availabilityState'],
      available: response.available,
      resolvedPath: response.resolvedPath,
      emulatorId: response.emulatorId,
      playabilityState: response.playabilityState as GameAvailabilityResult['playabilityState'],
      reason: response.reason,
    };
  }

  public async launchGame(request: GameLaunchRequest): Promise<GameLaunchResult> {
    try {
      const game = await this.getGameById(request.gameId);
      if (!game) {
        throw new Error('El juego no está en el catálogo actual.');
      }
      const raw = await this.invokeImpl('engine_launch', {
        gameId: request.gameId,
        emulatorId: request.emulatorId,
      });
      const session = parseSession(raw);
      if (!session || session.gameId !== request.gameId) {
        throw new Error('El motor devolvió un registro de ejecución inválido.');
      }
      return {
        ok: true,
        launched: session.launchMethod === 'direct',
        mode: 'windows',
        gameId: request.gameId,
        sourceId: session.sourceId,
        emulatorId: request.emulatorId ?? game?.emulatorId ?? null,
        launchMethod: session.launchMethod,
        launchState:
          session.launchMethod === 'delegated'
            ? 'handoff_requested'
            : session.launchMethod === 'emulator'
              ? 'emulator_started'
              : 'process_started',
        command:
          game?.sourceId === 'steam'
            ? `steam -applaunch ${game.externalId}`
            : game?.plannedCommand ?? '',
        pid: session.processId,
        startedAtIso: session.startedAtIso,
        sessionId: session.id,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        launched: false,
        mode: 'windows',
        gameId: request.gameId,
        errorCode: message.includes('emulador')
          ? 'EMULATOR_NOT_INSTALLED'
          : message.includes('no existe')
            ? 'GAME_UNAVAILABLE'
            : message.includes('núcleo') || message.includes('configurado')
              ? 'CONFIGURATION_REQUIRED'
              : 'LAUNCH_REJECTED',
        message,
        missingRequirements: [message],
      };
    }
  }

  public async getPerformanceProfile(): Promise<PerformanceProfileState> {
    return loadUserPreferences(this.storage).performance;
  }

  public async setPerformanceProfile(next: PerformanceProfileState): Promise<PerformanceProfileResult> {
    const prefs = loadUserPreferences(this.storage);
    saveUserPreferences({ ...prefs, performance: next }, this.storage);
    return {
      applied: false,
      persistedLocally: true,
      activeProfile: next.activeProfile,
      state: next,
      message: 'Perfil guardado localmente; no se aplicó al hardware Windows.',
      error: null,
    };
  }

  public async rescanLibrary(): Promise<{ ok: boolean; error: string | null }> {
    try {
      await this.invokeEngineCatalog('engine_rescan');
      this.engineReady = true;
      this.engineError = null;
      return { ok: true, error: null };
    } catch (error) {
      this.engineReady = false;
      this.engineError = error instanceof Error ? error.message : String(error);
      return { ok: false, error: this.engineError };
    }
  }

  public async getEngineCatalog(): Promise<NativeGameEngineCatalog> {
    return this.invokeEngineCatalog('engine_get_catalog');
  }

  private async invokeEngineCatalog(command: string, args?: Record<string, unknown>): Promise<NativeGameEngineCatalog> {
    const catalog = parseEngineCatalog(await this.invokeImpl(command, args));
    if (!catalog) {
      throw new Error('El motor Rust devolvió un catálogo inválido.');
    }
    return catalog;
  }

  public async getMetadataProviders(): Promise<MetadataProviderStatus[]> {
    const value = await this.invokeImpl('engine_get_metadata_providers');
    if (!Array.isArray(value)) {
      throw new Error('La respuesta de proveedores de metadatos es inválida.');
    }
    const providers = value.map(parseMetadataProviderStatus);
    if (providers.length !== value.length) {
      throw new Error('La respuesta de proveedores contiene registros inválidos.');
    }
    return providers.filter((item): item is MetadataProviderStatus => item !== null);
  }

  public async setMetadataCredentials(
    credentials: MetadataCredentials
  ): Promise<MetadataProviderStatus[]> {
    const value = await this.invokeImpl('engine_set_metadata_credentials', { credentials });
    if (!Array.isArray(value)) {
      throw new Error('La respuesta de proveedores de metadatos es inválida.');
    }
    const providers = value.map(parseMetadataProviderStatus);
    if (providers.some((item) => item === null)) {
      throw new Error('La respuesta de proveedores contiene registros inválidos.');
    }
    return providers.filter((item): item is MetadataProviderStatus => item !== null);
  }

  public async searchMetadata(
    gameId: string,
    providerId: 'igdb' | 'screenscraper' | 'steamgriddb'
  ): Promise<GameMetadataCacheEntry[]> {
    const value = await this.invokeImpl('engine_search_metadata', { gameId, providerId });
    if (!Array.isArray(value)) {
      throw new Error('La respuesta de búsqueda de metadatos es inválida.');
    }
    const entries = value.map(parseMetadataCacheEntry);
    if (entries.some((entry) => entry === null)) {
      throw new Error('La búsqueda devolvió candidatos con formato inválido.');
    }
    return entries.filter((entry): entry is GameMetadataCacheEntry => entry !== null);
  }

  public async confirmMetadata(
    gameId: string,
    providerId: 'igdb' | 'screenscraper' | 'steamgriddb',
    externalId: string
  ): Promise<void> {
    await this.invokeImpl('engine_confirm_metadata', { gameId, providerId, externalId });
  }

  public async getMetadataForGame(gameId: string): Promise<GameMetadataCacheEntry[]> {
    const value = await this.invokeImpl('engine_get_metadata_for_game', { gameId });
    if (!Array.isArray(value)) {
      throw new Error('La respuesta de metadatos es inválida.');
    }
    const entries = value.map(parseMetadataCacheEntry);
    if (entries.some((entry) => entry === null)) {
      throw new Error('El motor devolvió metadatos con formato inválido.');
    }
    return entries.filter((entry): entry is GameMetadataCacheEntry => entry !== null);
  }

  public async setGameFavorite(gameId: string, favorite: boolean): Promise<string[]> {
    const value = await this.invokeImpl('engine_set_favorite', { gameId, favorite });
    if (!Array.isArray(value) || !value.every(isNonEmptyString)) {
      throw new Error('El motor devolvió una lista de favoritos inválida.');
    }
    return value;
  }

  public async setCollection(
    name: string,
    gameIds: string[]
  ): Promise<Record<string, string[]>> {
    const value = await this.invokeImpl('engine_set_collection', { name, gameIds });
    if (!isRecord(value)) {
      throw new Error('El motor devolvió un índice de colecciones inválido.');
    }
    const entries = Object.entries(value);
    if (
      entries.some(
        ([key, ids]) =>
          !isNonEmptyString(key) ||
          !Array.isArray(ids) ||
          !ids.every(isNonEmptyString)
      )
    ) {
      throw new Error('El motor devolvió una colección con formato inválido.');
    }
    return Object.fromEntries(entries) as Record<string, string[]>;
  }

  public async setRomDirectories(directories: string[]): Promise<NativeGameEngineCatalog> {
    const catalog = await this.invokeEngineCatalog('engine_set_rom_dirs', { romDirs: directories });
    this.engineReady = true;
    return catalog;
  }

  public async setEmulatorPath(
    emulatorId: string,
    executablePath: string | null
  ): Promise<NativeGameEngineCatalog> {
    const catalog = await this.invokeEngineCatalog('engine_set_emulator_path', {
      emulatorId,
      executablePath,
    });
    this.engineReady = true;
    return catalog;
  }

  public async setEmulatorConfigPath(
    emulatorId: string,
    configPath: string | null
  ): Promise<NativeGameEngineCatalog> {
    const catalog = await this.invokeEngineCatalog('engine_set_emulator_config_path', {
      emulatorId,
      configPath,
    });
    this.engineReady = true;
    return catalog;
  }

  public async cancelLibraryScan(): Promise<void> {
    await this.invokeImpl('engine_cancel_scan');
  }

  public async getNativeControllers(): Promise<NativeWindowsControllerDevice[]> {
    const scan = await this.scanNativeControllers();
    return scan.devices;
  }

  public async scanNativeControllers(): Promise<NativeControllerScanResult> {
    const raw = await this.invokeImpl('controller_lab_scan');
    if (!isRecord(raw) || !Array.isArray(raw.devices)) {
      throw new Error('El puente Windows devolvió un escaneo de mandos inválido.');
    }
    const parsed: NativeWindowsControllerDevice[] = [];
    for (const item of raw.devices) {
      if (!isRecord(item) || !isNonEmptyString(item.id) || !isNonEmptyString(item.modelId)) {
        continue;
      }
      const rawBattery = isRecord(item.battery) ? item.battery : null;
      const battery: NativeBatteryInfo = rawBattery
        ? {
            available: Boolean(rawBattery.available),
            levelLabel: isNonEmptyString(rawBattery.levelLabel) ? rawBattery.levelLabel : null,
            powerSource:
              rawBattery.powerSource === 'wired' || rawBattery.powerSource === 'wireless'
                ? rawBattery.powerSource
                : 'unknown',
            note: isNonEmptyString(rawBattery.note)
              ? rawBattery.note
              : 'Batería no disponible mediante este protocolo.',
          }
        : {
            available: false,
            levelLabel: null,
            powerSource: 'unknown',
            note: 'Batería no disponible mediante este protocolo.',
          };

      parsed.push({
        id: item.id,
        modelId: item.modelId,
        modelName: isNonEmptyString(item.modelName) ? item.modelName : item.modelId,
        family: isNonEmptyString(item.family) ? item.family : 'generic',
        manufacturer: isNonEmptyString(item.manufacturer) ? item.manufacturer : 'Genérico',
        product: isNonEmptyString(item.product) ? item.product : 'Controller',
        serialNumber: isNonEmptyString(item.serialNumber) ? item.serialNumber : null,
        firmwareVersion: isNonEmptyString(item.firmwareVersion) ? item.firmwareVersion : null,
        vendorId: isNonEmptyString(item.vendorId) ? item.vendorId : null,
        productId: isNonEmptyString(item.productId) ? item.productId : null,
        instanceId: isNonEmptyString(item.instanceId) ? item.instanceId : item.id,
        devicePath: isNonEmptyString(item.devicePath) ? item.devicePath : null,
        hidInterfaces: Array.isArray(item.hidInterfaces)
          ? item.hidInterfaces.filter(isNonEmptyString)
          : [],
        protocol: isNonEmptyString(item.protocol) ? item.protocol : 'HID',
        driverHint: isNonEmptyString(item.driverHint) ? item.driverHint : null,
        status: isNonEmptyString(item.status) ? item.status : 'OK',
        readable: Boolean(item.readable),
        readError: isNonEmptyString(item.readError) ? item.readError : null,
        xinputSlot: typeof item.xinputSlot === 'number' ? item.xinputSlot : null,
        supportsRumble: Boolean(item.supportsRumble),
        supportsIndependentMotors: Boolean(item.supportsIndependentMotors),
        battery,
        buttonCount: typeof item.buttonCount === 'number' ? item.buttonCount : 0,
        axisCount: typeof item.axisCount === 'number' ? item.axisCount : 0,
      });
    }
    const rawConn = isRecord(raw.connectivity) ? raw.connectivity : null;
    const connectivity: NativeConnectivityStats = {
      disconnectCount: typeof rawConn?.disconnectCount === 'number' ? rawConn.disconnectCount : 0,
      reconnectCount: typeof rawConn?.reconnectCount === 'number' ? rawConn.reconnectCount : 0,
      readErrors: typeof rawConn?.readErrors === 'number' ? rawConn.readErrors : 0,
      hidErrors: typeof rawConn?.hidErrors === 'number' ? rawConn.hidErrors : 0,
      xinputErrors: typeof rawConn?.xinputErrors === 'number' ? rawConn.xinputErrors : 0,
      protocolChanges: typeof rawConn?.protocolChanges === 'number' ? rawConn.protocolChanges : 0,
      events: Array.isArray(rawConn?.events)
        ? (rawConn.events as NativeConnectivityStats['events'])
        : [],
    };
    return {
      devices: parsed,
      scannedAtMs: typeof raw.scannedAtMs === 'number' ? raw.scannedAtMs : Date.now(),
      connectivity,
    };
  }

  public async startNativeControllerStream(): Promise<void> {
    await this.invokeImpl('controller_lab_start_stream');
  }

  public async stopNativeControllerStream(): Promise<void> {
    await this.invokeImpl('controller_lab_stop_stream');
  }

  public async vibrateNativeController(
    deviceId: string,
    strong: number,
    weak: number,
    durationMs: number
  ): Promise<NativeVibrationResult> {
    const raw = await this.invokeImpl('controller_lab_vibrate', {
      deviceId,
      strong,
      weak,
      durationMs,
    });
    if (!isRecord(raw)) {
      throw new Error('Respuesta inválida del canal de vibración.');
    }
    return {
      sent: Boolean(raw.sent),
      commandLatencyMs: typeof raw.commandLatencyMs === 'number' ? raw.commandLatencyMs : 0,
      strong: typeof raw.strong === 'number' ? raw.strong : strong,
      weak: typeof raw.weak === 'number' ? raw.weak : weak,
      durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : durationMs,
      error: isNonEmptyString(raw.error) ? raw.error : null,
      note: isNonEmptyString(raw.note) ? raw.note : 'Comando enviado.',
    };
  }
}
