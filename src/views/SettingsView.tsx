import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore,
  Cpu,
  Download,
  DownloadCloud,
  FolderOpen,
  Gamepad2,
  Globe,
  Monitor,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  User,
  Volume2,
  X,
} from 'lucide-react';
import {
  ConnectedGamepadInfo,
  EvoPersistedState,
  EvoSettings,
} from '../types/evo';
import {
  EmulatorRuntimeStatus,
  MetadataProviderStatus,
  MetadataCredentials,
  NativeGameEngineCatalog,
  PlatformCapabilities,
  PlatformConnectionState,
} from '../types/platform';
import { EMULATORS } from '../data/emulators';
import { Dictionary } from '../data/i18n';
import { playUiSound } from '../services/sound';
import {
  ConsoleButton,
  ConsolePageHeader,
  ConsoleSwitch,
  EVO_INPUT_CLASS,
  EVO_SELECT_CLASS,
} from '../components/ConsolePrimitives';

export type SettingsCategoryId =
  | 'profile'
  | 'display'
  | 'sound'
  | 'controllers'
  | 'language'
  | 'library'
  | 'emulators'
  | 'system'
  | 'updates'
  | 'backup';

interface SettingsViewProps {
  settings: EvoSettings;
  nativeDesktopEnabled: boolean;
  fullState: EvoPersistedState;
  emulatorStatuses: EmulatorRuntimeStatus[];
  nativeEngineCatalog: NativeGameEngineCatalog | null;
  metadataProviderStatuses: MetadataProviderStatus[];
  initialCategory?: SettingsCategoryId;
  gamepads: ConnectedGamepadInfo[];
  connection: PlatformConnectionState;
  capabilities: PlatformCapabilities;
  lastUpdateCheckIso: string | null;
  dict: Dictionary;
  onUpdateSettings: (patch: Partial<EvoSettings>) => void;
  onConnectPlatform: () => Promise<PlatformConnectionState>;
  onDisconnectPlatform: () => void;
  onOpenEmulators: () => void;
  onChooseRomDirectories: () => Promise<void>;
  onRemoveRomDirectory: (directory: string) => Promise<void>;
  onChooseEmulatorExecutable: (emulatorId: string) => Promise<void>;
  onClearEmulatorExecutable: (emulatorId: string) => Promise<void>;
  onChooseEmulatorConfig: (emulatorId: string) => Promise<void>;
  onClearEmulatorConfig: (emulatorId: string) => Promise<void>;
  onSetMetadataCredentials: (credentials: MetadataCredentials) => Promise<void>;
  onRestoreBackup: (next: EvoPersistedState) => void;
  onCheckUpdatesDemo: () => void;
  onResetAll: () => void;
}

