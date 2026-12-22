import { useEffect, useMemo, useState } from 'react';
import { FileTerminal, RotateCcw, Save, Search, ShieldAlert, X } from 'lucide-react';
import { EmulatorConfig, GameItem, Language, VideoBackend } from '../types/evo';
import { EmulatorRuntimeStatus } from '../types/platform';
import { EMULATORS, EMULATORS_BY_ID } from '../data/emulators';
import { CONSOLES_BY_ID } from '../data/consoles';
import { Dictionary } from '../data/i18n';
import {
  ConsoleButton,
  ConsolePageHeader,
  ConsoleSwitch,
  EVO_INPUT_CLASS,
  EVO_SELECT_CLASS,
} from '../components/ConsolePrimitives';
import { EmulatorCatalog } from './EmulatorCatalog';

interface EmulatorsViewProps {
  games: GameItem[];
  favoriteIds: string[];
  emulatorConfigs: Record<string, EmulatorConfig>;
  emulatorStatuses: EmulatorRuntimeStatus[];
  initialEmulatorId: string | null;
  language: Language;
  dict: Dictionary;
  onSaveConfig: (emulatorId: string, config: EmulatorConfig) => void;
  onOpenGame: (game: GameItem) => void;
  onToggleFavorite: (gameId: string) => void;
}

type RuntimeStateKind = 'INSTALADO' | 'DISPONIBLE' | 'NO INSTALADO' | 'NO VERIFICADO';

