import assert from 'node:assert/strict';
import {
  DemoPlatformAdapter,
  LinuxPlatformAdapter,
  createEvoPlatform,
} from '../src/services/platforms/index.ts';
import {
  DEFAULT_LINUX_SERVICE_URL,
  LINUX_DAEMON_ROUTES,
  normalizeLinuxServiceUrl,
  parseDaemonGameItem,
  parseDaemonSourceDescriptor,
} from '../src/services/linuxBridge.ts';
import {
  SYSTEM_DATA_STORAGE_KEY,
  USER_PREFS_STORAGE_KEY,
  clearSystemData,
  loadPersistedState,
  loadSystemData,
  loadUserPreferences,
  savePersistedState,
  type StorageLike,
} from '../src/services/storage.ts';
import type { GameItem } from '../src/types/evo.ts';
import type { GameSourceProvider } from '../src/types/platform.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const SAMPLE_LINUX_ROM_GAME = {
  id: 'linux-ps2-sample',
  title: 'PS2 Host Disc',
  platformId: 'ps2',
  recordType: 'REAL',
  verificationStatus: 'REAL',
  installState: 'installed',
  availabilityState: 'available',
  sourceId: 'roms-emulator',
  emulatorId: 'pcsx2',
  executablePath: '/var/home/evo/Games/roms/ps2/HostDisc.chd',
  genre: 'Action',
  year: 2005,
};

const SAMPLE_STEAM_GAME = {
  id: 'steam-12345',
  title: 'Steam Native Sample',
  platformId: 'pc',
  recordType: 'REAL',
  verificationStatus: 'REAL',
  installState: 'installed',
  availabilityState: 'available',
  sourceId: 'steam',
  externalId: '12345',
  genre: 'RPG',
  year: 2024,
  plannedCommand: 'steam steam://rungameid/12345',
};

const SAMPLE_HEROIC_GAME = {
  id: 'heroic-gog-9',
  title: 'Heroic GOG Sample',
  platformId: 'pc',
  recordType: 'REAL',
  verificationStatus: 'REAL',
  installState: 'not_installed',
  availabilityState: 'missing_files',
  sourceId: 'heroic',
  genre: 'Strategy',
  year: 2022,
};

const SAMPLE_LUTRIS_GAME = {
  id: 'lutris-classic-1',
  title: 'Lutris Runner Sample',
  platformId: 'pc',
  recordType: 'REAL',
  verificationStatus: 'REAL',
  installState: 'installed',
  availabilityState: 'available',
  sourceId: 'lutris',
  genre: 'Adventure',
  year: 2001,
};

const SAMPLE_NATIVE_GAME = {
  id: 'native-appimage-1',
  title: 'Linux Native Binary',
  platformId: 'pc',
  recordType: 'REAL',
  verificationStatus: 'REAL',
  installState: 'installed',
  availabilityState: 'available',
  sourceId: 'linux-native',
  executablePath: '/var/home/evo/Games/native/Game.AppImage',
  genre: 'Indie',
  year: 2025,
};

const SAMPLE_DEMO_LEAK = {
  id: 'daemon-demo-entry',
  title: 'Daemon Marked Demo',
  platformId: 'ps2',
  recordType: 'DEMO',
  verificationStatus: 'DEMO',
  installState: 'demo_only',
  availabilityState: 'demo_virtual',
  sourceId: 'roms-emulator',
};

const TOTAL_TESTS = 15;

