# EVO Linux Daemon 0.1 (Fase 2.2)

Servicio local HTTP de **EVO Console OS** encargado de conectar el frontend React (`LinuxPlatformAdapter` / `linuxBridge.ts`) con el sistema Linux real.

- Escucha exclusivamente en loopback: **`http://127.0.0.1:47610`**.
- Sin privilegios de root (`systemd --user`, `NoNewPrivileges=true`).
- Validación semántica estricta de **Node.js estable `>= 20.19.0`** en `daemon/install.sh` (rechaza prerelease y cadenas malformadas).
- Instalación segura mediante **staging temporal, validación previa, respaldo, swap y rollback automático** ante fallos (`daemon/install.sh`).
- Protección compartida de rutas en `daemon/path_guard.sh` aplicada tanto a `install.sh` como a `uninstall.sh` (rechaza `/`, `$HOME`, XDG base, repo, CWD, rutas de sistema y enlaces simbólicos en `EVO_APP_DIR`).
- Runtime autónomo en `~/.local/share/evo-console-os` (con `EVO_SKIP_NODE_MODULES_COPY=1` reutiliza `$APP_DIR/node_modules` dentro del staging sin destruir la instalación previa).
- Parser FreeDesktop `Exec=` conforme a especificación (`%i`, `%c`, `%k`, `%%`, omisión de `%f`/`%F`/`%u`/`%U`, comillas simples literales, comillas dobles/escapes, rechazo de códigos desconocidos/malformados y cero expansión de shell).
- Lanzamientos seguros sin shell (`spawn(cmd, args, { shell: false })`).

## Matriz de estado real

### 1. Implementado en código
- Proveedores: Steam (`libraryfolders.vdf`, `appmanifest_*.acf`, nativo + Flatpak), Heroic (Epic/Legendary + GOG), Lutris (YAML locales), Nativo (`.desktop` `Categories=Game` + `.AppImage`), ROMs y detector de 15 emuladores (incluye `cemu`).
- Telemetría OS + `sysfs`/`DRM`/`hwmon` para GPU Intel (`0x8086`), AMD (`0x1002`), NVIDIA (`0x10de`) y muestreo temporal CPU/energía (`≥200 ms`).
- Instalador con staging/backup/rollback (`daemon/install.sh`), validador compartido (`daemon/path_guard.sh`), desinstalador limpio (`daemon/uninstall.sh`) y plantilla única `daemon/systemd/evo-daemon.service`.
- Workflow CI en `.github/workflows/ci.yml` y comando unificado `npm run test:all`.

### 2. Cubierto por pruebas automatizadas (`tests/daemon.test.ts` — 27 suites · `tests/platform.test.ts` — 14 suites)
- Límites Node.js `>= 20.19.0`, prerelease y cadenas malformadas.
- Parser FreeDesktop `Exec=` completo y rechazo de sintaxis malformada.
- Proveedores (Steam, Heroic, Lutris, Nativo, ROMs, 15 emuladores), deduplicación por `realpathSync`, IDs deterministas no ASCII y protección ante `daemon.json` corrupto.
- Lanzamiento e integración HTTP: Steam/Heroic/Lutris URI, errores `xdg-open`, ausencia de `flatpak`/binario, `shell: false` real, HTTP `400` ante `gameId` mal codificado, JSON malformado en HTTP `200`, `appliedToHardware: false`, y parsers estrictos (`parseDaemonGameItem`, `parseDaemonSourceDescriptor`).
- Staging, actualización válida con `EVO_SKIP_NODE_MODULES_COPY=1`, fallos preservando runtime/config/logs sin temporales huérfanos, rollback real ante fallo de `systemctl` (actualización e instalación fresca) y rechazo de rutas peligrosas en `install.sh` y `uninstall.sh`.
- Telemetría GPU Intel/AMD/NVIDIA y deltas temporales CPU/energía sobre árbol `sysfs` simulado, devolviendo `null` ante lecturas ausentes o corruptas.

