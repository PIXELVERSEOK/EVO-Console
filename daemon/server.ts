import http from 'node:http';
import type { GameItem, PerformanceProfileState } from '../src/types/evo.ts';
import type {
  EmulatorRuntimeStatus,
  GameSourceDescriptor,
  PlatformCapabilities,
} from '../src/types/platform.ts';
import {
  DEFAULT_DAEMON_HOST,
  DEFAULT_DAEMON_PORT,
  normalizeConfig,
  saveDaemonConfig,
  type EvoDaemonConfig,
} from './config.ts';
import { probeSystemHardware } from './hardware.ts';
import { SafeGameLauncher } from './launcher.ts';
import { DaemonLogger } from './logger.ts';
import {
  createNodeCommandRunner,
  DEFAULT_GAME_PROVIDERS,
  defaultEmulatorProvider,
  runFullLibraryScan,
} from './providers/index.ts';
import type {
  CommandRunner,
  DaemonEmulatorProvider,
  DaemonGameProvider,
  NativeLaunchSpec,
  ProcessLauncher,
} from './providers/types.ts';

export const DAEMON_VERSION = '0.1.0';
const MAX_BODY_BYTES = 64 * 1024;

export interface DaemonServerOptions {
  config: EvoDaemonConfig;
  configPath?: string;
  logger?: DaemonLogger;
  commandRunner?: CommandRunner;
  processLauncher?: ProcessLauncher;
  emulatorProvider?: DaemonEmulatorProvider;
  gameProviders?: readonly DaemonGameProvider[];
  desktopDirs?: string[];
  pathDirs?: string[];
  persistConfig?: boolean;
}

export interface DaemonRuntimeState {
  startedAtIso: string;
  scannedAtIso: string | null;
  emulators: EmulatorRuntimeStatus[];
  games: GameItem[];
  sources: GameSourceDescriptor[];
  nativeLaunchSpecs: Record<string, NativeLaunchSpec>;
}

function isLoopbackBindHost(host: string): boolean {
  return host === '127.0.0.1' || host === '::1' || host === 'localhost';
}

function isAllowedOrigin(origin: string | undefined, config: EvoDaemonConfig): boolean {
  if (!origin) return false;
  if (config.allowedOrigins.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname;
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === '127.0.0.1' || host === 'localhost' || host === '[::1]')
    );
  } catch {
    return false;
  }
}

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(text) as unknown);
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  payload: unknown,
  origin: string | undefined,
  config: EvoDaemonConfig
): void {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  };
  if (origin && isAllowedOrigin(origin, config)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Methods'] = 'GET,POST,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type,Accept';
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(payload));
}

