import { CONSOLES_BY_ID } from '../../data/consoles';
import { EMULATORS } from '../../data/emulators';
import { DEMO_GAMES, filterGameLibrary } from '../../data/games';
import { GameItem, PerformanceProfileState } from '../../types/evo';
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
  PerformanceProfileResult,
  PlatformCapabilities,
  PlatformConnectionState,
  SystemStatusResult,
} from '../../types/platform';
import {
  createDisconnectedLinuxSources,
  emptyLinuxSensors,
  probeBrowserHardware,
} from '../linuxBridge';
import { loadUserPreferences, saveUserPreferences, StorageLike } from '../storage';

const DEMO_CAPABILITIES: PlatformCapabilities = {
  nativeSystemInfo: false,
  hardwareSensors: false,
  powerProfiles: false,
  emulatorDetection: false,
  dynamicLibrary: true,
  sourceDiscovery: true,
  gameAvailabilityCheck: false,
  nativeGameLaunch: false,
  saveManagement: false,
  atomicUpdates: false,
};

/**
 * Functional browser-only DEMO adapter.
 * Implements the full EvoPlatform contract using `DEMO_GAMES` strictly marked as
 * `recordType: 'DEMO'`, `installState: 'demo_only'`, and `availabilityState: 'demo_virtual'`.
 * Never presents demo entries as real host installations or simulates a successful launch.
 */
export class DemoPlatformAdapter implements EvoPlatform {
  public readonly mode = 'demo' as const;
  private storage?: StorageLike | null;
  private readonly extraProviders = new Map<string, GameSourceProvider>();
  private connection: PlatformConnectionState = {
    status: 'DISCONNECTED',
    mode: 'demo',
    endpointUrl: null,
    lastCheckedIso: null,
    errorMessage: null,
    daemonVersion: null,
    osBase: null,
  };

  constructor(storage?: StorageLike | null) {
    this.storage = storage;
  }

  public registerGameSourceProvider(provider: GameSourceProvider): void {
    this.extraProviders.set(provider.id, provider);
  }

  public getConnectionState(): PlatformConnectionState {
    return { ...this.connection };
  }

  public async connect(): Promise<PlatformConnectionState> {
    this.connection = {
      status: 'DISCONNECTED',
      mode: 'demo',
      endpointUrl: null,
      lastCheckedIso: new Date().toISOString(),
      errorMessage: 'Modo DEMO activo: no existe conexión con el servicio Linux local.',
      daemonVersion: null,
      osBase: null,
    };
    return this.getConnectionState();
  }

  public disconnect(): void {
    this.connection = {
      status: 'DISCONNECTED',
      mode: 'demo',
      endpointUrl: null,
      lastCheckedIso: new Date().toISOString(),
      errorMessage: null,
      daemonVersion: null,
      osBase: null,
    };
  }

  public async getCapabilities(): Promise<PlatformCapabilities> {
    return { ...DEMO_CAPABILITIES };
  }

  public async getSystemStatus(): Promise<SystemStatusResult> {
    const library = await this.getGameLibrary();
    return {
      mode: 'demo',
      connection: this.getConnectionState(),
      capabilities: { ...DEMO_CAPABILITIES },
      installedEmulatorCount: 0,
      libraryCount: library.games.length,
      sourceCount: library.sources.length,
      notes: 'Entorno web de demostración. Ningún emulador ni servicio Linux está conectado.',
    };
  }

  public async detectHardware(): Promise<HardwareDetectionResult> {
    return {
      source: 'browser-only',
      browserProbe: probeBrowserHardware(),
      sensors: emptyLinuxSensors(),
      sensorsAvailable: false,
      unavailableReason: 'Sensores térmicos, uso en tiempo real y TDP requieren modo LINUX conectado.',
    };
  }

  public async getInstalledEmulators(): Promise<EmulatorRuntimeStatus[]> {
    return EMULATORS.map((emu) => ({
      emulatorId: emu.id,
      installed: false,
      detectedVersion: null,
      executablePath: null,
      source: 'none',
      reason: 'Modo DEMO: sin acceso al gestor de paquetes Flatpak o sistema Linux.',
    }));
  }