export function EmulatorsView({
  games,
  favoriteIds,
  emulatorConfigs,
  emulatorStatuses,
  initialEmulatorId,
  language,
  dict,
  onSaveConfig,
  onOpenGame,
  onToggleFavorite,
}: EmulatorsViewProps) {
  const statusById = useMemo(
    () => Object.fromEntries(emulatorStatuses.map((s) => [s.emulatorId, s])),
    [emulatorStatuses]
  );

  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | RuntimeStateKind>('all');
  const [selectedId, setSelectedId] = useState<string>(initialEmulatorId || EMULATORS[0].id);
  const [draft, setDraft] = useState<EmulatorConfig>(
    () => emulatorConfigs[initialEmulatorId || EMULATORS[0].id] || EMULATORS[0].defaultConfig
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [configPanel, setConfigPanel] = useState(false);

  useEffect(() => {
    if (initialEmulatorId && EMULATORS_BY_ID[initialEmulatorId]) {
      setSelectedId(initialEmulatorId);
    }
  }, [initialEmulatorId]);

  useEffect(() => {
    const info = EMULATORS_BY_ID[selectedId] || EMULATORS[0];
    setDraft({ ...(emulatorConfigs[selectedId] || info.defaultConfig) });
    setSavedNotice(false);
  }, [selectedId, emulatorConfigs]);

  const classifyEmulator = (emuId: string, fallbackStatus: string): RuntimeStateKind => {
    const rt = statusById[emuId];
    if (rt?.installed) return 'INSTALADO';
    if (fallbackStatus === 'experimental') return 'NO VERIFICADO';
    if (fallbackStatus === 'planned_flatpak') return 'DISPONIBLE';
    return 'NO INSTALADO';
  };

  const stateLabel = (kind: RuntimeStateKind) => {
    if (language === 'en') {
      if (kind === 'INSTALADO') return 'INSTALLED';
      if (kind === 'DISPONIBLE') return 'AVAILABLE';
      if (kind === 'NO VERIFICADO') return 'UNVERIFIED';
      return 'NOT INSTALLED';
    }
    return kind;
  };

  const stateBadgeClass = (kind: RuntimeStateKind) => {
    if (kind === 'INSTALADO') return 'bg-[#087EFF]/18 text-[#087EFF]';
    if (kind === 'DISPONIBLE') return 'bg-[#F5D400]/18 text-[#F5D400]';
    if (kind === 'NO VERIFICADO') return 'bg-white/[0.08] text-[#A1A1AA]';
    return 'bg-red-500/18 text-red-300';
  };

  const stateColor = (kind: RuntimeStateKind) => {
    if (kind === 'INSTALADO') return 'text-[#087EFF]';
    if (kind === 'DISPONIBLE') return 'text-[#F5D400]';
    if (kind === 'NO VERIFICADO') return 'text-[#A1A1AA]';
    return 'text-red-300';
  };

  const counts = useMemo(() => {
    const res = {
      INSTALADO: 0,
      DISPONIBLE: 0,
      'NO INSTALADO': 0,
      'NO VERIFICADO': 0,
    };
    for (const emu of EMULATORS) {
      res[classifyEmulator(emu.id, emu.status)] += 1;
    }
    return res;
  }, [statusById]);

  const filteredEmulators = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EMULATORS.filter((emu) => {
      const kind = classifyEmulator(emu.id, emu.status);
      if (stateFilter !== 'all' && kind !== stateFilter) return false;
      if (!q) return true;
      const platNames = emu.supportedPlatforms
        .map((id) => CONSOLES_BY_ID[id]?.shortName || id)
        .join(' ')
        .toLowerCase();
      return (
        emu.name.toLowerCase().includes(q) ||
        emu.integrationMethod.toLowerCase().includes(q) ||
        platNames.includes(q)
      );
    });
  }, [query, stateFilter, statusById]);

  const selected = EMULATORS_BY_ID[selectedId] || filteredEmulators[0] || EMULATORS[0];
  const selectedRuntime = statusById[selected.id];
  const selectedKind = classifyEmulator(selected.id, selected.status);

  const handleSave = () => {
    onSaveConfig(selected.id, draft);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  const handleReset = () => {
    const defaults = { ...selected.defaultConfig };
    setDraft(defaults);
    onSaveConfig(selected.id, defaults);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  if (!configPanel) {
    return (
      <EmulatorCatalog
        games={games}
        favoriteIds={favoriteIds}
        emulatorStatuses={emulatorStatuses}
        language={language}
        dict={dict}
        onOpenGame={onOpenGame}
        onToggleFavorite={onToggleFavorite}
        onOpenConfig={() => setConfigPanel(true)}
      />
    );
  }

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <ConsoleButton variant="secondary" size="sm" onClick={() => setConfigPanel(false)}>
          {language === 'es' ? 'Volver a la biblioteca de consolas' : 'Back to console library'}
        </ConsoleButton>
        <ConsolePageHeader
          kicker={language === 'es' ? 'CENTRO DE EMULACIÓN' : 'EMULATION CONTROL'}
          title={dict.emulators.title}
          subtitle={`${dict.emulators.subtitle} ${dict.emulators.disclaimer}`}
        />

        {/* 4-State Bento Counter Cards */}
        <section className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
          {(
            [
              ['INSTALADO', counts.INSTALADO, 'rgba(8,126,255,0.16)'],
              ['DISPONIBLE', counts.DISPONIBLE, 'rgba(245,212,0,0.16)'],
              ['NO INSTALADO', counts['NO INSTALADO'], 'rgba(248,113,113,0.16)'],
              ['NO VERIFICADO', counts['NO VERIFICADO'], 'rgba(255,255,255,0.06)'],
            ] as const
          ).map(([kind, count, glow]) => {
            const active = stateFilter === kind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => setStateFilter((prev) => (prev === kind ? 'all' : kind))}
                className={`evo-tile relative overflow-hidden rounded-3xl border px-6 py-5 text-left transition-colors ${
                  active
                    ? 'border-[#F5D400] ring-2 ring-[#F5D400]/40'
                    : 'border-white/[0.08] hover:border-white/[0.2]'
                }`}
                style={{
                  backgroundImage: `radial-gradient(circle at 90% 10%, ${glow} 0%, transparent 64%), linear-gradient(160deg, #15181D 0%, #0E0F14 100%)`,
                }}
              >
                <p className="font-mono-tabular text-[11px] font-bold tracking-[0.12em] text-[#A1A1AA]">
                  {stateLabel(kind)}
                </p>
                <p className={`font-display mt-1.5 text-5xl leading-none font-extrabold tabular-nums ${stateColor(kind)}`}>
                  {count}
                </p>
              </button>
            );
          })}
        </section>

        {/* Search & Reset Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative max-w-md min-w-[240px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                language === 'es'
                  ? 'Buscar emulador, sistema o Flatpak…'
                  : 'Search emulator, system, or Flatpak…'
              }
              className={`${EVO_INPUT_CLASS} w-full pr-10 pl-11`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={language === 'es' ? 'Limpiar búsqueda' : 'Clear search'}
                className="absolute top-1/2 right-3.5 -translate-y-1/2 text-[#A1A1AA] hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {stateFilter !== 'all' && (
            <ConsoleButton variant="secondary" size="sm" onClick={() => setStateFilter('all')}>
              {dict.library.resetFilters}
            </ConsoleButton>
          )}
        </div>

        {/* Split Rack Console */}
        <div className="grid gap-8 xl:grid-cols-[0.9fr_1.1fr]">
          {/* Left Emulator Catalog Cards */}
          <div className="space-y-2.5 self-start">
            {filteredEmulators.length === 0 ? (
              <div className="evo-panel rounded-3xl px-6 py-14 text-center text-xs text-[#A1A1AA]">
                {dict.library.emptyTitle}
              </div>
            ) : (
              filteredEmulators.map((emu) => {
                const isSelected = emu.id === selected.id;
                const kind = classifyEmulator(emu.id, emu.status);
                const rt = statusById[emu.id];
                return (
                  <button
                    key={emu.id}
                    type="button"
                    onClick={() => setSelectedId(emu.id)}
                    className={`flex w-full items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-left transition-all ${
                      isSelected
                        ? 'border-[#F5D400] bg-[#1C1618] shadow-[0_14px_30px_rgba(0,0,0,0.4)]'
                        : 'border-white/[0.07] bg-[#121319] hover:border-white/[0.18] hover:bg-[#181A22]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span
                          className={`font-display text-2xl leading-none font-extrabold tracking-wide ${
                            isSelected ? 'text-[#F5D400]' : 'text-[#FFFFFF]'
                          }`}
                        >
                          {emu.name}
                        </span>
                        <span className="font-mono-tabular text-xs text-[#A1A1AA]">
                          {rt?.detectedVersion || emu.plannedVersion}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#A1A1AA]">
                        {emu.supportedPlatforms
                          .slice(0, 4)
                          .map((id) => CONSOLES_BY_ID[id]?.shortName || id.toUpperCase())
                          .join(', ')}
                        {emu.supportedPlatforms.length > 4
                          ? ` +${emu.supportedPlatforms.length - 4}`
                          : ''}
                      </p>
                    </div>
                    <span
                      className={`font-mono-tabular shrink-0 rounded-full px-3 py-1 text-[10px] font-bold ${stateBadgeClass(kind)}`}
                    >
                      {stateLabel(kind)}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Sticky Rack Inspector */}
          <section className="evo-panel-strong self-start overflow-hidden rounded-[28px] p-6 sm:p-8 xl:sticky xl:top-24">
            <div className="border-b border-white/[0.08] pb-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular rounded-full bg-[#087EFF]/14 px-3 py-1 text-[11px] font-bold text-[#087EFF]">
                  {selected.integrationMethod}
                </span>
                <span className={`font-mono-tabular rounded-full px-3 py-1 text-[10px] font-bold ${stateBadgeClass(selectedKind)}`}>
                  {stateLabel(selectedKind)}
                </span>
              </div>
              <h2 className="font-display mt-3 text-5xl leading-none font-extrabold tracking-tight text-[#FFFFFF]">
                {selected.name}
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                {language === 'es' ? selected.compatibilityEs : selected.compatibilityEn}
              </p>

              {/* Runtime Executable & Dependency Details */}
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="min-w-0 rounded-2xl bg-black/35 p-4 text-xs ring-1 ring-inset ring-white/[0.07]">
                  <p className="flex items-center gap-1.5 text-[#A1A1AA]">
                    <FileTerminal className="h-3.5 w-3.5 text-[#087EFF]" aria-hidden="true" />
                    <span>{language === 'es' ? 'Ruta de ejecutable' : 'Executable path'}</span>
                  </p>
                  <p className="font-mono-tabular mt-1.5 truncate font-semibold text-[#FFFFFF]">
                    {selectedRuntime?.executablePath ||
                      selectedRuntime?.reason ||
                      (language === 'es' ? 'No detectado en el sistema' : 'Not detected on system')}
                  </p>
                </div>
                <div className="rounded-2xl bg-black/35 p-4 text-xs ring-1 ring-inset ring-white/[0.07]">
                  <p className="flex items-center gap-1.5 text-[#A1A1AA]">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#F5D400]" aria-hidden="true" />
                    <span>{language === 'es' ? 'Dependencias' : 'Dependencies'}</span>
                  </p>
                  <p className="mt-1.5 font-semibold text-[#D6D3CB]">
                    {selected.defaultConfig.videoBackend} · SDL2/SDL3 ·{' '}
                    {selected.supportedPlatforms.length}{' '}
                    {language === 'es' ? 'plataformas' : 'platforms'}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 space-y-6">
              {/* Video */}
              <div className="space-y-4">
                <p className="font-mono-tabular text-[11px] font-bold tracking-[0.14em] text-[#F5D400] uppercase">
                  {language === 'es' ? 'Vídeo y renderizado' : 'Video & rendering'}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5 text-xs">
                    <span className="block pl-1 text-[#A1A1AA]">{dict.emulators.backend}</span>
                    <select
                      value={draft.videoBackend}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, videoBackend: e.target.value as VideoBackend }))
                      }
                      className={`${EVO_SELECT_CLASS} w-full`}
                    >
                      <option value="Vulkan">Vulkan</option>
                      <option value="OpenGL">OpenGL</option>
                      <option value="Software">Software</option>
                    </select>
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="block pl-1 text-[#A1A1AA]">{dict.emulators.resolution}</span>
                    <input
                      type="text"
                      value={draft.internalResolution}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, internalResolution: e.target.value }))
                      }
                      className={`${EVO_INPUT_CLASS} w-full`}
                    />
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="block pl-1 text-[#A1A1AA]">{dict.emulators.shader}</span>
                    <input
                      type="text"
                      value={draft.shaderPreset}
                      onChange={(e) => setDraft((d) => ({ ...d, shaderPreset: e.target.value }))}
                      className={`${EVO_INPUT_CLASS} w-full`}
                    />
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="block pl-1 text-[#A1A1AA]">{dict.emulators.frameLimit}</span>
                    <input
                      type="number"
                      min={30}
                      max={240}
                      step={10}
                      value={draft.frameLimit}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, frameLimit: Number(e.target.value) || 60 }))
                      }
                      className={`${EVO_INPUT_CLASS} font-mono-tabular w-full`}
                    />
                  </label>
                </div>

                <div className="space-y-2.5">
                  <ConsoleSwitch
                    compact
                    label={dict.emulators.vsync}
                    checked={draft.vsync}
                    onChange={(next) => setDraft((d) => ({ ...d, vsync: next }))}
                  />
                  <ConsoleSwitch
                    compact
                    label={dict.emulators.integerScaling}
                    checked={draft.integerScaling}
                    onChange={(next) => setDraft((d) => ({ ...d, integerScaling: next }))}
                  />
                </div>
              </div>

              {/* Audio, Input & Saves */}
              <div className="space-y-4">
                <p className="font-mono-tabular text-[11px] font-bold tracking-[0.14em] text-[#087EFF] uppercase">
                  {language === 'es' ? 'Audio, entrada y rutas' : 'Audio, input & paths'}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-1.5 text-xs">
                    <span className="block pl-1 text-[#A1A1AA]">{dict.emulators.controllerPreset}</span>
                    <select
                      value={draft.controllerProfile}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          controllerProfile: e.target.value as 'xbox' | 'playstation' | 'auto',
                        }))
                      }
                      className={`${EVO_SELECT_CLASS} w-full`}
                    >
                      <option value="auto">Auto (SDL)</option>
                      <option value="xbox">Xbox Layout</option>
                      <option value="playstation">PlayStation Layout</option>
                    </select>
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="block pl-1 text-[#A1A1AA]">{dict.emulators.audioLatency}</span>
                    <input
                      type="number"
                      min={8}
                      max={128}
                      step={4}
                      value={draft.audioLatencyMs}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, audioLatencyMs: Number(e.target.value) || 32 }))
                      }
                      className={`${EVO_INPUT_CLASS} font-mono-tabular w-full`}
                    />
                  </label>
                </div>

                <label className="block space-y-1.5 text-xs">
                  <span className="block pl-1 text-[#A1A1AA]">{dict.emulators.savesPath}</span>
                  <input
                    type="text"
                    value={draft.savesPath}
                    onChange={(e) => setDraft((d) => ({ ...d, savesPath: e.target.value }))}
                    className={`${EVO_INPUT_CLASS} font-mono-tabular w-full text-xs`}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.08] pt-5">
                <ConsoleButton variant="primary" size="md" onClick={handleSave}>
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{dict.emulators.saveConfig}</span>
                </ConsoleButton>
                <ConsoleButton variant="secondary" size="md" onClick={handleReset}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{dict.emulators.resetConfig}</span>
                </ConsoleButton>
                {savedNotice && (
                  <span className="rounded-full bg-[#087EFF]/16 px-3 py-1 text-xs font-bold text-[#087EFF]">
                    {dict.emulators.savedFeedback}
                  </span>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
