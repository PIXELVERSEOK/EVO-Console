import fs from 'node:fs';
import path from 'node:path';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface DaemonLogEntry {
  timestampIso: string;
  level: LogLevel;
  scope: string;
  message: string;
}

export class DaemonLogger {
  private readonly logFilePath: string | null;
  private readonly recent: DaemonLogEntry[] = [];
  private readonly maxRecent: number;
  private readonly silent: boolean;

  constructor(options?: { logFilePath?: string | null; maxRecent?: number; silent?: boolean }) {
    this.logFilePath = options?.logFilePath ?? null;
    this.maxRecent = options?.maxRecent ?? 100;
    this.silent = options?.silent ?? false;
  }

  public log(level: LogLevel, scope: string, message: string): void {
    const entry: DaemonLogEntry = {
      timestampIso: new Date().toISOString(),
      level,
      scope,
      message,
    };
    this.recent.push(entry);
    if (this.recent.length > this.maxRecent) {
      this.recent.shift();
    }

    const line = `[${entry.timestampIso}] [${entry.level}] [${entry.scope}] ${entry.message}`;

    if (!this.silent) {
      if (level === 'ERROR') {
        console.error(line);
      } else if (level === 'WARN') {
        console.warn(line);
      } else {
        console.log(line);
      }
    }

    if (this.logFilePath) {
      try {
        fs.mkdirSync(path.dirname(this.logFilePath), { recursive: true });
        fs.appendFileSync(this.logFilePath, `${line}\n`, 'utf8');
      } catch {
        // Ignore filesystem logging failures so the daemon stays responsive
      }
    }
  }

  public info(scope: string, message: string): void {
    this.log('INFO', scope, message);
  }

  public warn(scope: string, message: string): void {
    this.log('WARN', scope, message);
  }

  public error(scope: string, message: string): void {
    this.log('ERROR', scope, message);
  }

  public getRecentEntries(limit = 30): DaemonLogEntry[] {
    return this.recent.slice(-limit);
  }

  public getLogFilePath(): string | null {
    return this.logFilePath;
  }
}