async function runTests() {
  let passed = 0;

  // 1. URL validation
  {
    const good = normalizeLinuxServiceUrl('http://127.0.0.1:47610/');
    assert.equal(good.ok, true);
    if (good.ok) assert.equal(good.url, 'http://127.0.0.1:47610');

    const badProto = normalizeLinuxServiceUrl('ftp://127.0.0.1:47610');
    assert.equal(badProto.ok, false);

    const badCreds = normalizeLinuxServiceUrl('http://user:pass@127.0.0.1:47610');
    assert.equal(badCreds.ok, false);

    const badEmpty = normalizeLinuxServiceUrl('   ');
    assert.equal(badEmpty.ok, false);
    passed += 1;
    console.log(`PASS [1/${TOTAL_TESTS}] URL normalization & safety validation`);
  }

  // 2. DemoPlatformAdapter honest capabilities, DEMO/REAL separation, dynamic library & sources
  {
    const mem = createMemoryStorage();
    const demo = createEvoPlatform('demo', { storage: mem });
    assert.ok(demo instanceof DemoPlatformAdapter);
    assert.equal(demo.getConnectionState().status, 'DISCONNECTED');

    const caps = await demo.getCapabilities();
    assert.equal(caps.dynamicLibrary, true);
    assert.equal(caps.sourceDiscovery, true);
    assert.equal(caps.nativeGameLaunch, false);
    assert.equal(caps.hardwareSensors, false);
    assert.equal(caps.emulatorDetection, false);

    const lib = await demo.getGameLibrary();
    assert.equal(lib.origin, 'demo-catalog');
    assert.equal(lib.games.length, 12);
    assert.ok(lib.games.every((g) => g.recordType === 'DEMO'));
    assert.ok(lib.games.every((g) => g.installState === 'demo_only'));
    assert.ok(lib.games.every((g) => g.availabilityState === 'demo_virtual'));
    assert.ok(lib.games.every((g) => g.sourceId === 'demo-catalog'));

    const realOnly = await demo.getGameLibrary({ recordType: 'REAL' });
    assert.equal(realOnly.games.length, 0);

    const sources = await demo.getGameSources();
    const sourceIds = sources.map((s) => s.id);
    assert.ok(sourceIds.includes('demo-catalog'));
    assert.ok(sourceIds.includes('steam'));
    assert.ok(sourceIds.includes('heroic'));
    assert.ok(sourceIds.includes('lutris'));
    assert.ok(sourceIds.includes('linux-native'));
    assert.ok(sourceIds.includes('roms-emulator'));
    assert.equal(sources.find((s) => s.id === 'steam')?.status, 'not_detected');

    const avail = await demo.checkGameAvailability('apex-protocol');
    assert.equal(avail.available, false);
    assert.equal(avail.recordType, 'DEMO');
    assert.equal(avail.installState, 'demo_only');
    assert.equal(avail.availabilityState, 'demo_virtual');

    const hw = await demo.detectHardware();
    assert.equal(hw.source, 'browser-only');
    assert.equal(hw.sensorsAvailable, false);
    assert.equal(hw.sensors.cpuTempC, null);

    const emus = await demo.getInstalledEmulators();
    assert.ok(emus.length > 0);
    assert.ok(emus.every((e) => e.installed === false));
    passed += 1;
    console.log(`PASS [2/${TOTAL_TESTS}] DEMO adapter enforces DEMO/demo_only/demo_virtual separation & honest capabilities`);
  }

  // 3. DemoPlatformAdapter launch validation never simulates success
  {
    const mem = createMemoryStorage();
    const demo = new DemoPlatformAdapter(mem);

    const missingGame = await demo.launchGame({ gameId: 'does-not-exist' });
    assert.equal(missingGame.ok, false);
    assert.equal(missingGame.launched, false);
    if (!missingGame.ok) assert.equal(missingGame.errorCode, 'GAME_NOT_FOUND');

    const demoBlocked = await demo.launchGame({ gameId: 'apex-protocol' });
    assert.equal(demoBlocked.ok, false);
    assert.equal(demoBlocked.launched, false);
    if (!demoBlocked.ok) {
      assert.equal(demoBlocked.errorCode, 'LINUX_MODE_REQUIRED');
      assert.ok(demoBlocked.missingRequirements.length >= 3);
    }

    const perfRes = await demo.setPerformanceProfile({
      activeProfile: 'performance',
      customTdpWatts: 40,
      customFpsCap: 60,
      customGovernor: 'performance',
      customFanCurve: 'aggressive',
    });
    assert.equal(perfRes.applied, false);
    assert.equal(perfRes.persistedLocally, true);
    passed += 1;
    console.log(`PASS [3/${TOTAL_TESTS}] DEMO adapter blocks launch cleanly and saves profile locally only`);
  }

  // 4. LinuxPlatformAdapter unreachable daemon transitions to ERROR honestly with zero DEMO leakage
  {
    const mem = createMemoryStorage();
    const failingFetch: typeof fetch = async () => {
      throw new TypeError('connect ECONNREFUSED');
    };
    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: failingFetch,
      storage: mem,
    });

    assert.equal(linux.getConnectionState().status, 'DISCONNECTED');

    const offlineLib = await linux.getGameLibrary();
    assert.equal(offlineLib.origin, 'linux-daemon');
    assert.equal(offlineLib.games.length, 0);
    assert.ok(offlineLib.error);
    assert.ok(offlineLib.sources.every((s) => s.status === 'unavailable' && s.gameCount === 0));

    const offlineAvail = await linux.checkGameAvailability('apex-protocol');
    assert.equal(offlineAvail.available, false);
    assert.equal(offlineAvail.availabilityState, 'unavailable_offline');

    const offlineLaunch = await linux.launchGame({ gameId: 'linux-ps2-sample' });
    assert.equal(offlineLaunch.ok, false);
    if (!offlineLaunch.ok) assert.equal(offlineLaunch.errorCode, 'DAEMON_DISCONNECTED');

    const conn = await linux.connect();
    assert.equal(conn.status, 'ERROR');
    assert.ok(conn.errorMessage && conn.errorMessage.includes('no disponible'));
    passed += 1;
    console.log(`PASS [4/${TOTAL_TESTS}] LINUX adapter returns empty library & unavailable sources when disconnected`);
  }

  // 5. LinuxPlatformAdapter rejects ROM launch when emulator not installed
  {
    const mem = createMemoryStorage();
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith(LINUX_DAEMON_ROUTES.status)) {
        return jsonResponse({ daemonVersion: '0.1.0', osBase: 'Bazzite 41' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.games)) {
        return jsonResponse([SAMPLE_LINUX_ROM_GAME]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.gameSources)) {
        return jsonResponse([
          {
            id: 'roms-emulator',
            status: 'available',
            gameCount: 1,
            installedCount: 1,
            supportsInstallCheck: true,
            supportsLaunch: true,
          },
        ]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.emulators)) {
        return jsonResponse([
          { emulatorId: 'pcsx2', installed: false, source: 'none', reason: 'Flatpak missing' },
        ]);
      }
      return jsonResponse({}, 404);
    };
    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: mockFetch,
      storage: mem,
    });
    const conn = await linux.connect();
    assert.equal(conn.status, 'CONNECTED');

    const res = await linux.launchGame({ gameId: SAMPLE_LINUX_ROM_GAME.id });
    assert.equal(res.ok, false);
    assert.equal(res.launched, false);
    if (!res.ok) assert.equal(res.errorCode, 'EMULATOR_NOT_INSTALLED');
    passed += 1;
    console.log(`PASS [5/${TOTAL_TESTS}] LINUX adapter blocks ROM launch with EMULATOR_NOT_INSTALLED`);
  }

  // 6. LinuxPlatformAdapter rejects launch when game file unavailable
  {
    const mem = createMemoryStorage();
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith(LINUX_DAEMON_ROUTES.status)) {
        return jsonResponse({ daemonVersion: '0.1.0', osBase: 'Fedora Atomic' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.games)) {
        return jsonResponse([SAMPLE_LINUX_ROM_GAME]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.gameSources)) {
        return jsonResponse([
          {
            id: 'roms-emulator',
            status: 'available',
            gameCount: 1,
            installedCount: 1,
            supportsInstallCheck: true,
            supportsLaunch: true,
          },
        ]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.emulators)) {
        return jsonResponse([
          { emulatorId: 'pcsx2', installed: true, source: 'flatpak', detectedVersion: '2.0.2' },
        ]);
      }
      if (url.includes('/availability')) {
        return jsonResponse({ available: false, reason: 'ROM not found on disk' });
      }
      return jsonResponse({}, 404);
    };
    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: mockFetch,
      storage: mem,
    });
    await linux.connect();
    const res = await linux.launchGame({ gameId: SAMPLE_LINUX_ROM_GAME.id });
    assert.equal(res.ok, false);
    assert.equal(res.launched, false);
    if (!res.ok) assert.equal(res.errorCode, 'GAME_UNAVAILABLE');
    passed += 1;
    console.log(`PASS [6/${TOTAL_TESTS}] LINUX adapter blocks launch with GAME_UNAVAILABLE`);
  }

  // 7. LinuxPlatformAdapter succeeds ONLY when all validations pass and clears cache on disconnect
  {
    const mem = createMemoryStorage();
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith(LINUX_DAEMON_ROUTES.status)) {
        return jsonResponse({ daemonVersion: '0.1.0', osBase: 'Bazzite 41' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.capabilities)) {
        return jsonResponse({
          hardwareSensors: true,
          powerProfiles: true,
          emulatorDetection: true,
          dynamicLibrary: true,
          sourceDiscovery: true,
          gameAvailabilityCheck: true,
          nativeGameLaunch: true,
          saveManagement: false,
          atomicUpdates: false,
        });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.games)) {
        return jsonResponse([SAMPLE_LINUX_ROM_GAME]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.gameSources)) {
        return jsonResponse([
          {
            id: 'roms-emulator',
            status: 'available',
            gameCount: 1,
            installedCount: 1,
            supportsInstallCheck: true,
            supportsLaunch: true,
          },
        ]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.emulators)) {
        return jsonResponse([
          { emulatorId: 'pcsx2', installed: true, source: 'flatpak', detectedVersion: '2.0.2' },
        ]);
      }
      if (url.includes('/availability')) {
        return jsonResponse({ available: true, resolvedPath: SAMPLE_LINUX_ROM_GAME.executablePath });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.launchGame)) {
        return jsonResponse({
          launched: true,
          emulatorId: 'pcsx2',
          command: 'flatpak run net.pcsx2.PCSX2 -fullscreen "/var/home/evo/Games/roms/ps2/HostDisc.chd"',
          pid: 4242,
          startedAtIso: '2026-12-18T23:00:00Z',
        });
      }
      return jsonResponse({}, 404);
    };
    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: mockFetch,
      storage: mem,
    });
    await linux.connect();
    const caps = await linux.getCapabilities();
    assert.equal(caps.dynamicLibrary, true);
    assert.equal(caps.nativeGameLaunch, true);
    assert.equal(caps.atomicUpdates, false);

    const launched = await linux.launchGame({ gameId: SAMPLE_LINUX_ROM_GAME.id });
    assert.equal(launched.ok, true);
    if (launched.ok) {
      assert.equal(launched.launched, false);
      assert.equal(launched.launchMethod, 'emulator');
      assert.equal(launched.launchState, 'emulator_started');
      assert.equal(launched.sourceId, 'roms-emulator');
      assert.equal(launched.emulatorId, 'pcsx2');
      assert.equal(launched.pid, 4242);
    }

    linux.disconnect();
    assert.equal(linux.getConnectionState().status, 'DISCONNECTED');
    assert.equal(await linux.getGameById(SAMPLE_LINUX_ROM_GAME.id), null);
    passed += 1;
    console.log(`PASS [7/${TOTAL_TESTS}] LINUX adapter completes validated ROM launch & clears cache on disconnect`);
  }

  // 8. Storage separation & v1 -> v2 migration
  {
    const mem = createMemoryStorage();
    mem.setItem(
      'evo_console_os_v010_state',
      JSON.stringify({
        favoriteIds: ['chrono-drift'],
        recentGameIds: ['shadow-circuit'],
        playTimes: { 'chrono-drift': 999 },
        lastPlayedMap: { 'chrono-drift': '2026-12-10T10:00:00Z' },
        settings: { language: 'en' },
        performance: { activeProfile: 'silent' },
      })
    );

    const loaded = loadPersistedState(mem);
    assert.deepEqual(loaded.favoriteIds, ['chrono-drift']);
    assert.deepEqual(loaded.recentGameIds, ['shadow-circuit']);
    assert.equal(loaded.playTimes['chrono-drift'], 999);
    assert.equal(loaded.settings.language, 'en');
    assert.equal(loaded.settings.platformMode, 'demo');
    assert.equal(loaded.performance.activeProfile, 'silent');
    assert.ok(mem.getItem(USER_PREFS_STORAGE_KEY));
    assert.ok(mem.getItem(SYSTEM_DATA_STORAGE_KEY));

    savePersistedState({ ...loaded, favoriteIds: ['chrono-drift', 'apex-protocol'] }, mem);
    clearSystemData(mem);
    const prefsAfter = loadUserPreferences(mem);
    const sysAfter = loadSystemData(mem);
    assert.deepEqual(prefsAfter.favoriteIds, ['chrono-drift', 'apex-protocol']);
    assert.notDeepEqual(sysAfter.recentGameIds, ['shadow-circuit']);
    passed += 1;
    console.log(`PASS [8/${TOTAL_TESTS}] Storage separates user preferences from system data & migrates v1 cleanly`);
  }

  // 9. Multi-source dynamic Linux library (Steam, Heroic, Lutris, Native, ROMs) with zero DEMO_GAMES leakage
  {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith(LINUX_DAEMON_ROUTES.status)) {
        return jsonResponse({ daemonVersion: '0.1.0', osBase: 'Bazzite 41' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.games)) {
        return jsonResponse([
          SAMPLE_STEAM_GAME,
          SAMPLE_HEROIC_GAME,
          SAMPLE_LUTRIS_GAME,
          SAMPLE_NATIVE_GAME,
          SAMPLE_LINUX_ROM_GAME,
          { bad: 'invalid-entry' },
        ]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.gameSources)) {
        return jsonResponse([
          { id: 'steam', status: 'available', gameCount: 1, installedCount: 1, supportsInstallCheck: true, supportsLaunch: true },
          { id: 'heroic', status: 'available', gameCount: 1, installedCount: 0, supportsInstallCheck: true, supportsLaunch: true },
          { id: 'lutris', status: 'available', gameCount: 1, installedCount: 1, supportsInstallCheck: true, supportsLaunch: true },
          { id: 'linux-native', status: 'available', gameCount: 1, installedCount: 1, supportsInstallCheck: true, supportsLaunch: true },
          { id: 'roms-emulator', status: 'available', gameCount: 1, installedCount: 1, supportsInstallCheck: true, supportsLaunch: true },
        ]);
      }
      return jsonResponse({}, 404);
    };

    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: mockFetch,
    });
    await linux.connect();
    const lib = await linux.getGameLibrary();
    assert.equal(lib.games.length, 5);
    assert.ok(lib.games.every((g) => g.recordType === 'REAL'));
    assert.equal(lib.games.find((g) => g.id === 'apex-protocol'), undefined);

    const installed = await linux.getGameLibrary({ installedOnly: true });
    assert.equal(installed.games.length, 4);

    const steamOnly = await linux.getGameLibrary({ sourceId: 'steam' });
    assert.equal(steamOnly.games.length, 1);
    assert.equal(steamOnly.games[0].sourceId, 'steam');
    assert.equal(parseDaemonGameItem({ title: 'Missing ID' }), null);
    passed += 1;
    console.log(`PASS [9/${TOTAL_TESTS}] LINUX adapter loads Steam, Heroic, Lutris, Native & ROMs without DEMO leakage`);
  }

  // 10. Non-emulator PC launch (Steam / Linux Native) succeeds without requiring an emulator
  {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith(LINUX_DAEMON_ROUTES.status)) {
        return jsonResponse({ daemonVersion: '0.1.0', osBase: 'Bazzite 41' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.games)) {
        return jsonResponse([SAMPLE_STEAM_GAME]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.gameSources)) {
        return jsonResponse([
          { id: 'steam', status: 'available', gameCount: 1, installedCount: 1, supportsInstallCheck: true, supportsLaunch: true },
        ]);
      }
      if (url.includes('/availability')) {
        return jsonResponse({ available: true, resolvedPath: 'steam://rungameid/12345' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.launchGame)) {
        return jsonResponse({
          launched: true,
          sourceId: 'steam',
          command: 'steam steam://rungameid/12345',
          pid: 9911,
        });
      }
      return jsonResponse({}, 404);
    };

    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: mockFetch,
    });
    await linux.connect();
    const res = await linux.launchGame({ gameId: SAMPLE_STEAM_GAME.id });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.sourceId, 'steam');
      assert.equal(res.emulatorId, null);
      assert.equal(res.pid, 9911);
    }
    passed += 1;
    console.log(`PASS [10/${TOTAL_TESTS}] LINUX adapter launches Steam game cleanly without emulator`);
  }

  // 11. Blocks DEMO record launches on Linux & reports HTTP/invalid bridge errors honestly
  {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith(LINUX_DAEMON_ROUTES.status)) {
        return jsonResponse({ daemonVersion: '0.1.0', osBase: 'Bazzite 41' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.games)) {
        return jsonResponse([SAMPLE_DEMO_LEAK]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.gameSources)) {
        return jsonResponse({ invalid: true });
      }
      return jsonResponse({ error: 'boom' }, 500);
    };

    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: mockFetch,
    });
    await linux.connect();
    const launchDemo = await linux.launchGame({ gameId: SAMPLE_DEMO_LEAK.id });
    assert.equal(launchDemo.ok, false);
    if (!launchDemo.ok) assert.equal(launchDemo.errorCode, 'DEMO_RECORD_NOT_LAUNCHABLE');

    const badSources = await linux.getGameSources();
    assert.ok(badSources.every((s) => s.status === 'error'));
    passed += 1;
    console.log(`PASS [11/${TOTAL_TESTS}] LINUX adapter rejects DEMO records and reports invalid bridge responses`);
  }

  // 12. Extensible GameSourceProvider plugs cleanly into both adapters
  {
    const customProvider: GameSourceProvider = {
      id: 'lutris',
      getDescriptor: async () => ({
        id: 'lutris',
        label: 'Lutris Custom',
        kind: 'pc_launcher',
        status: 'available',
        gameCount: 1,
        installedCount: 1,
        supportsInstallCheck: true,
        supportsLaunch: true,
        reason: 'Proveedor personalizado de prueba',
      }),
      listGames: async () => [
        {
          id: 'custom-lutris-1',
          title: 'Custom Lutris Entry',
          platformId: 'pc',
          recordType: 'REAL',
          installState: 'installed',
          availabilityState: 'available',
          sourceId: 'lutris',
          year: 2023,
          genre: 'Action',
          developer: 'Custom',
          summaryEs: '',
          summaryEn: '',
          coverVariant: 'monolith',
          coverAccent: '#F5E100',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: 1,
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: '',
          region: 'GLOBAL',
          ratingLabel: 'REAL',
        },
      ],
    };

    const demo = new DemoPlatformAdapter(createMemoryStorage());
    demo.registerGameSourceProvider(customProvider);
    const demoLib = await demo.getGameLibrary({ sourceId: 'lutris' });
    assert.equal(demoLib.games.length, 1);
    assert.equal(demoLib.games[0].recordType, 'REAL');

    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: async () => jsonResponse({}, 503),
    });
    linux.registerGameSourceProvider(customProvider);
    const linuxLib = await linux.getGameLibrary({ sourceId: 'lutris' });
    assert.equal(linuxLib.games.length, 1);
    assert.equal(linuxLib.sources.find((s) => s.id === 'lutris')?.label, 'Lutris Custom');
    passed += 1;
    console.log(`PASS [12/${TOTAL_TESTS}] Custom GameSourceProvider plugs into both DEMO and LINUX adapters`);
  }

  // 13. Regression: Malformed HTTP 200 JSON, appliedToHardware=false, errorCode & missing_emulator preservation, rescan ok check
  {
    let launchErrorCode = 'OPENER_NOT_FOUND';
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith(LINUX_DAEMON_ROUTES.status)) {
        return jsonResponse({ daemonVersion: '0.1.0', osBase: 'Bazzite 41' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.games)) {
        return jsonResponse([SAMPLE_STEAM_GAME, SAMPLE_LINUX_ROM_GAME]);
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.gameSources)) {
        return new Response('<html>not json</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.performanceProfile)) {
        return jsonResponse({ ok: true, appliedToHardware: false, persisted: true, note: 'Solo persistido.' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.rescanGames)) {
        return jsonResponse({ ok: false });
      }
      if (url.includes('/availability')) {
        if (url.includes(SAMPLE_LINUX_ROM_GAME.id)) {
          return jsonResponse({
            available: false,
            installState: 'installed',
            availabilityState: 'available',
            launchState: 'missing_emulator',
            reason: 'Falta pcsx2',
          });
        }
        return jsonResponse({ available: true, resolvedPath: 'steam://rungameid/12345' });
      }
      if (url.endsWith(LINUX_DAEMON_ROUTES.launchGame)) {
        return jsonResponse(
          { ok: false, launched: false, errorCode: launchErrorCode, message: 'Error real del daemon' },
          500
        );
      }
      return jsonResponse({}, 404);
    };

    const linux = new LinuxPlatformAdapter({
      endpointUrl: DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: mockFetch,
      storage: createMemoryStorage(),
    });
    await linux.connect();

    // Malformed HTTP 200 JSON must not throw or pretend network failed
    const badSources = await linux.getGameSources();
    assert.ok(badSources.every((s) => s.status === 'error' && s.reason.includes('JSON malformada')));

    // appliedToHardware: false must NOT report applied: true
    const perf = await linux.setPerformanceProfile({
      activeProfile: 'performance',
      customTdpWatts: 30,
      customFpsCap: 60,
      customGovernor: 'performance',
      customFanCurve: 'aggressive',
    });
    assert.equal(perf.applied, false);
    assert.equal(perf.persistedLocally, true);
    assert.equal(perf.message, 'Solo persistido.');

    // rescanLibrary verifies ok === true
    const rescan = await linux.rescanLibrary();
    assert.equal(rescan.ok, false);

    // missing_emulator keeps ROM availabilityState as 'available' while available === false
    const romAvail = await linux.checkGameAvailability(SAMPLE_LINUX_ROM_GAME.id);
    assert.equal(romAvail.available, false);
    assert.equal(romAvail.installState, 'installed');
    assert.equal(romAvail.availabilityState, 'available');

    // Daemon error codes preserved accurately
    for (const code of ['OPENER_NOT_FOUND', 'ALREADY_RUNNING', 'INVALID_PATH'] as const) {
      launchErrorCode = code;
      const launchRes = await linux.launchGame({ gameId: SAMPLE_STEAM_GAME.id });
      assert.equal(launchRes.ok, false);
      if (!launchRes.ok) assert.equal(launchRes.errorCode, code);
    }

    passed += 1;
    console.log(`PASS [13/${TOTAL_TESTS}] LINUX adapter handles malformed JSON, appliedToHardware=false, missing_emulator, rescan ok & daemon errorCodes`);
  }

  // 14. Strict parser hardening: parseDaemonGameItem & parseDaemonSourceDescriptor
  {
    const validRealBase = {
      id: 'steam-9001',
      title: 'Verified Real Game',
      platformId: 'pc',
      recordType: 'REAL',
      verificationStatus: 'REAL',
      installState: 'installed',
      availabilityState: 'available',
      sourceId: 'steam',
    };

    // Valid REAL record
    const okReal = parseDaemonGameItem(validRealBase);
    assert.ok(okReal);
    assert.equal(okReal.recordType, 'REAL');
    assert.equal(okReal.verificationStatus, 'REAL');
    assert.equal(okReal.sourceId, 'steam');
    assert.equal(okReal.installState, 'installed');
    assert.equal(okReal.availabilityState, 'available');

    // Valid REAL with UNVERIFIED status preserved honestly
    const okUnverified = parseDaemonGameItem({ ...validRealBase, verificationStatus: 'UNVERIFIED' });
    assert.ok(okUnverified);
    assert.equal(okUnverified.recordType, 'REAL');
    assert.equal(okUnverified.verificationStatus, 'UNVERIFIED');
    assert.equal(okUnverified.ratingLabel, 'UNVERIFIED');

    // Valid DEMO record
    const okDemo = parseDaemonGameItem({
      id: 'demo-sample',
      title: 'Demo Sample',
      platformId: 'ps2',
      recordType: 'DEMO',
      verificationStatus: 'DEMO',
      installState: 'demo_only',
      availabilityState: 'demo_virtual',
      sourceId: 'demo-catalog',
    });
    assert.ok(okDemo);
    assert.equal(okDemo.recordType, 'DEMO');
    assert.equal(okDemo.verificationStatus, 'DEMO');
    assert.equal(okDemo.isDemoData, true);

    // Missing or invalid recordType must be rejected (never defaulted to REAL)
    assert.equal(parseDaemonGameItem({ ...validRealBase, recordType: undefined }), null);
    assert.equal(parseDaemonGameItem({ ...validRealBase, recordType: 'FICTIONAL' }), null);

    // Missing or unknown sourceId must be rejected (never defaulted to linux-native)
    assert.equal(parseDaemonGameItem({ ...validRealBase, sourceId: undefined }), null);
    assert.equal(parseDaemonGameItem({ ...validRealBase, sourceId: 'unknown-store' }), null);

    // REAL record claiming demo-catalog source must be rejected
    assert.equal(parseDaemonGameItem({ ...validRealBase, sourceId: 'demo-catalog' }), null);

    // Missing, invalid, or inconsistent verificationStatus must be rejected
    assert.equal(parseDaemonGameItem({ ...validRealBase, verificationStatus: undefined }), null);
    assert.equal(parseDaemonGameItem({ ...validRealBase, verificationStatus: 'MAYBE' }), null);
    assert.equal(parseDaemonGameItem({ ...validRealBase, recordType: 'DEMO', verificationStatus: 'REAL' }), null);
    assert.equal(parseDaemonGameItem({ ...validRealBase, recordType: 'REAL', verificationStatus: 'DEMO' }), null);

    // Missing availabilityState/installState becomes 'unknown' (never fabricated 'available')
    const missingStates = parseDaemonGameItem({
      id: 'native-no-states',
      title: 'States Omitted',
      platformId: 'pc',
      recordType: 'REAL',
      verificationStatus: 'UNVERIFIED',
      sourceId: 'linux-native',
    });
    assert.ok(missingStates);
    assert.equal(missingStates.installState, 'unknown');
    assert.equal(missingStates.availabilityState, 'unknown');

    // Invalid availabilityState / installState must be rejected
    assert.equal(parseDaemonGameItem({ ...validRealBase, availabilityState: 'invented_state' }), null);
    assert.equal(parseDaemonGameItem({ ...validRealBase, installState: 'maybe_installed' }), null);

    // parseDaemonSourceDescriptor preserves explicit false booleans and rejects incomplete/invalid entries
    const okSourceFalse = parseDaemonSourceDescriptor({
      id: 'lutris',
      status: 'available',
      gameCount: 2,
      installedCount: 1,
      supportsInstallCheck: false,
      supportsLaunch: false,
      reason: 'Solo lectura',
    });
    assert.ok(okSourceFalse);
    assert.equal(okSourceFalse.supportsInstallCheck, false);
    assert.equal(okSourceFalse.supportsLaunch, false);
    assert.equal(okSourceFalse.gameCount, 2);
    assert.equal(okSourceFalse.installedCount, 1);

    // Missing capability booleans must be rejected
    assert.equal(
      parseDaemonSourceDescriptor({ id: 'steam', status: 'available', gameCount: 1, installedCount: 1 }),
      null
    );
    assert.equal(
      parseDaemonSourceDescriptor({
        id: 'steam',
        status: 'available',
        gameCount: 1,
        installedCount: 1,
        supportsInstallCheck: true,
      }),
      null
    );
    // Invalid status or negative/non-integer counts must be rejected
    assert.equal(
      parseDaemonSourceDescriptor({
        id: 'steam',
        status: 'bogus_status',
        gameCount: 1,
        installedCount: 1,
        supportsInstallCheck: true,
        supportsLaunch: true,
      }),
      null
    );
    assert.equal(
      parseDaemonSourceDescriptor({
        id: 'steam',
        status: 'available',
        gameCount: -1,
        installedCount: 0,
        supportsInstallCheck: true,
        supportsLaunch: true,
      }),
      null
    );
    assert.equal(
      parseDaemonSourceDescriptor({
        id: 'steam',
        status: 'available',
        gameCount: 1.5,
        installedCount: 0,
        supportsInstallCheck: true,
        supportsLaunch: true,
      }),
      null
    );

    passed += 1;
    console.log(`PASS [14/${TOTAL_TESTS}] Strict parsers reject invalid/inconsistent games & sources and preserve unknown/false flags`);
  }

  // 15. Windows adapter consumes the native game engine without fabricating installations
  {
    const mem = createMemoryStorage();
    assert.equal(loadPersistedState(mem, 'windows').settings.platformMode, 'windows');
    const nativeInfo = {
      osName: 'Microsoft Windows 11 Pro',
      osVersion: '10.0.26100',
      osBuild: '26100',
      architecture: 'AMD64',
      cpuName: 'Example CPU',
      logicalProcessorCount: 16,
      totalMemoryBytes: 32 * 1024 ** 3,
      gpuNames: ['Example Display Adapter'],
    };
    const steamGame: GameItem = {
      id: 'steam-123',
      title: 'Installed Example',
      platformId: 'pc',
      recordType: 'REAL',
      installState: 'installed',
      availabilityState: 'available',
      sourceId: 'steam',
      year: 0,
      genre: 'PC',
      developer: 'Steam',
      summaryEs: 'Detectado en el manifiesto local de Steam (AppID 123).',
      summaryEn: 'Detected in the local Steam manifest (AppID 123).',
      coverVariant: 'monolith',
      coverAccent: '#087EFF',
      verificationStatus: 'REAL',
      isDemoData: false,
      installedDemo: false,
      estimatedSizeGb: 1,
      playTimeMinutes: 0,
      lastPlayedIso: null,
      plannedCommand: 'steam://rungameid/123',
      region: 'GLOBAL',
      ratingLabel: 'STEAM',
      externalId: '123',
      executablePath: 'C:\\Steam\\steamapps\\common\\Installed Example',
      emulatorId: null,
      originLabel: 'Steam',
      romPaths: [],
      canLaunch: true,
      playabilityState: 'available',
    };
    const nativeCatalog = {
      games: [steamGame],
      sources: [{
        id: 'steam',
        label: 'Steam',
        kind: 'pc_launcher',
        status: 'available',
        gameCount: 1,
        installedCount: 1,
        supportsInstallCheck: true,
        supportsLaunch: true,
        reason: '1 biblioteca(s), 1 juego(s) instalados.',
      }],
      emulators: [{
        emulatorId: 'dolphin',
        installed: true,
        detectedVersion: null,
        executablePath: 'C:\\Program Files\\Dolphin\\Dolphin.exe',
        source: 'system',
        reason: 'Ejecutable detectado en el sistema.',
      }],
      favoriteIds: [],
      collections: {},
      sessions: [],
      romDirs: [],
      emulatorPaths: {},
      emulatorConfigPaths: {},
      scanErrors: [],
      scannedAtIso: new Date().toISOString(),
      scanning: false,
      metadataCacheCount: 0,
    };
    const launchedSession = {
      id: 'steam-123-session',
      gameId: 'steam-123',
      title: 'Installed Example',
      sourceId: 'steam',
      processId: 456,
      startedAtIso: new Date().toISOString(),
      endedAtIso: null,
      durationSeconds: null,
      exitCode: null,
      launchMethod: 'delegated',
      result: 'running',
    };
    let launchArgs: Record<string, unknown> | undefined;
    let configPathArgs: Record<string, unknown> | undefined;
    const windows = createEvoPlatform('windows', {
      storage: mem,
      windowsInvokeImpl: async (command, args) => {
        if (command === 'get_windows_system_info') return nativeInfo;
        if (command === 'engine_rescan' || command === 'engine_get_catalog') return nativeCatalog;
        if (command === 'engine_check_availability') {
          return {
            gameId: 'steam-123',
            existsInCatalog: true,
            recordType: 'REAL',
            sourceId: 'steam',
            installState: 'installed',
            availabilityState: 'available',
            available: true,
            resolvedPath: steamGame.executablePath,
            emulatorId: null,
            playabilityState: 'available',
            reason: 'Juego Steam instalado y listo para iniciar.',
          };
        }
        if (command === 'engine_launch') {
          launchArgs = args;
          return launchedSession;
        }
        if (command === 'engine_set_favorite') return ['steam-123'];
        if (command === 'engine_get_metadata_providers') return [];
        if (command === 'engine_get_metadata_for_game') return [];
        if (command === 'engine_set_rom_dirs' || command === 'engine_set_emulator_path') {
          return nativeCatalog;
        }
        if (command === 'engine_set_emulator_config_path') {
          configPathArgs = args;
          return nativeCatalog;
        }
        if (command === 'engine_cancel_scan') return null;
        throw new Error(`Unexpected native command: ${command}`);
      },
    });

    const connected = await windows.connect();
    assert.equal(connected.status, 'CONNECTED');
    assert.match(connected.osBase ?? '', /Windows 11 Pro/);
    const capabilities = await windows.getCapabilities();
    assert.equal(capabilities.nativeSystemInfo, true);
    assert.equal(capabilities.hardwareSensors, false);
    assert.equal(capabilities.dynamicLibrary, true);
    assert.equal(capabilities.emulatorDetection, true);
    assert.equal(capabilities.nativeGameLaunch, true);

    const hardware = await windows.detectHardware();
    assert.equal(hardware.source, 'windows-native');
    assert.equal(hardware.nativeSystemInfo?.logicalProcessorCount, 16);
    assert.equal(hardware.nativeSystemInfo?.gpuNames[0], 'Example Display Adapter');
    assert.equal(hardware.sensorsAvailable, false);
    assert.equal(hardware.sensors.cpuTempC, null);

    const library = await windows.getGameLibrary();
    assert.equal(library.mode, 'windows');
    assert.equal(library.origin, 'windows-native');
    assert.equal(library.games.length, 1);
    assert.equal(library.games[0].externalId, '123');
    assert.equal((await windows.getInstalledEmulators())[0].installed, true);
    assert.equal((await windows.checkGameAvailability('steam-123')).available, true);
    assert.deepEqual(await windows.setGameFavorite?.('steam-123', true), ['steam-123']);

    const launch = await windows.launchGame({ gameId: 'steam-123', emulatorId: 'xemu' });
    assert.equal(launch.ok, true);
    assert.equal(launchArgs?.emulatorId, 'xemu');
    if (launch.ok) {
      assert.equal(launch.launched, false);
      assert.equal(launch.launchMethod, 'delegated');
      assert.equal(launch.launchState, 'handoff_requested');
      assert.equal(launch.mode, 'windows');
      assert.equal(launch.pid, 456);
    }

    assert.deepEqual(await windows.rescanLibrary?.(), { ok: true, error: null });
    await windows.setEmulatorConfigPath?.('xemu', 'C:\\Users\\test\\xemu.toml');
    assert.equal(configPathArgs?.emulatorId, 'xemu');
    assert.equal(configPathArgs?.configPath, 'C:\\Users\\test\\xemu.toml');
    assert.equal((await windows.getEngineCatalog?.())?.games.length, 1);
    assert.equal((await windows.getMetadataProviders?.())?.length, 0);

    windows.disconnect();
    assert.equal((await windows.getCapabilities()).nativeSystemInfo, false);

    const invalidWindows = createEvoPlatform('windows', {
      windowsInvokeImpl: async () => ({ ...nativeInfo, gpuNames: 'not-an-array' }),
    });
    assert.equal((await invalidWindows.connect()).status, 'ERROR');
    const unavailableHardware = await invalidWindows.detectHardware();
    assert.equal(unavailableHardware.source, 'browser-only');
    assert.equal(unavailableHardware.sensors.cpuTempC, null);
    passed += 1;
    console.log(`PASS [15/${TOTAL_TESTS}] WINDOWS adapter consumes Steam catalog, emulator and launch commands through typed engine bridge`);
  }

  console.log(`\nALL TESTS PASSED (${passed}/${TOTAL_TESTS})`);
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
