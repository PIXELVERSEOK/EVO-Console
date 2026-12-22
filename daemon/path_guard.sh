#!/usr/bin/env bash
# Shared path safety rules for daemon/install.sh and daemon/uninstall.sh.
# Rejects destructive or ambiguous EVO_APP_DIR targets before any mkdir/mv/rm operation.

evo_resolve_path() {
  local raw="$1"
  if [ -z "$raw" ]; then
    return 1
  fi

  # Prefer GNU readlink -m when available (resolves existing symlinks and normalizes ..)
  if command -v readlink >/dev/null 2>&1 && readlink -m / >/dev/null 2>&1; then
    readlink -m -- "$raw"
    return 0
  fi

  # Portable fallback using Python 3 if installed
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$raw"
    return 0
  fi

  # Pure POSIX/bash fallback: convert relative path and resolve deepest existing ancestor via pwd -P
  local abs="$raw"
  case "$abs" in
    /*) ;;
    *) abs="$PWD/$abs" ;;
  esac

  local suffix=""
  local cur="$abs"
  while [ ! -e "$cur" ] && [ "$cur" != "/" ] && [ -n "$cur" ]; do
    local base
    base="$(basename -- "$cur")"
    if [ "$base" = "." ] || [ -z "$base" ]; then
      :
    elif [ "$base" = ".." ]; then
      suffix="/..$suffix"
    else
      suffix="/$base$suffix"
    fi
    local parent
    parent="$(dirname -- "$cur")"
    [ "$parent" = "$cur" ] && break
    cur="$parent"
  done

  local base_resolved=""
  if [ -d "$cur" ]; then
    base_resolved="$(cd -P -- "$cur" && pwd -P)"
  elif [ -e "$cur" ]; then
    local p
    p="$(dirname -- "$cur")"
    local b
    b="$(basename -- "$cur")"
    base_resolved="$(cd -P -- "$p" && pwd -P)/$b"
  else
    base_resolved="/"
  fi

  if [ "$base_resolved" = "/" ]; then
    printf '/%s\n' "${suffix#/}"
  else
    printf '%s%s\n' "$base_resolved" "$suffix"
  fi
}

# Returns 0 if candidate == base OR candidate is strictly inside base
evo_is_same_or_under() {
  local candidate="$1"
  local base="$2"
  [ -n "$base" ] || return 1
  if [ "$candidate" = "$base" ]; then
    return 0
  fi
  case "$candidate" in
    "$base"/*) return 0 ;;
    *) return 1 ;;
  esac
}

# Returns 0 if target is an ancestor of path (i.e. path == target or path is inside target)
evo_is_same_or_ancestor() {
  local target="$1"
  local path_to_protect="$2"
  evo_is_same_or_under "$path_to_protect" "$target"
}

# Validates EVO_APP_DIR for both installer and uninstaller.
# Usage: evo_validate_app_dir "$RAW_APP_DIR" "$REPO_ROOT" "$SCRIPT_DIR" "$CALLER_PWD"
# Echoes the canonical safe absolute path on stdout if valid; exits non-zero with message on stderr otherwise.
evo_validate_app_dir() {
  local raw_dir="$1"
  local repo_root="${2:-}"
  local script_dir="${3:-}"
  local caller_pwd="${4:-$PWD}"

  if [ -z "$raw_dir" ]; then
    echo "[EVO] ERROR: EVO_APP_DIR está vacío." >&2
    return 1
  fi

  # Reject whitespace-only strings and embedded newlines/control chars
  if ! printf '%s' "$raw_dir" | grep -q '[^[:space:]]'; then
    echo "[EVO] ERROR: EVO_APP_DIR solo contiene espacios en blanco." >&2
    return 1
  fi
  case "$raw_dir" in
    *$'\n'*|*$'\r'*|*$'\t'*)
      echo "[EVO] ERROR: EVO_APP_DIR contiene caracteres de control no permitidos." >&2
      return 1
      ;;
  esac

  local abs_input="$raw_dir"
  case "$abs_input" in
    /*) ;;
    *) abs_input="$caller_pwd/$abs_input" ;;
  esac
  # Trim trailing slashes (except root itself)
  while [ "$abs_input" != "/" ] && [ "${abs_input%/}" != "$abs_input" ]; do
    abs_input="${abs_input%/}"
  done

  # Reject if the target path itself is a symlink (avoids deleting unintended targets via rm -rf)
  if [ -L "$abs_input" ]; then
    local link_target
    link_target="$(evo_resolve_path "$abs_input" 2>/dev/null || printf '%s' 'desconocido')"
    echo "[EVO] ERROR: EVO_APP_DIR no puede ser un enlace simbólico: '$raw_dir' -> '$link_target'." >&2
    return 1
  fi

  local resolved
  if ! resolved="$(evo_resolve_path "$abs_input")"; then
    echo "[EVO] ERROR: No se pudo resolver EVO_APP_DIR: '$raw_dir'." >&2
    return 1
  fi
  while [ "$resolved" != "/" ] && [ "${resolved%/}" != "$resolved" ]; do
    resolved="${resolved%/}"
  done

  # 1. Never allow root or shallow single-segment system paths (e.g. /, /tmp, /home, /usr, /etc)
  if [ "$resolved" = "/" ] || [ -z "$resolved" ]; then
    echo "[EVO] ERROR: EVO_APP_DIR no puede ser '/'." >&2
    return 1
  fi

  local stripped="${resolved#/}"
  case "$stripped" in
    */*) ;;
    *)
      echo "[EVO] ERROR: EVO_APP_DIR es una ruta de nivel superior no permitida: '$resolved'." >&2
      return 1
      ;;
  esac

  # 2. Protect critical system directories (exact match or inside system trees)
  local sys_dir
  for sys_dir in \
    /bin /boot /dev /etc /lib /lib32 /lib64 /proc /root /run /sbin /srv /sys /usr \
    /System /Library /Applications; do
    if evo_is_same_or_under "$resolved" "$sys_dir"; then
      echo "[EVO] ERROR: EVO_APP_DIR apunta a una ruta crítica del sistema: '$resolved'." >&2
      return 1
    fi
  done

  for sys_dir in /var /var/tmp /var/lib /var/log /var/cache /opt /home /Users /tmp; do
    if [ "$resolved" = "$sys_dir" ]; then
      echo "[EVO] ERROR: EVO_APP_DIR no puede ser la ruta de sistema '$sys_dir'." >&2
      return 1
    fi
  done

  # 3. Protect HOME and standard XDG base directories themselves
  local protected_xdg_list=()
  if [ -n "${HOME:-}" ]; then
    local resolved_home
    resolved_home="$(evo_resolve_path "$HOME")"
    if evo_is_same_or_ancestor "$resolved" "$resolved_home"; then
      echo "[EVO] ERROR: EVO_APP_DIR no puede ser el directorio personal ni un ancestro suyo: '$resolved'." >&2
      return 1
    fi
    protected_xdg_list+=("$resolved_home/.local")
  fi
  if [ -n "${XDG_DATA_HOME:-}" ] || [ -n "${HOME:-}" ]; then
    protected_xdg_list+=("$(evo_resolve_path "${XDG_DATA_HOME:-$HOME/.local/share}")")
  fi
  if [ -n "${XDG_CONFIG_HOME:-}" ] || [ -n "${HOME:-}" ]; then
    protected_xdg_list+=("$(evo_resolve_path "${XDG_CONFIG_HOME:-$HOME/.config}")")
  fi
  if [ -n "${XDG_STATE_HOME:-}" ] || [ -n "${HOME:-}" ]; then
    protected_xdg_list+=("$(evo_resolve_path "${XDG_STATE_HOME:-$HOME/.local/state}")")
  fi
  local protected_xdg
  for protected_xdg in "${protected_xdg_list[@]}"; do
    if evo_is_same_or_ancestor "$resolved" "$protected_xdg"; then
      echo "[EVO] ERROR: EVO_APP_DIR no puede coincidir con un directorio base XDG o contenerlo: '$resolved'." >&2
      return 1
    fi
  done

  # 4. Protect the repository root (cannot equal, contain, or live inside checkout)
  if [ -n "$repo_root" ]; then
    local resolved_repo
    resolved_repo="$(evo_resolve_path "$repo_root")"
    if evo_is_same_or_ancestor "$resolved" "$resolved_repo" || evo_is_same_or_under "$resolved" "$resolved_repo"; then
      echo "[EVO] ERROR: EVO_APP_DIR no puede coincidir con el repositorio ni estar dentro de él: '$resolved' (repo: '$resolved_repo')." >&2
      return 1
    fi
  fi

  # 5. Protect the script directory itself (when running from checkout)
  if [ -n "$script_dir" ]; then
    local resolved_script
    resolved_script="$(evo_resolve_path "$script_dir")"
    if evo_is_same_or_ancestor "$resolved" "$resolved_script"; then
      echo "[EVO] ERROR: EVO_APP_DIR no puede contener el directorio del script ejecutor: '$resolved'." >&2
      return 1
    fi
  fi

  # 6. Protect the caller's working directory
  if [ -n "$caller_pwd" ]; then
    local resolved_cwd
    resolved_cwd="$(evo_resolve_path "$caller_pwd")"
    if evo_is_same_or_ancestor "$resolved" "$resolved_cwd"; then
      echo "[EVO] ERROR: EVO_APP_DIR no puede ser el directorio actual ni un ancestro suyo: '$resolved'." >&2
      return 1
    fi
  fi

  # 7. Ensure parent directory is never '/'
  local parent_dir
  parent_dir="$(dirname -- "$resolved")"
  if [ "$parent_dir" = "/" ] || [ -z "$parent_dir" ]; then
    echo "[EVO] ERROR: El directorio padre de EVO_APP_DIR no puede ser '/'." >&2
    return 1
  fi

  printf '%s\n' "$resolved"
}
