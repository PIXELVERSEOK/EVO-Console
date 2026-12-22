import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameItem, PerformanceProfileState } from '../types/evo';
import {
  EmulatorRuntimeStatus,
  GameAvailabilityResult,
  GameLaunchRequest,
  GameLaunchResult,
  GameLibraryQuery,
  GameSourceDescriptor,
  HardwareDetectionResult,
  PerformanceProfileResult,
  PlatformCapabilities,
  PlatformConnectionState,
  PlatformMode,
} from '../types/platform';
import { createEvoPlatform } from '../services/platforms';
import { emptyLinuxSensors, probeBrowserHardware } from '../services/linuxBridge';

const DEFAULT_CAPABILITIES: PlatformCapabilities = {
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

export function useEvoPlatform(mode: PlatformMode, linuxServiceUrl: string) {
  const platform = useMemo(
    () => createEvoPlatform(mode, { linuxServiceUrl }),
    [mode, linuxServiceUrl]
  );

  const platformRef = useRef(platform);
  platformRef.current = platform;

  const [connection, setConnection] = useState<PlatformConnectionState>(() =>
    platform.getConnectionState()
  );
  const [capabilities, setCapabilities] = useState<PlatformCapabilities>(DEFAULT_CAPABILITIES);
  const [hardware, setHardware] = useState<HardwareDetectionResult>(() => ({
    source: 'browser-only',
    browserProbe: probeBrowserHardware(),
    sensors: emptyLinuxSensors(),
    sensorsAvailable: false,
    unavailableReason: 'Sensores de sistema no disponibles sin conexión al daemon Linux.',
  }));
  const [emulatorStatuses, setEmulatorStatuses] = useState<EmulatorRuntimeStatus[]>([]);
  const [games, setGames] = useState<GameItem[]>([]);
  const [gameSources, setGameSources] = useState<GameSourceDescriptor[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryLoading, setLibraryLoading] = useState<boolean>(true);

  const refreshDetails = useCallback(async (query?: GameLibraryQuery) => {
    const active = platformRef.current;
    setLibraryLoading(true);
    const [caps, hw, emus, library] = await Promise.all([
      active.getCapabilities(),
      active.detectHardware(),
      active.getInstalledEmulators(),
      active.getGameLibrary(query),
    ]);
    if (platformRef.current !== active) return;
    setCapabilities(caps);
    setHardware(hw);
    setEmulatorStatuses(emus);
    setGames(library.games);
    setGameSources(library.sources);
    setLibraryError(library.error);
    setLibraryLoading(false);
  }, []);

  const refreshLibrary = useCallback(async (query?: GameLibraryQuery) => {
    const active = platformRef.current;
    setLibraryLoading(true);
    const library = await active.getGameLibrary(query);
    if (platformRef.current !== active) return library;
    setGames(library.games);
    setGameSources(library.sources);
    setLibraryError(library.error);
    setLibraryLoading(false);
    return library;
  }, []);

  const rescanLibrary = useCallback(async () => {
    const active = platformRef.current as typeof platformRef.current & {
      rescanLibrary?: () => Promise<{ ok: boolean; error: string | null }>;
    };
    setLibraryLoading(true);
    if (typeof active.rescanLibrary === 'function') {
      const scanRes = await active.rescanLibrary();
      if (!scanRes.ok) {
        setLibraryError(scanRes.error);
        setLibraryLoading(false);
        return scanRes;
      }
    }
    await refreshDetails();
    return { ok: true, error: null };
  }, [refreshDetails]);

  // Reset local snapshots whenever mode or endpoint changes; never pretend Linux is connected.
  useEffect(() => {
    setConnection(platform.getConnectionState());
    setGames([]);
    setGameSources([]);
    setLibraryError(null);
    if (platform.mode === 'windows') {
      void platform.connect().then(async (nextConnection) => {
        if (platformRef.current !== platform) return;
        setConnection(nextConnection);
        await refreshDetails();
      });
    } else {
      void refreshDetails();
    }
  }, [platform, refreshDetails]);

  const connect = useCallback(async () => {
    const active = platformRef.current;
    if (active.mode !== 'demo') {
      setConnection({
        ...active.getConnectionState(),
        status: 'CONNECTING',
        errorMessage: null,
      });
    }
    const nextConn = await active.connect();
    if (platformRef.current !== active) return nextConn;
    setConnection(nextConn);
    await refreshDetails();
    return nextConn;
  }, [refreshDetails]);

  const disconnect = useCallback(() => {
    const active = platformRef.current;
    active.disconnect();
    setConnection(active.getConnectionState());
    void refreshDetails();
  }, [refreshDetails]);

  const refreshHardware = useCallback(async () => {
    const active = platformRef.current;
    const hw = await active.detectHardware();
    if (platformRef.current !== active) return hw;
    setHardware(hw);
    return hw;
  }, []);

  const checkGameAvailability = useCallback(
    async (gameId: string): Promise<GameAvailabilityResult> => {
      return platformRef.current.checkGameAvailability(gameId);
    },
    []
  );

  const launchGame = useCallback(async (request: GameLaunchRequest): Promise<GameLaunchResult> => {
    return platformRef.current.launchGame(request);
  }, []);

  const applyPerformanceProfile = useCallback(
    async (next: PerformanceProfileState): Promise<PerformanceProfileResult> => {
      return platformRef.current.setPerformanceProfile(next);
    },
    []
  );

  return {
    platform,
    mode,
    connection,
    capabilities,
    hardware,
    emulatorStatuses,
    games,
    gameSources,
    libraryError,
    libraryLoading,
    connect,
    disconnect,
    refreshDetails,
    refreshLibrary,
    rescanLibrary,
    refreshHardware,
    checkGameAvailability,
    launchGame,
    applyPerformanceProfile,
  };
}
