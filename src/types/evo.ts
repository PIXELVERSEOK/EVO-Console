export type SectionId =
  | 'home'
  | 'library'
  | 'consoles'
  | 'emulators'
  | 'controller-lab'
  | 'pc-games'
  | 'performance'
  | 'captures'
  | 'settings';

export type Language = 'es' | 'en';

export type ConsoleFamily =
  | 'atari'
  | 'nintendo'
  | 'sega'
  | 'playstation'
  | 'xbox'
  | 'arcade'
  | 'snk';

export type EmulationReadiness =
  | 'planned_retroarch'
  | 'planned_standalone'
  | 'experimental_future'
  | 'native_or_stream_future';

export interface ConsolePlatform {
  id: string;
  name: string;
  shortName: string;
  family: ConsoleFamily;
  familyLabel: string;
  years: string;
  generation: string;
  emulatorId: string | null;
  emulatorIds?: string[];
  readiness: EmulationReadiness;
  statusNoteEs: string;
  statusNoteEn: string;
  accentColor: string;
  monogram: string;
  imageUrl?: string;
}

export interface SaveSlotDemo {
  slot: number;
  label: string;
  timestamp: string;
  empty: boolean;
}

export type CoverArtVariant =
  | 'signal'
  | 'circuit'
  | 'horizon'
  | 'monolith'
  | 'strata'
  | 'vector';

export type GameVerificationStatus = 'REAL' | 'DEMO' | 'UNVERIFIED';

export type GameRecordType = 'DEMO' | 'REAL';

export type GameSourceId =
  | 'demo-catalog'
  | 'steam'
  | 'epic'
  | 'gog'
  | 'heroic'
  | 'lutris'
  | 'linux-native'
  | 'roms-emulator';

export type GameInstallState =
  | 'installed'
  | 'not_installed'
  | 'unknown'
  | 'demo_only';

export type GameAvailabilityState =
  | 'available'
  | 'missing_files'
  | 'unavailable_offline'
  | 'demo_virtual'
  | 'unknown';

export type GamePlayabilityState =
  | 'available'
  | 'not_installed'
  | 'emulator_missing'
  | 'file_missing'
  | 'not_compatible'
  | 'configuration_required'
  | 'unknown';

export interface GameItem {
  id: string;
  title: string;
  platformId: string;
  recordType: GameRecordType;
  installState: GameInstallState;
  availabilityState: GameAvailabilityState;
  sourceId: GameSourceId;
  year: number;
  genre: string;
  developer: string;
  summaryEs: string;
  summaryEn: string;
  coverVariant: CoverArtVariant;
  coverAccent: string;
  verificationStatus: GameVerificationStatus;
  isDemoData: boolean;
  installedDemo: boolean;
  estimatedSizeGb: number;
  playTimeMinutes: number;
  lastPlayedIso: string | null;
  plannedCommand: string;
  region: string;
  ratingLabel: string;
  /** Optional real-host fields supplied by the Linux daemon or source providers. */
  externalId?: string | null;
  executablePath?: string | null;
  emulatorId?: string | null;
  originLabel?: string | null;
  launchMethod?: string | null;
  launchId?: string | null;
  launcherPath?: string | null;
  romPaths?: string[];
  canLaunch?: boolean;
  playabilityState?: GamePlayabilityState;
  emulatorOptions?: string[];
  romSetId?: string | null;
  romSetVersion?: string | null;
  compatibilityStatus?: 'verified' | 'unknown' | 'not_compatible';
  compatibilityWarning?: string | null;
  systemConfigRequired?: boolean;
}

export type EmulatorInstallStatus = 'not_installed' | 'planned_flatpak' | 'experimental';

export type VideoBackend = 'Vulkan' | 'OpenGL' | 'Software';

export interface EmulatorConfig {
  videoBackend: VideoBackend;
  internalResolution: string;
  vsync: boolean;
  integerScaling: boolean;
  shaderPreset: string;
  frameLimit: number;
  audioLatencyMs: number;
  savesPath: string;
  controllerProfile: 'xbox' | 'playstation' | 'auto';
}

export interface EmulatorInfo {
  id: string;
  name: string;
  plannedVersion: string;
  status: EmulatorInstallStatus;
  supportedPlatforms: string[];
  compatibilityEs: string;
  compatibilityEn: string;
  integrationMethod: string;
  upstreamUrl: string;
  defaultConfig: EmulatorConfig;
}

export type PerformanceProfileId = 'silent' | 'balanced' | 'performance' | 'custom';

export interface PerformanceProfileState {
  activeProfile: PerformanceProfileId;
  customTdpWatts: number;
  customFpsCap: number;
  customGovernor: 'powersave' | 'schedutil' | 'performance';
  customFanCurve: 'quiet' | 'standard' | 'aggressive';
}

export interface EvoSettings {
  language: Language;
  displayScale: 'compact' | 'standard' | 'tv';
  referenceResolution: '1920x1080' | '2560x1440' | '3840x2160';
  reduceMotion: boolean;
  showDemoMarkers: boolean;
  uiVolume: number;
  uiSoundsEnabled: boolean;
  controllerLayout: 'xbox' | 'playstation';
  controllerDeadzone: number;
  rumbleEnabled: boolean;
  libraryRootPath: string;
  romsPath: string;
  savesPath: string;
  hideUninstalledDemo: boolean;
  updateChannel: 'stable' | 'beta' | 'nightly';
  autoCheckUpdates: boolean;
  platformMode: 'demo' | 'linux' | 'windows';
  linuxServiceUrl: string;
  profileName: string;
  quickMenuKey: 'F1' | 'F2' | 'm' | 'Backquote';
  sidebarCollapsed: boolean;
}

export interface BrowserHardwareProbe {
  mode: 'browser-demo';
  cpuLogicalCores: number | null;
  approxRamGb: number | null;
  gpuRenderer: string | null;
  gpuVendor: string | null;
  screenResolution: string;
  devicePixelRatio: number;
  platformHint: string;
  userAgentSummary: string;
  onlineStatus: boolean;
  measuredAtIso: string;
}

export interface ConnectedGamepadInfo {
  index: number;
  id: string;
  buttonsCount: number;
  axesCount: number;
  detectedType: 'xbox' | 'playstation' | 'generic';
  mapping: string;
}

/**
 * User-owned preferences persisted separately from system/runtime cache.
 */
export interface UserPreferencesState {
  favoriteIds: string[];
  emulatorConfigs: Record<string, EmulatorConfig>;
  performance: PerformanceProfileState;
  settings: EvoSettings;
}

/**
 * Runtime/session history and update metadata kept separate from user preferences.
 */
export interface SystemRuntimeData {
  recentGameIds: string[];
  playTimes: Record<string, number>;
  lastPlayedMap: Record<string, string>;
  lastUpdateCheckIso: string | null;
}

export interface EvoPersistedState extends UserPreferencesState, SystemRuntimeData {}
