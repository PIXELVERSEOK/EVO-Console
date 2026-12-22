import { EMULATORS } from '../data/emulators';
import { DEMO_GAMES, INITIAL_FAVORITE_IDS, INITIAL_RECENT_IDS } from '../data/games';
import {
  EmulatorConfig,
  EvoPersistedState,
  EvoSettings,
  PerformanceProfileState,
  SystemRuntimeData,
  UserPreferencesState,
} from '../types/evo';
import { DEFAULT_LINUX_SERVICE_URL } from './linuxBridge';

const LEGACY_STORAGE_KEY = 'evo_console_os_v010_state';
export const USER_PREFS_STORAGE_KEY = 'evo_console_os_user_prefs_v2';
export const SYSTEM_DATA_STORAGE_KEY = 'evo_console_os_system_data_v2';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    return null;
  } catch {
    return null;
  }
}

export const DEFAULT_SETTINGS: EvoSettings = {
  language: 'es',
  displayScale: 'standard',
  referenceResolution: '1920x1080',
  reduceMotion: false,
  showDemoMarkers: true,
  uiVolume: 45,
  uiSoundsEnabled: true,
  controllerLayout: 'xbox',
  controllerDeadzone: 15,
  rumbleEnabled: true,
  libraryRootPath: '/var/home/evo/Games',
  romsPath: '/var/home/evo/Games/roms',
  savesPath: '/var/home/evo/Games/saves',
  hideUninstalledDemo: false,
  updateChannel: 'stable',
  autoCheckUpdates: false,
  platformMode: 'demo',
  linuxServiceUrl: DEFAULT_LINUX_SERVICE_URL,
  profileName: 'Jugador EVO',
  quickMenuKey: 'F1',
  sidebarCollapsed: false,
};

export const DEFAULT_PERFORMANCE: PerformanceProfileState = {
  activeProfile: 'balanced',
  customTdpWatts: 25,
  customFpsCap: 60,
  customGovernor: 'schedutil',
  customFanCurve: 'standard',
};

export function createDefaultEmulatorConfigs(): Record<string, EmulatorConfig> {
  const configs: Record<string, EmulatorConfig> = {};
  for (const emu of EMULATORS) {
    configs[emu.id] = { ...emu.defaultConfig };
  }
  return configs;
}

export function createDefaultUserPreferences(
  defaultPlatformMode: EvoSettings['platformMode'] = DEFAULT_SETTINGS.platformMode
): UserPreferencesState {
  return {
    favoriteIds: [...INITIAL_FAVORITE_IDS],
    emulatorConfigs: createDefaultEmulatorConfigs(),
    performance: { ...DEFAULT_PERFORMANCE },
    settings: { ...DEFAULT_SETTINGS, platformMode: defaultPlatformMode },
  };
}

export function createDefaultSystemData(): SystemRuntimeData {
  const playTimes: Record<string, number> = {};
  const lastPlayedMap: Record<string, string> = {};
  for (const game of DEMO_GAMES) {
    playTimes[game.id] = game.playTimeMinutes;
    if (game.lastPlayedIso) {
      lastPlayedMap[game.id] = game.lastPlayedIso;
    }
  }
  return {
    recentGameIds: [...INITIAL_RECENT_IDS],
    playTimes,
    lastPlayedMap,
    lastUpdateCheckIso: null,
  };
}

export function createDefaultState(
  defaultPlatformMode: EvoSettings['platformMode'] = DEFAULT_SETTINGS.platformMode
): EvoPersistedState {
  return {
    ...createDefaultUserPreferences(defaultPlatformMode),
    ...createDefaultSystemData(),
  };
}

function safeParse<T>(raw: string | null): Partial<T> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<T>) : null;
  } catch {
    return null;
  }
}

/**
 * Migrates v1 unified storage into separated v2 user preferences and system data stores
 * without discarding favorites, emulator templates, settings, recents, or play history.
 */
function migrateLegacyIfNeeded(
  storage: StorageLike,
  defaultPlatformMode: EvoSettings['platformMode'] = DEFAULT_SETTINGS.platformMode
): void {
  const hasPrefs = storage.getItem(USER_PREFS_STORAGE_KEY) !== null;
  const hasSys = storage.getItem(SYSTEM_DATA_STORAGE_KEY) !== null;
  if (hasPrefs && hasSys) return;

  const legacyRaw = storage.getItem(LEGACY_STORAGE_KEY);
  const legacy = safeParse<EvoPersistedState>(legacyRaw);
  if (!legacy) return;

  const defaultPrefs = createDefaultUserPreferences(defaultPlatformMode);
  const defaultSys = createDefaultSystemData();

  if (!hasPrefs) {
    const migratedPrefs: UserPreferencesState = {
      favoriteIds: Array.isArray(legacy.favoriteIds) ? legacy.favoriteIds : defaultPrefs.favoriteIds,
      emulatorConfigs: { ...defaultPrefs.emulatorConfigs, ...(legacy.emulatorConfigs ?? {}) },
      performance: { ...defaultPrefs.performance, ...(legacy.performance ?? {}) },
      settings: { ...defaultPrefs.settings, ...(legacy.settings ?? {}) },
    };
    storage.setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(migratedPrefs));
  }

  if (!hasSys) {
    const migratedSys: SystemRuntimeData = {
      recentGameIds: Array.isArray(legacy.recentGameIds) ? legacy.recentGameIds : defaultSys.recentGameIds,
      playTimes: { ...defaultSys.playTimes, ...(legacy.playTimes ?? {}) },
      lastPlayedMap: { ...defaultSys.lastPlayedMap, ...(legacy.lastPlayedMap ?? {}) },
      lastUpdateCheckIso: legacy.lastUpdateCheckIso ?? null,
    };
    storage.setItem(SYSTEM_DATA_STORAGE_KEY, JSON.stringify(migratedSys));
  }

  storage.removeItem(LEGACY_STORAGE_KEY);
}

