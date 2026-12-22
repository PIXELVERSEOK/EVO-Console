import {
  BrowserHardwareProbe,
  GameAvailabilityState,
  GameInstallState,
  GameItem,
  GameSourceId,
  GameVerificationStatus,
} from '../types/evo';
import {
  GameSourceDescriptor,
  GameSourceKind,
  GameSourceStatus,
  LinuxTelemetrySensors,
} from '../types/platform';

/**
 * Default loopback endpoint for the future local EVO Linux HTTP daemon (not implemented in this web app).
 */
export const DEFAULT_LINUX_SERVICE_URL = 'http://127.0.0.1:47610';

/**
 * HTTP contract paths implemented by the local EVO Linux daemon (`/daemon`).
 */
export const LINUX_DAEMON_ROUTES = {
  status: '/v1/status',
  capabilities: '/v1/capabilities',
  hardware: '/v1/hardware',
  emulators: '/v1/emulators',
  games: '/v1/games',
  gameById: (gameId: string) => `/v1/games/${encodeURIComponent(gameId)}`,
  gameSources: '/v1/sources',
  gameAvailability: (gameId: string) => `/v1/games/${encodeURIComponent(gameId)}/availability`,
  launchGame: '/v1/games/launch',
  rescanGames: '/v1/games/rescan',
  config: '/v1/config',
  diagnostics: '/v1/diagnostics',
  performanceProfile: '/v1/performance/profile',
} as const;

export const LINUX_GAME_SOURCE_SPECS: ReadonlyArray<{
  id: Exclude<GameSourceId, 'demo-catalog'>;
  label: string;
  kind: Exclude<GameSourceKind, 'demo'>;
  supportsInstallCheck: boolean;
  supportsLaunch: boolean;
}> = [
  {
    id: 'steam',
    label: 'Steam',
    kind: 'pc_launcher',
    supportsInstallCheck: true,
    supportsLaunch: true,
  },
  {
    id: 'heroic',
    label: 'Heroic Games Launcher',
    kind: 'pc_launcher',
    supportsInstallCheck: true,
    supportsLaunch: true,
  },
  {
    id: 'lutris',
    label: 'Lutris',
    kind: 'pc_launcher',
    supportsInstallCheck: true,
    supportsLaunch: true,
  },
  {
    id: 'linux-native',
    label: 'Juegos nativos Linux',
    kind: 'native',
    supportsInstallCheck: true,
    supportsLaunch: true,
  },
  {
    id: 'roms-emulator',
    label: 'ROMs y emuladores',
    kind: 'emulator_roms',
    supportsInstallCheck: true,
    supportsLaunch: true,
  },
];

export interface EvoLinuxServiceSpec {
  id: string;
  endpoint: string;
  linuxComponent: string;
  purposeEs: string;
  purposeEn: string;
  implemented: false;
}

