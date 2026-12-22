import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Verifies a resolved path remains strictly inside an allowed base directory
 * (or equals the base directory when allowExact is true).
 */
export function isPathInsideBase(
  candidatePath: string,
  baseDir: string,
  allowExact = false
): boolean {
  const resolvedCandidate = path.resolve(candidatePath);
  const resolvedBase = path.resolve(baseDir);
  if (allowExact && resolvedCandidate === resolvedBase) return true;
  const prefix = resolvedBase.endsWith(path.sep) ? resolvedBase : `${resolvedBase}${path.sep}`;
  return resolvedCandidate.startsWith(prefix);
}

export function safeStatSync(targetPath: string): fs.Stats | null {
  try {
    return fs.statSync(targetPath);
  } catch {
    return null;
  }
}

export function safeExistsSync(targetPath: string): boolean {
  try {
    return fs.existsSync(targetPath);
  } catch {
    return false;
  }
}

export function safeReadTextSync(targetPath: string): string | null {
  try {
    return fs.readFileSync(targetPath, 'utf8');
  } catch {
    return null;
  }
}

export function safeReadJsonSync(targetPath: string): unknown | null {
  const raw = safeReadTextSync(targetPath);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function safeReadDirSync(dirPath: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

export function isExecutableFileSync(filePath: string): boolean {
  const stat = safeStatSync(filePath);
  if (!stat || !stat.isFile()) return false;
  if (process.platform === 'win32') {
    return true;
  }
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Minimal iterative Valve VDF/ACF parser (immune to regex backtracking).
 * Produces nested objects with lowercase keys for consistent lookup.
 */
export interface VdfObject {
  [key: string]: string | VdfObject;
}

export function parseVdf(content: string): VdfObject {
  const tokens: string[] = [];
  let i = 0;
  const len = content.length;

  while (i < len) {
    const ch = content[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }
    if (ch === '/' && content[i + 1] === '/') {
      while (i < len && content[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '{' || ch === '}') {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (ch === '"') {
      i += 1;
      let str = '';
      while (i < len && content[i] !== '"') {
        if (content[i] === '\\' && i + 1 < len) {
          const next = content[i + 1];
          if (next === 'n') str += '\n';
          else if (next === 't') str += '\t';
          else str += next;
          i += 2;
        } else {
          str += content[i];
          i += 1;
        }
      }
      if (i < len && content[i] === '"') i += 1;
      tokens.push(str);
      continue;
    }
    // Unquoted token
    let str = '';
    while (
      i < len &&
      content[i] !== ' ' &&
      content[i] !== '\t' &&
      content[i] !== '\r' &&
      content[i] !== '\n' &&
      content[i] !== '{' &&
      content[i] !== '}'
    ) {
      str += content[i];
      i += 1;
    }
    if (str) tokens.push(str);
  }

  const root: VdfObject = {};
  const stack: VdfObject[] = [root];
  let idx = 0;

  while (idx < tokens.length) {
    const tok = tokens[idx];
    idx += 1;
    if (tok === '}') {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (tok === '{') continue;

    const current = stack[stack.length - 1];
    const next = tokens[idx];
    if (next === '{') {
      idx += 1;
      const child: VdfObject = {};
      current[tok.toLowerCase()] = child;
      stack.push(child);
    } else if (next !== undefined && next !== '}') {
      idx += 1;
      current[tok.toLowerCase()] = next;
    }
  }

  return root;
}

/**
 * Simple indentation-based YAML subset parser for Lutris game configs (`*.yml`).
 */
export function parseSimpleYaml(content: string): Record<string, Record<string, string> | string> {
  const result: Record<string, Record<string, string> | string> = {};
  let currentSection: string | null = null;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;

    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }

    if (indent === 0) {
      if (val === '') {
        currentSection = key;
        if (!result[key] || typeof result[key] === 'string') {
          result[key] = {};
        }
      } else {
        currentSection = null;
        result[key] = val;
      }
    } else if (currentSection) {
      const section = result[currentSection];
      if (section && typeof section === 'object') {
        section[key] = val;
      }
    }
  }

  return result;
}

/**
 * Parses a FreeDesktop `.desktop` file's `[Desktop Entry]` section safely.
 */
export function parseDesktopEntry(content: string): Record<string, string> {
  const entry: Record<string, string> = {};
  let inDesktopEntry = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      inDesktopEntry = line === '[Desktop Entry]';
      continue;
    }
    if (!inDesktopEntry) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (!(key in entry)) {
      entry[key] = val;
    }
  }

  return entry;
}

export function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

export function stableEntitySlug(input: string): string {
  const slug = slugifyId(input);
  if (slug) return slug;
  const digest = createHash('sha256').update(input).digest('hex').slice(0, 12);
  return `item-${digest}`;
}

export function titleFromFilename(filePath: string): string {
  const base = path.basename(filePath, path.extname(filePath));
  return base
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || path.basename(filePath);
}

export function bytesToGb(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Number((bytes / (1024 * 1024 * 1024)).toFixed(2));
}

export interface DesktopExecContext {
  name?: string;
  icon?: string;
  desktopFilePath?: string;
}

export interface ParsedDesktopExec {
  executable: string;
  args: string[];
}

const OMIT_FIELD_CODES = new Set(['%f', '%F', '%u', '%U']);
const DEPRECATED_FIELD_CODES = new Set(['%d', '%D', '%n', '%N', '%v', '%m']);

/**
 * Expands FreeDesktop field codes inside a single parsed argument token.
 * - Returns `null` to omit the argument (e.g., %f/%F/%u/%U when no input is supplied).
 * - Returns `string[]` for valid expansions (e.g., %i -> ['--icon', icon]).
 * - Returns `'INVALID'` for unknown or malformed `%` sequences.
 */
function expandDesktopFieldCodes(
  rawArg: string,
  context: DesktopExecContext
): string[] | null | 'INVALID' {
  // Handle standalone field codes directly so %i produces two separate argv entries
  if (OMIT_FIELD_CODES.has(rawArg) || DEPRECATED_FIELD_CODES.has(rawArg)) {
    return null;
  }
  if (rawArg === '%i') {
    const icon = context.icon?.trim();
    return icon ? ['--icon', icon] : null;
  }
  if (rawArg === '%c') {
    const name = context.name?.trim();
    return name ? [name] : null;
  }
  if (rawArg === '%k') {
    const filePath = context.desktopFilePath?.trim();
    return filePath ? [filePath] : null;
  }

  let out = '';
  let i = 0;
  let removedCode = false;

  while (i < rawArg.length) {
    const ch = rawArg[i];
    if (ch !== '%') {
      out += ch;
      i += 1;
      continue;
    }

    if (i + 1 >= rawArg.length) {
      // Trailing lone '%' is malformed
      return 'INVALID';
    }

    const code = rawArg.slice(i, i + 2);
    i += 2;

    if (code === '%%') {
      out += '%';
    } else if (code === '%c') {
      const name = context.name?.trim();
      if (name) out += name;
      else removedCode = true;
    } else if (code === '%k') {
      const filePath = context.desktopFilePath?.trim();
      if (filePath) out += filePath;
      else removedCode = true;
    } else if (OMIT_FIELD_CODES.has(code) || DEPRECATED_FIELD_CODES.has(code)) {
      removedCode = true;
    } else if (code === '%i') {
      // %i is only meaningful as a standalone token per FreeDesktop spec
      return 'INVALID';
    } else {
      // Unknown field code
      return 'INVALID';
    }
  }

  if (out.length === 0 && removedCode) {
    return null;
  }
  return [out];
}

/**
 * Parses a FreeDesktop `.desktop` Exec= line following the Desktop Entry Specification:
 * - Double quotes group arguments with spaces; only `\"`, `` \` ``, `\$`, `\\` are unescaped inside double quotes.
 * - Single quotes are LITERAL characters (NOT special delimiters per FreeDesktop spec).
 * - No shell variable expansion or command substitution is ever performed.
 * - Expands `%i`, `%c`, `%k`, `%%` and omits `%f`, `%F`, `%u`, `%U` when no file/URI is passed.
 * - Rejects malformed quotes, unknown field codes, and field codes inside `argv[0]`.
 */
export function parseDesktopExec(
  execLine: string,
  context: DesktopExecContext = {}
): ParsedDesktopExec | null {
  const input = execLine.trim();
  if (!input) return null;

  const rawTokens: string[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    while (i < len && (input[i] === ' ' || input[i] === '\t')) i += 1;
    if (i >= len) break;

    let token = '';
    let inDoubleQuote = false;
    let hadContent = false;

    while (i < len) {
      const ch = input[i];
      if (inDoubleQuote) {
        if (ch === '\\' && i + 1 < len) {
          const next = input[i + 1];
          if (next === '"' || next === '`' || next === '$' || next === '\\') {
            token += next;
            i += 2;
            continue;
          }
          // Preserve literal backslash for non-special escapes inside double quotes
          token += '\\';
          i += 1;
          continue;
        }
        if (ch === '"') {
          inDoubleQuote = false;
          i += 1;
          continue;
        }
        token += ch;
        i += 1;
      } else {
        if (ch === ' ' || ch === '\t') break;
        if (ch === '"') {
          inDoubleQuote = true;
          hadContent = true;
          i += 1;
          continue;
        }
        if (ch === '\\' && i + 1 < len) {
          token += input[i + 1];
          hadContent = true;
          i += 2;
          continue;
        }
        // Single quotes and '$' / '`' are preserved literally per FreeDesktop rules (no shell)
        token += ch;
        hadContent = true;
        i += 1;
      }
    }

    if (inDoubleQuote) {
      // Unterminated double quote in malformed .desktop Exec line
      return null;
    }
    if (token.length > 0 || hadContent) {
      rawTokens.push(token);
    }
  }

  if (rawTokens.length === 0) return null;

  const [rawExecutable, ...rest] = rawTokens;
  if (!rawExecutable || rawExecutable.trim().length === 0) return null;

  // Reject unescaped field codes in argv[0]; allow literal '%%' -> '%'
  let executable = '';
  for (let idx = 0; idx < rawExecutable.length; idx += 1) {
    if (rawExecutable[idx] === '%') {
      if (rawExecutable[idx + 1] === '%') {
        executable += '%';
        idx += 1;
      } else {
        return null;
      }
    } else {
      executable += rawExecutable[idx];
    }
  }

  const args: string[] = [];
  for (const rawArg of rest) {
    const expanded = expandDesktopFieldCodes(rawArg, context);
    if (expanded === 'INVALID') {
      return null;
    }
    if (expanded !== null) {
      args.push(...expanded);
    }
  }

  return { executable: executable.trim(), args };
}

/**
 * Resolves a command name or path to a verified executable file on disk.
 * - Absolute paths are checked directly for existence and execute permission.
 * - Relative paths containing `/` (or `\\`) are resolved against `cwd` if supplied.
 * - Bare command names are searched across `pathDirs` (or `process.env.PATH`).
 */
export function resolveExecutablePath(
  command: string,
  options?: { pathDirs?: string[]; cwd?: string }
): string | null {
  const trimmed = command.trim();
  if (!trimmed) return null;

  const hasSeparator = trimmed.includes('/') || (process.platform === 'win32' && trimmed.includes('\\'));
  if (path.isAbsolute(trimmed)) {
    const resolved = path.resolve(trimmed);
    return isExecutableFileSync(resolved) ? resolved : null;
  }

  if (hasSeparator) {
    if (!options?.cwd) return null;
    const resolved = path.resolve(options.cwd, trimmed);
    return isExecutableFileSync(resolved) ? resolved : null;
  }

  const dirs =
    options?.pathDirs ??
    (process.env.PATH || '')
      .split(path.delimiter)
      .map((d) => d.trim())
      .filter(Boolean);
  const extensions = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];

  for (const dir of dirs) {
    const stat = safeStatSync(dir);
    if (!stat || !stat.isDirectory()) continue;
    for (const ext of extensions) {
      const candidate = path.resolve(dir, `${trimmed}${ext}`);
      if (isExecutableFileSync(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}
