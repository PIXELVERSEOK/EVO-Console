# CODEX HANDOFF — EVO CONSOLE OS

Guía operativa para continuar **EVO CONSOLE OS Desktop 0.2** en **OpenAI Codex**.

## 1. Archivos que debes leer primero (en orden)

1. `README.md` — Requisitos, comandos de navegador/Tauri y estado real de plataformas.
2. `docs/ARCHITECTURE.md` — Estructura real y contrato `EvoPlatform`.
3. `src/types/platform.ts` — Contrato tipado de plataforma y errores de lanzamiento.
4. `src/services/linuxBridge.ts` — Rutas HTTP previstas y validador de URL.
5. `src/services/platforms/demoPlatform.ts` y `src/services/platforms/linuxPlatform.ts` — Adaptadores actuales.
6. `src/services/storage.ts` — Separación v2 de preferencias y datos de sistema.
7. `src/hooks/useEvoPlatform.ts` y `src/App.tsx` — Conexión entre servicios e interfaz.
8. `tests/platform.test.ts` — Suite de verificación actual.

## 2. Arquitectura que debes preservar

- Mantener la separación estricta entre **UI** (`src/views/`, `src/components/`), **estado/hooks** (`src/hooks/`), **datos** (`src/data/`) y **servicios de plataforma** (`src/services/platforms/`).
- Todo acceso futuro al sistema operativo debe pasar por el contrato **`EvoPlatform`**. No llames `fetch` directamente desde vistas o componentes.
- Mantener los 4 estados reales de conexión: `DISCONNECTED`, `CONNECTING`, `CONNECTED`, `ERROR`.
- Mantener la separación de almacenamiento `USER_PREFS_STORAGE_KEY` vs `SYSTEM_DATA_STORAGE_KEY`.
- Mantener la navegación por teclado (`Q/E`, `Esc`, `Tab`) y Gamepad API (`src/hooks/useInputNav.ts`).

## 3. Restricciones de modificación

- **No inventar** telemetría, temperaturas, porcentajes de carga ni emuladores instalados cuando el daemon Linux no está conectado.
- **No mostrar** un lanzamiento como exitoso en modo `DEMO` ni cuando falte confirmación real `{ launched: true }` del daemon.
- **No alterar** la identidad visual (`#070709` fondo, `#F5E100` amarillo eléctrico, `#0EA5FF` azul eléctrico) ni el esquema de vistas sin instrucción explícita.
- **No eliminar** el plugin `copy-unbundled-src-assets` de `vite.config.ts` mientras las imágenes se referencien mediante rutas `/src/assets/images/...`.
- **No agregar** Firebase, bases de datos externas ni claves de API para funcionalidades locales.
- **No commitear** secretos ni archivos `.env`.

## 4. Gestor y entorno

- **npm es el gestor oficial**; `package-lock.json` es el lockfile único. Usa `npm ci` para instalar de forma reproducible en Windows 11 / Linux.
- `src-tauri/` aloja el host Tauri 2. Windows consulta metadatos reales del sistema; biblioteca, emuladores, sensores y ejecución de juegos siguen pendientes.
- El desarrollo de escritorio usa `npm run tauri dev`; los instaladores Windows x64 se generan con `npm run tauri:build:windows`.
- `metadata.json` conserva solo metadatos de la aplicación; no hay integración Gemini ni claves de API.
- `vite.config.ts` lee `process.env.DISABLE_HMR` para AI Studio; en desarrollo local normal HMR permanece activo.
- Las 6 imágenes en `src/assets/images/` están dentro del repositorio y se sirven localmente.

## 5. Próximas tareas recomendadas

1. **Validar Tauri en Windows** después de instalar Rust/MSVC: `npm run tauri dev`, bridge IPC y generación/instalación manual de NSIS/MSI.
2. **Implementar integraciones Windows por etapas:** descubrimiento real de bibliotecas/emuladores y lanzamiento con validación de rutas, sin alterar Linux ni DEMO.
3. **Añadir telemetría y mandos nativos Windows** solo cuando las lecturas puedan verificarse en hardware real.
4. **Añadir pruebas E2E con Playwright** cubriendo navegación, filtros, selección DEMO/LINUX/WINDOWS y errores en `GameDetailModal`.

## 6. Comandos de verificación antes de cada commit

```bash
npm run lint
npm test
npm run build
```