export function SettingsView({
  settings,
  nativeDesktopEnabled,
  fullState,
  emulatorStatuses,
  nativeEngineCatalog,
  metadataProviderStatuses,
  initialCategory = 'language',
  gamepads,
  connection,
  capabilities,
  lastUpdateCheckIso,
  dict,
  onUpdateSettings,
  onConnectPlatform,
  onDisconnectPlatform,
  onOpenEmulators,
  onChooseRomDirectories,
  onRemoveRomDirectory,
  onChooseEmulatorExecutable,
  onClearEmulatorExecutable,
  onChooseEmulatorConfig,
  onClearEmulatorConfig,
  onSetMetadataCredentials,
  onRestoreBackup,
  onCheckUpdatesDemo,
  onResetAll,
}: SettingsViewProps) {
  const [category, setCategory] = useState<SettingsCategoryId>(initialCategory);
  const [confirmReset, setConfirmReset] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [metadataFields, setMetadataFields] = useState<Record<string, Record<string, string>>>({
    igdb: {},
    screenscraper: {},
    steamgriddb: {},
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  const categories: { id: SettingsCategoryId; label: string; icon: typeof Globe }[] = [
    { id: 'profile', label: settings.language === 'es' ? 'Perfil' : 'Profile', icon: User },
    { id: 'display', label: dict.settings.categories.display, icon: Monitor },
    { id: 'sound', label: dict.settings.categories.sound, icon: Volume2 },
    { id: 'controllers', label: dict.settings.categories.controllers, icon: Gamepad2 },
    { id: 'language', label: dict.settings.categories.language, icon: Globe },
    { id: 'library', label: dict.settings.categories.library, icon: FolderOpen },
    {
      id: 'emulators',
      label: settings.language === 'es' ? 'Emuladores' : 'Emulators',
      icon: SlidersHorizontal,
    },
    { id: 'system', label: dict.settings.categories.system, icon: Cpu },
    { id: 'updates', label: dict.settings.categories.updates, icon: DownloadCloud },
    {
      id: 'backup',
      label: settings.language === 'es' ? 'Copias de seguridad' : 'Backups',
      icon: ArchiveRestore,
    },
  ];

  const installedEmuCount = emulatorStatuses.filter((e) => e.installed).length;

  const submitMetadataCredentials = async (providerId: MetadataCredentials['providerId'], clear = false) => {
    await onSetMetadataCredentials({
      providerId,
      fields: clear ? {} : metadataFields[providerId] ?? {},
    });
    setMetadataFields((previous) => ({ ...previous, [providerId]: {} }));
  };

  const handleResetClick = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    onResetAll();
    setConfirmReset(false);
  };

  const handleExportBackup = () => {
    const payload = {
      schema: 'evo-console-os-backup-v2',
      exportedAtIso: new Date().toISOString(),
      state: fullState,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `evo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupFeedback(
      settings.language === 'es'
        ? 'Copia de seguridad descargada correctamente.'
        : 'Backup file downloaded successfully.'
    );
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const candidate = parsed?.state ?? parsed;
        if (!candidate || typeof candidate !== 'object' || !candidate.settings) {
          throw new Error('Invalid format');
        }
        onRestoreBackup({
          ...fullState,
          ...candidate,
          settings: { ...fullState.settings, ...candidate.settings },
        });
        setBackupFeedback(
          settings.language === 'es'
            ? 'Copia restaurada en almacenamiento local.'
            : 'Backup restored to local storage.'
        );
      } catch {
        setBackupFeedback(
          settings.language === 'es'
            ? 'El archivo seleccionado no es una copia válida de EVO.'
            : 'Selected file is not a valid EVO backup.'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker={settings.language === 'es' ? 'PREFERENCIAS DEL SISTEMA' : 'SYSTEM PREFERENCES'}
          title={dict.settings.title}
          subtitle={dict.settings.subtitle}
        />

        <div className="grid gap-8 lg:grid-cols-[288px_1fr]">
          {/* Soft Floating Category Rail */}
          <nav
            aria-label={dict.settings.title}
            className="no-scrollbar evo-panel flex flex-row gap-1.5 overflow-x-auto rounded-3xl p-2 lg:sticky lg:top-24 lg:flex-col lg:self-start"
          >
            {categories.map((cat) => {
              const Icon = cat.icon;
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`flex shrink-0 items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm whitespace-nowrap transition-all ${
                    active
                      ? 'bg-[#F5D400] font-bold text-[#050607] shadow-[0_10px_24px_rgba(245,212,0,0.28)]'
                      : 'text-[#A1A1AA] hover:bg-[#FFE54D]/[0.06] hover:text-[#FFFFFF]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#FFFFFF]' : 'text-[#A1A1AA]'}`}
                    aria-hidden="true"
                  />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Category Canvas */}
          <section className="max-w-3xl">
            {category === 'profile' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {settings.language === 'es' ? 'Perfil' : 'Profile'}
                </h2>
                <div className="evo-panel space-y-5 rounded-3xl p-6 sm:p-7">
                  <label className="block space-y-2 text-xs">
                    <span className="pl-1 text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Nombre visible del jugador' : 'Display name'}
                    </span>
                    <input
                      type="text"
                      value={settings.profileName}
                      maxLength={24}
                      onChange={(e) =>
                        onUpdateSettings({ profileName: e.target.value || 'Jugador EVO' })
                      }
                      className={`${EVO_INPUT_CLASS} w-full font-semibold`}
                    />
                  </label>
                  <dl className="grid grid-cols-2 gap-4 pt-1 text-xs">
                    <div className="rounded-2xl bg-black/35 p-5 ring-1 ring-inset ring-white/[0.07]">
                      <dt className="text-[#A1A1AA]">
                        {settings.language === 'es' ? 'Favoritos guardados' : 'Saved favorites'}
                      </dt>
                      <dd className="font-display mt-1 text-5xl leading-none font-extrabold text-[#F5D400] tabular-nums">
                        {fullState.favoriteIds.length}
                      </dd>
                    </div>
                    <div className="rounded-2xl bg-black/35 p-5 ring-1 ring-inset ring-white/[0.07]">
                      <dt className="text-[#A1A1AA]">
                        {settings.language === 'es' ? 'Juegos recientes' : 'Recent games'}
                      </dt>
                      <dd className="font-display mt-1 text-5xl leading-none font-extrabold text-[#087EFF] tabular-nums">
                        {fullState.recentGameIds.length}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}

            {category === 'language' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.settings.categories.language}
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  {(
                    [
                      ['es', 'Español', 'Idioma predeterminado del sistema'],
                      ['en', 'English', 'International console interface'],
                    ] as const
                  ).map(([code, label, desc]) => {
                    const active = settings.language === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onUpdateSettings({ language: code })}
                        className={`evo-tile rounded-3xl border p-6 text-left transition-all ${
                          active
                            ? 'border-[#F5D400] bg-[#1C1618] ring-2 ring-[#F5D400]/35'
                            : 'border-white/[0.08] bg-[#13141B] hover:border-white/[0.2]'
                        }`}
                      >
                        <p
                          className={`font-display text-4xl leading-none font-extrabold ${
                            active ? 'text-[#F5D400]' : 'text-[#FFFFFF]'
                          }`}
                        >
                          {label}
                        </p>
                        <p className="mt-2 text-xs text-[#A1A1AA]">{desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {category === 'display' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.settings.categories.display}
                </h2>

                <div className="evo-panel divide-y divide-white/[0.07] rounded-3xl p-5 sm:p-6">
                  <div className="flex flex-col justify-between gap-3 pb-5 sm:flex-row sm:items-center">
                    <span className="text-sm font-medium text-[#FFFFFF]">
                      {settings.language === 'es'
                        ? 'Resolución objetivo de salida'
                        : 'Target output resolution'}
                    </span>
                    <select
                      value={settings.referenceResolution}
                      onChange={(e) =>
                        onUpdateSettings({
                          referenceResolution: e.target.value as EvoSettings['referenceResolution'],
                        })
                      }
                      className={`${EVO_SELECT_CLASS} font-mono-tabular`}
                    >
                      <option value="1920x1080">1920 × 1080 (Full HD)</option>
                      <option value="2560x1440">2560 × 1440 (QHD)</option>
                      <option value="3840x2160">3840 × 2160 (4K TV)</option>
                    </select>
                  </div>

                  <div className="flex flex-col justify-between gap-3 pt-5 sm:flex-row sm:items-center">
                    <span className="text-sm font-medium text-[#FFFFFF]">
                      {settings.language === 'es' ? 'Escala de interfaz' : 'Interface scale'}
                    </span>
                    <div className="flex gap-1 rounded-full bg-black/40 p-1">
                      {(
                        [
                          ['compact', 'Compact'],
                          ['standard', 'Standard'],
                          ['tv', 'TV (10-ft)'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onUpdateSettings({ displayScale: val })}
                          className={`rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                            settings.displayScale === val
                              ? 'bg-[#F5D400] text-[#050607]'
                              : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <ConsoleSwitch
                    label={
                      settings.language === 'es'
                        ? 'Reducir animaciones y transiciones'
                        : 'Reduce animations and transitions'
                    }
                    checked={settings.reduceMotion}
                    onChange={(next) => onUpdateSettings({ reduceMotion: next })}
                  />

                  <ConsoleSwitch
                    label={
                      settings.language === 'es'
                        ? 'Mostrar avisos de datos de demostración'
                        : 'Show demo data notices'
                    }
                    checked={settings.showDemoMarkers}
                    onChange={(next) => onUpdateSettings({ showDemoMarkers: next })}
                  />
                </div>
              </div>
            )}

            {category === 'sound' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.settings.categories.sound}
                </h2>

                <ConsoleSwitch
                  label={
                    settings.language === 'es'
                      ? 'Activar sonidos sutiles de navegación'
                      : 'Enable subtle navigation sounds'
                  }
                  checked={settings.uiSoundsEnabled}
                  onChange={(next) => onUpdateSettings({ uiSoundsEnabled: next })}
                />

                <div className="evo-panel space-y-3 rounded-3xl p-6">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-[#FFFFFF]">
                      {settings.language === 'es' ? 'Volumen de interfaz' : 'UI sound volume'}
                    </span>
                    <span className="font-mono-tabular font-bold text-[#F5D400]">
                      {settings.uiVolume}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={settings.uiVolume}
                    onChange={(e) => onUpdateSettings({ uiVolume: Number(e.target.value) })}
                    className="evo-slider w-full"
                  />
                </div>

                <ConsoleButton
                  variant="secondary"
                  size="md"
                  onClick={() => playUiSound('confirm', true, settings.uiVolume)}
                >
                  {settings.language === 'es' ? 'Probar sonido' : 'Test sound'}
                </ConsoleButton>
              </div>
            )}

            {category === 'controllers' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.settings.categories.controllers}
                </h2>

                <div className="evo-panel rounded-3xl p-6">
                  <p className="font-mono-tabular text-[10px] font-bold tracking-[0.14em] text-[#A1A1AA] uppercase">
                    {settings.language === 'es'
                      ? 'Mandos detectados vía navegador (Gamepad API · previo a SDL)'
                      : 'Controllers detected via browser (Gamepad API · pre-SDL)'}
                  </p>
                  {gamepads.length === 0 ? (
                    <p className="mt-3 text-sm text-[#D6D3CB]">
                      {dict.controls.noGamepad} —{' '}
                      {settings.language === 'es'
                        ? 'Conecta un mando Xbox o PlayStation y pulsa cualquier botón.'
                        : 'Connect an Xbox or PlayStation controller and press any button.'}
                    </p>
                  ) : (
                    <ul className="mt-4 space-y-2 text-xs">
                      {gamepads.map((pad) => (
                        <li
                          key={pad.index}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/35 px-4 py-3"
                        >
                          <span className="font-bold text-[#087EFF]">{pad.id}</span>
                          <span className="font-mono-tabular text-[#A1A1AA]">
                            {pad.detectedType.toUpperCase()} · {pad.buttonsCount} btns ·{' '}
                            {pad.axesCount} axes
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="evo-panel divide-y divide-white/[0.07] rounded-3xl p-5 sm:p-6">
                  <div className="flex flex-col justify-between gap-3 pb-5 sm:flex-row sm:items-center">
                    <span className="text-sm font-medium text-[#FFFFFF]">
                      {settings.language === 'es'
                        ? 'Iconografía de botones'
                        : 'Button glyph layout'}
                    </span>
                    <div className="flex gap-1 rounded-full bg-black/40 p-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ controllerLayout: 'xbox' })}
                        className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                          settings.controllerLayout === 'xbox'
                            ? 'bg-[#F5D400] text-[#050607]'
                            : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                        }`}
                      >
                        Xbox (A / B)
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ controllerLayout: 'playstation' })}
                        className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                          settings.controllerLayout === 'playstation'
                            ? 'bg-[#F5D400] text-[#050607]'
                            : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                        }`}
                      >
                        PlayStation (✕ / ◯)
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3 py-5">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-[#FFFFFF]">
                        {settings.language === 'es' ? 'Zona muerta del stick' : 'Stick deadzone'}
                      </span>
                      <span className="font-mono-tabular font-bold text-[#F5D400]">
                        {settings.controllerDeadzone}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={40}
                      value={settings.controllerDeadzone}
                      onChange={(e) =>
                        onUpdateSettings({ controllerDeadzone: Number(e.target.value) })
                      }
                      className="evo-slider w-full"
                    />
                  </div>

                  <div className="flex flex-col justify-between gap-3 pt-5 sm:flex-row sm:items-center">
                    <span className="text-sm font-medium text-[#FFFFFF]">
                      {settings.language === 'es'
                        ? 'Tecla de acceso al Menú Rápido EVO'
                        : 'EVO Quick Menu hotkey'}
                    </span>
                    <select
                      value={settings.quickMenuKey}
                      onChange={(e) =>
                        onUpdateSettings({
                          quickMenuKey: e.target.value as EvoSettings['quickMenuKey'],
                        })
                      }
                      className={`${EVO_SELECT_CLASS} font-mono-tabular`}
                    >
                      <option value="F1">F1</option>
                      <option value="F2">F2</option>
                      <option value="m">M</option>
                      <option value="Backquote">` (Backquote)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {category === 'library' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.settings.categories.library}
                </h2>

                <div className="evo-panel space-y-5 rounded-3xl p-6">
                  <label className="block space-y-2 text-xs">
                    <span className="pl-1 text-[#A1A1AA]">
                      {settings.language === 'es'
                        ? 'Carpeta raíz (Linux objetivo)'
                        : 'Root folder (target Linux)'}
                    </span>
                    <input
                      type="text"
                      value={settings.libraryRootPath}
                      onChange={(e) => onUpdateSettings({ libraryRootPath: e.target.value })}
                      className={`${EVO_INPUT_CLASS} font-mono-tabular w-full text-xs`}
                    />
                  </label>

                  <label className="block space-y-2 text-xs">
                    <span className="pl-1 text-[#A1A1AA]">ROMs / ISOs</span>
                    <input
                      type="text"
                      value={settings.romsPath}
                      onChange={(e) => onUpdateSettings({ romsPath: e.target.value })}
                      className={`${EVO_INPUT_CLASS} font-mono-tabular w-full text-xs`}
                    />
                  </label>
                  {nativeDesktopEnabled && (
                    <div className="space-y-3 border-t border-white/[0.06] pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-white">
                            {settings.language === 'es'
                              ? 'Carpetas autorizadas para ROMs'
                              : 'Authorized ROM folders'}
                          </p>
                          <p className="mt-1 text-xs text-[#A1A1AA]">
                            {settings.language === 'es'
                              ? 'Solo se exploran las carpetas seleccionadas aquí.'
                              : 'Only folders selected here are scanned.'}
                          </p>
                        </div>
                        <ConsoleButton
                          variant="secondary"
                          size="sm"
                          onClick={() => void onChooseRomDirectories()}
                        >
                          <FolderOpen className="h-4 w-4" aria-hidden="true" />
                          <span>{settings.language === 'es' ? 'Añadir carpetas' : 'Add folders'}</span>
                        </ConsoleButton>
                      </div>
                      {nativeEngineCatalog?.romDirs.length ? (
                        <ul className="space-y-2">
                          {nativeEngineCatalog.romDirs.map((directory) => (
                            <li
                              key={directory}
                              className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0D0F12] px-3 py-2"
                            >
                              <span className="min-w-0 break-all font-mono text-xs text-[#A1A1AA]">
                                {directory}
                              </span>
                              <button
                                type="button"
                                aria-label={
                                  settings.language === 'es'
                                    ? `Quitar ${directory}`
                                    : `Remove ${directory}`
                                }
                                onClick={() => void onRemoveRomDirectory(directory)}
                                className="shrink-0 rounded-lg p-2 text-[#A1A1AA] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F5D400]"
                              >
                                <X className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-[#A1A1AA]">
                          {settings.language === 'es'
                            ? 'No hay carpetas ROM configuradas.'
                            : 'No ROM folders configured.'}
                        </p>
                      )}
                    </div>
                  )}

                  <label className="block space-y-2 text-xs">
                    <span className="pl-1 text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Partidas guardadas' : 'Save data directory'}
                    </span>
                    <input
                      type="text"
                      value={settings.savesPath}
                      onChange={(e) => onUpdateSettings({ savesPath: e.target.value })}
                      className={`${EVO_INPUT_CLASS} font-mono-tabular w-full text-xs`}
                    />
                  </label>
                </div>

                {nativeDesktopEnabled && (
                  <div className="evo-panel space-y-4 rounded-3xl p-6">
                    <h3 className="text-sm font-bold text-white">
                      {settings.language === 'es'
                        ? 'Proveedores de metadatos'
                        : 'Metadata providers'}
                    </h3>
                    {metadataProviderStatuses.length ? (
                      <div className="space-y-4">
                        {metadataProviderStatuses.map((provider) => (
                          <div
                            key={provider.id}
                            className="space-y-3 border-b border-white/[0.06] pb-4 last:border-0 last:pb-0"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <span className="text-xs font-semibold uppercase text-white">
                                {provider.id}
                              </span>
                              <span className="text-right text-xs text-[#A1A1AA]">
                                {provider.configured
                                  ? provider.authenticated
                                    ? settings.language === 'es'
                                      ? 'Autenticado en la última consulta'
                                      : 'Authenticated on last query'
                                    : settings.language === 'es'
                                      ? 'Credenciales configuradas; autenticación pendiente'
                                      : 'Credentials set; authentication pending'
                                  : provider.reason}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#A1A1AA]">
                              {provider.lastQueryIso
                                ? `${settings.language === 'es' ? 'Última consulta' : 'Last query'}: ${new Date(provider.lastQueryIso).toLocaleString()}${
                                    provider.lastResultCount !== null
                                      ? ` · ${provider.lastResultCount} ${settings.language === 'es' ? 'resultados' : 'results'}`
                                      : ''
                                  }`
                                : settings.language === 'es'
                                  ? 'Sin consultas todavía.'
                                  : 'No searches yet.'}
                            </p>
                            {provider.lastError && (
                              <p className="text-[11px] text-red-300">{provider.lastError}</p>
                            )}
                            {provider.id === 'igdb' && (
                              <div className="grid gap-2 sm:grid-cols-2">
                                {[
                                  ['client_id', 'Client ID'],
                                  ['client_secret', 'Client Secret'],
                                ].map(([field, label]) => (
                                  <input
                                    key={field}
                                    type={field === 'client_secret' ? 'password' : 'text'}
                                    value={metadataFields.igdb[field] ?? ''}
                                    onChange={(event) =>
                                      setMetadataFields((previous) => ({
                                        ...previous,
                                        igdb: { ...previous.igdb, [field]: event.target.value },
                                      }))
                                    }
                                    placeholder={label}
                                    className={EVO_INPUT_CLASS}
                                  />
                                ))}
                              </div>
                            )}
                            {provider.id === 'steamgriddb' && (
                              <input
                                type="password"
                                value={metadataFields.steamgriddb.api_key ?? ''}
                                onChange={(event) =>
                                  setMetadataFields((previous) => ({
                                    ...previous,
                                    steamgriddb: { api_key: event.target.value },
                                  }))
                                }
                                placeholder="API key"
                                className={EVO_INPUT_CLASS}
                              />
                            )}
                            {provider.id === 'screenscraper' && (
                              <div className="grid gap-2 sm:grid-cols-2">
                                {[
                                  ['dev_id', 'Developer ID'],
                                  ['dev_password', 'Developer password'],
                                  ['ssid', 'User ID'],
                                  ['sspassword', 'User password'],
                                ].map(([field, label]) => (
                                  <input
                                    key={field}
                                    type={field.includes('password') ? 'password' : 'text'}
                                    value={metadataFields.screenscraper[field] ?? ''}
                                    onChange={(event) =>
                                      setMetadataFields((previous) => ({
                                        ...previous,
                                        screenscraper: {
                                          ...previous.screenscraper,
                                          [field]: event.target.value,
                                        },
                                      }))
                                    }
                                    placeholder={label}
                                    className={EVO_INPUT_CLASS}
                                  />
                                ))}
                              </div>
                            )}
                            <div className="flex gap-2">
                              <ConsoleButton
                                variant="secondary"
                                size="sm"
                                onClick={() => void submitMetadataCredentials(provider.id)}
                              >
                                {settings.language === 'es'
                                  ? 'Usar en esta sesión'
                                  : 'Use for this session'}
                              </ConsoleButton>
                              {provider.configured && (
                                <ConsoleButton
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void submitMetadataCredentials(provider.id, true)}
                                >
                                  {settings.language === 'es' ? 'Quitar' : 'Clear'}
                                </ConsoleButton>
                              )}
                            </div>
                            <p className="text-[10px] text-[#71717A]">
                              {settings.language === 'es'
                                ? 'Las credenciales permanecen solo en memoria y se pierden al cerrar EVO.'
                                : 'Credentials stay in memory only and are cleared when EVO closes.'}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#A1A1AA]">
                        {settings.language === 'es'
                          ? 'Estado no disponible hasta conectar el motor nativo.'
                          : 'Status is unavailable until the native engine connects.'}
                      </p>
                    )}
                  </div>
                )}

                <ConsoleSwitch
                  label={
                    settings.language === 'es'
                      ? 'Ocultar títulos demo marcados como no instalados'
                      : 'Hide demo titles marked as not installed'
                  }
                  checked={settings.hideUninstalledDemo}
                  onChange={(next) => onUpdateSettings({ hideUninstalledDemo: next })}
                />
              </div>
            )}

            {category === 'emulators' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {settings.language === 'es' ? 'Emuladores' : 'Emulators'}
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="evo-panel rounded-3xl p-6">
                    <p className="text-xs text-[#A1A1AA]">
                      {settings.language === 'es'
                        ? 'Registrados en catálogo'
                        : 'Registered in catalog'}
                    </p>
                    <p className="font-display mt-1.5 text-5xl leading-none font-extrabold text-[#FFFFFF] tabular-nums">
                      {EMULATORS.length}
                    </p>
                  </div>
                  <div className="evo-panel rounded-3xl p-6">
                    <p className="text-xs text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Detectados instalados' : 'Detected installed'}
                    </p>
                    <p className="font-display mt-1.5 text-5xl leading-none font-extrabold text-[#087EFF] tabular-nums">
                      {installedEmuCount}
                    </p>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[#A1A1AA]">
                  {settings.language === 'es'
                    ? 'Cada emulador mantiene sus plantillas de vídeo, shaders, latencia de audio y rutas en el Centro de Emuladores.'
                    : 'Each emulator keeps its video, shader, audio latency, and path templates inside the Emulators Center.'}
                </p>
                {nativeDesktopEnabled && (
                  <div className="evo-panel divide-y divide-white/[0.06] rounded-3xl px-5">
                    {emulatorStatuses.map((emulator) => {
                      const name =
                        EMULATORS.find((item) => item.id === emulator.emulatorId)?.name ??
                        emulator.emulatorId;
                      const configuredPath =
                        nativeEngineCatalog?.emulatorPaths[emulator.emulatorId] ??
                        emulator.executablePath;
                      const configPath = nativeEngineCatalog?.emulatorConfigPaths[emulator.emulatorId];
                      return (
                        <div
                          key={emulator.emulatorId}
                          className="flex flex-col gap-3 py-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-white">{name}</p>
                              <p className="mt-1 break-all font-mono text-xs text-[#A1A1AA]">
                                {configuredPath ??
                                  (settings.language === 'es'
                                    ? 'Ruta no detectada'
                                    : 'Path not detected')}
                              </p>
                            </div>
                            <div className="flex shrink-0 gap-2">
                              <ConsoleButton
                                variant="secondary"
                                size="sm"
                                onClick={() => void onChooseEmulatorExecutable(emulator.emulatorId)}
                              >
                                {settings.language === 'es' ? 'Elegir .exe' : 'Choose .exe'}
                              </ConsoleButton>
                              {nativeEngineCatalog?.emulatorPaths[emulator.emulatorId] && (
                                <ConsoleButton
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void onClearEmulatorExecutable(emulator.emulatorId)}
                                >
                                  {settings.language === 'es' ? 'Quitar' : 'Clear'}
                                </ConsoleButton>
                              )}
                            </div>
                          </div>
                          {['xemu', 'retroarch'].includes(emulator.emulatorId) && (
                            <>
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/30 px-3 py-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-[#F5D400]">
                                  {settings.language === 'es'
                                    ? emulator.emulatorId === 'xemu'
                                      ? 'Configuración del sistema'
                                      : 'Núcleo RetroArch'
                                    : emulator.emulatorId === 'xemu'
                                      ? 'System configuration'
                                      : 'RetroArch core'}
                                </p>
                                <p className="mt-1 break-all font-mono text-[11px] text-[#A1A1AA]">
                                  {configPath ??
                                    (emulator.emulatorId === 'xemu'
                                      ? settings.language === 'es'
                                        ? 'Selecciona el archivo xemu.toml del usuario'
                                        : 'Select the user-owned xemu.toml file'
                                      : settings.language === 'es'
                                        ? 'Selecciona un núcleo compatible .dll'
                                        : 'Select a compatible .dll core')}
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <ConsoleButton
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => void onChooseEmulatorConfig(emulator.emulatorId)}
                                >
                                  {settings.language === 'es'
                                    ? emulator.emulatorId === 'xemu'
                                      ? 'Elegir .toml'
                                      : 'Elegir núcleo'
                                    : emulator.emulatorId === 'xemu'
                                      ? 'Choose .toml'
                                      : 'Choose core'}
                                </ConsoleButton>
                                {configPath && (
                                  <ConsoleButton
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => void onClearEmulatorConfig(emulator.emulatorId)}
                                  >
                                    {settings.language === 'es' ? 'Quitar' : 'Clear'}
                                  </ConsoleButton>
                                )}
                              </div>
                            </div>
                            <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
                              {settings.language === 'es'
                                ? emulator.emulatorId === 'xemu'
                                  ? 'EVO solo valida las rutas locales configuradas; no incluye ni descarga BIOS, MCPX, discos del sistema ni juegos.'
                                  : 'EVO utiliza el núcleo local seleccionado con la CLI de RetroArch; no descarga núcleos ni contenido.'
                                : emulator.emulatorId === 'xemu'
                                  ? 'EVO only validates configured local paths; it does not include or download BIOS, MCPX, system disks, or games.'
                                  : 'EVO uses the selected local core with RetroArch CLI; it does not download cores or content.'}
                            </p>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <ConsoleButton variant="primary" size="lg" onClick={onOpenEmulators}>
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {settings.language === 'es'
                      ? 'Abrir centro de emuladores'
                      : 'Open emulators center'}
                  </span>
                </ConsoleButton>
              </div>
            )}

            {category === 'system' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.settings.categories.system}
                </h2>

                <dl className="evo-panel divide-y divide-white/[0.06] rounded-3xl px-6 text-sm">
                  <div className="flex justify-between py-4">
                    <dt className="text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Producto' : 'Product'}
                    </dt>
                    <dd className="font-bold text-[#F5D400]">EVO CONSOLE OS</dd>
                  </div>
                  <div className="flex justify-between py-4">
                    <dt className="text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Lanzador' : 'Launcher'}
                    </dt>
                    <dd className="font-mono-tabular text-[#FFFFFF]">EVO Launcher 0.1.0</dd>
                  </div>
                  <div className="flex justify-between py-4">
                    <dt className="text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Sistema objetivo' : 'Target OS'}
                    </dt>
                    <dd className="text-[#D6D3CB]">
                      {settings.platformMode === 'windows'
                        ? 'Windows 11 x64'
                        : 'Fedora Atomic / Bazzite'}
                    </dd>
                  </div>
                  <div className="flex justify-between py-4">
                    <dt className="text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Modo de plataforma' : 'Platform Mode'}
                    </dt>
                    <dd className="font-mono-tabular font-bold text-[#F5D400]">
                      {connection.mode.toUpperCase()}
                    </dd>
                  </div>
                  <div className="flex justify-between py-4">
                    <dt className="text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Estado de conexión' : 'Connection State'}
                    </dt>
                    <dd
                      className={`font-mono-tabular font-bold ${
                        connection.status === 'CONNECTED'
                          ? 'text-[#087EFF]'
                          : connection.status === 'ERROR'
                          ? 'text-red-400'
                          : connection.status === 'CONNECTING'
                          ? 'text-[#F5D400]'
                          : 'text-[#FFFFFF]'
                      }`}
                    >
                      {connection.status}
                    </dd>
                  </div>
                </dl>

                {/* Platform Mode & Local Daemon */}
                <div className="evo-panel space-y-5 rounded-3xl p-6">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <span className="text-xs font-semibold text-[#A1A1AA]">
                      {settings.language === 'es' ? 'Modo de plataforma' : 'Platform mode'}
                    </span>
                    <div className="flex gap-1 rounded-full bg-black/40 p-1">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ platformMode: 'demo' })}
                        className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                          settings.platformMode === 'demo'
                            ? 'bg-[#F5D400] text-[#050607]'
                            : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                        }`}
                      >
                        DEMO
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ platformMode: 'linux' })}
                        className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                          settings.platformMode === 'linux'
                            ? 'bg-[#087EFF] text-[#050607]'
                            : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                        }`}
                      >
                        LINUX (API local)
                      </button>
                      {nativeDesktopEnabled && (
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ platformMode: 'windows' })}
                          className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                            settings.platformMode === 'windows'
                              ? 'bg-[#087EFF] text-[#050607]'
                              : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                          }`}
                        >
                          WINDOWS (NATIVO)
                        </button>
                      )}
                    </div>
                  </div>

                  {settings.platformMode === 'linux' && (
                    <label className="block space-y-1.5 text-xs">
                      <span className="pl-1 text-[#A1A1AA]">
                        {settings.language === 'es'
                          ? 'Endpoint HTTP del daemon local'
                          : 'Local daemon HTTP endpoint'}
                      </span>
                      <input
                        type="text"
                        value={settings.linuxServiceUrl}
                        onChange={(e) => onUpdateSettings({ linuxServiceUrl: e.target.value })}
                        className={`${EVO_INPUT_CLASS} font-mono-tabular w-full text-xs`}
                      />
                    </label>
                  )}

                  {settings.platformMode === 'windows' && (
                    <p className="text-xs leading-relaxed text-[#A1A1AA]">
                      {settings.language === 'es'
                        ? 'Lectura nativa de Windows, CPU, RAM y adaptadores gráficos. La indexación de juegos, emuladores, sensores y lanzamiento nativo siguen pendientes.'
                        : 'Native Windows, CPU, RAM, and display-adapter detection. Game indexing, emulators, sensors, and native launching are still pending.'}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void onConnectPlatform()}
                      disabled={connection.status === 'CONNECTING'}
                      className="inline-flex h-10 items-center justify-center rounded-full bg-[#087EFF] px-5 text-xs font-bold text-[#050607] transition-[filter,opacity] hover:brightness-105 disabled:opacity-60"
                    >
                      {connection.status === 'CONNECTING'
                        ? settings.language === 'es'
                          ? 'Conectando…'
                          : 'Connecting…'
                        : settings.language === 'es'
                        ? 'Probar conexión'
                        : 'Test connection'}
                    </button>
                    {connection.status === 'CONNECTED' && (
                      <ConsoleButton variant="secondary" size="sm" onClick={onDisconnectPlatform}>
                        {settings.language === 'es' ? 'Desconectar' : 'Disconnect'}
                      </ConsoleButton>
                    )}
                  </div>

                  {connection.errorMessage && (
                    <p className="rounded-2xl bg-red-500/[0.12] px-4 py-3 text-xs text-red-200 ring-1 ring-inset ring-red-500/35">
                      {connection.errorMessage}
                    </p>
                  )}

                  <div className="border-t border-white/[0.08] pt-5">
                    <p className="font-mono-tabular mb-3 text-[10px] font-bold tracking-[0.14em] text-[#A1A1AA] uppercase">
                      {settings.language === 'es'
                        ? 'Capacidades activas en el entorno actual'
                        : 'Active capabilities in current runtime'}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                      {Object.entries(capabilities).map(([key, enabled]) => (
                        <div
                          key={key}
                          className="flex items-center justify-between gap-2 rounded-2xl bg-black/35 px-3 py-2"
                        >
                          <span className="truncate text-[#A1A1AA]">{key}</span>
                          <span
                            className={`font-mono-tabular text-[10px] font-bold ${
                              enabled ? 'text-[#087EFF]' : 'text-[#7E808C]'
                            }`}
                          >
                            {enabled ? 'ON' : 'OFF'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {category === 'updates' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.settings.categories.updates}
                </h2>

                <p className="max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                  {settings.language === 'es'
                    ? 'En la versión Linux definitiva, EVO gestionará actualizaciones atómicas mediante rpm-ostree / bootc. En este entorno web no existe un servidor de actualizaciones conectado.'
                    : 'In the full Linux build, EVO will manage atomic updates via rpm-ostree / bootc. No update server is connected in this web build.'}
                </p>

                <div className="evo-panel flex flex-col justify-between gap-3 rounded-3xl p-5 sm:flex-row sm:items-center">
                  <span className="text-sm font-medium text-[#FFFFFF]">
                    {settings.language === 'es' ? 'Canal previsto' : 'Planned channel'}
                  </span>
                  <select
                    value={settings.updateChannel}
                    onChange={(e) =>
                      onUpdateSettings({
                        updateChannel: e.target.value as EvoSettings['updateChannel'],
                      })
                    }
                    className={EVO_SELECT_CLASS}
                  >
                    <option value="stable">Stable</option>
                    <option value="beta">Beta</option>
                    <option value="nightly">Nightly</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <ConsoleButton variant="primary" size="md" onClick={onCheckUpdatesDemo}>
                    {settings.language === 'es'
                      ? 'Registrar comprobación demo'
                      : 'Record demo check'}
                  </ConsoleButton>
                  <span className="font-mono-tabular text-xs text-[#A1A1AA]">
                    {lastUpdateCheckIso
                      ? `${settings.language === 'es' ? 'Última:' : 'Last:'} ${new Date(
                          lastUpdateCheckIso
                        ).toLocaleTimeString()}`
                      : settings.language === 'es'
                      ? 'Sin comprobaciones registradas'
                      : 'No checks recorded'}
                  </span>
                </div>
              </div>
            )}

            {category === 'backup' && (
              <div className="space-y-6">
                <h2 className="font-display text-4xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {settings.language === 'es' ? 'Copias de seguridad' : 'Backups'}
                </h2>
                <p className="max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                  {settings.language === 'es'
                    ? 'Exporta o restaura tus preferencias locales (favoritos, plantillas de emuladores, perfil de rendimiento y configuración). Los archivos físicos de partidas requieren el daemon Linux.'
                    : 'Export or restore your local preferences (favorites, emulator templates, performance profile, and settings). Physical save files require the Linux daemon.'}
                </p>

                <div className="evo-panel flex flex-wrap gap-3 rounded-3xl p-6">
                  <ConsoleButton variant="primary" size="md" onClick={handleExportBackup}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {settings.language === 'es' ? 'Exportar copia JSON' : 'Export JSON backup'}
                    </span>
                  </ConsoleButton>

                  <ConsoleButton
                    variant="secondary"
                    size="md"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4 text-[#087EFF]" aria-hidden="true" />
                    <span>
                      {settings.language === 'es' ? 'Importar copia JSON' : 'Import JSON backup'}
                    </span>
                  </ConsoleButton>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={handleImportFile}
                  />
                </div>

                {backupFeedback && (
                  <p className="inline-flex rounded-full bg-[#087EFF]/14 px-4 py-1.5 text-xs font-bold text-[#087EFF]">
                    {backupFeedback}
                  </p>
                )}

                <div>
                  <ConsoleButton
                    variant={confirmReset ? 'danger' : 'secondary'}
                    size="md"
                    onClick={handleResetClick}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{confirmReset ? dict.settings.resetConfirm : dict.settings.resetAll}</span>
                  </ConsoleButton>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