function filterGames(games: GameItem[], params: URLSearchParams): GameItem[] {
  const sourceId = params.get('sourceId')?.trim();
  const platformId = params.get('platformId')?.trim();
  const installedOnly = params.get('installedOnly') === 'true' || params.get('installedOnly') === '1';
  const search = params.get('search')?.trim().toLowerCase() ?? '';

  return games.filter((game) => {
    if (sourceId && game.sourceId !== sourceId) return false;
    if (platformId && game.platformId !== platformId) return false;
    if (installedOnly && game.installState !== 'installed') return false;
    if (search) {
      const hay = `${game.title} ${game.platformId} ${game.genre} ${game.developer} ${game.originLabel ?? ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

function normalizePerformanceProfile(
  raw: unknown,
  fallback: PerformanceProfileState
): PerformanceProfileState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const activeProfile =
    obj.activeProfile === 'silent' ||
    obj.activeProfile === 'balanced' ||
    obj.activeProfile === 'performance' ||
    obj.activeProfile === 'custom'
      ? obj.activeProfile
      : fallback.activeProfile;
  const customTdpWatts =
    typeof obj.customTdpWatts === 'number' && Number.isFinite(obj.customTdpWatts)
      ? Math.max(5, Math.min(120, Math.round(obj.customTdpWatts)))
      : fallback.customTdpWatts;
  const customFpsCap =
    typeof obj.customFpsCap === 'number' && Number.isFinite(obj.customFpsCap)
      ? Math.max(15, Math.min(240, Math.round(obj.customFpsCap)))
      : fallback.customFpsCap;
  const customGovernor =
    obj.customGovernor === 'powersave' ||
    obj.customGovernor === 'schedutil' ||
    obj.customGovernor === 'performance'
      ? obj.customGovernor
      : fallback.customGovernor;
  const customFanCurve =
    obj.customFanCurve === 'quiet' ||
    obj.customFanCurve === 'standard' ||
    obj.customFanCurve === 'aggressive'
      ? obj.customFanCurve
      : fallback.customFanCurve;

  return { activeProfile, customTdpWatts, customFpsCap, customGovernor, customFanCurve };
}

export class EvoDaemonServer {
  private config: EvoDaemonConfig;
  private readonly configPath?: string;
  private readonly persistConfig: boolean;
  private readonly logger: DaemonLogger;
  private readonly commandRunner: CommandRunner;
  private readonly launcher: SafeGameLauncher;
  private readonly emulatorProvider: DaemonEmulatorProvider;
  private readonly gameProviders: readonly DaemonGameProvider[];
  private readonly desktopDirs?: string[];
  private readonly pathDirs?: string[];
  private readonly server: http.Server;
  private state: DaemonRuntimeState;

  constructor(options: DaemonServerOptions) {
    this.config = {
      ...options.config,
      host: isLoopbackBindHost(options.config.host) ? options.config.host : DEFAULT_DAEMON_HOST,
    };
    this.configPath = options.configPath;
    this.persistConfig = options.persistConfig ?? Boolean(options.configPath);
    this.logger = options.logger ?? new DaemonLogger({ logFilePath: this.config.logFilePath });
    this.commandRunner = options.commandRunner ?? createNodeCommandRunner();
    this.launcher = new SafeGameLauncher(this.logger, {
      processLauncher: options.processLauncher,
      commandRunner: this.commandRunner,
      pathDirs: options.pathDirs,
    });
    this.emulatorProvider = options.emulatorProvider ?? defaultEmulatorProvider;
    this.gameProviders = options.gameProviders ?? DEFAULT_GAME_PROVIDERS;
    this.desktopDirs = options.desktopDirs;
    this.pathDirs = options.pathDirs;

    this.state = {
      startedAtIso: new Date().toISOString(),
      scannedAtIso: null,
      emulators: [],
      games: [],
      sources: [],
      nativeLaunchSpecs: {},
    };

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });
  }

  public getState(): DaemonRuntimeState {
    return this.state;
  }

  public getConfig(): EvoDaemonConfig {
    return this.config;
  }

  public async rescan(): Promise<DaemonRuntimeState> {
    const result = await runFullLibraryScan(
      {
        config: this.config,
        logger: this.logger,
        commandRunner: this.commandRunner,
        desktopDirs: this.desktopDirs,
        pathDirs: this.pathDirs,
      },
      {
        emulatorProvider: this.emulatorProvider,
        gameProviders: this.gameProviders,
      }
    );
    this.state = {
      ...this.state,
      scannedAtIso: result.scannedAtIso,
      emulators: result.emulators,
      games: result.games,
      sources: result.sources,
      nativeLaunchSpecs: result.nativeLaunchSpecs,
    };
    return this.state;
  }

  private getCapabilities(): PlatformCapabilities {
    const hw = probeSystemHardware();
    return {
      nativeSystemInfo: false,
      hardwareSensors: hw.sensorsAvailable,
      powerProfiles: false, // Stored/persisted in daemon config; kernel TDP write pending privileged helper
      emulatorDetection: true,
      dynamicLibrary: true,
      sourceDiscovery: true,
      gameAvailabilityCheck: true,
      nativeGameLaunch: true,
      saveManagement: false,
      atomicUpdates: false,
    };
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      if (origin && !isAllowedOrigin(origin, this.config)) {
        sendJson(res, 403, { error: 'Origen no permitido.' }, undefined, this.config);
        return;
      }
      const headers: Record<string, string> = {
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Accept',
        'Access-Control-Max-Age': '600',
      };
      if (origin) {
        headers['Access-Control-Allow-Origin'] = origin;
        headers['Vary'] = 'Origin';
      }
      res.writeHead(204, headers);
      res.end();
      return;
    }

    let url: URL;
    try {
      url = new URL(req.url || '/', `http://${this.config.host}:${this.config.port}`);
    } catch {
      sendJson(res, 400, { error: 'URL de solicitud inválida.' }, origin, this.config);
      return;
    }

    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    try {
      // GET /v1/status
      if (method === 'GET' && pathname === '/v1/status') {
        const hw = probeSystemHardware();
        sendJson(
          res,
          200,
          {
            ok: true,
            daemonVersion: DAEMON_VERSION,
            osBase: hw.osBase,
            platform: hw.platform,
            host: this.config.host,
            port: this.getBoundPort(),
            startedAtIso: this.state.startedAtIso,
            scannedAtIso: this.state.scannedAtIso,
            libraryCount: this.state.games.length,
            installedEmulatorCount: this.state.emulators.filter((e) => e.installed).length,
          },
          origin,
          this.config
        );
        return;
      }

      // GET /v1/capabilities
      if (method === 'GET' && pathname === '/v1/capabilities') {
        sendJson(res, 200, this.getCapabilities(), origin, this.config);
        return;
      }

      // GET /v1/hardware
      if (method === 'GET' && pathname === '/v1/hardware') {
        sendJson(res, 200, probeSystemHardware(), origin, this.config);
        return;
      }

      // GET /v1/emulators
      if (method === 'GET' && pathname === '/v1/emulators') {
        if (url.searchParams.get('refresh') === '1') {
          await this.rescan();
        }
        sendJson(res, 200, this.state.emulators, origin, this.config);
        return;
      }

      // GET /v1/sources
      if (method === 'GET' && pathname === '/v1/sources') {
        sendJson(res, 200, this.state.sources, origin, this.config);
        return;
      }

      // GET /v1/games
      if (method === 'GET' && pathname === '/v1/games') {
        if (url.searchParams.get('refresh') === '1') {
          await this.rescan();
        }
        const filtered = filterGames(this.state.games, url.searchParams);
        sendJson(res, 200, filtered, origin, this.config);
        return;
      }

      // POST /v1/games/rescan
      if (method === 'POST' && pathname === '/v1/games/rescan') {
        const nextState = await this.rescan();
        sendJson(
          res,
          200,
          {
            ok: true,
            scannedAtIso: nextState.scannedAtIso,
            gameCount: nextState.games.length,
            emulatorCount: nextState.emulators.filter((e) => e.installed).length,
            sources: nextState.sources,
          },
          origin,
          this.config
        );
        return;
      }

      // POST /v1/games/launch
      if (method === 'POST' && pathname === '/v1/games/launch') {
        const body = await readJsonBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { ok: false, launched: false, error: 'Payload inválido.' }, origin, this.config);
          return;
        }
        const gameId =
          typeof (body as Record<string, unknown>).gameId === 'string'
            ? ((body as Record<string, unknown>).gameId as string).trim()
            : '';
        if (!gameId) {
          sendJson(res, 400, { ok: false, launched: false, error: 'gameId requerido.' }, origin, this.config);
          return;
        }

        // Security: never trust commands or paths from frontend; look up strictly in daemon's scanned catalog
        const game = this.state.games.find((g) => g.id === gameId);
        const outcome = await this.launcher.launch(
          game,
          gameId,
          this.state.emulators,
          this.config,
          this.state.nativeLaunchSpecs
        );
        const statusCode = outcome.ok
          ? 200
          : outcome.state === 'invalid_path' && !game
          ? 404
          : outcome.state === 'launch_failed'
          ? 500
          : 409;
        sendJson(res, statusCode, outcome, origin, this.config);
        return;
      }

      // GET /v1/games/:id/availability
      const availMatch = pathname.match(/^\/v1\/games\/([^/]+)\/availability$/);
      if (method === 'GET' && availMatch) {
        let gameId: string;
        try {
          gameId = decodeURIComponent(availMatch[1]);
        } catch {
          sendJson(res, 400, { error: 'gameId con codificación URL inválida.' }, origin, this.config);
          return;
        }
        const game = this.state.games.find((g) => g.id === gameId);
        const result = this.launcher.checkAvailability(
          game,
          this.state.emulators,
          this.config,
          this.state.nativeLaunchSpecs
        );
        result.gameId = gameId;
        sendJson(res, game ? 200 : 404, result, origin, this.config);
        return;
      }

      // GET /v1/games/:id
      const singleGameMatch = pathname.match(/^\/v1\/games\/([^/]+)$/);
      if (method === 'GET' && singleGameMatch) {
        let gameId: string;
        try {
          gameId = decodeURIComponent(singleGameMatch[1]);
        } catch {
          sendJson(res, 400, { error: 'gameId con codificación URL inválida.' }, origin, this.config);
          return;
        }
        const game = this.state.games.find((g) => g.id === gameId);
        if (!game) {
          sendJson(res, 404, { error: 'Juego no encontrado en el catálogo local.' }, origin, this.config);
          return;
        }
        sendJson(res, 200, game, origin, this.config);
        return;
      }

      // GET /v1/performance/profile
      if (method === 'GET' && pathname === '/v1/performance/profile') {
        sendJson(res, 200, this.config.performanceProfile, origin, this.config);
        return;
      }

      // POST /v1/performance/profile
      if (method === 'POST' && pathname === '/v1/performance/profile') {
        const body = await readJsonBody(req);
        const nextProfile = normalizePerformanceProfile(body, this.config.performanceProfile);
        if (!nextProfile) {
          sendJson(res, 400, { error: 'Perfil de rendimiento inválido.' }, origin, this.config);
          return;
        }
        this.config = { ...this.config, performanceProfile: nextProfile };
        if (this.persistConfig) {
          saveDaemonConfig(this.config, this.configPath);
        }
        this.logger.info('performance', `Perfil actualizado en config: ${nextProfile.activeProfile}`);
        sendJson(
          res,
          200,
          {
            ok: true,
            appliedToHardware: false,
            persisted: this.persistConfig,
            state: nextProfile,
            note: 'Perfil persistido en configuración del daemon. La aplicación TDP/cpufreq de kernel queda pendiente de helper privilegiado.',
          },
          origin,
          this.config
        );
        return;
      }

      // GET /v1/config
      if (method === 'GET' && pathname === '/v1/config') {
        sendJson(res, 200, this.config, origin, this.config);
        return;
      }

      // POST /v1/config
      if (method === 'POST' && pathname === '/v1/config') {
        const body = await readJsonBody(req);
        const updated = normalizeConfig(body, this.config);
        // Keep active bind host/port immutable during runtime
        this.config = {
          ...updated,
          host: this.config.host,
          port: this.config.port,
        };
        if (this.persistConfig) {
          saveDaemonConfig(this.config, this.configPath);
        }
        const nextState = await this.rescan();
        sendJson(
          res,
          200,
          {
            ok: true,
            config: this.config,
            scannedAtIso: nextState.scannedAtIso,
            gameCount: nextState.games.length,
          },
          origin,
          this.config
        );
        return;
      }

      // GET /v1/diagnostics
      if (method === 'GET' && pathname === '/v1/diagnostics') {
        const hw = probeSystemHardware();
        sendJson(
          res,
          200,
          {
            daemonVersion: DAEMON_VERSION,
            bind: `${this.config.host}:${this.getBoundPort()}`,
            uptimeSeconds: Math.floor(process.uptime()),
            configPath: this.configPath ?? null,
            logFilePath: this.logger.getLogFilePath(),
            hardware: hw,
            capabilities: this.getCapabilities(),
            scannedAtIso: this.state.scannedAtIso,
            counts: {
              games: this.state.games.length,
              installedGames: this.state.games.filter((g) => g.installState === 'installed').length,
              emulatorsInstalled: this.state.emulators.filter((e) => e.installed).length,
              emulatorsTotal: this.state.emulators.length,
            },
            sources: this.state.sources,
            recentLogs: this.logger.getRecentEntries(30),
          },
          origin,
          this.config
        );
        return;
      }

      sendJson(res, 404, { error: `Ruta no encontrada: ${method} ${pathname}` }, origin, this.config);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'El cuerpo de la solicitud excede el límite permitido.' }, origin, this.config);
        return;
      }
      if (msg === 'INVALID_JSON') {
        sendJson(res, 400, { error: 'JSON inválido en la solicitud.' }, origin, this.config);
        return;
      }
      this.logger.error('http', `${method} ${pathname} falló: ${msg}`);
      sendJson(res, 500, { error: 'Error interno en el daemon EVO.' }, origin, this.config);
    }
  }

  public getBoundPort(): number {
    const addr = this.server.address();
    if (addr && typeof addr === 'object') {
      return addr.port;
    }
    return this.config.port || DEFAULT_DAEMON_PORT;
  }

  public getBaseUrl(): string {
    const host = this.config.host === '::1' ? '[::1]' : this.config.host;
    return `http://${host}:${this.getBoundPort()}`;
  }

  public async start(initialScan = true): Promise<string> {
    if (initialScan) {
      await this.rescan();
    }
    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        this.server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        this.server.off('error', onError);
        resolve();
      };
      this.server.once('error', onError);
      this.server.once('listening', onListening);
      this.server.listen(this.config.port, this.config.host);
    });
    const baseUrl = this.getBaseUrl();
    this.logger.info('server', `EVO Linux Daemon v${DAEMON_VERSION} escuchando en ${baseUrl}`);
    return baseUrl;
  }

  public async stop(): Promise<void> {
    if (!this.server.listening) return;
    await new Promise<void>((resolve) => {
      this.server.close(() => resolve());
    });
    this.logger.info('server', 'EVO Linux Daemon detenido correctamente.');
  }
}
