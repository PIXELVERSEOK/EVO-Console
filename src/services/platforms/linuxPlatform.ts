import { CONSOLES_BY_ID } from '../../data/consoles';
import { EMULATORS } from '../../data/emulators';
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
  LaunchErrorCode,
  LinuxTelemetrySensors,
  PerformanceProfileResult,
  PlatformCapabilities,
  PlatformConnectionState,
  SystemStatusResult,
} from '../../types/platform';
import {
  createDisconnectedLinuxSources,
  emptyLinuxSensors,
  LINUX_DAEMON_ROUTES,
  LINUX_GAME_SOURCE_SPECS,
  normalizeLinuxServiceUrl,
  parseDaemonGameItem,
  parseDaemonSourceDescriptor,
  probeBrowserHardware,
} from '../linuxBridge';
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

export interface LinuxPlatformOptions {
  endpointUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  storage?: StorageLike | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function applyLibraryQuery(games: GameItem[], query?: GameLibraryQuery): GameItem[] {
  if (!query) return [...games];
  const search = query.search?.trim().toLowerCase() ?? '';
  return games.filter((game) => {
    if (query.sourceId && game.sourceId !== query.sourceId) return false;
    if (query.recordType && game.recordType !== query.recordType) return false;
    if (query.platformId && game.platformId !== query.platformId) return false;
    if (query.installedOnly && game.installState !== 'installed') return false;
    if (search) {
      const hay = `${game.title} ${game.platformId} ${game.genre} ${game.developer}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

/**
 * HTTP client adapter for the future local EVO Linux daemon.
 *
 * Strictly decoupled from `DEMO_GAMES`:
 * - Library entries come exclusively from `linuxBridge` (`/v1/games`) or registered real `GameSourceProvider`s.
 * - Prepared for Steam, Heroic Games Launcher, Lutris, native Linux titles, and ROMs/emulators.
 * - Never fabricates installations or simulates successful launches when disconnected.
 */
export class LinuxPlatformAdapter implements EvoPlatform {
  public readonly mode = 'linux' as const;
  private readonly rawEndpointUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly storage?: StorageLike | null;
  private readonly extraProviders = new Map<string, GameSourceProvider>();
  private cachedGames: GameItem[] = [];
  private connection: PlatformConnectionState;

  constructor(options: LinuxPlatformOptions) {
    this.rawEndpointUrl = options.endpointUrl;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? 2500;
    this.storage = options.storage;

    const normalized = normalizeLinuxServiceUrl(options.endpointUrl);
    this.connection = {
      status: 'DISCONNECTED',
      mode: 'linux',
      endpointUrl: normalized.ok ? normalized.url : options.endpointUrl,
      lastCheckedIso: null,
      errorMessage: normalized.ok ? null : normalized.error,
      daemonVersion: null,
      osBase: null,
    };
  }

  public registerGameSourceProvider(provider: GameSourceProvider): void {
    this.extraProviders.set(provider.id, provider);
  }

  public getConnectionState(): PlatformConnectionState {
    return { ...this.connection };
  }

  private async requestJson<T>(
    path: string,
    init?: RequestInit,
    customTimeoutMs?: number
  ): Promise<
    | { ok: true; data: T }
    | { ok: false; error: string; network: boolean; errorCode?: string | null; missingRequirements?: string[] }
  > {
    const normalized = normalizeLinuxServiceUrl(this.rawEndpointUrl);
    if (!normalized.ok) {
      return { ok: false, error: normalized.error, network: false };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), customTimeoutMs ?? this.timeoutMs);

    try {
      const response = await this.fetchImpl(`${normalized.url}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init?.headers ?? {}),
        },
      });

      if (!response.ok) {
        let serverDetail: string | null = null;
        let errorCode: string | null = null;
        let missingRequirements: string[] | undefined;
        try {
          const errBody: unknown = await response.json();
          if (isRecord(errBody)) {
            serverDetail = nullableString(errBody.message) ?? nullableString(errBody.error);
            errorCode = nullableString(errBody.errorCode);
            if (Array.isArray(errBody.missingRequirements)) {
              missingRequirements = errBody.missingRequirements.filter(
                (item): item is string => typeof item === 'string' && item.trim().length > 0
              );
            }
          }
        } catch {
          // Non-JSON error body
        }
        return {
          ok: false,
          error: serverDetail || `Servicio Linux respondió HTTP ${response.status} en ${path}.`,
          network: false,
          errorCode,
          missingRequirements,
        };
      }

