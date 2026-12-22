import { useCallback, useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import {
  EmulatorConfig,
  EvoPersistedState,
  EvoSettings,
  GameItem,
  PerformanceProfileState,
  SectionId,
} from './types/evo';
import {
  GameMetadataCacheEntry,
  MetadataCredentials,
  MetadataProviderStatus,
  NativeGameEngineCatalog,
  PerformanceProfileResult,
} from './types/platform';
import { I18N } from './data/i18n';
import { clearPersistedState, loadPersistedState, savePersistedState } from './services/storage';
import { playUiSound } from './services/sound';
import { resolveInputFocusMode, useInputNav } from './hooks/useInputNav';
import { useEvoPlatform } from './hooks/useEvoPlatform';
import { SideRail } from './components/SideRail';
import { EvoNotification, TopBar } from './components/TopBar';
import { ControlHints } from './components/ControlHints';
import { QuickMenuOverlay } from './components/QuickMenuOverlay';
import { GameDetailModal } from './components/GameDetailModal';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { ConsolesView } from './views/ConsolesView';
import { EmulatorsView } from './views/EmulatorsView';
import { PcGamesView } from './views/PcGamesView';
import { PerformanceView } from './views/PerformanceView';
import { CapturesView } from './views/CapturesView';
import { ControllerLabView } from './views/ControllerLabView';
import { SettingsCategoryId, SettingsView } from './views/SettingsView';

const SECTION_ORDER: SectionId[] = [
  'home',
  'library',
  'pc-games',
  'consoles',
  'emulators',
  'performance',
  'captures',
  'controller-lab',
  'settings',
];

export default function App() {
  const isTauriDesktop = isTauri();
  const [state, setState] = useState<EvoPersistedState>(() =>
    loadPersistedState(undefined, isTauriDesktop ? 'windows' : 'demo')
  );
  const [activeSection, setActiveSection] = useState<SectionId>('home');
  const [controllerCalibrating, setControllerCalibrating] = useState(false);
  const [selectedGame, setSelectedGame] = useState<GameItem | null>(null);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );
  const [libraryPlatformFilter, setLibraryPlatformFilter] = useState<string>('all');
  const [selectedEmulatorId, setSelectedEmulatorId] = useState<string | null>(null);
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategoryId>('language');
  const [profileFeedback, setProfileFeedback] = useState<PerformanceProfileResult | null>(null);
  const [notifications, setNotifications] = useState<EvoNotification[]>([]);
  const [nativeEngineCatalog, setNativeEngineCatalog] =
    useState<NativeGameEngineCatalog | null>(null);
  const [metadataProviderStatuses, setMetadataProviderStatuses] =
    useState<MetadataProviderStatus[]>([]);

  // Focus restoration refs so closing modals/quick menu returns to exact previous control
  const lastFocusBeforeModalRef = useRef<HTMLElement | null>(null);
  const lastFocusBeforeQuickRef = useRef<HTMLElement | null>(null);

  const dict = I18N[state.settings.language];
  const platform = useEvoPlatform(state.settings.platformMode, state.settings.linuxServiceUrl);
  const selectedGameSource = selectedGame
    ? platform.gameSources.find((source) => source.id === selectedGame.sourceId)
    : undefined;
  const selectedGameCanLaunch = Boolean(
    selectedGame &&
      selectedGame.recordType === 'REAL' &&
      !selectedGame.isDemoData &&
      selectedGame.installState === 'installed' &&
      ((selectedGame.availabilityState === 'available' && selectedGame.canLaunch !== false) ||
        (platform.platform.mode === 'windows' && selectedGame.sourceId === 'roms-emulator')) &&
      platform.capabilities.nativeGameLaunch &&
      selectedGameSource?.status === 'available' &&
      selectedGameSource.supportsLaunch
  );

  const pushNotification = useCallback(
    (title: string, detail: string, tone: EvoNotification['tone'] = 'info') => {
      setNotifications((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title,
          detail,
          tone,
          timestampIso: new Date().toISOString(),
          read: false,
        },
        ...prev,
      ].slice(0, 12));
    },
    []
  );

  const refreshNativeEngineCatalog = useCallback(async () => {
    const active = platform.platform;
    if (active.mode !== 'windows' || !active.getEngineCatalog) return null;
    const catalog = await active.getEngineCatalog();
    setNativeEngineCatalog(catalog);
    setState((prev) => {
      const knownIds = new Set(catalog.games.map((game) => game.id));
      const sessions = catalog.sessions
        .slice()
        .sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso));
      const recentGameIds = Array.from(
        new Set([
          ...sessions.map((session) => session.gameId),
          ...prev.recentGameIds.filter((id) => knownIds.has(id)),
        ])
      )
        .filter((id) => knownIds.has(id))
        .slice(0, 12);
      const playTimes = { ...prev.playTimes };
      const lastPlayedMap = { ...prev.lastPlayedMap };
      const sessionPlayTimes = new Map<string, number>();
      for (const game of catalog.games) {
        sessionPlayTimes.set(game.id, 0);
      }
      for (const session of sessions) {
        if (session.durationSeconds !== null) {
          sessionPlayTimes.set(
            session.gameId,
            (sessionPlayTimes.get(session.gameId) ?? 0) +
              Math.floor(session.durationSeconds / 60)
          );
        }
        if (
          knownIds.has(session.gameId) &&
          (!lastPlayedMap[session.gameId] ||
            session.startedAtIso > lastPlayedMap[session.gameId])
        ) {
          lastPlayedMap[session.gameId] = session.startedAtIso;
        }
      }
      for (const game of catalog.games) {
        playTimes[game.id] = Math.max(
          game.playTimeMinutes,
          sessionPlayTimes.get(game.id) ?? 0
        );
        if (
          game.lastPlayedIso &&
          (!lastPlayedMap[game.id] || game.lastPlayedIso > lastPlayedMap[game.id])
        ) {
          lastPlayedMap[game.id] = game.lastPlayedIso;
        }
      }
      return {
        ...prev,
        favoriteIds: catalog.favoriteIds,
        recentGameIds,
        playTimes,
        lastPlayedMap,
      };
    });
    if (active.getMetadataProviders) {
      setMetadataProviderStatuses(await active.getMetadataProviders());
    }
    return catalog;
  }, [platform.platform]);

  useEffect(() => {
    if (
      platform.connection.status !== 'CONNECTED' ||
      platform.platform.mode !== 'windows' ||
      !platform.platform.getEngineCatalog
    ) {
      return;
    }
    let active = true;
    void refreshNativeEngineCatalog().catch((error) => {
      if (active) {
        pushNotification(
          state.settings.language === 'es' ? 'Error del catálogo nativo' : 'Native catalog error',
          error instanceof Error ? error.message : String(error),
          'error'
        );
      }
    });
    return () => {
      active = false;
    };
  }, [
    platform.connection.status,
    platform.platform,
    refreshNativeEngineCatalog,
    pushNotification,
    state.settings.language,
  ]);

  // Persist separated user preferences and system runtime data
  useEffect(() => {
    savePersistedState(state);
  }, [state]);

  // Apply display preferences & TV scaling via data attribute so CSS 1440p/4K rules compose cleanly
  useEffect(() => {
    document.documentElement.lang = state.settings.language;
    document.documentElement.classList.toggle('reduce-motion', state.settings.reduceMotion);
    document.documentElement.dataset.evoScale = state.settings.displayScale;
    document.documentElement.style.fontSize = '';
  }, [state.settings.language, state.settings.reduceMotion, state.settings.displayScale]);

  // Track real browser fullscreen changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Report real connection state transitions to notifications
  const prevConnRef = useRef<string>('');
  useEffect(() => {
    const key = `${platform.connection.mode}:${platform.connection.status}:${platform.connection.errorMessage ?? ''}`;
    if (prevConnRef.current === key) return;
    const isInitial = prevConnRef.current === '';
    const isEs = state.settings.language === 'es';
    prevConnRef.current = key;

    if (isInitial) {
      pushNotification(
        platform.connection.mode === 'demo'
          ? isEs
            ? 'Modo DEMO activo'
            : 'DEMO mode active'
          : platform.connection.mode === 'windows'
            ? isEs ? 'Modo WINDOWS nativo' : 'Native WINDOWS mode'
            : isEs ? 'Modo LINUX' : 'LINUX mode',
        platform.connection.mode === 'demo'
          ? isEs
            ? 'Sin daemon Linux conectado. Los cambios se guardan solo localmente.'
            : 'No Linux daemon connected. Changes are stored locally only.'
          : platform.connection.mode === 'windows'
            ? isEs
              ? 'Backend Rust/Tauri local; bibliotecas y lanzamiento Windows aún pendientes.'
              : 'Local Rust/Tauri backend; Windows library and game launching are pending.'
          : isEs
          ? `Estado inicial: ${platform.connection.status}`
          : `Initial state: ${platform.connection.status}`,
        'info'
      );
      return;
    }

    if (platform.connection.status === 'CONNECTED') {
      pushNotification(
        platform.connection.mode === 'windows'
          ? isEs ? 'Backend Windows conectado' : 'Windows backend connected'
          : isEs ? 'Servicio Linux conectado' : 'Linux service connected',
        platform.connection.endpointUrl ||
          (platform.connection.mode === 'windows'
            ? isEs ? 'Comandos nativos Tauri activos.' : 'Tauri native commands are active.'
            : isEs ? 'Daemon local activo.' : 'Local daemon active.'),
        'info'
      );
    } else if (platform.connection.status === 'ERROR') {
      pushNotification(
        platform.connection.mode === 'windows'
          ? isEs ? 'Error del backend Windows' : 'Windows backend error'
          : isEs ? 'Error de conexión Linux' : 'Linux connection error',
        platform.connection.errorMessage ||
          (platform.connection.mode === 'windows'
            ? isEs
              ? 'No se pudo consultar el sistema Windows.'
              : 'Could not query the Windows system.'
            : isEs
            ? 'No se pudo contactar el servicio local.'
            : 'Could not reach the local service.'),
        'error'
      );
    }
  }, [platform.connection, state.settings.language, pushNotification]);

  const handleToggleFullscreen = useCallback(() => {
    playUiSound('tick', state.settings.uiSoundsEnabled, state.settings.uiVolume);
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {
        pushNotification(
          state.settings.language === 'es' ? 'Pantalla completa bloqueada' : 'Fullscreen unavailable',
          state.settings.language === 'es'
            ? 'El navegador o contenedor impidió activar pantalla completa.'
            : 'The browser or container prevented fullscreen mode.',
          'warning'
        );
      });
    }
  }, [state.settings.uiSoundsEnabled, state.settings.uiVolume, state.settings.language, pushNotification]);

  const navigateTo = useCallback(
    (section: SectionId) => {
      playUiSound('switch', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      setActiveSection(section);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [state.settings.uiSoundsEnabled, state.settings.uiVolume]
  );

  const cycleSection = useCallback(
    (delta: number) => {
      setActiveSection((current) => {
        const idx = SECTION_ORDER.indexOf(current);
        const nextIdx = (idx + delta + SECTION_ORDER.length) % SECTION_ORDER.length;
        playUiSound('switch', state.settings.uiSoundsEnabled, state.settings.uiVolume);
        window.scrollTo({ top: 0, behavior: 'auto' });
        return SECTION_ORDER[nextIdx];
      });
    },
    [state.settings.uiSoundsEnabled, state.settings.uiVolume]
  );

  const closeGameModal = useCallback(() => {
    setSelectedGame(null);
    const restore = lastFocusBeforeModalRef.current;
    lastFocusBeforeModalRef.current = null;
    if (restore) {
      window.setTimeout(() => restore.focus(), 20);
    }
  }, []);

  const closeQuickMenu = useCallback(() => {
    setQuickMenuOpen(false);
    const restore = lastFocusBeforeQuickRef.current;
    lastFocusBeforeQuickRef.current = null;
    if (restore) {
      window.setTimeout(() => restore.focus(), 20);
    }
  }, []);

  const toggleQuickMenu = useCallback(() => {
    setQuickMenuOpen((prev) => {
      if (prev) {
        playUiSound('back', state.settings.uiSoundsEnabled, state.settings.uiVolume);
        const restore = lastFocusBeforeQuickRef.current;
        lastFocusBeforeQuickRef.current = null;
        if (restore) window.setTimeout(() => restore.focus(), 20);
        return false;
      }
      playUiSound('confirm', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      lastFocusBeforeQuickRef.current = document.activeElement as HTMLElement | null;
      return true;
    });
  }, [state.settings.uiSoundsEnabled, state.settings.uiVolume]);

  const handleBack = useCallback(() => {
    if (quickMenuOpen) {
      playUiSound('back', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      closeQuickMenu();
      return;
    }
    if (mobileMenuOpen) {
      playUiSound('back', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      setMobileMenuOpen(false);
      return;
    }
    if (selectedGame) {
      playUiSound('back', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      closeGameModal();
      return;
    }
    if (activeSection !== 'home') {
      navigateTo('home');
    }
  }, [
    quickMenuOpen,
    mobileMenuOpen,
    selectedGame,
    activeSection,
    closeQuickMenu,
    closeGameModal,
    navigateTo,
    state.settings.uiSoundsEnabled,
    state.settings.uiVolume,
  ]);

  const handleToggleFavorite = useCallback(
    (gameId: string) => {
      playUiSound('tick', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      const favorite = !state.favoriteIds.includes(gameId);
      const persistNativeFavorite =
        platform.platform.mode === 'windows' ? platform.platform.setGameFavorite : undefined;
      if (persistNativeFavorite) {
        void persistNativeFavorite(gameId, favorite)
          .then((favoriteIds) => setState((prev) => ({ ...prev, favoriteIds })))
          .catch((error) =>
            pushNotification(
              state.settings.language === 'es' ? 'No se pudo guardar favorito' : 'Could not save favorite',
              error instanceof Error ? error.message : String(error),
              'error'
            )
          );
        return;
      }
      setState((prev) => ({
        ...prev,
        favoriteIds: favorite
          ? [gameId, ...prev.favoriteIds]
          : prev.favoriteIds.filter((id) => id !== gameId),
      }));
    },
    [
      platform.platform,
      pushNotification,
      state.favoriteIds,
      state.settings.language,
      state.settings.uiSoundsEnabled,
      state.settings.uiVolume,
    ]
  );

  // Contextual X button toggles favorite on open game modal or focused game card (ignored behind topmost overlays)
  const handleContextFavorite = useCallback(() => {
    if (quickMenuOpen || mobileMenuOpen) return;
    if (selectedGame) {
      handleToggleFavorite(selectedGame.id);
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const gameId = active?.getAttribute('data-game-id');
    if (gameId) {
      handleToggleFavorite(gameId);
    }
  }, [quickMenuOpen, mobileMenuOpen, selectedGame, handleToggleFavorite]);

  const isModalOpen = Boolean(selectedGame || quickMenuOpen || mobileMenuOpen);
  const inputFocusMode = resolveInputFocusMode({
    isModalOpen,
    activeSection,
    isCalibrating: controllerCalibrating,
  });

  const { gamepads, lastInputMode } = useInputNav({
    onPrevSection: () => cycleSection(-1),
    onNextSection: () => cycleSection(1),
    onBack: handleBack,
    onToggleQuickMenu: toggleQuickMenu,
    onContextFavorite: handleContextFavorite,
    onInteractSound: () =>
      playUiSound('tick', state.settings.uiSoundsEnabled, state.settings.uiVolume),
    quickMenuKey: state.settings.quickMenuKey,
    deadzonePercent: state.settings.controllerDeadzone,
    isModalOpen,
    sectionCyclingEnabled: activeSection !== 'controller-lab',
    inputFocusMode,
  });

  const handleOpenGame = (game: GameItem) => {
    playUiSound('confirm', state.settings.uiSoundsEnabled, state.settings.uiVolume);
    lastFocusBeforeModalRef.current = document.activeElement as HTMLElement | null;
    setSelectedGame(game);
  };

  const handleRequestLaunch = async (gameId: string, emulatorId?: string) => {
    const result = await platform.launchGame({
      gameId,
      emulatorId,
      fullscreen: true,
      profileOverride: state.performance.activeProfile,
    });
    if (result.ok) {
      playUiSound('confirm', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      const nowIso = result.startedAtIso;
      if (result.launched && result.launchMethod === 'direct') {
        setState((prev) => ({
          ...prev,
          recentGameIds: [gameId, ...prev.recentGameIds.filter((id) => id !== gameId)].slice(
            0,
            12
          ),
          lastPlayedMap: { ...prev.lastPlayedMap, [gameId]: nowIso },
        }));
      }
      if (platform.platform.mode === 'windows') {
        void refreshNativeEngineCatalog().catch((error) =>
          pushNotification(
            state.settings.language === 'es' ? 'Error del catálogo nativo' : 'Native catalog error',
            error instanceof Error ? error.message : String(error),
            'error'
          )
        );
      }
      const targetLabel = result.emulatorId ?? result.sourceId;
      pushNotification(
        result.launchMethod === 'delegated'
          ? state.settings.language === 'es'
            ? 'Solicitud enviada'
            : 'Launch request sent'
          : result.launchMethod === 'emulator'
            ? state.settings.language === 'es'
              ? 'Emulador iniciado'
              : 'Emulator started'
            : state.settings.language === 'es'
              ? 'Juego iniciado'
              : 'Game started',
        result.launchMethod === 'delegated'
          ? state.settings.language === 'es'
            ? `Se envió la solicitud a ${targetLabel}; EVO no puede confirmar que el juego haya arrancado.`
            : `The request was sent to ${targetLabel}; EVO cannot confirm that the game started.`
          : result.launchMethod === 'emulator'
            ? state.settings.language === 'es'
              ? `Se inició ${targetLabel}; EVO no puede confirmar que la ROM haya cargado.`
              : `${targetLabel} started; EVO cannot confirm that the ROM loaded.`
            : state.settings.language === 'es'
              ? `${targetLabel} inició correctamente.`
              : `${targetLabel} started successfully.`,
        'info'
      );
    } else {
      playUiSound('back', state.settings.uiSoundsEnabled, state.settings.uiVolume);
      pushNotification(
        state.settings.language === 'es' ? 'Lanzamiento bloqueado' : 'Launch blocked',
        result.message,
        'warning'
      );
    }
    return result;
  };

  const handleSearchMetadata = async (
    gameId: string,
    providerId: 'igdb' | 'screenscraper' | 'steamgriddb'
  ): Promise<GameMetadataCacheEntry[]> => {
    if (!platform.platform.searchMetadata) return [];
    let candidates: GameMetadataCacheEntry[] = [];
    try {
      candidates = await platform.platform.searchMetadata(gameId, providerId);
    } catch (error) {
      pushNotification(
        state.settings.language === 'es'
          ? 'Error al buscar metadatos'
          : 'Metadata search failed',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
    if (platform.platform.getMetadataProviders) {
      try {
        setMetadataProviderStatuses(await platform.platform.getMetadataProviders());
      } catch (error) {
        pushNotification(
          state.settings.language === 'es'
            ? 'No se pudo actualizar el estado del proveedor'
            : 'Could not refresh provider status',
          error instanceof Error ? error.message : String(error),
          'error'
        );
      }
    }
    return candidates;
  };

  const handleConfirmMetadata = async (
    gameId: string,
    providerId: 'igdb' | 'screenscraper' | 'steamgriddb',
    externalId: string
  ) => {
    if (!platform.platform.confirmMetadata) return;
    await platform.platform.confirmMetadata(gameId, providerId, externalId);
    await refreshNativeEngineCatalog();
  };

  const handleGetMetadataForGame = useCallback(
    async (gameId: string): Promise<GameMetadataCacheEntry[]> => {
      const getter = platform.platform.getMetadataForGame;
      if (!getter) return [];
      return getter.call(platform.platform, gameId);
    },
    [platform.platform]
  );

  const handleSaveEmulatorConfig = (emulatorId: string, config: EmulatorConfig) => {
    playUiSound('confirm', state.settings.uiSoundsEnabled, state.settings.uiVolume);
    setState((prev) => ({
      ...prev,
      emulatorConfigs: { ...prev.emulatorConfigs, [emulatorId]: config },
    }));
  };

  const handleUpdatePerformance = (next: PerformanceProfileState) => {
    playUiSound('tick', state.settings.uiSoundsEnabled, state.settings.uiVolume);
    setState((prev) => ({ ...prev, performance: next }));
    void platform.applyPerformanceProfile(next).then((res) => {
      setProfileFeedback(res);
      pushNotification(
        state.settings.language === 'es' ? 'Perfil de rendimiento' : 'Performance profile',
        res.message,
        res.applied ? 'info' : 'warning'
      );
    });
  };

  const handleUpdateSettings = (patch: Partial<EvoSettings>) => {
    playUiSound('tick', state.settings.uiSoundsEnabled, state.settings.uiVolume);
    setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    if (patch.platformMode !== undefined || patch.linuxServiceUrl !== undefined) {
      setProfileFeedback(null);
    }
  };

  const handleRescanLibrary = async () => {
    const result = await platform.rescanLibrary();
    if (!result.ok) {
      pushNotification(
        state.settings.language === 'es' ? 'Error al actualizar la biblioteca' : 'Library refresh failed',
        result.error ?? '',
        'error'
      );
      return;
    }
    if (platform.platform.mode === 'windows') {
      await refreshNativeEngineCatalog();
    }
  };

  const handleChooseRomDirectories = async () => {
    const adapter = platform.platform;
    if (adapter.mode !== 'windows' || !adapter.setRomDirectories) return;
    try {
      const selected = await open({
        title: state.settings.language === 'es' ? 'Seleccionar carpetas de ROMs' : 'Select ROM folders',
        directory: true,
        multiple: true,
        recursive: true,
      });
      if (!selected) return;
      const added = Array.isArray(selected) ? selected : [selected];
      const directories = Array.from(
        new Set([...(nativeEngineCatalog?.romDirs ?? []), ...added])
      );
      const catalog = await adapter.setRomDirectories(directories);
      setNativeEngineCatalog(catalog);
      await platform.refreshDetails();
      handleUpdateSettings({ romsPath: directories.join('; ') });
    } catch (error) {
      pushNotification(
        state.settings.language === 'es' ? 'No se pudieron añadir las carpetas' : 'Could not add folders',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
  };

  const handleRemoveRomDirectory = async (directory: string) => {
    const adapter = platform.platform;
    if (adapter.mode !== 'windows' || !adapter.setRomDirectories) return;
    try {
      const directories = (nativeEngineCatalog?.romDirs ?? []).filter((item) => item !== directory);
      const catalog = await adapter.setRomDirectories(directories);
      setNativeEngineCatalog(catalog);
      await platform.refreshDetails();
      handleUpdateSettings({ romsPath: directories.join('; ') });
    } catch (error) {
      pushNotification(
        state.settings.language === 'es' ? 'No se pudo quitar la carpeta' : 'Could not remove folder',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
  };

  const handleChooseEmulatorExecutable = async (emulatorId: string) => {
    const adapter = platform.platform;
    if (adapter.mode !== 'windows' || !adapter.setEmulatorPath) return;
    try {
      const selected = await open({
        title: state.settings.language === 'es' ? 'Seleccionar ejecutable del emulador' : 'Select emulator executable',
        multiple: false,
        filters: [{ name: 'Windows executable', extensions: ['exe'] }],
      });
      if (typeof selected !== 'string') return;
      const catalog = await adapter.setEmulatorPath(emulatorId, selected);
      setNativeEngineCatalog(catalog);
      await platform.refreshDetails();
    } catch (error) {
      pushNotification(
        state.settings.language === 'es' ? 'No se pudo configurar el emulador' : 'Could not configure emulator',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
  };

  const handleClearEmulatorExecutable = async (emulatorId: string) => {
    const adapter = platform.platform;
    if (adapter.mode !== 'windows' || !adapter.setEmulatorPath) return;
    try {
      const catalog = await adapter.setEmulatorPath(emulatorId, null);
      setNativeEngineCatalog(catalog);
      await platform.refreshDetails();
    } catch (error) {
      pushNotification(
        state.settings.language === 'es' ? 'No se pudo quitar la ruta' : 'Could not clear emulator path',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
  };

  const handleChooseEmulatorConfig = async (emulatorId: string) => {
    const adapter = platform.platform;
    if (adapter.mode !== 'windows' || !adapter.setEmulatorConfigPath) return;
    try {
      const selected = await open({
        title: state.settings.language === 'es'
          ? emulatorId === 'xemu'
            ? 'Seleccionar configuración xemu'
            : 'Seleccionar núcleo RetroArch'
          : emulatorId === 'xemu'
            ? 'Select xemu configuration'
            : 'Select RetroArch core',
        multiple: false,
        filters: [
          {
            name: emulatorId === 'xemu' ? 'xemu configuration' : 'RetroArch core',
            extensions: emulatorId === 'xemu' ? ['toml'] : ['dll'],
          },
        ],
      });
      if (typeof selected !== 'string') return;
      const catalog = await adapter.setEmulatorConfigPath(emulatorId, selected);
      setNativeEngineCatalog(catalog);
      await platform.refreshDetails();
    } catch (error) {
      pushNotification(
        state.settings.language === 'es' ? 'No se pudo configurar el emulador' : 'Could not configure emulator',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
  };

  const handleClearEmulatorConfig = async (emulatorId: string) => {
    const adapter = platform.platform;
    if (adapter.mode !== 'windows' || !adapter.setEmulatorConfigPath) return;
    try {
      const catalog = await adapter.setEmulatorConfigPath(emulatorId, null);
      setNativeEngineCatalog(catalog);
      await platform.refreshDetails();
    } catch (error) {
      pushNotification(
        state.settings.language === 'es' ? 'No se pudo quitar la configuración' : 'Could not clear configuration',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
  };

  const handleSetMetadataCredentials = async (credentials: MetadataCredentials) => {
    const adapter = platform.platform;
    if (adapter.mode !== 'windows' || !adapter.setMetadataCredentials) return;
    try {
      const statuses = await adapter.setMetadataCredentials(credentials);
      setMetadataProviderStatuses(statuses);
      pushNotification(
        state.settings.language === 'es'
          ? 'Credenciales de metadatos actualizadas'
          : 'Metadata credentials updated',
        '',
        'info'
      );
    } catch (error) {
      pushNotification(
        state.settings.language === 'es'
          ? 'No se pudieron guardar las credenciales'
          : 'Could not save metadata credentials',
        error instanceof Error ? error.message : String(error),
        'error'
      );
    }
  };

  const handleResetAll = () => {
    playUiSound('back', state.settings.uiSoundsEnabled, state.settings.uiVolume);
    setState(clearPersistedState(undefined, isTauriDesktop ? 'windows' : 'demo'));
    setLibraryPlatformFilter('all');
    setSelectedEmulatorId(null);
    setProfileFeedback(null);
  };

  const handleSelectConsoleToLibrary = (consoleId: string) => {
    setLibraryPlatformFilter(consoleId);
    navigateTo('library');
  };

  const handleOpenEmulator = (emulatorId: string) => {
    setSelectedEmulatorId(emulatorId);
    navigateTo('emulators');
  };

  const handleOpenControllers = () => navigateTo('controller-lab');

  const handleOpenSystem = () => {
    setSettingsCategory('system');
    navigateTo('settings');
  };

  const handleOpenProfile = () => {
    setSettingsCategory('profile');
    navigateTo('settings');
  };

  const handleOpenLibraryPaths = () => {
    setSettingsCategory('library');
    navigateTo('settings');
  };

  return (
    <div className="evo-shell-canvas flex min-h-screen flex-row text-[#FFFFFF]">
      {/* Mobile-only slide-over navigation drawer */}
      <SideRail
        activeSection={activeSection}
        collapsed={state.settings.sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        quickMenuKey={state.settings.quickMenuKey}
        dict={dict}
        onSelectSection={navigateTo}
        onToggleCollapse={() =>
          handleUpdateSettings({ sidebarCollapsed: !state.settings.sidebarCollapsed })
        }
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenQuickMenu={toggleQuickMenu}
      />

      {/* Full-width widescreen console workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeSection={activeSection}
          profileName={state.settings.profileName}
          language={state.settings.language}
          isFullscreen={isFullscreen}
          notifications={notifications}
          dict={dict}
          gamepads={gamepads}
          connection={platform.connection}
          quickMenuKey={state.settings.quickMenuKey}
          onSelectSection={navigateTo}
          onOpenQuickMenu={toggleQuickMenu}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenControllers={handleOpenControllers}
          onOpenSystem={handleOpenSystem}
          onOpenProfile={handleOpenProfile}
          onToggleFullscreen={handleToggleFullscreen}
          onMarkNotificationsRead={() =>
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
          }
        />

        <main className="flex-1 min-w-0">
          {activeSection === 'home' && (
            <HomeView
              games={platform.games}
              recentIds={state.recentGameIds}
              favoriteIds={state.favoriteIds}
              playTimes={state.playTimes}
              lastPlayedMap={state.lastPlayedMap}
              language={state.settings.language}
              dict={dict}
              activeProfile={state.performance.activeProfile}
              gamepads={gamepads}
              showDemoMarkers={state.settings.showDemoMarkers}
              connection={platform.connection}
              emulatorStatuses={platform.emulatorStatuses}
              onOpenGame={handleOpenGame}
              onToggleFavorite={handleToggleFavorite}
              onNavigate={navigateTo}
              onSelectConsole={handleSelectConsoleToLibrary}
              onOpenEmulator={handleOpenEmulator}
              onOpenQuickMenu={toggleQuickMenu}
            />
          )}

          {activeSection === 'library' && (
            <LibraryView
              games={platform.games}
              favoriteIds={state.favoriteIds}
              recentIds={state.recentGameIds}
              playTimes={state.playTimes}
              initialPlatformFilter={libraryPlatformFilter}
              hideUninstalledDemo={state.settings.hideUninstalledDemo}
              showDemoMarkers={state.settings.showDemoMarkers}
              isLinuxConnected={
                platform.connection.mode === 'linux' && platform.connection.status === 'CONNECTED'
              }
              libraryLoading={platform.libraryLoading}
              language={state.settings.language}
              dict={dict}
              onPlatformFilterChange={setLibraryPlatformFilter}
              onOpenGame={handleOpenGame}
              onToggleFavorite={handleToggleFavorite}
              onRescanLibrary={() => void handleRescanLibrary()}
            />
          )}

          {activeSection === 'consoles' && (
            <ConsolesView
              games={platform.games}
              emulatorStatuses={platform.emulatorStatuses}
              language={state.settings.language}
              dict={dict}
              onViewPlatformGames={handleSelectConsoleToLibrary}
              onOpenEmulator={handleOpenEmulator}
            />
          )}

          {activeSection === 'emulators' && (
            <EmulatorsView
              games={platform.games}
              favoriteIds={state.favoriteIds}
              emulatorConfigs={state.emulatorConfigs}
              emulatorStatuses={platform.emulatorStatuses}
              initialEmulatorId={selectedEmulatorId}
              language={state.settings.language}
              dict={dict}
              onSaveConfig={handleSaveEmulatorConfig}
              onOpenGame={handleOpenGame}
              onToggleFavorite={handleToggleFavorite}
            />
          )}

          {activeSection === 'pc-games' && (
            <PcGamesView
              games={platform.games}
              gameSources={platform.gameSources}
              favoriteIds={state.favoriteIds}
              libraryError={platform.libraryError}
              libraryLoading={platform.libraryLoading}
              language={state.settings.language}
              dict={dict}
              libraryRootPath={state.settings.libraryRootPath}
              connection={platform.connection}
              onOpenGame={handleOpenGame}
              onToggleFavorite={handleToggleFavorite}
              onConfigurePaths={handleOpenLibraryPaths}
              onCheckConnection={handleOpenSystem}
              onRescanLibrary={() => void handleRescanLibrary()}
            />
          )}

          {activeSection === 'performance' && (
            <PerformanceView
              performance={state.performance}
              hardware={platform.hardware}
              profileFeedback={profileFeedback}
              language={state.settings.language}
              dict={dict}
              onRefreshHardware={platform.refreshHardware}
              onUpdatePerformance={handleUpdatePerformance}
            />
          )}

          {activeSection === 'captures' && (
            <CapturesView
              games={platform.games}
              recentIds={state.recentGameIds}
              playTimes={state.playTimes}
              lastPlayedMap={state.lastPlayedMap}
              savesPath={state.settings.savesPath}
              language={state.settings.language}
              connection={platform.connection}
              dict={dict}
              onOpenGame={handleOpenGame}
              onConfigureSaves={handleOpenLibraryPaths}
            />
          )}

          {activeSection === 'controller-lab' && (
            <ControllerLabView
              language={state.settings.language}
              dict={dict}
              platform={platform.platform}
              onCalibrationModeChange={setControllerCalibrating}
              onExitTest={() => {
                setControllerCalibrating(false);
                navigateTo('home');
              }}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={state.settings}
              nativeDesktopEnabled={isTauriDesktop}
              fullState={state}
              emulatorStatuses={platform.emulatorStatuses}
              nativeEngineCatalog={nativeEngineCatalog}
              metadataProviderStatuses={metadataProviderStatuses}
              initialCategory={settingsCategory}
              gamepads={gamepads}
              connection={platform.connection}
              capabilities={platform.capabilities}
              lastUpdateCheckIso={state.lastUpdateCheckIso}
              dict={dict}
              onUpdateSettings={handleUpdateSettings}
              onConnectPlatform={platform.connect}
              onDisconnectPlatform={platform.disconnect}
              onOpenEmulators={() => navigateTo('emulators')}
              onChooseRomDirectories={handleChooseRomDirectories}
              onRemoveRomDirectory={handleRemoveRomDirectory}
              onChooseEmulatorExecutable={handleChooseEmulatorExecutable}
              onClearEmulatorExecutable={handleClearEmulatorExecutable}
              onChooseEmulatorConfig={handleChooseEmulatorConfig}
              onClearEmulatorConfig={handleClearEmulatorConfig}
              onSetMetadataCredentials={handleSetMetadataCredentials}
              onRestoreBackup={(restored) => {
                playUiSound('confirm', state.settings.uiSoundsEnabled, state.settings.uiVolume);
                setState(restored);
              }}
              onCheckUpdatesDemo={() =>
                setState((prev) => ({ ...prev, lastUpdateCheckIso: new Date().toISOString() }))
              }
              onResetAll={handleResetAll}
            />
          )}
        </main>

        <ControlHints
          dict={dict}
          controllerLayout={state.settings.controllerLayout}
          lastInputMode={lastInputMode}
          quickMenuKey={state.settings.quickMenuKey}
          gamepads={gamepads}
        />
      </div>

      {/* Game Detail Modal */}
      <GameDetailModal
        game={selectedGame}
        launchEnabled={selectedGameCanLaunch}
        language={state.settings.language}
        dict={dict}
        isFavorite={selectedGame ? state.favoriteIds.includes(selectedGame.id) : false}
        playTimeMinutes={
          selectedGame ? (state.playTimes[selectedGame.id] ?? selectedGame.playTimeMinutes) : 0
        }
        lastPlayedIso={selectedGame ? (state.lastPlayedMap[selectedGame.id] ?? null) : null}
        connection={platform.connection}
        emulatorStatuses={platform.emulatorStatuses}
        onClose={closeGameModal}
        onToggleFavorite={handleToggleFavorite}
        onOpenEmulator={handleOpenEmulator}
        onRequestLaunch={handleRequestLaunch}
        metadataProviderStatuses={metadataProviderStatuses}
        onSearchMetadata={handleSearchMetadata}
        onConfirmMetadata={handleConfirmMetadata}
        onGetMetadataForGame={handleGetMetadataForGame}
      />

      {/* EVO Quick Menu Overlay (always topmost when open) */}
      <QuickMenuOverlay
        open={quickMenuOpen}
        currentGame={selectedGame}
        connection={platform.connection}
        performance={state.performance}
        profileFeedback={profileFeedback}
        settings={state.settings}
        isFullscreen={isFullscreen}
        dict={dict}
        onClose={closeQuickMenu}
        onGoHome={() => navigateTo('home')}
        onOpenSettings={handleOpenSystem}
        onUpdatePerformance={handleUpdatePerformance}
        onUpdateSettings={handleUpdateSettings}
        onToggleFullscreen={handleToggleFullscreen}
      />
    </div>
  );
}