export function loadUserPreferences(
  storage: StorageLike | null = getDefaultStorage(),
  defaultPlatformMode: EvoSettings['platformMode'] = DEFAULT_SETTINGS.platformMode
): UserPreferencesState {
  const fallback = createDefaultUserPreferences(defaultPlatformMode);
  if (!storage) return fallback;
  try {
    migrateLegacyIfNeeded(storage, defaultPlatformMode);
    const parsed = safeParse<UserPreferencesState>(storage.getItem(USER_PREFS_STORAGE_KEY));
    if (!parsed) return fallback;
    return {
      favoriteIds: Array.isArray(parsed.favoriteIds) ? parsed.favoriteIds : fallback.favoriteIds,
      emulatorConfigs: { ...fallback.emulatorConfigs, ...(parsed.emulatorConfigs ?? {}) },
      performance: { ...fallback.performance, ...(parsed.performance ?? {}) },
      settings: { ...fallback.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return fallback;
  }
}

export function saveUserPreferences(
  prefs: UserPreferencesState,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(USER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in restricted sandboxes.
  }
}

export function loadSystemData(storage: StorageLike | null = getDefaultStorage()): SystemRuntimeData {
  const fallback = createDefaultSystemData();
  if (!storage) return fallback;
  try {
    migrateLegacyIfNeeded(storage);
    const parsed = safeParse<SystemRuntimeData>(storage.getItem(SYSTEM_DATA_STORAGE_KEY));
    if (!parsed) return fallback;
    return {
      recentGameIds: Array.isArray(parsed.recentGameIds) ? parsed.recentGameIds : fallback.recentGameIds,
      playTimes: { ...fallback.playTimes, ...(parsed.playTimes ?? {}) },
      lastPlayedMap: { ...fallback.lastPlayedMap, ...(parsed.lastPlayedMap ?? {}) },
      lastUpdateCheckIso: parsed.lastUpdateCheckIso ?? null,
    };
  } catch {
    return fallback;
  }
}

export function saveSystemData(
  data: SystemRuntimeData,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(SYSTEM_DATA_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in restricted sandboxes.
  }
}

export function loadPersistedState(
  storage: StorageLike | null = getDefaultStorage(),
  defaultPlatformMode: EvoSettings['platformMode'] = DEFAULT_SETTINGS.platformMode
): EvoPersistedState {
  return {
    ...loadUserPreferences(storage, defaultPlatformMode),
    ...loadSystemData(storage),
  };
}

export function savePersistedState(
  state: EvoPersistedState,
  storage: StorageLike | null = getDefaultStorage()
): void {
  saveUserPreferences(
    {
      favoriteIds: state.favoriteIds,
      emulatorConfigs: state.emulatorConfigs,
      performance: state.performance,
      settings: state.settings,
    },
    storage
  );
  saveSystemData(
    {
      recentGameIds: state.recentGameIds,
      playTimes: state.playTimes,
      lastPlayedMap: state.lastPlayedMap,
      lastUpdateCheckIso: state.lastUpdateCheckIso,
    },
    storage
  );
}

export function clearUserPreferences(storage: StorageLike | null = getDefaultStorage()): UserPreferencesState {
  try {
    storage?.removeItem(USER_PREFS_STORAGE_KEY);
  } catch {
    // Ignore
  }
  return createDefaultUserPreferences();
}

export function clearSystemData(storage: StorageLike | null = getDefaultStorage()): SystemRuntimeData {
  try {
    storage?.removeItem(SYSTEM_DATA_STORAGE_KEY);
  } catch {
    // Ignore
  }
  return createDefaultSystemData();
}

export function clearPersistedState(
  storage: StorageLike | null = getDefaultStorage(),
  defaultPlatformMode: EvoSettings['platformMode'] = DEFAULT_SETTINGS.platformMode
): EvoPersistedState {
  try {
    storage?.removeItem(LEGACY_STORAGE_KEY);
    storage?.removeItem(USER_PREFS_STORAGE_KEY);
    storage?.removeItem(SYSTEM_DATA_STORAGE_KEY);
  } catch {
    // Ignore
  }
  return createDefaultState(defaultPlatformMode);
}