  public async getGameSources(): Promise<GameSourceDescriptor[]> {
    const demoDescriptor: GameSourceDescriptor = {
      id: 'demo-catalog',
      label: 'Catálogo DEMO',
      kind: 'demo',
      status: 'demo',
      gameCount: DEMO_GAMES.length,
      installedCount: 0,
      supportsInstallCheck: false,
      supportsLaunch: false,
      reason: 'Datos de ejemplo para probar la interfaz. No representa instalaciones reales.',
    };

    const linuxPlaceholderSources = createDisconnectedLinuxSources(
      'Modo DEMO: cambia a modo LINUX con daemon activo para detectar esta fuente.',
      'not_detected'
    );

    const byId = new Map<string, GameSourceDescriptor>();
    byId.set(demoDescriptor.id, demoDescriptor);
    for (const src of linuxPlaceholderSources) byId.set(src.id, src);

    for (const provider of this.extraProviders.values()) {
      byId.set(provider.id, await provider.getDescriptor());
    }

    return Array.from(byId.values());
  }

  private async collectAllGames(): Promise<GameItem[]> {
    const combined: GameItem[] = [...DEMO_GAMES];
    const seen = new Set(combined.map((g) => g.id));
    for (const provider of this.extraProviders.values()) {
      const provided = await provider.listGames();
      for (const item of provided) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          combined.push(item);
        }
      }
    }
    return combined;
  }

  public async getGameLibrary(query?: GameLibraryQuery): Promise<GameLibraryResult> {
    const [allGames, sources] = await Promise.all([
      this.collectAllGames(),
      this.getGameSources(),
    ]);
    return {
      mode: 'demo',
      origin: 'demo-catalog',
      syncedAtIso: new Date().toISOString(),
      games: filterGameLibrary(allGames, query),
      sources,
      error: null,
    };
  }

  public async getGameById(gameId: string): Promise<GameItem | null> {
    const allGames = await this.collectAllGames();
    return allGames.find((g) => g.id === gameId) ?? null;
  }

  public async checkGameAvailability(gameId: string): Promise<GameAvailabilityResult> {
    const game = await this.getGameById(gameId);
    if (!game) {
      return {
        gameId,
        existsInCatalog: false,
        recordType: null,
        sourceId: null,
        installState: 'unknown',
        availabilityState: 'missing_files',
        available: false,
        resolvedPath: null,
        emulatorId: null,
        reason: 'El juego solicitado no existe en el catálogo local.',
      };
    }
    const platform = CONSOLES_BY_ID[game.platformId];
    return {
      gameId: game.id,
      existsInCatalog: true,
      recordType: game.recordType,
      sourceId: game.sourceId,
      installState: game.installState,
      availabilityState: game.availabilityState,
      available: false,
      resolvedPath: null,
      emulatorId: game.emulatorId ?? platform?.emulatorId ?? null,
      reason:
        game.recordType === 'DEMO'
          ? 'Modo DEMO: entrada virtual de demostración; no existe archivo instalado en disco.'
          : 'Modo DEMO: no hay acceso al sistema de archivos Linux para comprobar esta entrada.',
    };
  }

  public async launchGame(request: GameLaunchRequest): Promise<GameLaunchResult> {
    const game = await this.getGameById(request.gameId);
    if (!game) {
      return {
        ok: false,
        launched: false,
        mode: 'demo',
        gameId: request.gameId,
        errorCode: 'GAME_NOT_FOUND',
        message: 'No se encontró el título solicitado en el catálogo.',
        missingRequirements: ['Entrada de juego válida en la biblioteca'],
      };
    }

    const platform = CONSOLES_BY_ID[game.platformId];
    if (game.sourceId === 'roms-emulator' && !platform?.emulatorId && !game.emulatorId) {
      return {
        ok: false,
        launched: false,
        mode: 'demo',
        gameId: game.id,
        errorCode: 'EMULATOR_NOT_ASSIGNED',
        message: `La plataforma ${platform?.shortName || game.platformId} no tiene un emulador asignado.`,
        missingRequirements: [
          'Emulador compatible asignado a la plataforma',
          'Modo LINUX conectado al servicio local',
        ],
      };
    }

    return {
      ok: false,
      launched: false,
      mode: 'demo',
      gameId: game.id,
      errorCode: 'LINUX_MODE_REQUIRED',
      message:
        'Lanzamiento bloqueado: estás en modo DEMO. EVO Launcher nunca simula un lanzamiento exitoso sin conexión al servicio Linux.',
      missingRequirements: [
        'Cambiar a modo LINUX en Configuración → Sistema',
        'Servicio local EVO Linux activo y conectado',
        game.emulatorId || platform?.emulatorId
          ? `Emulador ${game.emulatorId || platform?.emulatorId} instalado en el sistema`
          : 'Lanzador o ejecutable nativo verificado en Linux',
        `Archivo real disponible para ${game.title}`,
      ],
    };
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
      message:
        'Perfil guardado como preferencia local. No se aplicó al hardware porque el modo DEMO no controla el sistema Linux.',
      error: null,
    };
  }
}
