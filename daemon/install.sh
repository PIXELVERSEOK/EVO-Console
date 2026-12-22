#!/usr/bin/env bash
set -euo pipefail

# Unified, reproducible, autonomous installer for EVO Linux Daemon (unprivileged systemd --user service)
# Uses staging + validation + backup + atomic swap + automatic rollback on failure.
CALLER_PWD="$PWD"
SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -P "$SCRIPT_DIR/.." && pwd -P)"
TEMPLATE_FILE="$SCRIPT_DIR/systemd/evo-daemon.service"
PATH_GUARD_FILE="$SCRIPT_DIR/path_guard.sh"

if [ ! -f "$PATH_GUARD_FILE" ]; then
  echo "[EVO] ERROR: No se encontró el validador de rutas: $PATH_GUARD_FILE" >&2
  exit 1
fi
# shellcheck source=path_guard.sh
source "$PATH_GUARD_FILE"

RAW_APP_DIR="${EVO_APP_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/evo-console-os}"
APP_DIR="$(evo_validate_app_dir "$RAW_APP_DIR" "$REPO_ROOT" "$SCRIPT_DIR" "$CALLER_PWD")"

UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_FILE="$UNIT_DIR/evo-daemon.service"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/evo-console-os"
CONFIG_FILE="$CONFIG_DIR/daemon.json"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/evo-console-os"
LOG_FILE="$STATE_DIR/daemon.log"

MIN_NODE_VERSION="20.19.0"

if [ ! -f "$TEMPLATE_FILE" ]; then
  echo "[EVO] ERROR: No se encontró la plantilla systemd: $TEMPLATE_FILE" >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[EVO] ERROR: Node.js (>= $MIN_NODE_VERSION) no está instalado." >&2
  exit 1
fi

NODE_BIN="$(command -v node)"
NODE_VERSION_RAW="$("$NODE_BIN" -v 2>/dev/null || true)"
NODE_VERSION="${NODE_VERSION_RAW#v}"

