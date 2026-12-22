# EVO CONSOLE OS — EVO Desktop 0.2, EVO Launcher & EVO Linux Daemon

> **YOUR GAMES. YOUR HARDWARE. YOUR CONTROL.**

Interfaz principal de consola y lanzador multiplataforma en **React 19 + TypeScript + Vite 8**, con aplicación de escritorio **Tauri 2 / Rust** para Windows 11 x64 y servicio local **EVO Linux Daemon 0.1** (`daemon/`).

Opera mediante el contrato tipado **`EvoPlatform`** en tres modos separados:
- **Modo `DEMO`:** funciona en navegador con `localStorage`, expone solo propiedades reales del navegador y nunca simula lanzamientos exitosos ni sensores falsos.
- **Modo `LINUX`:** se conecta por HTTP exclusivamente a `http://127.0.0.1:47610` con validación estricta de contratos (`parseDaemonGameItem` y `parseDaemonSourceDescriptor`).
- **Modo `WINDOWS`:** desde Tauri consulta datos del sistema y opera el Game Intelligence Engine local: escaneo Steam, manifiestos Epic, registro GOG, manifiestos Heroic, ROMs en carpetas autorizadas, detección/configuración de emuladores y lanzamiento mediante procesos sin shell. Los sensores siguen pendientes.

---

## Pantallas incluidas (9 vistas)

- **HOME** — Hero panorámico, juegos recientes, favoritos, acceso rápido a consolas y estado de plataforma (`DEMO` / `LINUX` / `WINDOWS`).
- **LIBRARY** — Catálogo multiplataforma con búsqueda, filtros por plataforma/fuente, favoritos, recientes y ordenación.
- **PC GAMES** — Acceso dedicado a Steam, Epic Games, GOG Galaxy y Heroic en Windows; Lutris y juegos nativos se conservan para Linux.
- **CONSOLES** — Taxonomía de consolas retro y modernas. La presencia de una categoría no implica emulación instalada.
- **EMULATORS** — Galería de 20 sistemas, bibliotecas filtrables por consola, favoritos y configuración local de emuladores.
- **PERFORMANCE** — Propiedades del navegador y datos Windows nativos o hardware Linux reportado por el daemon; sensores en `null` si no están disponibles.
- **CAPTURES** — Vista de capturas locales de interfaz.
- **CONTROLLER LAB** — Lecturas en vivo de botones y ejes por Gamepad API, con prueba háptica solo cuando el dispositivo la expone.
- **SETTINGS** — Idioma (`es` / `en`), Pantalla, Sonido, Mandos, Biblioteca, Sistema (`DEMO` / `LINUX` / `WINDOWS` nativo cuando corre Tauri), diagnóstico y Actualizaciones.

La navegación principal es una barra lateral compacta, con teclado, Gamepad API y adaptación móvil.

---

## Requisitos

