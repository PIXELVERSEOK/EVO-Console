import path from 'node:path';
import type { GameItem } from '../../src/types/evo.ts';
import type { GameSourceDescriptor } from '../../src/types/platform.ts';
import {
  isExecutableFileSync,
  isPathInsideBase,
  parseSimpleYaml,
  safeReadDirSync,
  safeReadTextSync,
  safeStatSync,
  stableEntitySlug,
} from '../fsUtils.ts';
import type { DaemonGameProvider, DaemonScanContext, ProviderScanResult } from './types.ts';

function readTopString(doc: Record<string, Record<string, string> | string>, key: string): string | null {
  const val = doc[key];
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

function readSectionString(
  doc: Record<string, Record<string, string> | string>,
  section: string,
  key: string
): string | null {
  const sec = doc[section];
  if (!sec || typeof sec !== 'object') return null;
  const val = sec[key];
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

export class LutrisProvider implements DaemonGameProvider {
  public readonly id = 'lutris' as const;

  public async scan(ctx: DaemonScanContext): Promise<ProviderScanResult> {
    const existingRoots = ctx.config.lutrisDirs
      .map((d) => path.resolve(d))
      .filter((d) => {
        const st = safeStatSync(d);
        return Boolean(st && st.isDirectory());
      });

    if (existingRoots.length === 0) {
      const source: GameSourceDescriptor = {
        id: 'lutris',
        label: 'Lutris',
        kind: 'pc_launcher',
        status: 'not_detected',
        gameCount: 0,
        installedCount: 0,
        supportsInstallCheck: true,
        supportsLaunch: true,
        reason: 'No se encontró instalación de Lutris nativa ni Flatpak en las rutas configuradas.',
      };
      return { source, games: [] };
    }

    const byId = new Map<string, GameItem>();

    for (const root of existingRoots) {
      const gamesDir = path.join(root, 'games');
      const entries = safeReadDirSync(gamesDir).sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of entries) {
        if (!entry.isFile()) continue;
        if (!entry.name.endsWith('.yml') && !entry.name.endsWith('.yaml')) continue;

        const ymlPath = path.join(gamesDir, entry.name);
        const raw = safeReadTextSync(ymlPath);
        if (!raw) continue;

        const doc = parseSimpleYaml(raw);
        const baseName = path.basename(entry.name, path.extname(entry.name));
        // Lutris typically names files `<slug>-<timestamp>.yml`
        const fallbackSlug = baseName.replace(/-\d{8,}$/, '');
        const slug = readTopString(doc, 'slug') || fallbackSlug;
        const name = readTopString(doc, 'name') || slug.replace(/[-_]+/g, ' ');
        const runner = readTopString(doc, 'runner') || 'linux';
        const exeRaw = readSectionString(doc, 'game', 'exe');
        const workingDirRaw = readSectionString(doc, 'game', 'working_dir');

        let resolvedExe: string | null = null;
        let isInstalled = false;

        if (exeRaw) {
          const candidate =
            !path.isAbsolute(exeRaw) && workingDirRaw
              ? path.resolve(workingDirRaw, exeRaw)
              : path.resolve(exeRaw);
          if (!path.isAbsolute(exeRaw) && workingDirRaw && !isPathInsideBase(candidate, workingDirRaw, true)) {
            resolvedExe = null;
            isInstalled = false;
          } else {
            resolvedExe = candidate;
            const exeStat = safeStatSync(candidate);
            if (runner.toLowerCase() === 'linux') {
              isInstalled = isExecutableFileSync(candidate);
            } else {
              // Wine/Windows executables do not carry +x on Linux, but must still be real files
              isInstalled = Boolean(exeStat && exeStat.isFile());
            }
          }
        } else if (workingDirRaw) {
          const candidateDir = path.resolve(workingDirRaw);
          const dirStat = safeStatSync(candidateDir);
          resolvedExe = candidateDir;
          isInstalled = Boolean(dirStat && dirStat.isDirectory());
        }

        const id = `lutris-${stableEntitySlug(slug)}`;
        const existing = byId.get(id);
        if (existing && (existing.installState === 'installed' || !isInstalled)) continue;

        byId.set(id, {
          id,
          title: name,
          platformId: 'pc',
          recordType: 'REAL',
          installState: isInstalled ? 'installed' : 'not_installed',
          availabilityState: isInstalled ? 'available' : 'missing_files',
          sourceId: 'lutris',
          year: 0,
          genre: 'PC',
          developer: `Lutris (${runner})`,
          summaryEs: isInstalled
            ? `Configuración Lutris verificada (${runner}).`
            : `Configuración Lutris encontrada (${runner}), pero la ruta del ejecutable no existe.`,
          summaryEn: isInstalled
            ? `Verified Lutris YAML configuration (${runner}).`
            : `Lutris YAML configuration found (${runner}), but executable path is missing.`,
          coverVariant: 'monolith',
          coverAccent: '#F5E100',
          verificationStatus: 'REAL',
          isDemoData: false,
          installedDemo: false,
          estimatedSizeGb: 0,
          playTimeMinutes: 0,
          lastPlayedIso: null,
          plannedCommand: `lutris:rungame/${slug}`,
          region: 'GLOBAL',
          ratingLabel: 'LUTRIS',
          externalId: slug,
          executablePath: resolvedExe,
          emulatorId: null,
          originLabel: `Lutris (${runner})`,
        });
      }
    }

    const games = Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
    const installedCount = games.filter((g) => g.installState === 'installed').length;
    ctx.logger.info('lutris', `Rutas: ${existingRoots.length} · configs YAML: ${games.length} (${installedCount} instaladas).`);

    const source: GameSourceDescriptor = {
      id: 'lutris',
      label: 'Lutris',
      kind: 'pc_launcher',
      status: 'available',
      gameCount: games.length,
      installedCount,
      supportsInstallCheck: true,
      supportsLaunch: true,
      reason: `Lutris detectado vía archivos YAML locales (${installedCount} instalado(s)). Nota: pga.db SQLite no se consulta en 0.1.`,
    };
    return { source, games };
  }
}
