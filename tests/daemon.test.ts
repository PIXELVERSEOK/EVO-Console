import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createDefaultConfig, type EvoDaemonConfig } from '../daemon/config.ts';
import { parseDesktopExec } from '../daemon/fsUtils.ts';
import { HardwareTelemetrySampler, probeSystemHardwareWithOptions } from '../daemon/hardware.ts';
import { createNodeProcessLauncher, SafeGameLauncher } from '../daemon/launcher.ts';
import { DaemonLogger } from '../daemon/logger.ts';
import { SystemEmulatorProvider } from '../daemon/providers/emulatorProvider.ts';
import { HeroicProvider } from '../daemon/providers/heroicProvider.ts';
import { LutrisProvider } from '../daemon/providers/lutrisProvider.ts';
import { NativeLinuxProvider } from '../daemon/providers/nativeProvider.ts';
import { RomScannerProvider } from '../daemon/providers/romProvider.ts';
import { SteamProvider } from '../daemon/providers/steamProvider.ts';
import type {
  CommandRunner,
  DaemonScanContext,
  ProcessLauncher,
} from '../daemon/providers/types.ts';
import { EvoDaemonServer } from '../daemon/server.ts';
import { LinuxPlatformAdapter } from '../src/services/platforms/linuxPlatform.ts';

interface TestResult {
  name: string;
  ok: boolean;
  error?: string;
}

const results: TestResult[] = [];

async function runTest(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.stack || err.message : String(err);
    results.push({ name, ok: false, error: message });
    console.error(`FAIL  ${name}\n${message}`);
  }
}

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `evo-daemon-${prefix}-`));
}

function makeExecutable(filePath: string, content = '#!/usr/bin/env bash\nexit 0\n'): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  if (process.platform !== 'win32') {
    fs.chmodSync(filePath, 0o755);
  }
}

function makeSilentLogger(): DaemonLogger {
  return new DaemonLogger({ logFilePath: null, silent: true });
}

function makeBaseConfig(tmpRoot: string): EvoDaemonConfig {
  const cfg = createDefaultConfig();
  cfg.host = '127.0.0.1';
  cfg.port = 0;
  cfg.logFilePath = path.join(tmpRoot, 'daemon.log');
  cfg.steamDirs = [path.join(tmpRoot, 'steam-native'), path.join(tmpRoot, 'steam-flatpak')];
  cfg.heroicDirs = [path.join(tmpRoot, 'heroic-native'), path.join(tmpRoot, 'heroic-flatpak')];
  cfg.lutrisDirs = [path.join(tmpRoot, 'lutris-native')];
  cfg.nativeGameDirs = [path.join(tmpRoot, 'native-games')];
  cfg.romDirs = [{ path: path.join(tmpRoot, 'roms') }];
  return cfg;
}

const stubFlatpakRunner: CommandRunner = {
  async run(command, args) {
    if (command === 'flatpak' && args[0] === 'list') {
      return {
        ok: true,
        stdout: 'net.pcsx2.PCSX2\t2.2.0\norg.DolphinEmu.dolphin-emu\t2409\n',
        stderr: '',
        code: 0,
      };
    }
    return { ok: false, stdout: '', stderr: 'not mocked', code: 1 };
  },
};

const emptyRunner: CommandRunner = {
  async run() {
    return { ok: false, stdout: '', stderr: 'unavailable', code: 127 };
  },
};