      try {
        const data = (await response.json()) as T;
        return { ok: true, data };
      } catch {
        return {
          ok: false,
          network: false,
          error: `Respuesta JSON malformada del servicio Linux en ${path}.`,
        };
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        network: true,
        error: isAbort
          ? `Tiempo de espera agotado al contactar ${normalized.url}${path}.`
          : `Servicio Linux no disponible en ${normalized.url}. Verifica que el daemon local esté iniciado.`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async connect(): Promise<PlatformConnectionState> {
    const normalized = normalizeLinuxServiceUrl(this.rawEndpointUrl);
    if (!normalized.ok) {
      this.cachedGames = [];
      this.connection = {
        status: 'ERROR',
        mode: 'linux',
        endpointUrl: this.rawEndpointUrl,
        lastCheckedIso: new Date().toISOString(),
        errorMessage: normalized.error,
        daemonVersion: null,
        osBase: null,
      };
      return this.getConnectionState();
    }

    this.connection = {
      status: 'CONNECTING',
      mode: 'linux',
      endpointUrl: normalized.url,
      lastCheckedIso: new Date().toISOString(),
      errorMessage: null,
      daemonVersion: null,
      osBase: null,
    };

    const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.status);
    if (!res.ok || !isRecord(res.data)) {
      this.cachedGames = [];
      this.connection = {
        status: 'ERROR',
        mode: 'linux',
        endpointUrl: normalized.url,
        lastCheckedIso: new Date().toISOString(),
        errorMessage: res.ok
          ? 'Respuesta inválida del endpoint de estado del servicio Linux.'
          : res.error,
        daemonVersion: null,
        osBase: null,
      };
      return this.getConnectionState();
    }

    this.connection = {
      status: 'CONNECTED',
      mode: 'linux',
      endpointUrl: normalized.url,
      lastCheckedIso: new Date().toISOString(),
      errorMessage: null,
      daemonVersion: nullableString(res.data.daemonVersion),
      osBase: nullableString(res.data.osBase),
    };
    return this.getConnectionState();
  }

  public disconnect(): void {
    this.cachedGames = [];
    const normalized = normalizeLinuxServiceUrl(this.rawEndpointUrl);
    this.connection = {
      status: 'DISCONNECTED',
      mode: 'linux',
      endpointUrl: normalized.ok ? normalized.url : this.rawEndpointUrl,
      lastCheckedIso: new Date().toISOString(),
      errorMessage: null,
      daemonVersion: null,
      osBase: null,
    };
  }