export const PLANNED_LINUX_SERVICES: EvoLinuxServiceSpec[] = [
  {
    id: 'library',
    endpoint: `GET ${LINUX_DAEMON_ROUTES.games} · ${LINUX_DAEMON_ROUTES.gameSources}`,
    linuxComponent: 'Steam VDF / Heroic / Lutris / XDG / ROM scanners',
    purposeEs: 'Indexación real de bibliotecas de PC, juegos nativos y colecciones de emulación.',
    purposeEn: 'Real indexing of PC launcher libraries, native titles, and emulation ROM collections.',
    implemented: false,
  },
  {
    id: 'hwmon',
    endpoint: `GET ${LINUX_DAEMON_ROUTES.hardware}`,
    linuxComponent: 'sysfs / lm-sensors / DRM / AMDGPU',
    purposeEs: 'Lectura real de temperaturas CPU/GPU, frecuencias, carga y velocidad de ventiladores.',
    purposeEn: 'Real CPU/GPU temperature, clock speed, load, and fan RPM telemetry.',
    implemented: false,
  },
  {
    id: 'power',
    endpoint: `GET/POST ${LINUX_DAEMON_ROUTES.performanceProfile}`,
    linuxComponent: 'power-profiles-daemon / ryzenadj / cpufreq',
    purposeEs: 'Aplicación real de límites TDP, gobernadores CPU y curvas térmicas.',
    purposeEn: 'Real TDP limits, CPU governors, and thermal fan curves.',
    implemented: false,
  },
  {
    id: 'launcher',
    endpoint: `POST ${LINUX_DAEMON_ROUTES.launchGame}`,
    linuxComponent: 'Flatpak / Gamescope / Steam / Heroic / Lutris / Emulators',
    purposeEs: 'Ejecución verificada de juegos nativos, lanzadores PC y emuladores bajo Wayland/Gamescope.',
    purposeEn: 'Verified launching of native titles, PC launchers, and emulators under Wayland / Gamescope.',
    implemented: false,
  },
  {
    id: 'input',
    endpoint: 'WS /v1/input/events (futuro)',
    linuxComponent: 'SDL3 / udev / evdev',
    purposeEs: 'Detección universal de mandos Xbox, DualSense, DualShock y giroscopio.',
    purposeEn: 'Universal Xbox, DualSense, DualShock, and gyroscope input management.',
    implemented: false,
  },
  {
    id: 'saves',
    endpoint: 'GET /v1/saves (futuro)',
    linuxComponent: 'XDG directories / Syncthing (opcional)',
    purposeEs: 'Gestión centralizada y copias de seguridad de partidas guardadas.',
    purposeEn: 'Centralized save-state management and optional backups.',
    implemented: false,
  },
  {
    id: 'ostree',
    endpoint: `GET ${LINUX_DAEMON_ROUTES.status}`,
    linuxComponent: 'rpm-ostree / bootc (Fedora Atomic / Bazzite)',
    purposeEs: 'Estado del daemon y comprobación futura de actualizaciones atómicas.',
    purposeEn: 'Daemon status and future atomic OS update checks.',
    implemented: false,
  },
];

export function emptyLinuxSensors(): LinuxTelemetrySensors {
  return {
    cpuTempC: null,
    gpuTempC: null,
    cpuUsagePct: null,
    gpuUsagePct: null,
    powerTdpWatts: null,
    fanRpm: null,
  };
}