async function main(): Promise<void> {
  // 1. Steam provider: native + Flatpak + libraryfolders.vdf + runtimes skip + dedupe
  await runTest('Steam provider parses native/Flatpak, extra libraries, skips runtimes, and deduplicates', async () => {
    const tmp = makeTempDir('steam');
    try {
      const cfg = makeBaseConfig(tmp);
      const nativeSteamApps = path.join(cfg.steamDirs[0], 'steamapps');
      const extraRoot = path.join(tmp, 'steam-extra-ssd');
      const extraSteamApps = path.join(extraRoot, 'steamapps');
      const flatpakSteamApps = path.join(cfg.steamDirs[1], 'steamapps');

      fs.mkdirSync(path.join(nativeSteamApps, 'common', 'Portal'), { recursive: true });
      fs.mkdirSync(path.join(extraSteamApps, 'common', 'Hades'), { recursive: true });
      fs.mkdirSync(path.join(flatpakSteamApps, 'common', 'Portal'), { recursive: true });

      fs.writeFileSync(
        path.join(nativeSteamApps, 'libraryfolders.vdf'),
        `"libraryfolders"\n{\n  "0"\n  {\n    "path" "${cfg.steamDirs[0].replace(/\\/g, '\\\\')}"\n  }\n  "1"\n  {\n    "path" "${extraRoot.replace(/\\/g, '\\\\')}"\n  }\n}\n`,
        'utf8'
      );

      // Installed game
      fs.writeFileSync(
        path.join(nativeSteamApps, 'appmanifest_400.acf'),
        `"AppState"\n{\n  "appid" "400"\n  "name" "Portal"\n  "StateFlags" "4"\n  "installdir" "Portal"\n  "SizeOnDisk" "4294967296"\n}\n`,
        'utf8'
      );
      // Duplicate inside Flatpak root
      fs.writeFileSync(
        path.join(flatpakSteamApps, 'appmanifest_400.acf'),
        `"AppState"\n{\n  "appid" "400"\n  "name" "Portal"\n  "StateFlags" "4"\n  "installdir" "Portal"\n}\n`,
        'utf8'
      );
      // Extra library game
      fs.writeFileSync(
        path.join(extraSteamApps, 'appmanifest_1145360.acf'),
        `"AppState"\n{\n  "appid" "1145360"\n  "name" "Hades"\n  "StateFlags" "4"\n  "installdir" "Hades"\n}\n`,
        'utf8'
      );
      // Manifest without installed files
      fs.writeFileSync(
        path.join(nativeSteamApps, 'appmanifest_999.acf'),
        `"AppState"\n{\n  "appid" "999"\n  "name" "Uninstalled Title"\n  "StateFlags" "2"\n  "installdir" "MissingGame"\n}\n`,
        'utf8'
      );
      // Runtime / redistributable that must be skipped
      fs.writeFileSync(
        path.join(nativeSteamApps, 'appmanifest_228980.acf'),
        `"AppState"\n{\n  "appid" "228980"\n  "name" "Steamworks Common Redistributables"\n  "StateFlags" "4"\n  "installdir" "Steamworks Shared"\n}\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(nativeSteamApps, 'appmanifest_1493710.acf'),
        `"AppState"\n{\n  "appid" "1493710"\n  "name" "Proton Experimental"\n  "StateFlags" "4"\n  "installdir" "Proton - Experimental"\n}\n`,
        'utf8'
      );

      const ctx: DaemonScanContext = {
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
      };
      const res = await new SteamProvider().scan(ctx);
      assert.equal(res.source.status, 'available');
      assert.equal(res.games.length, 3); // Portal (deduped), Hades, Uninstalled Title
      assert.equal(res.games.filter((g) => g.installState === 'installed').length, 2);
      assert.ok(res.games.some((g) => g.id === 'steam-400' && g.installState === 'installed'));
      assert.ok(res.games.some((g) => g.id === 'steam-1145360' && g.installState === 'installed'));
      assert.ok(res.games.some((g) => g.id === 'steam-999' && g.installState === 'not_installed'));
      assert.ok(!res.games.some((g) => g.id === 'steam-228980'));
      assert.ok(!res.games.some((g) => g.id === 'steam-1493710'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 2. Heroic provider: Epic/Legendary + GOG
  await runTest('Heroic provider parses Epic/Legendary and GOG installed.json accurately', async () => {
    const tmp = makeTempDir('heroic');
    try {
      const cfg = makeBaseConfig(tmp);
      const epicInstallDir = path.join(tmp, 'epic-games', 'Celeste');
      makeExecutable(path.join(epicInstallDir, 'Celeste'));
      const gogInstallDir = path.join(tmp, 'gog-games', 'HollowKnight');
      fs.mkdirSync(gogInstallDir, { recursive: true });

      const legJsonPath = path.join(cfg.heroicDirs[0], 'legendaryConfig', 'legendary', 'installed.json');
      fs.mkdirSync(path.dirname(legJsonPath), { recursive: true });
      fs.writeFileSync(
        legJsonPath,
        JSON.stringify({
          Celeste: {
            app_name: 'Celeste',
            title: 'Celeste',
            install_path: epicInstallDir,
            executable: 'Celeste',
            install_size: 1073741824,
          },
          MissingEpic: {
            app_name: 'MissingEpic',
            title: 'Missing Epic Game',
            install_path: path.join(tmp, 'does-not-exist'),
          },
        }),
        'utf8'
      );

      const gogJsonPath = path.join(cfg.heroicDirs[1], 'gog_store', 'installed.json');
      fs.mkdirSync(path.dirname(gogJsonPath), { recursive: true });
      fs.writeFileSync(
        gogJsonPath,
        JSON.stringify({
          installed: [
            {
              appName: '12345',
              title: 'Hollow Knight',
              install_path: gogInstallDir,
            },
          ],
        }),
        'utf8'
      );

      const ctx: DaemonScanContext = {
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
      };
      const res = await new HeroicProvider().scan(ctx);
      assert.equal(res.source.status, 'available');
      assert.equal(res.games.length, 3);
      assert.equal(res.games.filter((g) => g.installState === 'installed').length, 2);
      assert.ok(res.games.find((g) => g.id === 'heroic-legendary-celeste')?.executablePath?.endsWith('Celeste'));
      assert.equal(res.games.find((g) => g.id === 'heroic-legendary-missingepic')?.installState, 'not_installed');
      assert.equal(res.games.find((g) => g.id === 'heroic-gog-12345')?.installState, 'installed');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 3. Lutris provider: YAML configs
  await runTest('Lutris provider reads YAML game configs and checks executable existence', async () => {
    const tmp = makeTempDir('lutris');
    try {
      const cfg = makeBaseConfig(tmp);
      const gamesDir = path.join(cfg.lutrisDirs[0], 'games');
      const exePath = path.join(tmp, 'lutris-game', 'run.sh');
      makeExecutable(exePath);

      fs.mkdirSync(gamesDir, { recursive: true });
      fs.writeFileSync(
        path.join(gamesDir, 'retro-racer-1700000000.yml'),
        `name: Retro Racer\nslug: retro-racer\nrunner: wine\ngame:\n  exe: "${exePath}"\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(gamesDir, 'broken-entry.yaml'),
        `name: Broken Entry\nslug: broken-entry\nrunner: linux\ngame:\n  exe: "${path.join(tmp, 'missing.bin')}"\n`,
        'utf8'
      );

      const ctx: DaemonScanContext = {
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
      };
      const res = await new LutrisProvider().scan(ctx);
      assert.equal(res.source.status, 'available');
      assert.equal(res.games.length, 2);
      assert.equal(res.games.find((g) => g.id === 'lutris-retro-racer')?.installState, 'installed');
      assert.equal(res.games.find((g) => g.id === 'lutris-broken-entry')?.installState, 'not_installed');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 4. Native Linux provider: Categories=Game .desktop + AppImage only
  await runTest('Native provider accepts only Game .desktop entries and AppImages while skipping launcher shortcuts', async () => {
    const tmp = makeTempDir('native');
    try {
      const cfg = makeBaseConfig(tmp);
      const desktopDir = path.join(tmp, 'desktop');
      fs.mkdirSync(desktopDir, { recursive: true });

      const nativeBin = path.join(tmp, 'bin', 'supertux');
      makeExecutable(nativeBin);

      // Valid native game
      fs.writeFileSync(
        path.join(desktopDir, 'supertux.desktop'),
        `[Desktop Entry]\nType=Application\nName=SuperTux\nExec=${nativeBin}\nCategories=Game;ArcadeGame;\n`,
        'utf8'
      );
      // Non-game utility (must skip)
      fs.writeFileSync(
        path.join(desktopDir, 'calculator.desktop'),
        `[Desktop Entry]\nType=Application\nName=Calculator\nExec=/usr/bin/gnome-calculator\nCategories=Utility;\n`,
        'utf8'
      );
      // Steam shortcut (must skip to avoid duplicate)
      fs.writeFileSync(
        path.join(desktopDir, 'portal.desktop'),
        `[Desktop Entry]\nType=Application\nName=Portal\nExec=steam steam://rungameid/400\nCategories=Game;\n`,
        'utf8'
      );
      // AppImage inside nativeGameDirs
      const appImage = path.join(cfg.nativeGameDirs[0], 'OpenArena_1.0.AppImage');
      makeExecutable(appImage);
      // Random executable inside nativeGameDirs (must NOT be treated as a game)
      makeExecutable(path.join(cfg.nativeGameDirs[0], 'random-tool'));

      const ctx: DaemonScanContext = {
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
        desktopDirs: [desktopDir],
        pathDirs: [],
      };
      const res = await new NativeLinuxProvider().scan(ctx);
      assert.equal(res.source.status, 'available');
      assert.equal(res.games.length, 2);
      assert.ok(res.games.some((g) => g.title === 'SuperTux'));
      assert.ok(res.games.some((g) => g.title === 'OpenArena 1.0'));
      assert.ok(!res.games.some((g) => g.title === 'Calculator'));
      assert.ok(!res.games.some((g) => g.title === 'Portal'));
      assert.ok(!res.games.some((g) => g.title.toLowerCase().includes('random')));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 5. Emulator detector: Flatpak + PATH, never fabricating missing installs
  await runTest('Emulator detector reports Flatpak and PATH binaries accurately without fabricating installs', async () => {
    const tmp = makeTempDir('emus');
    try {
      const cfg = makeBaseConfig(tmp);
      const binDir = path.join(tmp, 'path-bins');
      makeExecutable(path.join(binDir, 'retroarch'));

      const runner: CommandRunner = {
        async run(cmd, args) {
          if (cmd === 'flatpak' && args[0] === 'list') {
            return stubFlatpakRunner.run(cmd, args);
          }
          if (cmd.endsWith('retroarch') && args[0] === '--version') {
            return { ok: true, stdout: 'RetroArch 1.19.1\n', stderr: '', code: 0 };
          }
          return { ok: false, stdout: '', stderr: '', code: 1 };
        },
      };

      const detected = await new SystemEmulatorProvider().detect({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: runner,
        emulators: [],
        pathDirs: [binDir],
      });

      assert.equal(detected.length, 15); // Includes cemu
      const pcsx2 = detected.find((e) => e.emulatorId === 'pcsx2');
      const dolphin = detected.find((e) => e.emulatorId === 'dolphin');
      const retroarch = detected.find((e) => e.emulatorId === 'retroarch');
      const cemu = detected.find((e) => e.emulatorId === 'cemu');
      const rpcs3 = detected.find((e) => e.emulatorId === 'rpcs3');

      assert.equal(pcsx2?.installed, true);
      assert.equal(pcsx2?.source, 'flatpak');
      assert.equal(pcsx2?.detectedVersion, '2.2.0');
      assert.equal(dolphin?.installed, true);
      assert.equal(retroarch?.installed, true);
      assert.equal(retroarch?.source, 'system');
      assert.equal(retroarch?.detectedVersion, 'RetroArch 1.19.1');
      assert.equal(cemu?.installed, false);
      assert.equal(rpcs3?.installed, false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 6. ROM scanner: extensions + folder mapping + duplicates + missing emulator + exact path
  await runTest('ROM scanner maps folders/extensions, deduplicates, preserves paths, and flags missing emulators', async () => {
    const tmp = makeTempDir('roms');
    try {
      const cfg = makeBaseConfig(tmp);
      const ps2Dir = path.join(cfg.romDirs[0].path, 'ps2');
      const wiiuDir = path.join(cfg.romDirs[0].path, 'wiiu');
      const ps2Rom = path.join(ps2Dir, 'Sample ISO (USA).iso');
      const ps2Dup = path.join(ps2Dir, 'Sample ISO (Europe).chd');
      const wiiuRom = path.join(wiiuDir, 'Test Title.wua');
      fs.mkdirSync(ps2Dir, { recursive: true });
      fs.mkdirSync(wiiuDir, { recursive: true });
      fs.writeFileSync(ps2Rom, 'rom-ps2', 'utf8');
      fs.writeFileSync(ps2Dup, 'rom-ps2-dup', 'utf8');
      fs.writeFileSync(wiiuRom, 'rom-wiiu', 'utf8');

      const emus = await new SystemEmulatorProvider().detect({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: stubFlatpakRunner,
        emulators: [],
        pathDirs: [],
      });

      const res = await new RomScannerProvider().scan({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: emus,
      });

      assert.equal(res.source.status, 'available');
      assert.equal(res.games.length, 2); // Duplicate Sample ISO deduped
      const foundPs2 = res.games.find((g) => g.platformId === 'ps2');
      const foundWiiU = res.games.find((g) => g.platformId === 'wiiu');
      assert.equal(foundPs2?.executablePath, path.resolve(ps2Dup));
      assert.ok(fs.existsSync(foundPs2?.executablePath ?? ''));
      assert.equal(foundPs2?.emulatorId, 'pcsx2');
      assert.equal(foundWiiU?.emulatorId, 'cemu');
      assert.ok(foundWiiU?.summaryEs.includes('missing_emulator'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 7. Empty library / missing provider dirs
  await runTest('Empty library and nonexistent dirs return clean not_detected statuses without errors', async () => {
    const tmp = makeTempDir('empty');
    try {
      const cfg = makeBaseConfig(tmp);
      const ctx: DaemonScanContext = {
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
        desktopDirs: [path.join(tmp, 'no-desktop')],
      };
      const resultsArr = await Promise.all([
        new SteamProvider().scan(ctx),
        new HeroicProvider().scan(ctx),
        new LutrisProvider().scan(ctx),
        new NativeLinuxProvider().scan(ctx),
        new RomScannerProvider().scan(ctx),
      ]);
      for (const r of resultsArr) {
        assert.equal(r.source.status, 'not_detected');
        assert.equal(r.games.length, 0);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 8. Safe launcher states: available, missing_emulator, not_installed, invalid_path, launch_failed, running
  await runTest('SafeGameLauncher enforces all launch states safely with arg arrays and no shell', async () => {
    const tmp = makeTempDir('launcher');
    try {
      const cfg = makeBaseConfig(tmp);
      const romDir = path.join(cfg.romDirs[0].path, 'ps2');
      const validRom = path.join(romDir, 'Launchable.iso');
      fs.mkdirSync(romDir, { recursive: true });
      fs.writeFileSync(validRom, 'iso', 'utf8');

      const calls: Array<{ command: string; args: string[] }> = [];
      let failNext = false;
      const mockLauncher: ProcessLauncher = {
        async launch(command, args) {
          calls.push({ command, args });
          if (failNext) {
            throw new Error('spawn ENOENT');
          }
          // Return current test PID so running state reports alive
          return { pid: process.pid };
        },
      };

      const launcher = new SafeGameLauncher(makeSilentLogger(), mockLauncher);
      const emus = [
        {
          emulatorId: 'pcsx2',
          installed: true,
          detectedVersion: '2.2.0',
          executablePath: 'flatpak:net.pcsx2.PCSX2',
          source: 'flatpak' as const,
          reason: 'ok',
        },
        {
          emulatorId: 'cemu',
          installed: false,
          detectedVersion: null,
          executablePath: null,
          source: 'none' as const,
          reason: 'missing',
        },
      ];

      // Missing game
      const missingRes = await launcher.launch(undefined, 'unknown-id', emus, cfg);
      assert.equal(missingRes.ok, false);
      assert.equal(missingRes.state, 'invalid_path');

      // Missing emulator
      const noEmuRes = await launcher.launch(
        {
          id: 'rom-wiiu-test',
          title: 'Test WiiU',
          platformId: 'wiiu',
          recordType: 'REAL',
          installState: 'installed',
          availabilityState: 'available',
          sourceId: 'roms-emulator',
          year: 0,
          genre: 'ROM',
          developer: 'CEMU',
          summaryEs: '',
          summaryEn: '',
          coverVariant: 'monolith',
          coverAccent: '#F5E100',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: 0,
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: '',
          region: 'GLOBAL',
          ratingLabel: 'WIIU',
          executablePath: validRom,
          emulatorId: 'cemu',
        },
        'rom-wiiu-test',
        emus,
        cfg
      );
      assert.equal(noEmuRes.ok, false);
      assert.equal(noEmuRes.state, 'missing_emulator');

      // Not installed
      const notInstalledRes = await launcher.launch(
        {
          id: 'steam-999',
          title: 'Not Installed',
          platformId: 'pc',
          recordType: 'REAL',
          installState: 'not_installed',
          availabilityState: 'missing_files',
          sourceId: 'steam',
          year: 0,
          genre: 'PC',
          developer: 'Steam',
          summaryEs: '',
          summaryEn: '',
          coverVariant: 'monolith',
          coverAccent: '#0EA5FF',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: 0,
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: '',
          region: 'GLOBAL',
          ratingLabel: 'STEAM',
          externalId: '999',
        },
        'steam-999',
        emus,
        cfg
      );
      assert.equal(notInstalledRes.ok, false);
      assert.equal(notInstalledRes.state, 'not_installed');

      // Launch failed
      failNext = true;
      const romGame = {
        id: 'rom-ps2-launchable',
        title: 'Launchable',
        platformId: 'ps2',
        recordType: 'REAL' as const,
        installState: 'installed' as const,
        availabilityState: 'available' as const,
        sourceId: 'roms-emulator' as const,
        year: 0,
        genre: 'ROM',
        developer: 'PCSX2',
        summaryEs: '',
        summaryEn: '',
        coverVariant: 'monolith' as const,
        coverAccent: '#0EA5FF',
        verificationStatus: 'REAL' as const,
        isDemoData: false,
        installedDemo: false,
        estimatedSizeGb: 0,
        playTimeMinutes: 0,
        lastPlayedIso: null,
        plannedCommand: '',
        region: 'GLOBAL',
        ratingLabel: 'PS2',
        executablePath: validRom,
        emulatorId: 'pcsx2',
      };
      const failRes = await launcher.launch(romGame, romGame.id, emus, cfg);
      assert.equal(failRes.ok, false);
      assert.equal(failRes.state, 'launch_failed');

      // Successful launch with separate arg array
      failNext = false;
      const okRes = await launcher.launch(romGame, romGame.id, emus, cfg);
      assert.equal(okRes.ok, true);
      assert.equal(okRes.launched, true);
      assert.equal(okRes.state, 'running');
      assert.deepEqual(calls[calls.length - 1], {
        command: 'flatpak',
        args: ['run', 'net.pcsx2.PCSX2', path.resolve(validRom)],
      });

      // Duplicate launch while running
      const dupRes = await launcher.launch(romGame, romGame.id, emus, cfg);
      assert.equal(dupRes.ok, false);
      assert.equal(dupRes.state, 'running');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 9. End-to-end HTTP round-trip between LinuxPlatformAdapter and live EvoDaemonServer + lost connection
  await runTest('End-to-end HTTP integration: LinuxPlatformAdapter ↔ EvoDaemonServer + rescan + lost connection', async () => {
    const tmp = makeTempDir('e2e');
    const cfg = makeBaseConfig(tmp);
    const configPath = path.join(tmp, 'daemon.json');

    // Create one Steam game + one PS2 ROM
    const steamApps = path.join(cfg.steamDirs[0], 'steamapps');
    fs.mkdirSync(path.join(steamApps, 'common', 'HalfLife'), { recursive: true });
    fs.writeFileSync(
      path.join(steamApps, 'appmanifest_70.acf'),
      `"AppState"\n{\n  "appid" "70"\n  "name" "Half-Life"\n  "StateFlags" "4"\n  "installdir" "HalfLife"\n}\n`,
      'utf8'
    );

    const ps2Dir = path.join(cfg.romDirs[0].path, 'ps2');
    fs.mkdirSync(ps2Dir, { recursive: true });
    fs.writeFileSync(path.join(ps2Dir, 'TestPS2.iso'), 'ps2-data', 'utf8');

    const e2eBinDir = path.join(tmp, 'e2e-bins');
    makeExecutable(path.join(e2eBinDir, 'flatpak'));

    const launchedCommands: Array<{ command: string; args: string[] }> = [];
    const daemon = new EvoDaemonServer({
      config: cfg,
      configPath,
      logger: makeSilentLogger(),
      commandRunner: stubFlatpakRunner,
      processLauncher: {
        async launch(command, args) {
          launchedCommands.push({ command, args });
          return { pid: 999999 };
        },
      },
      desktopDirs: [path.join(tmp, 'no-desktop')],
      pathDirs: [e2eBinDir],
      persistConfig: true,
    });

    const baseUrl = await daemon.start(true);
    try {
      const adapter = new LinuxPlatformAdapter({ endpointUrl: baseUrl, timeoutMs: 3000 });
      const conn = await adapter.connect();
      assert.equal(conn.status, 'CONNECTED');
      assert.equal(conn.daemonVersion, '0.1.0');

      const caps = await adapter.getCapabilities();
      assert.equal(caps.dynamicLibrary, true);
      assert.equal(caps.emulatorDetection, true);
      assert.equal(caps.nativeGameLaunch, true);

      const library = await adapter.getGameLibrary();
      assert.equal(library.error, null);
      assert.equal(library.games.length, 2);
      assert.ok(library.games.every((g) => g.recordType === 'REAL'));

      const avail = await adapter.checkGameAvailability('rom-ps2-testps2');
      assert.equal(avail.available, true);
      assert.equal(avail.emulatorId, 'pcsx2');

      const launchRes = await adapter.launchGame({ gameId: 'rom-ps2-testps2' });
      assert.equal(launchRes.ok, true);
      assert.equal(launchedCommands.length, 1);
      assert.equal(launchedCommands[0].command, path.join(e2eBinDir, 'flatpak'));
      assert.equal(launchedCommands[0].args[1], 'net.pcsx2.PCSX2');

      // Rescan picks up a newly added Steam title without restarting daemon
      fs.mkdirSync(path.join(steamApps, 'common', 'Portal2'), { recursive: true });
      fs.writeFileSync(
        path.join(steamApps, 'appmanifest_620.acf'),
        `"AppState"\n{\n  "appid" "620"\n  "name" "Portal 2"\n  "StateFlags" "4"\n  "installdir" "Portal2"\n}\n`,
        'utf8'
      );
      const rescanRes = await adapter.rescanLibrary();
      assert.equal(rescanRes.ok, true);
      const updatedLib = await adapter.getGameLibrary();
      assert.equal(updatedLib.games.length, 3);

      // Diagnostics endpoint works
      const diagResp = await fetch(`${baseUrl}/v1/diagnostics`);
      assert.equal(diagResp.status, 200);
      const diag = (await diagResp.json()) as { counts: { games: number; emulatorsInstalled: number } };
      assert.equal(diag.counts.games, 3);
      assert.equal(diag.counts.emulatorsInstalled, 2);

      // Malformed percent-encoded gameId returns HTTP 400 instead of HTTP 500
      const badIdResp = await fetch(`${baseUrl}/v1/games/%E0%A4%A`);
      assert.equal(badIdResp.status, 400);
      const badAvailResp = await fetch(`${baseUrl}/v1/games/%E0%A4%A/availability`);
      assert.equal(badAvailResp.status, 400);

      // Performance profile persists cleanly in daemon config while honestly reporting appliedToHardware=false
      const perfRes = await adapter.setPerformanceProfile({
        activeProfile: 'performance',
        customTdpWatts: 30,
        customFpsCap: 60,
        customGovernor: 'performance',
        customFanCurve: 'aggressive',
      });
      assert.equal(perfRes.applied, false);
      assert.equal(perfRes.persistedLocally, true);
      assert.equal((await adapter.getPerformanceProfile()).activeProfile, 'performance');

      // Lost connection handling after stopping daemon
      await daemon.stop();
      const postStopLib = await adapter.getGameLibrary();
      assert.equal(postStopLib.games.length, 0);
      assert.ok(postStopLib.error !== null);
    } finally {
      await daemon.stop();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 10. Phase 2.1: .desktop Exec parsing, PATH lookup, relative Path=, and missing/non-exec binaries
  await runTest('Native .desktop Exec parses args/field codes, resolves PATH & relative paths, and rejects missing executables', async () => {
    const tmp = makeTempDir('native-exec');
    try {
      const cfg = makeBaseConfig(tmp);
      const desktopDir = path.join(tmp, 'desktop');
      const binDir = path.join(tmp, 'path-bin');
      const workDir = path.join(tmp, 'game-dir');
      fs.mkdirSync(desktopDir, { recursive: true });
      fs.mkdirSync(binDir, { recursive: true });
      fs.mkdirSync(path.join(workDir, 'bin'), { recursive: true });

      const pathGame = path.join(binDir, 'open-shooter');
      const relGame = path.join(workDir, 'bin', 'launch-me');
      const nonExecGame = path.join(workDir, 'not-exec');
      makeExecutable(pathGame);
      makeExecutable(relGame);
      fs.writeFileSync(nonExecGame, '#!/bin/sh\necho hi\n', 'utf8');
      if (process.platform !== 'win32') {
        fs.chmodSync(nonExecGame, 0o644);
      }

      // Direct tokenizer check
      const parsed = parseDesktopExec('open-shooter --fullscreen "--title=Evo 100%%" %F %u');
      assert.deepEqual(parsed, {
        executable: 'open-shooter',
        args: ['--fullscreen', '--title=Evo 100%'],
      });
      assert.equal(parseDesktopExec('broken "unterminated'), null);

      // Bare command in PATH with arguments and field codes
      fs.writeFileSync(
        path.join(desktopDir, 'shooter.desktop'),
        '[Desktop Entry]\nType=Application\nName=Open Shooter\nExec=open-shooter --fullscreen --mode=arena %U\nCategories=Game;\n',
        'utf8'
      );
      // Bare command NOT in PATH
      fs.writeFileSync(
        path.join(desktopDir, 'ghost.desktop'),
        '[Desktop Entry]\nType=Application\nName=Ghost Game\nExec=nonexistent-binary-xyz --play\nCategories=Game;\n',
        'utf8'
      );
      // Relative path resolved via Path=
      fs.writeFileSync(
        path.join(desktopDir, 'rel.desktop'),
        `[Desktop Entry]\nType=Application\nName=Relative Game\nPath=${workDir}\nExec=./bin/launch-me --safe\nCategories=Game;\n`,
        'utf8'
      );
      // Relative path without Path= (cannot be verified)
      fs.writeFileSync(
        path.join(desktopDir, 'rel-bad.desktop'),
        '[Desktop Entry]\nType=Application\nName=Relative Broken\nExec=./bin/launch-me\nCategories=Game;\n',
        'utf8'
      );
      // Existing file without execute bit on POSIX
      if (process.platform !== 'win32') {
        fs.writeFileSync(
          path.join(desktopDir, 'noexec.desktop'),
          `[Desktop Entry]\nType=Application\nName=No Exec Game\nExec=${nonExecGame}\nCategories=Game;\n`,
          'utf8'
        );
      }

      const res = await new NativeLinuxProvider().scan({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
        desktopDirs: [desktopDir],
        pathDirs: [binDir],
      });

      const shooter = res.games.find((g) => g.title === 'Open Shooter');
      const ghost = res.games.find((g) => g.title === 'Ghost Game');
      const rel = res.games.find((g) => g.title === 'Relative Game');
      const relBad = res.games.find((g) => g.title === 'Relative Broken');

      assert.equal(shooter?.installState, 'installed');
      assert.equal(shooter?.executablePath, path.resolve(pathGame));
      assert.deepEqual(res.nativeLaunchSpecs?.[shooter!.id]?.args, ['--fullscreen', '--mode=arena']);

      assert.equal(ghost?.installState, 'not_installed');
      assert.equal(ghost?.availabilityState, 'missing_files');
      assert.equal(ghost?.executablePath, null);

      assert.equal(rel?.installState, 'installed');
      assert.equal(rel?.executablePath, path.resolve(relGame));
      assert.equal(res.nativeLaunchSpecs?.[rel!.id]?.cwd, path.resolve(workDir));

      assert.equal(relBad?.installState, 'not_installed');
      assert.equal(relBad?.executablePath, null);

      if (process.platform !== 'win32') {
        const noExec = res.games.find((g) => g.title === 'No Exec Game');
        assert.equal(noExec?.installState, 'not_installed');
        assert.equal(noExec?.executablePath, null);
      }

      // Confirm SafeGameLauncher forwards parsed args & cwd with shell: false
      let launchedCall: { command: string; args: string[]; cwd?: string } | null = null;
      const launcher = new SafeGameLauncher(makeSilentLogger(), {
        pathDirs: [binDir],
        processLauncher: {
          async launch(command, args, cwd) {
            launchedCall = { command, args, cwd };
            return { pid: 12345 };
          },
        },
      });
      const launchOutcome = await launcher.launch(
        shooter,
        shooter!.id,
        [],
        cfg,
        res.nativeLaunchSpecs
      );
      assert.equal(launchOutcome.ok, true);
      assert.deepEqual(launchedCall, {
        command: path.resolve(pathGame),
        args: ['--fullscreen', '--mode=arena'],
        cwd: path.resolve(binDir),
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 11. Phase 2.1: Unified install.sh & uninstall.sh lifecycle (no orphan files or placeholders)
  await runTest('install.sh renders unified systemd unit reproducibly and uninstall.sh removes all orphan artifacts', () => {
    if (process.platform === 'win32') return;
    const tmp = makeTempDir('systemd');
    try {
      const xdgData = path.join(tmp, 'data');
      const xdgConfig = path.join(tmp, 'config');
      const xdgState = path.join(tmp, 'state');
      const appDir = path.join(xdgData, 'evo-console-os');
      const unitFile = path.join(xdgConfig, 'systemd', 'user', 'evo-daemon.service');
      const dropInDir = path.join(xdgConfig, 'systemd', 'user', 'evo-daemon.service.d');
      const env = {
        ...process.env,
        XDG_DATA_HOME: xdgData,
        XDG_CONFIG_HOME: xdgConfig,
        XDG_STATE_HOME: xdgState,
        EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
      };

      execFileSync('bash', ['daemon/install.sh'], { env, stdio: 'pipe' });
      assert.ok(fs.existsSync(unitFile));
      assert.ok(fs.existsSync(path.join(appDir, 'daemon', 'index.ts')));
      assert.ok(fs.existsSync(path.join(appDir, 'src', 'types', 'evo.ts')));
      assert.ok(fs.existsSync(path.join(appDir, 'package.json')));

      const unitContent = fs.readFileSync(unitFile, 'utf8');
      assert.ok(!unitContent.includes('__APP_DIR__'));
      assert.ok(!unitContent.includes('__NODE_BIN__'));
      assert.ok(!unitContent.includes('__TSX_CLI__'));
      assert.ok(!unitContent.includes('__CONFIG_FILE__'));
      assert.ok(!unitContent.includes('__LOG_FILE__'));
      assert.ok(unitContent.includes(`WorkingDirectory=${appDir}`));
      assert.ok(unitContent.includes(`${appDir}/daemon/index.ts`));

      // Simulate an extra drop-in directory and verify uninstall cleans everything
      fs.mkdirSync(dropInDir, { recursive: true });
      fs.writeFileSync(path.join(dropInDir, 'override.conf'), '[Service]\n', 'utf8');

      execFileSync('bash', ['daemon/uninstall.sh'], { env, stdio: 'pipe' });
      assert.ok(!fs.existsSync(unitFile));
      assert.ok(!fs.existsSync(dropInDir));
      assert.ok(!fs.existsSync(appDir));
      assert.ok(fs.existsSync(path.join(xdgConfig, 'evo-console-os')));

      // --purge removes config and state dirs too
      execFileSync('bash', ['daemon/uninstall.sh', '--purge'], { env, stdio: 'pipe' });
      assert.ok(!fs.existsSync(path.join(xdgConfig, 'evo-console-os')));
      assert.ok(!fs.existsSync(path.join(xdgState, 'evo-console-os')));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 12. Phase 2.1: Steam/Heroic/Lutris URI launch validation and xdg-open error handling
  await runTest('SafeGameLauncher handles missing xdg-open and non-zero xdg-open exits without declaring games launched', async () => {
    const tmp = makeTempDir('xdg');
    try {
      const cfg = makeBaseConfig(tmp);
      const binDir = path.join(tmp, 'bins');
      const steamDir = path.join(tmp, 'steam-game');
      fs.mkdirSync(binDir, { recursive: true });
      fs.mkdirSync(steamDir, { recursive: true });

      const steamGame = {
        id: 'steam-400',
        title: 'Portal',
        platformId: 'pc',
        recordType: 'REAL' as const,
        installState: 'installed' as const,
        availabilityState: 'available' as const,
        sourceId: 'steam' as const,
        year: 0,
        genre: 'PC',
        developer: 'Steam',
        summaryEs: '',
        summaryEn: '',
        coverVariant: 'monolith' as const,
        coverAccent: '#0EA5FF',
        verificationStatus: 'REAL' as const,
        isDemoData: false,
        installedDemo: false,
        estimatedSizeGb: 0,
        playTimeMinutes: 0,
        lastPlayedIso: null,
        plannedCommand: 'steam://rungameid/400',
        region: 'GLOBAL',
        ratingLabel: 'STEAM',
        externalId: '400',
        executablePath: steamDir,
      };

      // Case A: opener missing on PATH
      const missingOpenerLauncher = new SafeGameLauncher(makeSilentLogger(), {
        pathDirs: [binDir],
        commandRunner: emptyRunner,
      });
      const resMissing = await missingOpenerLauncher.launch(steamGame, steamGame.id, [], cfg);
      assert.equal(resMissing.ok, false);
      assert.equal(resMissing.launched, false);
      assert.equal(resMissing.state, 'launch_failed');
      assert.equal(resMissing.errorCode, 'OPENER_NOT_FOUND');

      // Case B: xdg-open exists but exits non-zero (e.g. code 3 = no handler)
      const openerName = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
      makeExecutable(path.join(binDir, openerName));

      const failingLauncher = new SafeGameLauncher(makeSilentLogger(), {
        pathDirs: [binDir],
        commandRunner: {
          async run() {
            return { ok: false, stdout: '', stderr: 'no handler for steam://', code: 3 };
          },
        },
      });
      const resFail = await failingLauncher.launch(steamGame, steamGame.id, [], cfg);
      assert.equal(resFail.ok, false);
      assert.equal(resFail.launched, false);
      assert.equal(resFail.state, 'launch_failed');
      assert.equal(resFail.errorCode, 'LAUNCH_REJECTED');
      assert.ok(resFail.message.includes('no handler'));

      // Case C: xdg-open exits 0 (handed off cleanly without fake running PID)
      let seenArgs: string[] = [];
      const okLauncher = new SafeGameLauncher(makeSilentLogger(), {
        pathDirs: [binDir],
        commandRunner: {
          async run(_cmd, args) {
            seenArgs = args;
            return { ok: true, stdout: '', stderr: '', code: 0 };
          },
        },
      });
      const resOk = await okLauncher.launch(steamGame, steamGame.id, [], cfg);
      assert.equal(resOk.ok, true);
      assert.equal(resOk.launched, true);
      assert.equal(resOk.state, 'available');
      assert.equal(resOk.pid, null);
      assert.deepEqual(seenArgs, ['steam://rungameid/400']);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 13. Phase 2.1: Intel GPU DRM/sysfs detection & temporal CPU/energy sampling
  await runTest('Hardware probe detects Intel GPU via sysfs/DRM, samples CPU/energy deltas, and leaves unavailable metrics null', () => {
    const tmp = makeTempDir('intel-sysfs');
    try {
      const cardDir = path.join(tmp, 'class', 'drm', 'card0');
      const hwmonDir = path.join(cardDir, 'device', 'hwmon', 'hwmon0');
      const cpuHwmonDir = path.join(tmp, 'class', 'hwmon', 'hwmon1');
      fs.mkdirSync(hwmonDir, { recursive: true });
      fs.mkdirSync(cpuHwmonDir, { recursive: true });

      fs.writeFileSync(path.join(cardDir, 'device', 'vendor'), '0x8086\n', 'utf8');
      fs.writeFileSync(path.join(cardDir, 'device', 'device'), '0x9a49\n', 'utf8');
      fs.writeFileSync(path.join(cardDir, 'gt_act_freq_mhz'), '1150\n', 'utf8');
      fs.writeFileSync(path.join(hwmonDir, 'temp1_input'), '56500\n', 'utf8');
      fs.writeFileSync(path.join(hwmonDir, 'energy1_input'), '10000000\n', 'utf8'); // 10 J
      fs.writeFileSync(path.join(cpuHwmonDir, 'name'), 'coretemp\n', 'utf8');
      fs.writeFileSync(path.join(cpuHwmonDir, 'temp1_input'), '61000\n', 'utf8');

      const sampler = new HardwareTelemetrySampler();
      const first = probeSystemHardwareWithOptions({
        sysfsRoot: tmp,
        sampler,
        forceLinuxProbe: true,
        nowMs: 1000,
        cpuSample: { idle: 800, total: 1000, timestampMs: 1000 },
      });

      assert.equal(first.gpus.length, 1);
      assert.equal(first.gpus[0].vendor, 'intel');
      assert.equal(first.gpus[0].tempC, 56.5);
      assert.equal(first.gpus[0].freqMhz, 1150);
      assert.equal(first.gpus[0].usagePct, null); // Never invented without sysfs file
      assert.equal(first.sensors.cpuTempC, 61);
      assert.equal(first.sensors.gpuTempC, 56.5);
      assert.equal(first.sensors.cpuUsagePct, null); // First sample records baseline
      assert.equal(first.sensors.powerTdpWatts, null); // First energy sample records baseline

      // Second sample 1000ms later: +25% CPU busy, +12 J energy => 12.0 W
      fs.writeFileSync(path.join(hwmonDir, 'energy1_input'), '22000000\n', 'utf8');
      const second = probeSystemHardwareWithOptions({
        sysfsRoot: tmp,
        sampler,
        forceLinuxProbe: true,
        nowMs: 2000,
        cpuSample: { idle: 1550, total: 2000, timestampMs: 2000 },
      });

      assert.equal(second.sensors.cpuUsagePct, 25);
      assert.equal(second.sensors.powerTdpWatts, 12);
      assert.equal(second.sensors.gpuUsagePct, null);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 14. Phase 2.2: Strict stable Node.js semantic version boundary tests in daemon/install.sh
  await runTest('install.sh enforces exact stable Node.js >= 20.19.0 and rejects prerelease/malformed versions', () => {
    if (process.platform === 'win32') return;
    const cases: Array<{ version: string; shouldPass: boolean }> = [
      // Below minimum
      { version: 'v20.0.0', shouldPass: false },
      { version: 'v20.18.0', shouldPass: false },
      { version: 'v20.18.9', shouldPass: false },
      // Prerelease suffixes must be rejected
      { version: 'v20.19.0-rc.1', shouldPass: false },
      { version: 'v20.19.0-beta.1', shouldPass: false },
      { version: 'v22.0.0-rc.2', shouldPass: false },
      // Malformed / incomplete strings must be rejected
      { version: 'v20.19', shouldPass: false },
      { version: 'v20.19.0.1', shouldPass: false },
      { version: 'not-a-version', shouldPass: false },
      { version: '', shouldPass: false },
      // Valid stable versions >= 20.19.0
      { version: 'v20.19.0', shouldPass: true },
      { version: 'v20.20.0', shouldPass: true },
      { version: 'v21.7.3', shouldPass: true },
      { version: 'v22.14.0', shouldPass: true },
      { version: 'v24.0.0', shouldPass: true },
    ];

    for (const tc of cases) {
      const safeLabel = tc.version ? tc.version.replace(/[^a-zA-Z0-9.-]/g, '_') : 'empty';
      const tmp = makeTempDir(`nodever-${safeLabel}`);
      try {
        const fakeBin = path.join(tmp, 'bin');
        const xdgData = path.join(tmp, 'data');
        const xdgConfig = path.join(tmp, 'config');
        const xdgState = path.join(tmp, 'state');
        makeExecutable(
          path.join(fakeBin, 'node'),
          `#!/usr/bin/env bash\nif [ "\${1:-}" = "-v" ]; then echo "${tc.version}"; exit 0; fi\nexit 0\n`
        );

        const env = {
          ...process.env,
          PATH: `${fakeBin}:${process.env.PATH || ''}`,
          XDG_DATA_HOME: xdgData,
          XDG_CONFIG_HOME: xdgConfig,
          XDG_STATE_HOME: xdgState,
          EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
        };

        let ok = true;
        let stderr = '';
        try {
          execFileSync('bash', ['daemon/install.sh'], { env, stdio: 'pipe' });
        } catch (err) {
          ok = false;
          const e = err as { stderr?: Buffer | string };
          stderr = typeof e.stderr === 'string' ? e.stderr : e.stderr?.toString('utf8') || '';
        }

        assert.equal(ok, tc.shouldPass, `Expected "${tc.version}" shouldPass=${tc.shouldPass}, got ok=${ok}, stderr=${stderr}`);
        if (!tc.shouldPass) {
          assert.ok(stderr.includes('20.19.0'), `Expected minimum version in error for "${tc.version}": ${stderr}`);
          if (tc.version) {
            assert.ok(
              stderr.includes(tc.version.replace(/^v/, '')),
              `Expected detected version in error for "${tc.version}": ${stderr}`
            );
          }
        }
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
  });

  // 15. Phase 2.2: Full FreeDesktop Exec field codes, literal single quotes, escapes, and malformed rejection
  await runTest('FreeDesktop Exec parser expands %i/%c/%k/%%, keeps single quotes literal, blocks shell syntax, and rejects malformed codes', () => {
    const ctx = {
      name: 'Evo Quest',
      icon: 'evo-quest-icon',
      desktopFilePath: '/home/user/.local/share/applications/evo quest.desktop',
    };

    const full = parseDesktopExec(
      'game-bin %i --title=%c --desktop=%k --pct=100%% "--spaced=one two" "--esc=\\"\\$HOME\\`id\\`\\\\" \'literal\' %f %F %u %U',
      ctx
    );
    assert.deepEqual(full, {
      executable: 'game-bin',
      args: [
        '--icon',
        'evo-quest-icon',
        '--title=Evo Quest',
        '--desktop=/home/user/.local/share/applications/evo quest.desktop',
        '--pct=100%',
        '--spaced=one two',
        '--esc="$HOME`id`\\',
        "'literal'",
      ],
    });

    // %i omitted cleanly when Icon= missing
    assert.deepEqual(parseDesktopExec('game-bin %i --ok', { name: 'NoIcon' }), {
      executable: 'game-bin',
      args: ['--ok'],
    });

    // Single quotes with spaces remain literal per FreeDesktop spec (NOT shell delimiters)
    assert.deepEqual(parseDesktopExec("game-bin 'foo bar'"), {
      executable: 'game-bin',
      args: ["'foo", "bar'"],
    });

    // Malformed / unknown field codes & argv[0] field code rejected
    assert.equal(parseDesktopExec('game-bin %z', ctx), null);
    assert.equal(parseDesktopExec('game-bin %', ctx), null);
    assert.equal(parseDesktopExec('game-bin --bad=%i', ctx), null);
    assert.equal(parseDesktopExec('game-bin "unterminated', ctx), null);
    assert.equal(parseDesktopExec('%f --flag', ctx), null);
  });

  // 16. Phase 2.2: Autonomous install survives deleting original checkout & rejects EVO_SKIP_NODE_MODULES_COPY=1 without deps
  await runTest('Autonomous install works after deleting checkout and rejects missing runtime dependencies cleanly', async () => {
    if (process.platform === 'win32') return;
    const tmp = makeTempDir('autonomous');
    try {
      const checkoutDir = path.join(tmp, 'checkout');
      const xdgData = path.join(tmp, 'data');
      const xdgConfig = path.join(tmp, 'config');
      const xdgState = path.join(tmp, 'state');
      const appDir = path.join(xdgData, 'evo-console-os');
      const unitFile = path.join(xdgConfig, 'systemd', 'user', 'evo-daemon.service');

      // Stage a disposable checkout copy
      fs.mkdirSync(path.join(checkoutDir, 'src'), { recursive: true });
      fs.cpSync('daemon', path.join(checkoutDir, 'daemon'), { recursive: true });
      fs.cpSync('src/types', path.join(checkoutDir, 'src', 'types'), { recursive: true });
      fs.copyFileSync('package.json', path.join(checkoutDir, 'package.json'));
      fs.mkdirSync(path.join(checkoutDir, 'node_modules'), { recursive: true });
      for (const pkg of ['tsx', 'esbuild', '@esbuild', 'get-tsconfig', 'resolve-pkg-maps']) {
        if (fs.existsSync(path.join('node_modules', pkg))) {
          fs.cpSync(path.join('node_modules', pkg), path.join(checkoutDir, 'node_modules', pkg), {
            recursive: true,
          });
        }
      }

      const env = {
        ...process.env,
        XDG_DATA_HOME: xdgData,
        XDG_CONFIG_HOME: xdgConfig,
        XDG_STATE_HOME: xdgState,
        EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
      };

      // Case A: EVO_SKIP_NODE_MODULES_COPY=1 with empty APP_DIR/node_modules MUST fail without generating unit
      let skipFailed = false;
      try {
        execFileSync('bash', [path.join(checkoutDir, 'daemon', 'install.sh')], {
          env: { ...env, EVO_SKIP_NODE_MODULES_COPY: '1' },
          stdio: 'pipe',
        });
      } catch {
        skipFailed = true;
      }
      assert.equal(skipFailed, true);
      assert.ok(!fs.existsSync(unitFile));

      // Case B: Full autonomous install, then DELETE checkout directory completely
      execFileSync('bash', [path.join(checkoutDir, 'daemon', 'install.sh')], { env, stdio: 'pipe' });
      const unitContent = fs.readFileSync(unitFile, 'utf8');
      assert.ok(!unitContent.includes(checkoutDir));
      assert.ok(unitContent.includes(appDir));

      fs.rmSync(checkoutDir, { recursive: true, force: true });
      assert.ok(!fs.existsSync(checkoutDir));

      // Confirm installed daemon boots autonomously from $APP_DIR and serves /v1/status
      const cfgPath = path.join(xdgConfig, 'evo-console-os', 'daemon.json');
      const logPath = path.join(xdgState, 'evo-console-os', 'daemon.log');
      fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
      fs.writeFileSync(
        cfgPath,
        JSON.stringify({
          host: '127.0.0.1',
          port: 47691,
          romDirs: [],
          nativeGameDirs: [],
          steamDirs: [],
          heroicDirs: [],
          lutrisDirs: [],
          logFilePath: logPath,
        }),
        'utf8'
      );

      const child = spawn(
        process.execPath,
        [path.join(appDir, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(appDir, 'daemon', 'index.ts'), '--config', cfgPath],
        { stdio: 'pipe' }
      );
      try {
        let ready = false;
        for (let i = 0; i < 30; i += 1) {
          await new Promise((r) => setTimeout(r, 150));
          try {
            const resp = await fetch('http://127.0.0.1:47691/v1/status');
            if (resp.ok) {
              const json = (await resp.json()) as { ok: boolean; daemonVersion: string };
              assert.equal(json.ok, true);
              assert.equal(json.daemonVersion, '0.1.0');
              ready = true;
              break;
            }
          } catch {
            // Waiting for boot
          }
        }
        assert.equal(ready, true, 'Installed autonomous daemon failed to start after checkout deletion');
      } finally {
        child.kill('SIGTERM');
        await new Promise((resolve) => child.once('exit', () => resolve(null)));
      }

      // Uninstall removes unit & runtime while preserving user daemon.json
      execFileSync('bash', [path.join(appDir, 'daemon', 'uninstall.sh')], { env, stdio: 'pipe' });
      assert.ok(!fs.existsSync(unitFile));
      assert.ok(!fs.existsSync(appDir));
      assert.ok(fs.existsSync(cfgPath));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 17. Phase 2.2: Heroic/Lutris URI handoff, missing flatpak/emulator binary, AppImage, and real shell:false proof
  await runTest('Launcher differentiates Heroic/Lutris handoff, missing flatpak/emulator binary, and enforces shell:false on real spawn', async () => {
    const tmp = makeTempDir('launch-matrix');
    try {
      const cfg = makeBaseConfig(tmp);
      const binDir = path.join(tmp, 'bins');
      const romDir = path.join(cfg.romDirs[0].path, 'ps2');
      const romFile = path.join(romDir, 'Game.iso');
      fs.mkdirSync(binDir, { recursive: true });
      fs.mkdirSync(romDir, { recursive: true });
      fs.writeFileSync(romFile, 'iso', 'utf8');

      const openerName = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
      makeExecutable(path.join(binDir, openerName));

      const seenUris: string[] = [];
      const launcher = new SafeGameLauncher(makeSilentLogger(), {
        pathDirs: [binDir],
        commandRunner: {
          async run(_cmd, args) {
            seenUris.push(args[0]);
            return { ok: true, stdout: '', stderr: '', code: 0 };
          },
        },
        processLauncher: {
          async launch() {
            return { pid: 43210 };
          },
        },
      });

      const heroicGame = {
        id: 'heroic-legendary-celeste',
        title: 'Celeste',
        platformId: 'pc',
        recordType: 'REAL' as const,
        installState: 'installed' as const,
        availabilityState: 'available' as const,
        sourceId: 'heroic' as const,
        year: 0,
        genre: 'PC',
        developer: 'Epic / Heroic',
        summaryEs: '',
        summaryEn: '',
        coverVariant: 'monolith' as const,
        coverAccent: '#F5E100',
        verificationStatus: 'REAL' as const,
        isDemoData: false,
        installedDemo: false,
        estimatedSizeGb: 0,
        playTimeMinutes: 0,
        lastPlayedIso: null,
        plannedCommand: '',
        region: 'GLOBAL',
        ratingLabel: 'HEROIC',
        externalId: 'legendary:Celeste',
        executablePath: romDir,
      };
      const lutrisGame = {
        ...heroicGame,
        id: 'lutris-retro-racer',
        title: 'Retro Racer',
        sourceId: 'lutris' as const,
        externalId: 'retro-racer',
      };

      const hRes = await launcher.launch(heroicGame, heroicGame.id, [], cfg);
      const lRes = await launcher.launch(lutrisGame, lutrisGame.id, [], cfg);
      assert.equal(hRes.ok, true);
      assert.equal(hRes.state, 'available');
      assert.equal(lRes.ok, true);
      assert.equal(lRes.state, 'available');
      assert.deepEqual(seenUris, ['heroic://launch/legendary/Celeste', 'lutris:rungame/retro-racer']);

      // ROM with Flatpak emulator but NO flatpak binary in PATH -> OPENER_NOT_FOUND
      const romGame = {
        ...heroicGame,
        id: 'rom-ps2-game',
        title: 'Game',
        platformId: 'ps2',
        sourceId: 'roms-emulator' as const,
        emulatorId: 'pcsx2',
        executablePath: romFile,
      };
      const noFlatpak = await launcher.launch(
        romGame,
        romGame.id,
        [{ emulatorId: 'pcsx2', installed: true, detectedVersion: '2.0', executablePath: 'flatpak:net.pcsx2.PCSX2', source: 'flatpak', reason: 'ok' }],
        cfg
      );
      assert.equal(noFlatpak.ok, false);
      assert.equal(noFlatpak.errorCode, 'OPENER_NOT_FOUND');

      // ROM with PATH emulator binary that disappeared -> EMULATOR_NOT_INSTALLED
      const missingBinEmu = await launcher.launch(
        romGame,
        romGame.id,
        [{ emulatorId: 'pcsx2', installed: true, detectedVersion: '2.0', executablePath: path.join(tmp, 'gone-pcsx2'), source: 'system', reason: 'ok' }],
        cfg
      );
      assert.equal(missingBinEmu.ok, false);
      assert.equal(missingBinEmu.state, 'missing_emulator');
      assert.equal(missingBinEmu.errorCode, 'EMULATOR_NOT_INSTALLED');

      // Real spawn proof: shell metacharacters are NEVER interpreted by a shell
      const markerFile = path.join(tmp, 'should-not-exist');
      const realLauncher = createNodeProcessLauncher(100);
      const out = await realLauncher.launch(
        process.execPath,
        ['-e', 'process.exit(0)', `; touch ${markerFile}`],
        tmp
      );
      assert.ok(out.pid !== null && out.pid > 0);
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(!fs.existsSync(markerFile), 'Shell injection must never execute when shell: false');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 18. Regression: Heroic explicit missing/escaped executable inside existing install_path
  await runTest('Heroic marks explicit missing or escaped executable as not_installed and keeps installed duplicate', async () => {
    const tmp = makeTempDir('heroic-regress');
    try {
      const cfg = makeBaseConfig(tmp);
      const gameDir = path.join(tmp, 'epic-dir');
      const outsideExe = path.join(tmp, 'outside.exe');
      fs.mkdirSync(gameDir, { recursive: true });
      makeExecutable(outsideExe);

      const goodDir = path.join(tmp, 'good-epic');
      makeExecutable(path.join(goodDir, 'Play.exe'));

      const installedJson = path.join(cfg.heroicDirs[0], 'legendaryConfig', 'legendary', 'installed.json');
      fs.mkdirSync(path.dirname(installedJson), { recursive: true });
      fs.writeFileSync(
        installedJson,
        JSON.stringify({
          MissingExe: {
            app_name: 'MissingExe',
            title: 'Missing Exe Game',
            install_path: gameDir,
            executable: 'does-not-exist.exe',
          },
          EscapedExe: {
            app_name: 'EscapedExe',
            title: 'Escaped Exe Game',
            install_path: gameDir,
            executable: '../outside.exe',
          },
          DupOne: {
            app_name: 'DupGame',
            title: 'Dup Installed',
            install_path: goodDir,
            executable: 'Play.exe',
          },
        }),
        'utf8'
      );

      const flatpakJson = path.join(cfg.heroicDirs[1], 'legendaryConfig', 'legendary', 'installed.json');
      fs.mkdirSync(path.dirname(flatpakJson), { recursive: true });
      fs.writeFileSync(
        flatpakJson,
        JSON.stringify({
          DupTwo: {
            app_name: 'DupGame',
            title: 'Dup Overwrite',
            install_path: goodDir,
            executable: 'missing.exe',
          },
        }),
        'utf8'
      );

      const res = await new HeroicProvider().scan({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
      });

      const missing = res.games.find((g) => g.id === 'heroic-legendary-missingexe');
      const escaped = res.games.find((g) => g.id === 'heroic-legendary-escapedexe');
      const dup = res.games.find((g) => g.id === 'heroic-legendary-dupgame');

      assert.equal(missing?.installState, 'not_installed');
      assert.equal(missing?.availabilityState, 'missing_files');
      assert.equal(escaped?.installState, 'not_installed');
      assert.equal(escaped?.executablePath, null);
      assert.equal(dup?.installState, 'installed');
      assert.equal(dup?.title, 'Dup Installed');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 19. Regression: Lutris rejects dir-as-exe, checks +x for linux runner, accepts non-exec file for wine
  await runTest('Lutris rejects directory as exe, enforces +x for linux runner, and allows non-exec Windows exe for wine', async () => {
    const tmp = makeTempDir('lutris-regress');
    try {
      const cfg = makeBaseConfig(tmp);
      const gamesDir = path.join(cfg.lutrisDirs[0], 'games');
      const fakeDirExe = path.join(tmp, 'dir-as-exe');
      const wineExe = path.join(tmp, 'game.exe');
      const linuxNonExec = path.join(tmp, 'linux-noexec');
      fs.mkdirSync(gamesDir, { recursive: true });
      fs.mkdirSync(fakeDirExe, { recursive: true });
      fs.writeFileSync(wineExe, 'MZ', 'utf8');
      fs.writeFileSync(linuxNonExec, '#!/bin/sh\n', 'utf8');
      if (process.platform !== 'win32') {
        fs.chmodSync(wineExe, 0o644);
        fs.chmodSync(linuxNonExec, 0o644);
      }

      fs.writeFileSync(
        path.join(gamesDir, 'dir-exe.yml'),
        `name: Dir As Exe\nslug: dir-exe\nrunner: wine\ngame:\n  exe: "${fakeDirExe}"\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(gamesDir, 'wine-ok.yml'),
        `name: Wine Valid\nslug: wine-ok\nrunner: wine\ngame:\n  exe: "${wineExe}"\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(gamesDir, 'linux-bad.yml'),
        `name: Linux NonExec\nslug: linux-bad\nrunner: linux\ngame:\n  exe: "${linuxNonExec}"\n`,
        'utf8'
      );

      const res = await new LutrisProvider().scan({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
      });

      assert.equal(res.games.find((g) => g.id === 'lutris-dir-exe')?.installState, 'not_installed');
      assert.equal(res.games.find((g) => g.id === 'lutris-wine-ok')?.installState, 'installed');
      if (process.platform !== 'win32') {
        assert.equal(res.games.find((g) => g.id === 'lutris-linux-bad')?.installState, 'not_installed');
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 20. Regression: Steam deduplicates symlinked roots in libraryDirs count
  await runTest('Steam provider deduplicates symlinked Steam roots via realpathSync', async () => {
    if (process.platform === 'win32') return;
    const tmp = makeTempDir('steam-symlink');
    try {
      const cfg = makeBaseConfig(tmp);
      const realSteamRoot = path.join(tmp, 'real-steam');
      const linkSteamRoot = path.join(tmp, 'link-steam');
      const steamapps = path.join(realSteamRoot, 'steamapps');
      fs.mkdirSync(path.join(steamapps, 'common', 'Portal'), { recursive: true });
      fs.writeFileSync(
        path.join(steamapps, 'appmanifest_400.acf'),
        `"AppState"\n{\n  "appid" "400"\n  "name" "Portal"\n  "StateFlags" "4"\n  "installdir" "Portal"\n}\n`,
        'utf8'
      );
      fs.symlinkSync(realSteamRoot, linkSteamRoot);
      cfg.steamDirs = [realSteamRoot, linkSteamRoot];

      const res = await new SteamProvider().scan({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
      });
      assert.equal(res.games.length, 1);
      assert.ok(res.source.reason.includes('1 biblioteca(s)'), `Unexpected reason: ${res.source.reason}`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 21. Regression: Non-ASCII / symbol-only ROM filenames do not collide
  await runTest('ROM scanner generates distinct deterministic IDs for non-ASCII and symbol-only filenames', async () => {
    const tmp = makeTempDir('rom-unicode');
    try {
      const cfg = makeBaseConfig(tmp);
      const nesDir = path.join(cfg.romDirs[0].path, 'nes');
      fs.mkdirSync(nesDir, { recursive: true });
      fs.writeFileSync(path.join(nesDir, '日本語.nes'), 'jp', 'utf8');
      fs.writeFileSync(path.join(nesDir, '한국어.nes'), 'kr', 'utf8');
      fs.writeFileSync(path.join(nesDir, '!!!.nes'), 'sym', 'utf8');

      const res = await new RomScannerProvider().scan({
        config: cfg,
        logger: makeSilentLogger(),
        commandRunner: emptyRunner,
        emulators: [],
      });
      assert.equal(res.games.length, 3);
      assert.equal(new Set(res.games.map((g) => g.id)).size, 3);
      assert.ok(res.games.every((g) => g.id.startsWith('rom-nes-item-')));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 22. Regression: Strict sysfs parsing rejects corrupt/partial values and supports AMD/NVIDIA
  await runTest('Hardware probe rejects corrupt sysfs strings returning null and reads AMD/NVIDIA hwmon safely', () => {
    const tmp = makeTempDir('sysfs-corrupt');
    try {
      const amdCard = path.join(tmp, 'class', 'drm', 'card0');
      const amdHwmon = path.join(amdCard, 'device', 'hwmon', 'hwmon0');
      const nvHwmon = path.join(tmp, 'class', 'hwmon', 'hwmon2');
      fs.mkdirSync(amdHwmon, { recursive: true });
      fs.mkdirSync(nvHwmon, { recursive: true });

      fs.writeFileSync(path.join(amdCard, 'device', 'vendor'), '0x1002\n', 'utf8');
      fs.writeFileSync(path.join(amdCard, 'device', 'gpu_busy_percent'), '50%garbage\n', 'utf8');
      fs.writeFileSync(path.join(amdHwmon, 'temp1_input'), '42abc\n', 'utf8');
      fs.writeFileSync(path.join(amdHwmon, 'power1_average'), '-5000\n', 'utf8');
      fs.writeFileSync(path.join(amdHwmon, 'fan1_input'), 'not-a-number\n', 'utf8');

      fs.writeFileSync(path.join(nvHwmon, 'name'), 'nouveau\n', 'utf8');
      fs.writeFileSync(path.join(nvHwmon, 'temp1_input'), '64250\n', 'utf8');

      const snap = probeSystemHardwareWithOptions({
        sysfsRoot: tmp,
        sampler: new HardwareTelemetrySampler(),
        forceLinuxProbe: true,
        nowMs: 1000,
        cpuSample: { idle: 100, total: 200, timestampMs: 1000 },
      });

      const amd = snap.gpus.find((g) => g.vendor === 'amd');
      const nv = snap.gpus.find((g) => g.vendor === 'nvidia');
      assert.equal(amd?.usagePct, null);
      assert.equal(amd?.tempC, null);
      assert.equal(amd?.powerWatts, null);
      assert.equal(nv?.tempC, 64.3);
      assert.equal(snap.sensors.fanRpm, null);
      assert.equal(snap.sensors.gpuTempC, 64.3);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 23. Regression: CLI rejects invalid --port and preserves malformed daemon.json on startup
  await runTest('Daemon CLI rejects invalid --port and does not overwrite malformed daemon.json', async () => {
    const tmp = makeTempDir('cli-config');
    try {
      const cfgPath = path.join(tmp, 'daemon.json');
      const brokenJson = '{ "romDirs": ["/keep/me", }';
      fs.writeFileSync(cfgPath, brokenJson, 'utf8');

      const tsxCli = path.resolve('node_modules', 'tsx', 'dist', 'cli.mjs');
      let portFailed = false;
      try {
        execFileSync(process.execPath, [tsxCli, 'daemon/index.ts', '--port', '80'], { stdio: 'pipe' });
      } catch {
        portFailed = true;
      }
      assert.equal(portFailed, true);

      const child = spawn(
        process.execPath,
        [tsxCli, 'daemon/index.ts', '--config', cfgPath, '--port', '47692'],
        { stdio: 'pipe' }
      );
      try {
        let up = false;
        for (let i = 0; i < 30; i += 1) {
          await new Promise((r) => setTimeout(r, 150));
          try {
            const resp = await fetch('http://127.0.0.1:47692/v1/status');
            if (resp.ok) {
              up = true;
              break;
            }
          } catch {
            // booting
          }
        }
        assert.equal(up, true, 'Daemon should still boot with defaults when daemon.json is malformed');
      } finally {
        child.kill('SIGTERM');
        await new Promise((resolve) => child.once('exit', () => resolve(null)));
      }

      assert.equal(fs.readFileSync(cfgPath, 'utf8'), brokenJson, 'Malformed daemon.json must never be overwritten');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 24. Regression: CheckAvailability rejects directory-as-ROM and disappeared non-Flatpak emulator
  await runTest('SafeGameLauncher checkAvailability rejects directory-as-ROM and missing system emulator binary', () => {
    const tmp = makeTempDir('avail-regress');
    try {
      const cfg = makeBaseConfig(tmp);
      const fakeRomDir = path.join(cfg.romDirs[0].path, 'ps2', 'NotAFile.iso');
      const realRom = path.join(cfg.romDirs[0].path, 'ps2', 'RealGame.iso');
      fs.mkdirSync(fakeRomDir, { recursive: true });
      fs.writeFileSync(realRom, 'iso', 'utf8');

      const launcher = new SafeGameLauncher(makeSilentLogger());
      const baseGame = {
        id: 'rom-ps2-test',
        title: 'Test',
        platformId: 'ps2',
        recordType: 'REAL' as const,
        installState: 'installed' as const,
        availabilityState: 'available' as const,
        sourceId: 'roms-emulator' as const,
        year: 0,
        genre: 'ROM',
        developer: 'PCSX2',
        summaryEs: '',
        summaryEn: '',
        coverVariant: 'monolith' as const,
        coverAccent: '#0EA5FF',
        verificationStatus: 'REAL' as const,
        isDemoData: false,
        installedDemo: false,
        estimatedSizeGb: 0,
        playTimeMinutes: 0,
        lastPlayedIso: null,
        plannedCommand: '',
        region: 'GLOBAL',
        ratingLabel: 'PS2',
        executablePath: fakeRomDir,
        emulatorId: 'pcsx2',
      };

      const dirCheck = launcher.checkAvailability(baseGame, [], cfg);
      assert.equal(dirCheck.available, false);
      assert.equal(dirCheck.launchState, 'invalid_path');

      const missingBinCheck = launcher.checkAvailability(
        { ...baseGame, executablePath: realRom },
        [{ emulatorId: 'pcsx2', installed: true, detectedVersion: '2.0', executablePath: path.join(tmp, 'gone'), source: 'system', reason: 'ok' }],
        cfg
      );
      assert.equal(missingBinCheck.available, false);
      assert.equal(missingBinCheck.launchState, 'missing_emulator');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 25. Phase 2.2: Staging upgrade & failure preservation (missing deps, missing files, skip-copy)
  await runTest('install.sh stages upgrades safely, preserves prior runtime/config/logs on failure, and cleans temp dirs', () => {
    if (process.platform === 'win32') return;
    const tmp = makeTempDir('stage-upgrade');
    const copyCheckout = (dest: string, opts?: { omitTypes?: boolean; omitEsbuild?: boolean }) => {
      fs.mkdirSync(path.join(dest, 'src'), { recursive: true });
      fs.cpSync('daemon', path.join(dest, 'daemon'), { recursive: true });
      if (!opts?.omitTypes) {
        fs.cpSync('src/types', path.join(dest, 'src', 'types'), { recursive: true });
      }
      fs.copyFileSync('package.json', path.join(dest, 'package.json'));
      if (fs.existsSync('package-lock.json')) {
        fs.copyFileSync('package-lock.json', path.join(dest, 'package-lock.json'));
      }
      fs.mkdirSync(path.join(dest, 'node_modules'), { recursive: true });
      const pkgs = opts?.omitEsbuild
        ? ['tsx', 'get-tsconfig', 'resolve-pkg-maps']
        : ['tsx', 'esbuild', '@esbuild', 'get-tsconfig', 'resolve-pkg-maps'];
      for (const pkg of pkgs) {
        if (fs.existsSync(path.join('node_modules', pkg))) {
          fs.cpSync(path.join('node_modules', pkg), path.join(dest, 'node_modules', pkg), { recursive: true });
        }
      }
    };
    const listLeftovers = (parent: string) =>
      fs.existsSync(parent)
        ? fs.readdirSync(parent).filter((n) => n.startsWith('.evo-install-stage.') || n.startsWith('.evo-install-backup.'))
        : [];

    try {
      const checkoutV1 = path.join(tmp, 'checkout-v1');
      const checkoutV2 = path.join(tmp, 'checkout-v2');
      const checkoutNoDeps = path.join(tmp, 'checkout-nodeps');
      const checkoutNoTypes = path.join(tmp, 'checkout-notypes');
      const xdgData = path.join(tmp, 'data');
      const xdgConfig = path.join(tmp, 'config');
      const xdgState = path.join(tmp, 'state');
      const appDir = path.join(xdgData, 'evo-console-os');
      const cfgFile = path.join(xdgConfig, 'evo-console-os', 'daemon.json');
      const logFile = path.join(xdgState, 'evo-console-os', 'daemon.log');
      const env = {
        ...process.env,
        XDG_DATA_HOME: xdgData,
        XDG_CONFIG_HOME: xdgConfig,
        XDG_STATE_HOME: xdgState,
        EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
      };

      // Install v1 with marker
      copyCheckout(checkoutV1);
      fs.writeFileSync(path.join(checkoutV1, 'daemon', 'version-marker.txt'), 'v1-intact', 'utf8');
      execFileSync('bash', [path.join(checkoutV1, 'daemon', 'install.sh')], { env, stdio: 'pipe' });
      assert.equal(fs.readFileSync(path.join(appDir, 'daemon', 'version-marker.txt'), 'utf8'), 'v1-intact');

      // User config and logs created after v1 install
      fs.writeFileSync(cfgFile, '{"custom":true}', 'utf8');
      fs.writeFileSync(logFile, 'boot-log-entry\n', 'utf8');

      // Failed update: missing esbuild in checkout -> v1 runtime, config & logs MUST stay intact
      copyCheckout(checkoutNoDeps, { omitEsbuild: true });
      fs.writeFileSync(path.join(checkoutNoDeps, 'daemon', 'version-marker.txt'), 'broken-nodeps', 'utf8');
      assert.throws(() => execFileSync('bash', [path.join(checkoutNoDeps, 'daemon', 'install.sh')], { env, stdio: 'pipe' }));
      assert.equal(fs.readFileSync(path.join(appDir, 'daemon', 'version-marker.txt'), 'utf8'), 'v1-intact');
      assert.equal(fs.readFileSync(cfgFile, 'utf8'), '{"custom":true}');
      assert.equal(fs.readFileSync(logFile, 'utf8'), 'boot-log-entry\n');
      assert.deepEqual(listLeftovers(xdgData), []);

      // Failed update: missing src/types (staging failure) -> v1 runtime intact, zero leftovers
      copyCheckout(checkoutNoTypes, { omitTypes: true });
      fs.writeFileSync(path.join(checkoutNoTypes, 'daemon', 'version-marker.txt'), 'broken-notypes', 'utf8');
      assert.throws(() => execFileSync('bash', [path.join(checkoutNoTypes, 'daemon', 'install.sh')], { env, stdio: 'pipe' }));
      assert.equal(fs.readFileSync(path.join(appDir, 'daemon', 'version-marker.txt'), 'utf8'), 'v1-intact');
      assert.deepEqual(listLeftovers(xdgData), []);

      // Valid upgrade to v2 with EVO_SKIP_NODE_MODULES_COPY=1 reusing existing v1 node_modules in staging
      copyCheckout(checkoutV2, { omitEsbuild: true });
      fs.writeFileSync(path.join(checkoutV2, 'daemon', 'version-marker.txt'), 'v2-upgraded', 'utf8');
      execFileSync('bash', [path.join(checkoutV2, 'daemon', 'install.sh')], {
        env: { ...env, EVO_SKIP_NODE_MODULES_COPY: '1' },
        stdio: 'pipe',
      });
      assert.equal(fs.readFileSync(path.join(appDir, 'daemon', 'version-marker.txt'), 'utf8'), 'v2-upgraded');
      assert.ok(fs.existsSync(path.join(appDir, 'node_modules', 'esbuild')));
      assert.equal(fs.readFileSync(cfgFile, 'utf8'), '{"custom":true}');
      assert.equal(fs.readFileSync(logFile, 'utf8'), 'boot-log-entry\n');
      assert.deepEqual(listLeftovers(xdgData), []);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 26. Phase 2.2: Real post-swap rollback when activation fails (upgrade & fresh install)
  await runTest('install.sh rolls back APP_DIR and systemd unit on post-swap systemctl failure without fake hooks', () => {
    if (process.platform === 'win32') return;
    const tmp = makeTempDir('rollback');
    const copyCheckout = (dest: string, marker: string) => {
      fs.mkdirSync(path.join(dest, 'src'), { recursive: true });
      fs.cpSync('daemon', path.join(dest, 'daemon'), { recursive: true });
      fs.cpSync('src/types', path.join(dest, 'src', 'types'), { recursive: true });
      fs.copyFileSync('package.json', path.join(dest, 'package.json'));
      fs.mkdirSync(path.join(dest, 'node_modules'), { recursive: true });
      for (const pkg of ['tsx', 'esbuild', '@esbuild', 'get-tsconfig', 'resolve-pkg-maps']) {
        if (fs.existsSync(path.join('node_modules', pkg))) {
          fs.cpSync(path.join('node_modules', pkg), path.join(dest, 'node_modules', pkg), { recursive: true });
        }
      }
      fs.writeFileSync(path.join(dest, 'daemon', 'version-marker.txt'), marker, 'utf8');
    };
    const listLeftovers = (parent: string) =>
      fs.existsSync(parent)
        ? fs.readdirSync(parent).filter((n) => n.startsWith('.evo-install-stage.') || n.startsWith('.evo-install-backup.'))
        : [];

    try {
      const fakeBin = path.join(tmp, 'fake-bin');
      makeExecutable(
        path.join(fakeBin, 'systemctl'),
        '#!/usr/bin/env bash\nif [ "${2:-}" = "enable" ]; then exit 1; fi\nexit 0\n'
      );

      // Case A: Upgrade rollback restores v1 runtime AND v1 unit file
      const checkoutV1 = path.join(tmp, 'checkout-v1');
      const checkoutV2 = path.join(tmp, 'checkout-v2');
      copyCheckout(checkoutV1, 'v1-original');
      copyCheckout(checkoutV2, 'v2-bad-activation');

      const xdgData = path.join(tmp, 'data');
      const xdgConfig = path.join(tmp, 'config');
      const xdgState = path.join(tmp, 'state');
      const appDir = path.join(xdgData, 'evo-console-os');
      const unitFile = path.join(xdgConfig, 'systemd', 'user', 'evo-daemon.service');
      const cfgFile = path.join(xdgConfig, 'evo-console-os', 'daemon.json');
      const logFile = path.join(xdgState, 'evo-console-os', 'daemon.log');
      const baseEnv = { ...process.env, XDG_DATA_HOME: xdgData, XDG_CONFIG_HOME: xdgConfig, XDG_STATE_HOME: xdgState };

      execFileSync('bash', [path.join(checkoutV1, 'daemon', 'install.sh')], {
        env: { ...baseEnv, EVO_SYSTEMD_SKIP_SYSTEMCTL: '1' },
        stdio: 'pipe',
      });
      const v1UnitWithTag = `${fs.readFileSync(unitFile, 'utf8')}# v1-unit-marker\n`;
      fs.writeFileSync(unitFile, v1UnitWithTag, 'utf8');
      fs.writeFileSync(cfgFile, '{"keep":1}', 'utf8');
      fs.writeFileSync(logFile, 'keep-log\n', 'utf8');

      assert.throws(() =>
        execFileSync('bash', [path.join(checkoutV2, 'daemon', 'install.sh')], {
          env: { ...baseEnv, PATH: `${fakeBin}:${process.env.PATH || ''}` },
          stdio: 'pipe',
        })
      );
      assert.equal(fs.readFileSync(path.join(appDir, 'daemon', 'version-marker.txt'), 'utf8'), 'v1-original');
      assert.equal(fs.readFileSync(unitFile, 'utf8'), v1UnitWithTag);
      assert.equal(fs.readFileSync(cfgFile, 'utf8'), '{"keep":1}');
      assert.equal(fs.readFileSync(logFile, 'utf8'), 'keep-log\n');
      assert.deepEqual(listLeftovers(xdgData), []);

      // Case B: Fresh install rollback leaves no APP_DIR and no orphan unit file
      const freshData = path.join(tmp, 'fresh-data');
      const freshConfig = path.join(tmp, 'fresh-config');
      const freshState = path.join(tmp, 'fresh-state');
      assert.throws(() =>
        execFileSync('bash', [path.join(checkoutV2, 'daemon', 'install.sh')], {
          env: {
            ...process.env,
            PATH: `${fakeBin}:${process.env.PATH || ''}`,
            XDG_DATA_HOME: freshData,
            XDG_CONFIG_HOME: freshConfig,
            XDG_STATE_HOME: freshState,
          },
          stdio: 'pipe',
        })
      );
      assert.ok(!fs.existsSync(path.join(freshData, 'evo-console-os')));
      assert.ok(!fs.existsSync(path.join(freshConfig, 'systemd', 'user', 'evo-daemon.service')));
      assert.deepEqual(listLeftovers(freshData), []);

      // Case C: Failure during the swap itself (moving staging -> APP_DIR) restores v1 runtime & unit cleanly
      const realMv = execFileSync('which', ['mv'], { encoding: 'utf8' }).trim();
      const fakeMvBin = path.join(tmp, 'fake-mv-bin');
      makeExecutable(
        path.join(fakeMvBin, 'mv'),
        `#!/usr/bin/env bash
for arg in "$@"; do
  if [[ "$arg" == *".evo-install-stage."* ]]; then
    exit 1
  fi
done
exec "${realMv}" "$@"
`
      );
      assert.throws(() =>
        execFileSync('bash', [path.join(checkoutV2, 'daemon', 'install.sh')], {
          env: {
            ...baseEnv,
            PATH: `${fakeMvBin}:${process.env.PATH || ''}`,
            EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
          },
          stdio: 'pipe',
        })
      );
      assert.equal(fs.readFileSync(path.join(appDir, 'daemon', 'version-marker.txt'), 'utf8'), 'v1-original');
      assert.equal(fs.readFileSync(unitFile, 'utf8'), v1UnitWithTag);
      assert.equal(fs.readFileSync(cfgFile, 'utf8'), '{"keep":1}');
      assert.equal(fs.readFileSync(logFile, 'utf8'), 'keep-log\n');
      assert.deepEqual(listLeftovers(xdgData), []);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // 27. Phase 2.2: Shared path safety guards reject dangerous targets in install.sh and uninstall.sh
  await runTest('path_guard rejects unsafe EVO_APP_DIR targets in both install.sh and uninstall.sh without deleting sentinels', () => {
    if (process.platform === 'win32') return;
    const tmp = makeTempDir('path-guard');
    try {
      const repoRoot = process.cwd();
      const fakeHome = path.join(tmp, 'home');
      const xdgData = path.join(tmp, 'xdg-data');
      const xdgConfig = path.join(tmp, 'xdg-config');
      const xdgState = path.join(tmp, 'xdg-state');
      const realTarget = path.join(tmp, 'real-target');
      const symlinkTarget = path.join(tmp, 'symlink-app');
      const brokenSymlink = path.join(tmp, 'broken-symlink-app');
      const etcSymlink = path.join(tmp, 'link-to-etc');
      const sentinel = path.join(realTarget, 'sentinel.txt');
      const homeSentinel = path.join(fakeHome, 'home-sentinel.txt');
      const siblingSentinel = path.join(xdgData, 'unrelated-user-file.txt');
      fs.mkdirSync(fakeHome, { recursive: true });
      fs.mkdirSync(xdgData, { recursive: true });
      fs.mkdirSync(realTarget, { recursive: true });
      fs.writeFileSync(sentinel, 'do-not-delete', 'utf8');
      fs.writeFileSync(homeSentinel, 'keep-home', 'utf8');
      fs.writeFileSync(siblingSentinel, 'keep-sibling', 'utf8');
      fs.symlinkSync(realTarget, symlinkTarget);
      fs.symlinkSync(path.join(tmp, 'does-not-exist'), brokenSymlink);
      fs.symlinkSync('/etc', etcSymlink);

      const unsafeDirs = [
        '   ',
        '/',
        fakeHome,
        path.dirname(fakeHome), // ancestor of HOME
        xdgData,
        repoRoot,
        path.dirname(repoRoot), // ancestor of checkout
        path.join(repoRoot, 'daemon'),
        path.join(repoRoot, 'daemon', '..'), // dotdot resolving to checkout
        '/etc/evo-test',
        path.join(etcSymlink, 'evo-test'), // symlink resolving into critical /etc
        symlinkTarget,
        brokenSymlink,
      ];

      for (const script of ['daemon/install.sh', 'daemon/uninstall.sh']) {
        for (const badDir of unsafeDirs) {
          let failed = false;
          try {
            execFileSync('bash', [script], {
              env: {
                ...process.env,
                HOME: fakeHome,
                XDG_DATA_HOME: xdgData,
                XDG_CONFIG_HOME: xdgConfig,
                XDG_STATE_HOME: xdgState,
                EVO_APP_DIR: badDir,
                EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
              },
              stdio: 'pipe',
            });
          } catch {
            failed = true;
          }
          assert.equal(failed, true, `${script} should reject unsafe EVO_APP_DIR="${badDir}"`);
        }

        // Calling from inside target dir itself must also be rejected
        let failedCwd = false;
        try {
          execFileSync('bash', [path.resolve(script)], {
            cwd: realTarget,
            env: {
              ...process.env,
              HOME: fakeHome,
              XDG_DATA_HOME: xdgData,
              XDG_CONFIG_HOME: xdgConfig,
              XDG_STATE_HOME: xdgState,
              EVO_APP_DIR: realTarget,
              EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
            },
            stdio: 'pipe',
          });
        } catch {
          failedCwd = true;
        }
        assert.equal(failedCwd, true, `${script} should reject EVO_APP_DIR equal to caller CWD`);
      }

      // All sentinels must remain untouched
      assert.equal(fs.readFileSync(sentinel, 'utf8'), 'do-not-delete');
      assert.equal(fs.readFileSync(homeSentinel, 'utf8'), 'keep-home');
      assert.equal(fs.readFileSync(siblingSentinel, 'utf8'), 'keep-sibling');

      // Legitimate install + normal uninstall preserves config, logs & unrelated sibling file
      const safeAppDir = path.join(xdgData, 'evo-console-os');
      const cfgFile = path.join(xdgConfig, 'evo-console-os', 'daemon.json');
      const logFile = path.join(xdgState, 'evo-console-os', 'daemon.log');
      const safeEnv = {
        ...process.env,
        HOME: fakeHome,
        XDG_DATA_HOME: xdgData,
        XDG_CONFIG_HOME: xdgConfig,
        XDG_STATE_HOME: xdgState,
        EVO_APP_DIR: safeAppDir,
        EVO_SYSTEMD_SKIP_SYSTEMCTL: '1',
      };
      execFileSync('bash', ['daemon/install.sh'], { env: safeEnv, stdio: 'pipe' });
      fs.writeFileSync(cfgFile, '{"preserved":true}', 'utf8');
      fs.writeFileSync(logFile, 'preserved-log\n', 'utf8');
      execFileSync('bash', ['daemon/uninstall.sh'], { env: safeEnv, stdio: 'pipe' });
      assert.ok(!fs.existsSync(safeAppDir));
      assert.equal(fs.readFileSync(cfgFile, 'utf8'), '{"preserved":true}');
      assert.equal(fs.readFileSync(logFile, 'utf8'), 'preserved-log\n');
      assert.equal(fs.readFileSync(siblingSentinel, 'utf8'), 'keep-sibling');

      // --purge removes config & logs while keeping unrelated sibling file untouched
      execFileSync('bash', ['daemon/uninstall.sh', '--purge'], { env: safeEnv, stdio: 'pipe' });
      assert.ok(!fs.existsSync(cfgFile));
      assert.ok(!fs.existsSync(logFile));
      assert.equal(fs.readFileSync(siblingSentinel, 'utf8'), 'keep-sibling');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nDaemon test summary: ${passed}/${results.length} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

void main();