  public async getCapabilities(): Promise<PlatformCapabilities> {
    if (this.connection.status !== 'CONNECTED') {
      return { ...EMPTY_CAPABILITIES };
    }
    const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.capabilities);
    if (!res.ok || !isRecord(res.data)) {
      return { ...EMPTY_CAPABILITIES };
    }
    return {
      nativeSystemInfo: res.data.nativeSystemInfo === true,
      hardwareSensors: res.data.hardwareSensors === true,
      powerProfiles: res.data.powerProfiles === true,
      emulatorDetection: res.data.emulatorDetection === true,
      dynamicLibrary: res.data.dynamicLibrary === true,
      sourceDiscovery: res.data.sourceDiscovery === true,
      gameAvailabilityCheck: res.data.gameAvailabilityCheck === true,
      nativeGameLaunch: res.data.nativeGameLaunch === true,
      saveManagement: res.data.saveManagement === true,
      atomicUpdates: res.data.atomicUpdates === true,
    };
  }

  public async getSystemStatus(): Promise<SystemStatusResult> {
    const capabilities = await this.getCapabilities();
    const [emulators, library] =
      this.connection.status === 'CONNECTED'
        ? await Promise.all([this.getInstalledEmulators(), this.getGameLibrary()])
        : [null, await this.getGameLibrary()];
    const installedCount = emulators ? emulators.filter((e) => e.installed).length : null;

    return {
      mode: 'linux',
      connection: this.getConnectionState(),
      capabilities,
      installedEmulatorCount: installedCount,
      libraryCount: library.games.length,
      sourceCount: library.sources.length,
      notes:
        this.connection.status === 'CONNECTED'
          ? 'Conectado al servicio local EVO Linux.'
          : this.connection.errorMessage || 'Servicio local EVO Linux desconectado.',
    };
  }

  public async detectHardware(): Promise<HardwareDetectionResult> {
    const browserProbe = probeBrowserHardware();
    if (this.connection.status !== 'CONNECTED') {
      return {
        source: 'browser-only',
        browserProbe,
        sensors: emptyLinuxSensors(),
        sensorsAvailable: false,
        unavailableReason:
          this.connection.errorMessage ||
          'Servicio Linux desconectado. Solo se muestran propiedades expuestas por el navegador.',
      };
    }

    const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.hardware);
    if (!res.ok || !isRecord(res.data)) {
      return {
        source: 'browser-only',
        browserProbe,
        sensors: emptyLinuxSensors(),
        sensorsAvailable: false,
        unavailableReason: res.ok
          ? 'Formato de telemetría inválido desde el daemon Linux.'
          : res.error,
      };
    }

    const rawSensors = isRecord(res.data.sensors) ? res.data.sensors : {};
    const sensors: LinuxTelemetrySensors = {
      cpuTempC: nullableNumber(rawSensors.cpuTempC),
      gpuTempC: nullableNumber(rawSensors.gpuTempC),
      cpuUsagePct: nullableNumber(rawSensors.cpuUsagePct),
      gpuUsagePct: nullableNumber(rawSensors.gpuUsagePct),
      powerTdpWatts: nullableNumber(rawSensors.powerTdpWatts),
      fanRpm: nullableNumber(rawSensors.fanRpm),
    };
    const hasAnySensor = Object.values(sensors).some((v) => v !== null);

    return {
      source: 'linux-daemon',
      browserProbe,
      sensors,
      sensorsAvailable: hasAnySensor,
      unavailableReason: hasAnySensor
        ? null
        : nullableString(res.data.notes) ||
          'El daemon Linux respondió pero no reportó sensores activos.',
    };
  }

  public async getInstalledEmulators(): Promise<EmulatorRuntimeStatus[]> {
    if (this.connection.status !== 'CONNECTED') {
      return EMULATORS.map((emu) => ({
        emulatorId: emu.id,
        installed: false,
        detectedVersion: null,
        executablePath: null,
        source: 'none',
        reason: 'Servicio Linux desconectado: no se puede consultar el estado real de instalación.',
      }));
    }

    const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.emulators);
    if (!res.ok || !Array.isArray(res.data)) {
      return EMULATORS.map((emu) => ({
        emulatorId: emu.id,
        installed: false,
        detectedVersion: null,
        executablePath: null,
        source: 'none',
        reason: res.ok
          ? 'Respuesta inválida del daemon al consultar emuladores.'
          : res.error,
      }));
    }

    const reported = new Map<string, Record<string, unknown>>();
    for (const item of res.data) {
      if (isRecord(item) && typeof item.emulatorId === 'string') {
        reported.set(item.emulatorId, item);
      }
    }

    return EMULATORS.map((emu) => {
      const entry = reported.get(emu.id);
      if (!entry) {
        return {
          emulatorId: emu.id,
          installed: false,
          detectedVersion: null,
          executablePath: null,
          source: 'none',
          reason: 'No reportado por el servicio Linux.',
        };
      }
      const source =
        entry.source === 'flatpak' || entry.source === 'system' || entry.source === 'appimage'
          ? entry.source
          : 'none';
      return {
        emulatorId: emu.id,
        installed: entry.installed === true,
        detectedVersion: nullableString(entry.detectedVersion),
        executablePath: nullableString(entry.executablePath),
        source,
        reason:
          nullableString(entry.reason) ||
          (entry.installed === true ? 'Instalado' : 'No instalado'),
      };
    });
  }

  public async getGameSources(): Promise<GameSourceDescriptor[]> {
    const byId = new Map<string, GameSourceDescriptor>();

    if (this.connection.status !== 'CONNECTED') {
      const disconnectedReason =
        this.connection.errorMessage ||
        'Servicio Linux desconectado: no es posible consultar fuentes instaladas.';
      for (const spec of createDisconnectedLinuxSources(disconnectedReason, 'unavailable')) {
        byId.set(spec.id, spec);
      }
    } else {
      const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.gameSources);
      if (!res.ok || !Array.isArray(res.data)) {
        const errReason = res.ok
          ? 'Respuesta inválida del daemon al consultar fuentes de juegos.'
          : res.error;
        for (const spec of createDisconnectedLinuxSources(errReason, 'error')) {
          byId.set(spec.id, spec);
        }
      } else {
        const parsedMap = new Map<string, GameSourceDescriptor>();
        for (const raw of res.data) {
          const parsed = parseDaemonSourceDescriptor(raw);
          if (parsed) parsedMap.set(parsed.id, parsed);
        }
        for (const spec of LINUX_GAME_SOURCE_SPECS) {
          byId.set(
            spec.id,
            parsedMap.get(spec.id) ?? {
              id: spec.id,
              label: spec.label,
              kind: spec.kind,
              status: 'not_detected',
              gameCount: 0,
              installedCount: 0,
              supportsInstallCheck: false,
              supportsLaunch: false,
              reason: 'No reportado o rechazado por formato inválido del servicio Linux.',
            }
          );
        }
      }
    }

    for (const provider of this.extraProviders.values()) {
      byId.set(provider.id, await provider.getDescriptor());
    }

    return Array.from(byId.values());
  }

  public async getGameLibrary(query?: GameLibraryQuery): Promise<GameLibraryResult> {
    const syncedAtIso = new Date().toISOString();
    const games: GameItem[] = [];
    let error: string | null = null;

    if (this.connection.status !== 'CONNECTED') {
      this.cachedGames = [];
      error =
        this.connection.errorMessage ||
        'Servicio Linux desconectado: la biblioteca real requiere conexión con el daemon local.';
    } else {
      const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.games);
      if (!res.ok || !Array.isArray(res.data)) {
        this.cachedGames = [];
        error = res.ok
          ? 'Respuesta inválida del daemon al obtener la biblioteca de juegos.'
          : res.error;
      } else {
        const seen = new Set<string>();
        for (const raw of res.data) {
          const parsed = parseDaemonGameItem(raw);
          if (parsed && !seen.has(parsed.id)) {
            seen.add(parsed.id);
            games.push(parsed);
          }
        }
        this.cachedGames = games;
      }
    }

    // Merge optional registered external source providers without duplicates
    const seen = new Set(games.map((g) => g.id));
    for (const provider of this.extraProviders.values()) {
      const provided = await provider.listGames();
      for (const item of provided) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          games.push(item);
        }
      }
    }

    const sources = await this.getGameSources();

    return {
      mode: 'linux',
      origin: 'linux-daemon',
      syncedAtIso,
      games: applyLibraryQuery(games, query),
      sources,
      error,
    };
  }

  public async rescanLibrary(): Promise<{ ok: boolean; error: string | null }> {
    if (this.connection.status !== 'CONNECTED') {
      return {
        ok: false,
        error:
          this.connection.errorMessage ||
          'Servicio Linux desconectado: no se puede reescanear la biblioteca.',
      };
    }
    const res = await this.requestJson<unknown>(
      LINUX_DAEMON_ROUTES.rescanGames,
      { method: 'POST' },
      10000
    );
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    if (!isRecord(res.data) || res.data.ok !== true) {
      return {
        ok: false,
        error: 'Respuesta inválida del daemon al reescanear la biblioteca.',
      };
    }
    return { ok: true, error: null };
  }

  public async getGameById(gameId: string): Promise<GameItem | null> {
    const cached = this.cachedGames.find((g) => g.id === gameId);
    if (cached) return cached;

    for (const provider of this.extraProviders.values()) {
      const provided = await provider.listGames();
      const match = provided.find((g) => g.id === gameId);
      if (match) return match;
    }

    if (this.connection.status !== 'CONNECTED') {
      return null;
    }

    const singleRes = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.gameById(gameId));
    if (singleRes.ok) {
      const parsed = parseDaemonGameItem(singleRes.data);
      if (parsed) return parsed;
    }

    const library = await this.getGameLibrary();
    return library.games.find((g) => g.id === gameId) ?? null;
  }

  public async checkGameAvailability(gameId: string): Promise<GameAvailabilityResult> {
    if (this.connection.status !== 'CONNECTED') {
      return {
        gameId,
        existsInCatalog: false,
        recordType: null,
        sourceId: null,
        installState: 'unknown',
        availabilityState: 'unavailable_offline',
        available: false,
        resolvedPath: null,
        emulatorId: null,
        reason:
          this.connection.errorMessage ||
          'Servicio Linux desconectado: no se puede comprobar la disponibilidad real en disco.',
      };
    }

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
        reason: 'El juego no existe en la biblioteca reportada por el servicio Linux.',
      };
    }

    const platform = CONSOLES_BY_ID[game.platformId];
    const fallbackEmulatorId = game.emulatorId ?? platform?.emulatorId ?? null;
    const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.gameAvailability(game.id));
    if (!res.ok || !isRecord(res.data)) {
      return {
        gameId: game.id,
        existsInCatalog: true,
        recordType: game.recordType,
        sourceId: game.sourceId,
        installState: game.installState,
        availabilityState: 'unavailable_offline',
        available: false,
        resolvedPath: null,
        emulatorId: fallbackEmulatorId,
        reason: res.ok
          ? 'Respuesta inválida del daemon al comprobar disponibilidad del juego.'
          : res.error,
      };
    }

    const available = res.data.available === true;
    const rawInstall = nullableString(res.data.installState);
    const installState =
      rawInstall === 'installed' ||
      rawInstall === 'not_installed' ||
      rawInstall === 'unknown' ||
      rawInstall === 'demo_only'
        ? rawInstall
        : available
        ? 'installed'
        : game.installState;
    const rawAvail = nullableString(res.data.availabilityState);
    const availabilityState =
      rawAvail === 'available' ||
      rawAvail === 'missing_files' ||
      rawAvail === 'unavailable_offline' ||
      rawAvail === 'demo_virtual' ||
      rawAvail === 'unknown'
        ? rawAvail
        : available || res.data.launchState === 'missing_emulator'
        ? 'available'
        : 'unknown';
    return {
      gameId: game.id,
      existsInCatalog: true,
      recordType: game.recordType,
      sourceId: game.sourceId,
      installState,
      availabilityState,
      available,
      resolvedPath: nullableString(res.data.resolvedPath),
      emulatorId: nullableString(res.data.emulatorId) ?? fallbackEmulatorId,
      reason:
        nullableString(res.data.reason) ||
        (available
          ? 'Archivo verificado por el servicio Linux.'
          : 'Archivo de juego no encontrado en la ruta configurada.'),
    };
  }

  public async launchGame(request: GameLaunchRequest): Promise<GameLaunchResult> {
    // 1. Validate Linux daemon connection is active first
    if (this.connection.status !== 'CONNECTED') {
      return {
        ok: false,
        launched: false,
        mode: 'linux',
        gameId: request.gameId,
        errorCode: 'DAEMON_DISCONNECTED',
        message:
          this.connection.errorMessage ||
          'El modo LINUX no está conectado al servicio local. No se puede ejecutar el juego.',
        missingRequirements: [
          `Servicio local EVO activo en ${this.connection.endpointUrl || this.rawEndpointUrl}`,
          'Conexión establecida en estado CONNECTED',
        ],
      };
    }

    // 2. Look up game strictly from real Linux library / registered providers
    const game = await this.getGameById(request.gameId);
    if (!game) {
      return {
        ok: false,
        launched: false,
        mode: 'linux',
        gameId: request.gameId,
        errorCode: 'GAME_NOT_FOUND',
        message: 'No se encontró el título solicitado en la biblioteca real del servicio Linux.',
        missingRequirements: ['Entrada de juego reportada por el servicio Linux'],
      };
    }

    // 3. Never launch DEMO records through Linux runtime
    if (game.recordType === 'DEMO') {
      return {
        ok: false,
        launched: false,
        mode: 'linux',
        gameId: game.id,
        errorCode: 'DEMO_RECORD_NOT_LAUNCHABLE',
        message: 'Las entradas de tipo DEMO nunca se ejecutan en el sistema real.',
        missingRequirements: ['Registro real verificado por el daemon Linux'],
      };
    }

    const platform = CONSOLES_BY_ID[game.platformId];
    const requiresEmulator = game.sourceId === 'roms-emulator';
    const expectedEmulatorId = requiresEmulator
      ? game.emulatorId ?? platform?.emulatorId ?? null
      : game.emulatorId ?? null;

    // 4. For emulated ROM sources, require assigned and installed emulator
    if (requiresEmulator && !expectedEmulatorId) {
      return {
        ok: false,
        launched: false,
        mode: 'linux',
        gameId: game.id,
        errorCode: 'EMULATOR_NOT_ASSIGNED',
        message: `La plataforma ${platform?.shortName || game.platformId} no tiene un emulador asignado.`,
        missingRequirements: ['Emulador compatible asignado a la plataforma'],
      };
    }

    if (requiresEmulator && expectedEmulatorId) {
      const emulators = await this.getInstalledEmulators();
      const emuStatus = emulators.find((e) => e.emulatorId === expectedEmulatorId);
      if (!emuStatus || !emuStatus.installed) {
        return {
          ok: false,
          launched: false,
          mode: 'linux',
          gameId: game.id,
          errorCode: 'EMULATOR_NOT_INSTALLED',
          message: `El emulador requerido (${expectedEmulatorId}) no está instalado en el sistema Linux.`,
          missingRequirements: [
            `Instalar ${expectedEmulatorId} (Flatpak o paquete nativo)`,
            emuStatus?.reason || 'Verificación de binario pendiente',
          ],
        };
      }
    }

    // 5. Validate game file / launcher target availability on the Linux host
    const availability = await this.checkGameAvailability(game.id);
    if (!availability.available) {
      return {
        ok: false,
        launched: false,
        mode: 'linux',
        gameId: game.id,
        errorCode: 'GAME_UNAVAILABLE',
        message: availability.reason,
        missingRequirements: [
          `Archivo o instalación verificada para ${game.title}`,
          'Ruta de biblioteca accesible en Linux',
        ],
      };
    }

    // 6. Send launch request to local Linux daemon
    const res = await this.requestJson<unknown>(
      LINUX_DAEMON_ROUTES.launchGame,
      {
        method: 'POST',
        body: JSON.stringify({
          gameId: game.id,
          sourceId: game.sourceId,
          emulatorId: expectedEmulatorId,
          resolvedPath: availability.resolvedPath ?? game.executablePath ?? null,
          fullscreen: request.fullscreen ?? true,
          profileOverride: request.profileOverride ?? null,
        }),
      },
      5000
    );

    if (!res.ok) {
      const mappedCode: LaunchErrorCode = res.network
        ? 'NETWORK_ERROR'
        : res.errorCode === 'GAME_NOT_FOUND' ||
          res.errorCode === 'DEMO_RECORD_NOT_LAUNCHABLE' ||
          res.errorCode === 'EMULATOR_NOT_INSTALLED' ||
          res.errorCode === 'OPENER_NOT_FOUND' ||
          res.errorCode === 'ALREADY_RUNNING' ||
          res.errorCode === 'INVALID_PATH' ||
          res.errorCode === 'LAUNCH_REJECTED'
        ? res.errorCode
        : 'LAUNCH_REJECTED';
      return {
        ok: false,
        launched: false,
        mode: 'linux',
        gameId: game.id,
        errorCode: mappedCode,
        message: res.error,
        missingRequirements:
          res.missingRequirements && res.missingRequirements.length > 0
            ? res.missingRequirements
            : ['Confirmación de ejecución del servicio Linux'],
      };
    }

    if (!isRecord(res.data) || res.data.launched !== true) {
      return {
        ok: false,
        launched: false,
        mode: 'linux',
        gameId: game.id,
        errorCode: 'INVALID_RESPONSE',
        message: 'El servicio Linux no confirmó la ejecución real del juego.',
        missingRequirements: ['Respuesta válida { launched: true } desde el daemon'],
      };
    }

    return {
      ok: true,
      launched: !requiresEmulator,
      mode: 'linux',
      gameId: game.id,
      sourceId: game.sourceId,
      emulatorId: nullableString(res.data.emulatorId) ?? expectedEmulatorId,
      launchMethod: requiresEmulator ? 'emulator' : 'direct',
      launchState: requiresEmulator ? 'emulator_started' : 'process_started',
      command: nullableString(res.data.command) ?? game.plannedCommand,
      pid: nullableNumber(res.data.pid),
      startedAtIso: nullableString(res.data.startedAtIso) ?? new Date().toISOString(),
    };
  }

  public async getPerformanceProfile(): Promise<PerformanceProfileState> {
    const local = loadUserPreferences(this.storage).performance;
    if (this.connection.status !== 'CONNECTED') {
      return local;
    }
    const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.performanceProfile);
    if (!res.ok || !isRecord(res.data)) {
      return local;
    }
    const active =
      res.data.activeProfile === 'silent' ||
      res.data.activeProfile === 'balanced' ||
      res.data.activeProfile === 'performance' ||
      res.data.activeProfile === 'custom'
        ? res.data.activeProfile
        : local.activeProfile;
    return {
      activeProfile: active,
      customTdpWatts: nullableNumber(res.data.customTdpWatts) ?? local.customTdpWatts,
      customFpsCap: nullableNumber(res.data.customFpsCap) ?? local.customFpsCap,
      customGovernor:
        res.data.customGovernor === 'powersave' ||
        res.data.customGovernor === 'schedutil' ||
        res.data.customGovernor === 'performance'
          ? res.data.customGovernor
          : local.customGovernor,
      customFanCurve:
        res.data.customFanCurve === 'quiet' ||
        res.data.customFanCurve === 'standard' ||
        res.data.customFanCurve === 'aggressive'
          ? res.data.customFanCurve
          : local.customFanCurve,
    };
  }

  public async setPerformanceProfile(next: PerformanceProfileState): Promise<PerformanceProfileResult> {
    const prefs = loadUserPreferences(this.storage);
    saveUserPreferences({ ...prefs, performance: next }, this.storage);

    if (this.connection.status !== 'CONNECTED') {
      return {
        applied: false,
        persistedLocally: true,
        activeProfile: next.activeProfile,
        state: next,
        message: 'Perfil guardado localmente. No se aplicó al hardware porque el servicio Linux está desconectado.',
        error: this.connection.errorMessage,
      };
    }

    const res = await this.requestJson<unknown>(LINUX_DAEMON_ROUTES.performanceProfile, {
      method: 'POST',
      body: JSON.stringify(next),
    });

    if (!res.ok) {
      return {
        applied: false,
        persistedLocally: true,
        activeProfile: next.activeProfile,
        state: next,
        message: 'Perfil guardado localmente, pero falló su envío al servicio Linux.',
        error: res.error,
      };
    }

    if (!isRecord(res.data)) {
      return {
        applied: false,
        persistedLocally: true,
        activeProfile: next.activeProfile,
        state: next,
        message: 'Perfil guardado localmente, pero el daemon devolvió una respuesta inválida.',
        error: 'Respuesta inválida del daemon en /v1/performance/profile.',
      };
    }

    const appliedToHardware = res.data.appliedToHardware === true;
    const persistedByDaemon = res.data.persisted === true;
    const daemonNote = nullableString(res.data.note);

    if (!appliedToHardware) {
      return {
        applied: false,
        persistedLocally: true,
        activeProfile: next.activeProfile,
        state: next,
        message:
          daemonNote ||
          (persistedByDaemon
            ? 'Perfil guardado localmente y persistido en la configuración del daemon; aún no se aplica al hardware/kernel.'
            : 'Perfil guardado localmente; el daemon no aplica cambios TDP/cpufreq de kernel todavía.'),
        error: null,
      };
    }

    return {
      applied: true,
      persistedLocally: true,
      activeProfile: next.activeProfile,
      state: next,
      message: 'Perfil aplicado por el servicio Linux y guardado localmente.',
      error: null,
    };
  }
}