- **Node.js** estable `>= 20.19.0` (recomendado `22.x LTS`; `daemon/install.sh` rechaza prerelease y versiones malformadas).
- **npm** `>= 10.0.0`.
- Para escritorio Windows: **Rust stable/MSVC** ([rustup.rs](https://rustup.rs/)), **Visual Studio Build Tools 2022** con *Desktop development with C++* y Windows 10/11 SDK ([instalador](https://visualstudio.microsoft.com/visual-cpp-build-tools/)), y **Microsoft Edge WebView2 Runtime** ([descarga](https://developer.microsoft.com/microsoft-edge/webview2/)).
- **No se requieren claves de API, `.env`, Firebase ni servicios cloud.**

---

## Instalación y ejecución local

```bash
git clone <URL_DEL_REPOSITORIO>
cd consola
npm ci
npm run dev
```

En Windows 11 (PowerShell), los mismos comandos funcionan abriendo `http://localhost:3000`.

### Escritorio Windows 11 x64

Con los requisitos nativos instalados, desde la raíz del proyecto:

```powershell
npm ci
rustup default stable-x86_64-pc-windows-msvc
rustup target add x86_64-pc-windows-msvc
npm run tauri dev
npm run tauri:build:windows
```

`npm run tauri dev` abre EVO Console en una ventana nativa. El build configura instaladores **NSIS `.exe`** y **MSI `.msi`** para `x86_64-pc-windows-msvc`, en `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/`. La creación del instalador no lo instala.

---

## Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo Vite en el puerto `3000`. |
| `npm run build` | Compila la aplicación en `dist/` y copia `src/assets/`. |
| `npm run tauri dev` | Ejecuta el frontend en una ventana Tauri 2 de escritorio. |
| `npm run tauri:build:windows` | Compila Tauri y genera instaladores Windows x64 NSIS/MSI. |
| `npm run preview` | Sirve localmente la compilación de producción (`http://localhost:4173`). |
| `npm run lint` | Verificación de tipos del frontend (`tsc --noEmit`). |
| `npm run typecheck` | Alias de `tsc --noEmit`. |
| `npm test` | Ejecuta las 15 suites del núcleo `EvoPlatform` (`tests/platform.test.ts`). |
| `npm run daemon:start` | Inicia EVO Linux Daemon 0.1 en `http://127.0.0.1:47610`. |
| `npm run daemon:typecheck` | Verifica tipos de `daemon/` (`daemon/tsconfig.json`). |
| `npm run daemon:test` | Ejecuta las 27 suites del daemon (`tests/daemon.test.ts`). |
| `npm run test:all` | Ejecuta `npm test`, `npm run daemon:test`, `npm run typecheck` y `npm run daemon:typecheck`. |
| `npm run clean` | Elimina `dist/` y `server.js` de forma multiplataforma. |

CI automático configurado en `.github/workflows/ci.yml` (push y PR a `main`, Node.js `22.x`).

---

## Estado real del proyecto

- **Implementado en código:** frontend de 9 vistas, contrato `EvoPlatform`, parsers estrictos (`linuxBridge.ts`), EVO Linux Daemon 0.1 (`daemon/`), fuentes Linux (`steam`, `heroic`, `lutris`, `linux-native`, `roms-emulator`) y motor Rust Windows con escaneo Steam/Epic/GOG/Heroic, catálogo ROM, 20 sistemas, configuración/detección de emuladores, favoritos, historial y lanzamiento unificado.
- **Windows Desktop 0.2:** app Tauri 2/Rust, ventana principal, comandos IPC Rust y lectura real de Windows/versión/build, arquitectura, procesadores lógicos, RAM física y nombres de adaptadores gráficos. La telemetría de sensores queda en `null`; no se fabrican valores.
- **Metadatos Windows:** IGDB usa OAuth de Twitch; ScreenScraper y SteamGridDB usan sus APIs HTTPS. Las credenciales se mantienen solo en memoria durante la sesión y nunca se guardan en el catálogo; se registran fecha, cantidad, estado de autenticación y errores. Las búsquedas aplican reintento acotado ante HTTP 429, guardan imágenes HTTPS verificadas en caché local y requieren confirmación manual antes de registrar arte en el juego. La autenticación y los límites reales de cada cuenta siguen pendientes de validación.
- **Lanzamiento Windows:** Steam, Epic, GOG y Heroic se reportan como solicitudes delegadas al cliente; iniciar el handler no se presenta como confirmación de que el juego arrancó. Los emuladores se reportan por separado y su proceso puede iniciarse sin que EVO confirme que la ROM cargó. La validación física de tiendas y emuladores sigue pendiente.
- **Catálogo gráfico:** la galería conserva assets locales para 20 sistemas. Los candidatos descargados se previsualizan en la ficha; el arte confirmado se registra en la sesión y se recupera desde la caché al volver a abrir la ficha. Las entradas `DEMO` se identifican explícitamente.
- **Cubierto por pruebas automatizadas:** 15 suites en `tests/platform.test.ts` (incluyendo el adaptador Windows) y 27 suites en `tests/daemon.test.ts` (incluyendo staging, fallos preservando runtime/config/logs, rollback real ante fallo de `systemctl` y protección de rutas en instalador/desinstalador).
- **Cubierto por pruebas Rust:** 32 pruebas unitarias del motor, incluidos fixtures HTTP locales claramente simulados para los tres proveedores, migración de credenciales heredadas y separación entre handoff y proceso de emulador. Estas pruebas no equivalen a llamadas reales a proveedores ni a validación física de juegos.
- **Validado mediante ejecución real:** arranque autónomo del daemon desde `$APP_DIR` tras eliminar el checkout temporal, peticiones HTTP reales entre `LinuxPlatformAdapter` y `EvoDaemonServer`, ejecución con `shell: false`, instalación, actualización, rollback y desinstalación en directorios temporales aislados.
- **Pendiente de validación en hardware Linux:** `systemctl --user` en sesión gráfica real (Fedora Atomic / Bazzite / Ubuntu / Arch), handoff D-Bus/Wayland real de `xdg-open` hacia Steam/Heroic/Lutris, ejecución real de emuladores Flatpak/binarios y sensores `sysfs`/DRM/hwmon reales en GPU Intel/AMD/NVIDIA.
- **Funcionalidades futuras:** lectura SQLite `pga.db` de Lutris, `gpuUsagePct` real para Intel (`perf`/`intel_gpu_top`), escritura de perfiles TDP/`cpufreq` mediante helper privilegiado, Gamescope/Wayland, SDL3/udev y actualizaciones atómicas `rpm-ostree`/`bootc`.

---

## Recursos y gestor de paquetes

- **Imágenes locales:** hero en `src/assets/images/` y fotografías de hardware en `src/assets/consoles/`, incluidas en el bundle y disponibles sin conexión. Fuentes/licencias: [`docs/ASSET_CREDITS.md`](docs/ASSET_CREDITS.md).
- **Fuentes empaquetadas:** `@fontsource/barlow-condensed`, `@fontsource/manrope`, `@fontsource/jetbrains-mono`.
- **Gestor oficial:** npm, con `package-lock.json` como lockfile único y `npm ci` para instalaciones reproducibles.

---

## Documentación técnica

- [`daemon/README.md`](daemon/README.md) — EVO Linux Daemon 0.1 (Fase 2.2), instalación segura, endpoints `/v1/*` y matriz de estado.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Arquitectura actual, estructura real, contratos, parsers estrictos y flujo de instalación/rollback.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — Estado consolidado por las 5 categorías de verificación y funcionalidades futuras.
- [`docs/CODEX-HANDOFF.md`](docs/CODEX-HANDOFF.md) — Guía de traspaso.
