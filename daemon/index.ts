import fs from 'node:fs';
import { getDefaultConfigPath, loadDaemonConfig, saveDaemonConfig } from './config.ts';
import { DaemonLogger } from './logger.ts';
import { EvoDaemonServer } from './server.ts';

interface CliArgs {
  configPath: string;
  portOverride: number | null;
  command: 'serve' | 'status' | 'diagnostics' | 'rescan';
}

function parseArgs(argv: string[]): CliArgs {
  let configPath = getDefaultConfigPath();
  let portOverride: number | null = null;
  let command: CliArgs['command'] = 'serve';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--status') command = 'status';
    else if (arg === '--diagnostics') command = 'diagnostics';
    else if (arg === '--rescan') command = 'rescan';
    else if (arg === '--config') {
      const next = argv[i + 1];
      if (!next || !next.trim()) {
        throw new Error('La opción --config requiere una ruta válida.');
      }
      configPath = next;
      i += 1;
    } else if (arg === '--port') {
      const rawPort = argv[i + 1];
      if (!rawPort || !/^\d+$/.test(rawPort)) {
        throw new Error(`Puerto inválido para --port: "${rawPort ?? ''}". Debe ser un entero entre 1024 y 65535.`);
      }
      const parsed = Number.parseInt(rawPort, 10);
      if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
        throw new Error(`Puerto fuera de rango para --port: ${parsed}. Debe estar entre 1024 y 65535.`);
      }
      portOverride = parsed;
      i += 1;
    }
  }

  return { configPath, portOverride, command };
}

async function queryDaemon(baseUrl: string, route: string, method: 'GET' | 'POST' = 'GET'): Promise<void> {
  try {
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: { Accept: 'application/json' },
    });
    const text = await response.text();
    if (!response.ok) {
      console.error(`HTTP ${response.status}: ${text}`);
      process.exitCode = 1;
      return;
    }
    try {
      console.log(JSON.stringify(JSON.parse(text), null, 2));
    } catch {
      console.log(text);
    }
  } catch (err) {
    console.error(
      `No se pudo contactar el daemon EVO en ${baseUrl}: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  let args: CliArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[EVO] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
    return;
  }

  const config = loadDaemonConfig(args.configPath);
  if (args.portOverride !== null) {
    config.port = args.portOverride;
  }
  const baseUrl = `http://${config.host === '::1' ? '[::1]' : config.host}:${config.port}`;

  if (args.command === 'status') {
    await queryDaemon(baseUrl, '/v1/status');
    return;
  }
  if (args.command === 'diagnostics') {
    await queryDaemon(baseUrl, '/v1/diagnostics');
    return;
  }
  if (args.command === 'rescan') {
    await queryDaemon(baseUrl, '/v1/games/rescan', 'POST');
    return;
  }

  // Create default config ONLY when absent so a hand-edited malformed file is never silently wiped
  try {
    if (!fs.existsSync(args.configPath)) {
      saveDaemonConfig(config, args.configPath);
    }
  } catch {
    // Non-fatal if config path is read-only
  }

  const logger = new DaemonLogger({ logFilePath: config.logFilePath });
  const daemon = new EvoDaemonServer({
    config,
    configPath: args.configPath,
    logger,
    persistConfig: true,
  });

  await daemon.start(true);

  const shutdown = async (signal: string) => {
    logger.info('main', `Recibida señal ${signal}, cerrando daemon...`);
    await daemon.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