export function createDisconnectedLinuxSources(
  reason: string,
  status: Extract<GameSourceStatus, 'unavailable' | 'not_detected' | 'error'> = 'unavailable'
): GameSourceDescriptor[] {
  return LINUX_GAME_SOURCE_SPECS.map((spec) => ({
    id: spec.id,
    label: spec.label,
    kind: spec.kind,
    status,
    gameCount: 0,
    installedCount: 0,
    supportsInstallCheck: spec.supportsInstallCheck,
    supportsLaunch: spec.supportsLaunch,
    reason,
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const VALID_SOURCES = new Set<GameSourceId>([
  'demo-catalog',
  'steam',
  'epic',
  'gog',
  'heroic',
  'lutris',
  'linux-native',
  'roms-emulator',
]);

const VALID_INSTALL_STATES = new Set<GameInstallState>([
  'installed',
  'not_installed',
  'unknown',
  'demo_only',
]);

const VALID_AVAILABILITY_STATES = new Set<GameAvailabilityState>([
  'available',
  'missing_files',
  'unavailable_offline',
  'demo_virtual',
  'unknown',
]);

const VALID_SOURCE_STATUSES = new Set<GameSourceStatus>([
  'available',
  'unavailable',
  'not_detected',
  'demo',
  'error',
]);

const SOURCE_LABEL_MAP: Record<GameSourceId, string> = {
  'demo-catalog': 'Catálogo DEMO',
  steam: 'Steam',
  epic: 'Epic Games',
  gog: 'GOG Galaxy',
  heroic: 'Heroic Games Launcher',
  lutris: 'Lutris',
  'linux-native': 'Juegos nativos Linux',
  'roms-emulator': 'ROMs y emuladores',
};

function nonNegativeInteger(value: unknown): number | null {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    return null;
  }
  return value;
}

/**
 * Strictly validates and normalizes a raw game entry returned by the local Linux daemon.
 * Never fabricates recordType, sourceId, verificationStatus, installState, or availabilityState.
 */
export function parseDaemonGameItem(raw: unknown): GameItem | null {
  if (!isRecord(raw)) return null;
  const id = nonEmptyString(raw.id);
  const title = nonEmptyString(raw.title);
  const platformId = nonEmptyString(raw.platformId);
  if (!id || !title || !platformId) return null;

  // 1. recordType MUST be explicitly 'DEMO' or 'REAL'
  if (raw.recordType !== 'DEMO' && raw.recordType !== 'REAL') {
    return null;
  }
  const recordType = raw.recordType;

  // 2. sourceId MUST be explicitly present and known
  const rawSource = nonEmptyString(raw.sourceId) as GameSourceId | null;
  if (!rawSource || !VALID_SOURCES.has(rawSource)) {
    return null;
  }
  if (recordType === 'REAL' && rawSource === 'demo-catalog') {
    return null;
  }
  const sourceId: GameSourceId = rawSource;

  // 3. verificationStatus MUST be explicitly 'REAL', 'DEMO', or 'UNVERIFIED' and consistent with recordType
  if (
    raw.verificationStatus !== 'DEMO' &&
    raw.verificationStatus !== 'REAL' &&
    raw.verificationStatus !== 'UNVERIFIED'
  ) {
    return null;
  }
  if (recordType === 'DEMO' && raw.verificationStatus === 'REAL') {
    return null;
  }
  if (recordType === 'REAL' && raw.verificationStatus === 'DEMO') {
    return null;
  }
  const verificationStatus: GameVerificationStatus = raw.verificationStatus;

  // 4. installState: allow missing -> 'unknown', reject invalid non-empty values
  let installState: GameInstallState;
  if (raw.installState === undefined || raw.installState === null) {
    installState = 'unknown';
  } else if (
    typeof raw.installState === 'string' &&
    VALID_INSTALL_STATES.has(raw.installState as GameInstallState)
  ) {
    installState = raw.installState as GameInstallState;
  } else {
    return null;
  }

  // 5. availabilityState: allow missing -> 'unknown' (never infer 'available'), reject invalid values
  let availabilityState: GameAvailabilityState;
  if (raw.availabilityState === undefined || raw.availabilityState === null) {
    availabilityState = 'unknown';
  } else if (
    typeof raw.availabilityState === 'string' &&
    VALID_AVAILABILITY_STATES.has(raw.availabilityState as GameAvailabilityState)
  ) {
    availabilityState = raw.availabilityState as GameAvailabilityState;
  } else {
    return null;
  }

  const isDemoData = recordType === 'DEMO';

  return {
    id,
    title,
    platformId,
    recordType,
    installState,
    availabilityState,
    sourceId,
    year: finiteNumber(raw.year, 0),
    genre: nonEmptyString(raw.genre) ?? 'PC',
    developer: nonEmptyString(raw.developer) ?? SOURCE_LABEL_MAP[sourceId],
    summaryEs: nonEmptyString(raw.summaryEs) ?? '',
    summaryEn: nonEmptyString(raw.summaryEn) ?? '',
    coverVariant: 'monolith',
    coverAccent: sourceId === 'steam' || sourceId === 'roms-emulator' ? '#087EFF' : '#F5D400',
    verificationStatus,
    isDemoData,
    installedDemo: false,
    estimatedSizeGb: finiteNumber(raw.estimatedSizeGb, 0),
    playTimeMinutes: finiteNumber(raw.playTimeMinutes, 0),
    lastPlayedIso: nonEmptyString(raw.lastPlayedIso),
    plannedCommand: nonEmptyString(raw.plannedCommand) ?? '',
    region: nonEmptyString(raw.region) ?? 'GLOBAL',
    ratingLabel: nonEmptyString(raw.ratingLabel) ?? verificationStatus,
    externalId: nonEmptyString(raw.externalId),
    executablePath: nonEmptyString(raw.executablePath),
    emulatorId: nonEmptyString(raw.emulatorId),
    originLabel: nonEmptyString(raw.originLabel) ?? SOURCE_LABEL_MAP[sourceId],
  };
}

/**
 * Strictly validates and normalizes a raw source descriptor reported by the Linux daemon.
 * Always preserves explicit false capability booleans and rejects invalid statuses or counts.
 */
export function parseDaemonSourceDescriptor(raw: unknown): GameSourceDescriptor | null {
  if (!isRecord(raw)) return null;
  const rawId = nonEmptyString(raw.id) as GameSourceId | null;
  if (!rawId || !VALID_SOURCES.has(rawId) || rawId === 'demo-catalog') return null;
  const spec = LINUX_GAME_SOURCE_SPECS.find((s) => s.id === rawId);
  if (!spec) return null;

  const rawStatus = nonEmptyString(raw.status) as GameSourceStatus | null;
  if (!rawStatus || !VALID_SOURCE_STATUSES.has(rawStatus)) {
    return null;
  }

  // Require explicit booleans so missing/invalid values never silently enable capabilities
  if (typeof raw.supportsInstallCheck !== 'boolean' || typeof raw.supportsLaunch !== 'boolean') {
    return null;
  }

  const gameCount = nonNegativeInteger(raw.gameCount);
  const installedCount = nonNegativeInteger(raw.installedCount);
  if (gameCount === null || installedCount === null) {
    return null;
  }

  return {
    id: spec.id,
    label: nonEmptyString(raw.label) ?? spec.label,
    kind: spec.kind,
    status: rawStatus,
    gameCount,
    installedCount,
    supportsInstallCheck: raw.supportsInstallCheck,
    supportsLaunch: raw.supportsLaunch,
    reason:
      nonEmptyString(raw.reason) ??
      (rawStatus === 'available'
        ? 'Fuente detectada por el servicio Linux.'
        : 'Fuente no detectada en el sistema.'),
  };
}

/**
 * Validates and normalizes the local Linux daemon HTTP base URL.
 * Rejects embedded credentials and unsupported protocols.
 */
export function normalizeLinuxServiceUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'La URL del servicio local está vacía.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Solo se admiten protocolos http:// o https://.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'La URL del servicio no debe contener credenciales.' };
    }
    return { ok: true, url: `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}` };
  } catch {
    return { ok: false, error: 'Formato de URL inválido para el servicio local.' };
  }
}

