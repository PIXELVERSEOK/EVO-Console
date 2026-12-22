# Hoja de ruta — EVO CONSOLE OS

Estado consolidado tras el cierre técnico de la **Fase 2.2**, organizado de forma honesta en cinco categorías.

## 1. Implementado en código

- **Frontend EVO Launcher (9 vistas):** `HOME`, `LIBRARY`, `PC GAMES`, `CONSOLES`, `EMULATORS`, `PERFORMANCE`, `CAPTURES`, `CONTROLLER LAB`, `SETTINGS`, bilingüe (`es` / `en`), navegación lateral con teclado/Gamepad API y tema Black Experience.
- **Catálogo visual de emulación:** fotografías locales de hardware para los 16 sistemas objetivo, bibliotecas por consola, búsqueda, filtro de favoritos y ordenación; conteos derivados de juegos detectados. Las carátulas de juegos requieren una asociación verificada y no se generan sustitutos.
- **Controller Lab:** lecturas reales de botones/ejes y prueba háptica opcional mediante Gamepad API cuando el dispositivo expone soporte. USB/Bluetooth no se distingue de forma fiable desde la API web.
- **Contrato `EvoPlatform` y adaptadores:** `DemoPlatformAdapter` (aislado, solo `DEMO`), `LinuxPlatformAdapter` (HTTP loopback sin fuga de `DEMO`), persistencia v2 separada con migración v1.
- **Parsers estrictos (`src/services/linuxBridge.ts`):** `parseDaemonGameItem()` y `parseDaemonSourceDescriptor()` sin valores fabricados (`'unknown'` en `GameAvailabilityState` cuando falta el estado; booleanos explícitos `supportsInstallCheck` y `supportsLaunch`).
- **EVO Linux Daemon 0.1 (`daemon/`):** servidor HTTP `127.0.0.1:47610`, CLI (`--status`, `--diagnostics`, `--rescan`, `--port`, `--config`), configuración XDG sin sobrescribir JSON corrupto y logger persistente.
- **Proveedores y emuladores:** Steam (`libraryfolders.vdf`, `appmanifest_*.acf`, nativo + Flatpak), Heroic (Epic/Legendary + GOG), Lutris (YAML locales), Nativo (`.desktop` `Categories=Game` + `.AppImage`), escáner de ROMs y detector de 15 emuladores (incluye `cemu`).
- **Lanzamiento seguro y parser FreeDesktop:** `parseDesktopExec()` conforme a especificación y `spawn(cmd, args, { shell: false })`.
- **Telemetría:** lectura OS + `sysfs`/`DRM`/`hwmon` para Intel (`0x8086`), AMD (`0x1002`), NVIDIA (`0x10de`) y muestreo temporal CPU/energía (`≥200 ms`), manteniendo métricas ausentes o corruptas en `null`.
- **Instalador, rollback y protección de rutas:** `daemon/install.sh` (Node estable `>= 20.19.0`, staging temporal, validación previa, backup, swap y rollback automático), `daemon/path_guard.sh` y `daemon/uninstall.sh` (`--purge` opcional).
- **Automatización y dependencias:** script `npm run test:all`, workflow `.github/workflows/ci.yml` en Node.js `22.x` y dependencias activas únicamente; npm es el gestor oficial.
- **Windows Desktop 0.2 (base):** Tauri 2/Rust e IPC nativo para leer identidad de Windows, arquitectura, procesadores lógicos, RAM física y adaptadores de vídeo. El bundle está configurado para NSIS/MSI x64.

## 2. Cubierto por pruebas automatizadas

- **`tests/platform.test.ts` (15 suites):** normalización URL, aislamiento DEMO/LINUX, adaptador Windows nativo, flujo de lanzamiento validado, almacenamiento v2, adaptadores multi-fuente, `GameSourceProvider`, JSON malformado en HTTP `200`, `appliedToHardware: false`, `errorCode` del daemon y validación estricta de parsers.
- **`tests/daemon.test.ts` (27 suites):** Steam/Heroic/Lutris/Nativo/ROMs/Emuladores, casos de regresión de symlinks/IDs no ASCII/`daemon.json` corrupto, `parseDesktopExec()`, límites exactos de Node.js `>= 20.19.0` (incluyendo prerelease y malformadas), `xdg-open` y `shell: false`, `sysfs` corrupto/Intel/AMD/NVIDIA, staging/actualización/fallos preservando runtime/config/logs, rollback real ante fallo de `systemctl` (actualización e instalación fresca) y protección de rutas en `install.sh` y `uninstall.sh`.

## 3. Validado mediante ejecución real

- Integración HTTP real extremo a extremo entre `LinuxPlatformAdapter` y `EvoDaemonServer` (consulta, disponibilidad, lanzamiento, reescaneo, diagnóstico y pérdida de conexión).
- Arranque real autónomo del daemon instalado en `$APP_DIR` después de eliminar el checkout temporal.
- Ejecución real de `spawn` verificando `shell: false` con metacaracteres.
- Ciclo completo de instalación, actualización, fallo controlado con preservación, rollback por error de `systemctl` y desinstalación en directorios temporales aislados.

## 4. Pendiente de validación en hardware Linux

- `systemctl --user enable/start/restart/stop/status` en sesión gráfica real (Fedora Atomic / Bazzite / Ubuntu / Arch).
- Handoff D-Bus/Wayland real de `xdg-open` hacia Steam, Heroic y Lutris instalados.
- Ejecución de ROMs con emuladores Flatpak y binarios reales.
- Lecturas reales de sensores GPU Intel (`i915`/`xe`), AMD, NVIDIA, energía y ventiladores en hardware físico.

## 5. Pendiente de Windows Desktop

- Instalar toolchain Rust/MSVC y generar/probar el `.exe`/`.msi` en un host Windows con herramientas de compilación.
- Indexar bibliotecas de Steam y otros lanzadores, detectar emuladores, validar disponibilidad y habilitar lanzamientos seguros.
- Implementar sensores Windows, mandos nativos y aplicación de perfiles de potencia; hoy estas capacidades permanecen desactivadas y las métricas de sensores son `null`.

## 6. Funcionalidades futuras

- Soporte para la base SQLite `pga.db` de Lutris además de archivos YAML.
- Lectura de `gpuUsagePct` en GPUs Intel mediante `perf` / `intel_gpu_top` cuando el usuario otorgue permisos.
- Helper privilegiado para aplicar perfiles TDP / `cpufreq` / `ryzenadj` / `power-profiles-daemon` en hardware.
- Integración nativa con Gamescope / Wayland y soporte de mandos con SDL3 / `udev`.
- Gestión de partidas guardadas XDG y actualizaciones atómicas `rpm-ostree` / `bootc`.
- Pruebas E2E de interfaz (p. ej. Playwright).