# Require a strictly stable X.Y.Z version >= 20.19.0 (reject prerelease suffixes like -rc.1/-beta.1 and malformed strings)
if ! [[ "$NODE_VERSION" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "[EVO] ERROR: Versión de Node.js no estable o inválida detectada: '$NODE_VERSION_RAW'. Se requiere una versión estable >= v$MIN_NODE_VERSION (no se admiten prerelease)." >&2
  exit 1
fi

NODE_MAJOR="${BASH_REMATCH[1]}"
NODE_MINOR="${BASH_REMATCH[2]}"
NODE_PATCH="${BASH_REMATCH[3]}"
REQ_MAJOR=20
REQ_MINOR=19
REQ_PATCH=0

VERSION_OK=0
if [ "$NODE_MAJOR" -gt "$REQ_MAJOR" ]; then
  VERSION_OK=1
elif [ "$NODE_MAJOR" -eq "$REQ_MAJOR" ]; then
  if [ "$NODE_MINOR" -gt "$REQ_MINOR" ]; then
    VERSION_OK=1
  elif [ "$NODE_MINOR" -eq "$REQ_MINOR" ] && [ "$NODE_PATCH" -ge "$REQ_PATCH" ]; then
    VERSION_OK=1
  fi
fi

if [ "$VERSION_OK" -ne 1 ]; then
  echo "[EVO] ERROR: Node.js v$NODE_VERSION detectado. Se requiere una versión estable >= v$MIN_NODE_VERSION." >&2
  exit 1
fi

echo "[EVO] Node.js v$NODE_VERSION cumple el requisito mínimo (>= v$MIN_NODE_VERSION)."

APP_PARENT="$(dirname -- "$APP_DIR")"
mkdir -p "$APP_PARENT" "$UNIT_DIR" "$CONFIG_DIR" "$STATE_DIR"

STAGE_DIR=""
BACKUP_DIR=""
UNIT_TEMP=""
UNIT_BACKUP=""
UNIT_REPLACED=0
SWAPPED=0
INSTALL_COMMITTED=0

cleanup_on_exit() {
  local rc=$?
  set +e

  if [ "$rc" -ne 0 ] && [ "$INSTALL_COMMITTED" -ne 1 ]; then
    if [ "$SWAPPED" -eq 1 ]; then
      echo "[EVO] ERROR: Falló la instalación tras el reemplazo; revirtiendo al runtime anterior..." >&2
      rm -rf -- "$APP_DIR"
      if [ -n "$BACKUP_DIR" ] && [ -e "$BACKUP_DIR" ]; then
        if mv -- "$BACKUP_DIR" "$APP_DIR"; then
          echo "[EVO] Rollback completado: instalación anterior restaurada en $APP_DIR." >&2
          BACKUP_DIR=""
        else
          echo "[EVO] ERROR CRÍTICO: No se pudo restaurar $BACKUP_DIR -> $APP_DIR." >&2
        fi
      fi
    fi

    if [ "$UNIT_REPLACED" -eq 1 ]; then
      if [ -n "$UNIT_BACKUP" ] && [ -f "$UNIT_BACKUP" ]; then
        mv -f -- "$UNIT_BACKUP" "$UNIT_FILE" >/dev/null 2>&1 || true
        UNIT_BACKUP=""
      else
        rm -f -- "$UNIT_FILE" >/dev/null 2>&1 || true
      fi
    elif [ -n "$UNIT_BACKUP" ] && [ -e "$UNIT_BACKUP" ]; then
      rm -f -- "$UNIT_BACKUP" >/dev/null 2>&1 || true
      UNIT_BACKUP=""
    fi
  fi

  if [ -n "$STAGE_DIR" ] && [ -e "$STAGE_DIR" ]; then
    rm -rf -- "$STAGE_DIR"
  fi
  if [ -n "$UNIT_TEMP" ] && [ -e "$UNIT_TEMP" ]; then
    rm -f -- "$UNIT_TEMP"
  fi
  if [ "$INSTALL_COMMITTED" -eq 1 ]; then
    if [ -n "$BACKUP_DIR" ] && [ -e "$BACKUP_DIR" ]; then
      rm -rf -- "$BACKUP_DIR"
    fi
    if [ -n "$UNIT_BACKUP" ] && [ -e "$UNIT_BACKUP" ]; then
      rm -f -- "$UNIT_BACKUP"
    fi
  fi
  exit "$rc"
}
trap cleanup_on_exit EXIT INT TERM

echo "[EVO] Preparando staging temporal en $APP_PARENT"
STAGE_DIR="$(mktemp -d "$APP_PARENT/.evo-install-stage.XXXXXX")"
mkdir -p "$STAGE_DIR/daemon" "$STAGE_DIR/src"

cp -a "$REPO_ROOT/daemon/." "$STAGE_DIR/daemon/"
cp -a "$REPO_ROOT/src/types" "$STAGE_DIR/src/types"
cp -a "$REPO_ROOT/package.json" "$STAGE_DIR/package.json"
if [ -f "$REPO_ROOT/package-lock.json" ]; then
  cp -a "$REPO_ROOT/package-lock.json" "$STAGE_DIR/package-lock.json"
fi

# Preserve executable bits on staged installer/uninstaller scripts
chmod +x "$STAGE_DIR/daemon/install.sh" "$STAGE_DIR/daemon/uninstall.sh"

# Required runtime packages for tsx inside the autonomous installation directory
REQUIRED_PKGS=(tsx esbuild)

if [ "${EVO_SKIP_NODE_MODULES_COPY:-0}" = "1" ]; then
  # Reuse existing destination node_modules safely in staging WITHOUT destroying $APP_DIR
  if [ -d "$APP_DIR/node_modules" ]; then
    cp -a "$APP_DIR/node_modules" "$STAGE_DIR/node_modules"
  fi
else
  mkdir -p "$STAGE_DIR/node_modules"
  for pkg in tsx esbuild @esbuild get-tsconfig resolve-pkg-maps; do
    if [ -e "$REPO_ROOT/node_modules/$pkg" ]; then
      cp -a "$REPO_ROOT/node_modules/$pkg" "$STAGE_DIR/node_modules/"
    fi
  done
fi

# Validate ALL required source files, executables, and runtime dependencies inside $STAGE_DIR BEFORE touching $APP_DIR
REQUIRED_FILES=(
  "daemon/index.ts"
  "daemon/server.ts"
  "daemon/path_guard.sh"
  "daemon/uninstall.sh"
  "daemon/systemd/evo-daemon.service"
  "src/types/evo.ts"
  "src/types/platform.ts"
  "package.json"
)
MISSING_FILES=()
for rel_file in "${REQUIRED_FILES[@]}"; do
  if [ ! -f "$STAGE_DIR/$rel_file" ]; then
    MISSING_FILES+=("$rel_file")
  fi
done
if [ "${#MISSING_FILES[@]}" -gt 0 ]; then
  echo "[EVO] ERROR: Staging incompleto (faltan archivos: ${MISSING_FILES[*]}). La instalación anterior no fue modificada." >&2
  exit 1
fi

if [ ! -x "$STAGE_DIR/daemon/uninstall.sh" ] || [ ! -x "$STAGE_DIR/daemon/install.sh" ]; then
  echo "[EVO] ERROR: Los scripts del runtime en staging no tienen permisos de ejecución. La instalación anterior no fue modificada." >&2
  exit 1
fi

MISSING_PKGS=()
for pkg in "${REQUIRED_PKGS[@]}"; do
  if [ ! -e "$STAGE_DIR/node_modules/$pkg" ]; then
    MISSING_PKGS+=("$pkg")
  fi
done

STAGE_TSX_CLI="$STAGE_DIR/node_modules/tsx/dist/cli.mjs"
if [ "${#MISSING_PKGS[@]}" -gt 0 ] || [ ! -f "$STAGE_TSX_CLI" ] || [ ! -f "$STAGE_DIR/node_modules/tsx/package.json" ] || [ ! -f "$STAGE_DIR/node_modules/esbuild/package.json" ]; then
  echo "[EVO] ERROR: El runtime en staging está incompleto (faltan dependencias: ${MISSING_PKGS[*]:-tsx/dist/cli.mjs})." >&2
  echo "[EVO] La instalación anterior y la unidad systemd no fueron modificadas." >&2
  exit 1
fi

# Confirm tsx and esbuild resolve strictly from the staged runtime (never from checkout or ancestor node_modules)
if ! "$NODE_BIN" --input-type=module -e "
import path from 'node:path';
import { createRequire } from 'node:module';
const stageDir = path.resolve(process.argv[1]);
const stageNodeModules = path.join(stageDir, 'node_modules') + path.sep;
const req = createRequire(path.join(stageDir, 'package.json'));
for (const spec of ['tsx/cli', 'esbuild']) {
  const resolved = path.resolve(req.resolve(spec));
  if (!resolved.startsWith(stageNodeModules)) {
    throw new Error(spec + ' resolved outside stage: ' + resolved);
  }
}
" "$STAGE_DIR" >/dev/null 2>&1; then
  echo "[EVO] ERROR: No se pudieron resolver tsx/esbuild estrictamente dentro del staging ($STAGE_DIR/node_modules)." >&2
  echo "[EVO] La instalación anterior y la unidad systemd no fueron modificadas." >&2
  exit 1
fi

# Render systemd unit template into a temporary file FIRST (pointing strictly to final $APP_DIR)
TSX_CLI="$APP_DIR/node_modules/tsx/dist/cli.mjs"
escape_sed() {
  printf '%s' "$1" | sed -e 's/[&|\\]/\\&/g'
}

UNIT_TEMP="$(mktemp "$UNIT_DIR/.evo-daemon.service.XXXXXX")"
sed \
  -e "s|__APP_DIR__|$(escape_sed "$APP_DIR")|g" \
  -e "s|__NODE_BIN__|$(escape_sed "$NODE_BIN")|g" \
  -e "s|__TSX_CLI__|$(escape_sed "$TSX_CLI")|g" \
  -e "s|__CONFIG_FILE__|$(escape_sed "$CONFIG_FILE")|g" \
  -e "s|__LOG_FILE__|$(escape_sed "$LOG_FILE")|g" \
  "$TEMPLATE_FILE" > "$UNIT_TEMP"
chmod 644 "$UNIT_TEMP"

if grep -qE '__APP_DIR__|__NODE_BIN__|__TSX_CLI__|__CONFIG_FILE__|__LOG_FILE__' "$UNIT_TEMP"; then
  echo "[EVO] ERROR: Quedaron placeholders sin resolver en la unidad systemd generada." >&2
  exit 1
fi

# Back up previous installation (if any) and swap validated staging directory into place
if [ -e "$APP_DIR" ]; then
  BACKUP_DIR="$(mktemp -d "$APP_PARENT/.evo-install-backup.XXXXXX")"
  rmdir -- "$BACKUP_DIR"
  mv -- "$APP_DIR" "$BACKUP_DIR"
fi

if ! mv -- "$STAGE_DIR" "$APP_DIR"; then
  echo "[EVO] ERROR: Falló el reemplazo de $STAGE_DIR -> $APP_DIR." >&2
  if [ -n "$BACKUP_DIR" ] && [ -e "$BACKUP_DIR" ]; then
    mv -- "$BACKUP_DIR" "$APP_DIR" || true
    BACKUP_DIR=""
  fi
  exit 1
fi
STAGE_DIR=""
SWAPPED=1

# Back up existing unit file before replacing it
if [ -f "$UNIT_FILE" ]; then
  UNIT_BACKUP="$(mktemp "$UNIT_DIR/.evo-daemon.service.bak.XXXXXX")"
  cp -a "$UNIT_FILE" "$UNIT_BACKUP"
fi
mv -f -- "$UNIT_TEMP" "$UNIT_FILE"
UNIT_TEMP=""
UNIT_REPLACED=1
echo "[EVO] Unidad generada desde plantilla única: $UNIT_FILE"

if [ "${EVO_SYSTEMD_SKIP_SYSTEMCTL:-0}" = "1" ]; then
  INSTALL_COMMITTED=1
  echo "[EVO] systemctl omitido por EVO_SYSTEMD_SKIP_SYSTEMCTL=1."
  exit 0
fi

if command -v systemctl >/dev/null 2>&1; then
  systemctl --user daemon-reload
  systemctl --user enable --now evo-daemon.service
  systemctl --user is-active --quiet evo-daemon.service || {
    echo "[EVO] ADVERTENCIA: El servicio no quedó activo. Revisa: journalctl --user -u evo-daemon.service -n 50" >&2
    exit 1
  }
  INSTALL_COMMITTED=1
  echo "[EVO] Servicio instalado e iniciado correctamente."
  echo "[EVO] Estado: systemctl --user status evo-daemon.service"
  echo "[EVO] Reinicio: systemctl --user restart evo-daemon.service"
  echo "[EVO] Detención: systemctl --user stop evo-daemon.service"
else
  INSTALL_COMMITTED=1
  echo "[EVO] systemctl no disponible en este entorno. Ejecuta manualmente:"
  echo "  $NODE_BIN $TSX_CLI $APP_DIR/daemon/index.ts"
fi