### 3. Validado mediante ejecución real
- Comunicación HTTP real entre `LinuxPlatformAdapter` y `EvoDaemonServer` (consulta, disponibilidad, lanzamiento, reescaneo, diagnóstico y pérdida de conexión).
- Arranque real del daemon autónomo desde `$APP_DIR` después de eliminar el checkout temporal.
- Prueba real de `spawn` verificando `shell: false` con metacaracteres.
- Ciclo completo de instalación, actualización, fallo controlado con preservación, rollback y desinstalación en directorios temporales aislados.

### 4. Pendiente de validación en hardware Linux
- `systemctl --user start/restart/stop/enable/status` en sesión gráfica real (Fedora Atomic/Bazzite/Ubuntu/Arch).
- Handoff D-Bus/Wayland real de `xdg-open` hacia Steam, Heroic y Lutris instalados.
- Ejecución de ROMs con emuladores Flatpak y binarios reales.
- Lecturas reales de GPU Intel (`i915`/`xe`), AMD, NVIDIA y ventiladores en hardware físico.

### 5. Funcionalidades futuras y limitaciones conocidas (0.1)
- **Lutris:** solo lee archivos YAML locales (`games/*.yml`, `*.yaml`); la base SQLite `pga.db` queda para una iteración futura.
- **Intel `gpuUsagePct`:** devuelve `null` porque `i915`/`xe` no expone `gpu_busy_percent` estándar en `sysfs` sin permisos adicionales (`perf`/`intel_gpu_top`).
- **Perfiles TDP / `cpufreq`:** se persisten en `daemon.json`; la escritura directa en kernel requiere un helper privilegiado futuro.
- **Gamescope / Wayland / mandos SDL3 / `rpm-ostree`:** fuera del alcance de la versión 0.1.

## Instalación y gestión en Linux

```bash
chmod +x daemon/install.sh daemon/uninstall.sh daemon/path_guard.sh
./daemon/install.sh

systemctl --user status evo-daemon.service
systemctl --user restart evo-daemon.service
systemctl --user stop evo-daemon.service
journalctl --user -u evo-daemon.service -f

# Desinstalación (conserva configuración y logs)
./daemon/uninstall.sh
# Desinstalación total
./daemon/uninstall.sh --purge
```

## Ejecución manual y CLI

```bash
npm run daemon:start
npx tsx daemon/index.ts --status
npx tsx daemon/index.ts --diagnostics
npx tsx daemon/index.ts --rescan
```

## Endpoints HTTP (`/v1/*`)

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/v1/status` | Estado, versión del daemon, sistema base y contadores |
| `GET` | `/v1/capabilities` | Capacidades reales detectadas |
| `GET` | `/v1/hardware` | Hardware OS, `gpus[]` (Intel/AMD/NVIDIA vía DRM/`sysfs`), sensores y muestreo temporal |
| `GET` | `/v1/emulators` | Emuladores detectados vía Flatpak y `PATH` (`?refresh=1`) |
| `GET` | `/v1/sources` | Estado de proveedores (`steam`, `heroic`, `lutris`, `linux-native`, `roms-emulator`) |
| `GET` | `/v1/games` | Biblioteca real con filtros (`sourceId`, `platformId`, `installedOnly`, `search`, `refresh=1`) |
| `GET` | `/v1/games/:id` | Detalle de un juego real |
| `GET` | `/v1/games/:id/availability` | Verificación en disco y estado (`available`, `not_installed`, `missing_emulator`, `invalid_path`, `running`) |
| `POST` | `/v1/games/launch` | Lanzamiento validado exclusivamente contra el catálogo del daemon |
| `POST` | `/v1/games/rescan` | Reescaneo inmediato de proveedores y emuladores |
| `GET`/`POST` | `/v1/performance/profile` | Lectura y persistencia del perfil de rendimiento |
| `GET`/`POST` | `/v1/config` | Consulta y actualización de carpetas escaneadas con reescaneo automático |
| `GET` | `/v1/diagnostics` | Informe de diagnóstico y últimas entradas de log |