function summarizeUserAgent(ua: string): string {
  if (ua.includes('Edg/')) return 'Edge';
  if (ua.includes('Firefox/')) return 'Firefox';
  if (ua.includes('Chrome/')) return 'Chromium / Chrome';
  if (ua.includes('Safari/')) return 'Safari';
  return 'Web Engine';
}

function readWebGLGpu(): { renderer: string | null; vendor: string | null } {
  try {
    if (typeof document === 'undefined') return { renderer: null, vendor: null };
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl || !(gl instanceof WebGLRenderingContext)) {
      return { renderer: null, vendor: null };
    }
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugInfo) {
      return { renderer: null, vendor: null };
    }
    const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
    return {
      renderer: typeof renderer === 'string' && renderer.trim() ? renderer : null,
      vendor: typeof vendor === 'string' && vendor.trim() ? vendor : null,
    };
  } catch {
    return { renderer: null, vendor: null };
  }
}

/**
 * Probes ONLY real properties exposed by the runtime environment.
 * Safe in non-DOM test contexts (Node/tsx). Never fabricates temperatures, loads, or TDP.
 */
export function probeBrowserHardware(): BrowserHardwareProbe {
  const hasNav = typeof navigator !== 'undefined';
  const nav = (hasNav ? navigator : {}) as Partial<Navigator> & {
    deviceMemory?: number;
    userAgentData?: { platform?: string };
  };
  const hasWin = typeof window !== 'undefined' && typeof window.screen !== 'undefined';
  const gpu = readWebGLGpu();

  return {
    mode: 'browser-demo',
    cpuLogicalCores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    approxRamGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    gpuRenderer: gpu.renderer,
    gpuVendor: gpu.vendor,
    screenResolution: hasWin ? `${window.screen.width} × ${window.screen.height}` : 'Unknown',
    devicePixelRatio: hasWin ? Number((window.devicePixelRatio || 1).toFixed(2)) : 1,
    platformHint: nav.userAgentData?.platform || nav.platform || 'Unknown',
    userAgentSummary: typeof nav.userAgent === 'string' ? summarizeUserAgent(nav.userAgent) : 'Non-browser runtime',
    onlineStatus: typeof nav.onLine === 'boolean' ? nav.onLine : false,
    measuredAtIso: new Date().toISOString(),
  };
}
