import { useMemo, useState } from 'react';
import { ArrowRight, Calendar, Cpu, Layers, SlidersHorizontal } from 'lucide-react';
import { ConsoleFamily, ConsolePlatform, GameItem, Language } from '../types/evo';
import { EmulatorRuntimeStatus } from '../types/platform';
import { CONSOLES, CONSOLE_FAMILIES } from '../data/consoles';
import { EMULATORS_BY_ID } from '../data/emulators';
import { Dictionary } from '../data/i18n';
import { getGameVerificationStatus } from '../services/mediaResolver';
import { FAMILY_VISUAL_THEME, FamilyGlyph } from '../components/EvoIdentity';
import { ConsoleButton, ConsolePageHeader } from '../components/ConsolePrimitives';

interface ConsolesViewProps {
  games: GameItem[];
  emulatorStatuses: EmulatorRuntimeStatus[];
  language: Language;
  dict: Dictionary;
  onViewPlatformGames: (platformId: string) => void;
  onOpenEmulator: (emulatorId: string) => void;
}

const GENERATION_ORDER = [
  '2.ª–5.ª Gen',
  '3.ª Gen',
  '4.ª Gen',
  '5.ª Gen',
  '6.ª Gen',
  '7.ª Gen',
  '8.ª Gen',
  '8.ª–9.ª Gen',
  '9.ª Gen',
  'Portátil',
  'Arcade',
];

export function ConsolesView({
  games,
  emulatorStatuses,
  language,
  dict,
  onViewPlatformGames,
  onOpenEmulator,
}: ConsolesViewProps) {
  const [browseMode, setBrowseMode] = useState<'generation' | 'family'>('generation');
  const [activeFamily, setActiveFamily] = useState<'all' | ConsoleFamily>('all');
  const [activeGen, setActiveGen] = useState<string>('all');
  const [selectedConsoleId, setSelectedConsoleId] = useState<string>('ps2');

  const statusByEmuId = useMemo(
    () => Object.fromEntries(emulatorStatuses.map((s) => [s.emulatorId, s])),
    [emulatorStatuses]
  );

  const filteredConsoles = useMemo(() => {
    return CONSOLES.filter((c) => {
      if (activeFamily !== 'all' && c.family !== activeFamily) return false;
      if (activeGen !== 'all' && c.generation !== activeGen) return false;
      return true;
    });
  }, [activeFamily, activeGen]);

  const selectedConsole: ConsolePlatform =
    filteredConsoles.find((c) => c.id === selectedConsoleId) ||
    filteredConsoles[0] ||
    CONSOLES[0];

  const selectedEmulatorIds =
    selectedConsole.emulatorIds ??
    (selectedConsole.emulatorId ? [selectedConsole.emulatorId] : []);
  const selectedEmulator =
    selectedEmulatorIds
      .map((id) => EMULATORS_BY_ID[id])
      .find((emulator) => emulator && statusByEmuId[emulator.id]?.installed) ??
    selectedEmulatorIds.map((id) => EMULATORS_BY_ID[id]).find(Boolean) ??
    null;
  const selectedRuntime = selectedEmulator ? statusByEmuId[selectedEmulator.id] : undefined;
  const selectedGames = games.filter((g) => g.platformId === selectedConsole.id);
  const selectedGamesCount = selectedGames.length;
  const selectedAreDemoOnly =
    selectedGamesCount > 0 &&
    selectedGames.every((g) => getGameVerificationStatus(g) === 'DEMO');
  const selectedTheme = FAMILY_VISUAL_THEME[selectedConsole.family];

  const getCompatibilityLabel = (item: ConsolePlatform) => {
    const emulatorIds = item.emulatorIds ?? (item.emulatorId ? [item.emulatorId] : []);
    if (emulatorIds.some((id) => statusByEmuId[id]?.installed)) {
      return {
        text:
          language === 'es' ? 'Emulador instalado y verificado' : 'Emulator installed & verified',
        color: 'text-[#087EFF]',
      };
    }
    if (item.readiness === 'native_or_stream_future') {
      return {
        text: language === 'es' ? 'Sin emulación verificada' : 'No verified emulation',
        color: 'text-[#A1A1AA]',
      };
    }
    if (item.readiness === 'experimental_future') {
      return {
        text: language === 'es' ? 'Experimental · No verificado' : 'Experimental · Unverified',
        color: 'text-[#F5D400]',
      };
    }
    return {
      text: language === 'es' ? 'Previsto · No instalado' : 'Planned · Not installed',
      color: 'text-[#D6D3CB]',
    };
  };

  const selectedCompat = getCompatibilityLabel(selectedConsole);

  const formatGeneration = (gen: string) => {
    if (language === 'es') return gen;
    if (gen === 'Portátil') return 'Handheld';
    return gen
      .replace('2.ª–5.ª', '2nd–5th')
      .replace('8.ª–9.ª', '8th–9th')
      .replace('3.ª', '3rd')
      .replace('4.ª', '4th')
      .replace('5.ª', '5th')
      .replace('6.ª', '6th')
      .replace('7.ª', '7th')
      .replace('8.ª', '8th')
      .replace('9.ª', '9th');
  };

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker={language === 'es' ? 'ARQUITECTURAS Y ERAS' : 'SYSTEM ARCHIVE'}
          title={dict.consoles.title}
          subtitle={`${dict.consoles.subtitle} ${dict.consoles.disclaimer}`}
          actions={
            <div className="evo-panel flex items-center gap-1 rounded-full p-1">
              <button
                type="button"
                onClick={() => setBrowseMode('generation')}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-colors ${
                  browseMode === 'generation'
                    ? 'bg-[#F5D400] text-[#050607] shadow-[0_6px_18px_rgba(245,212,0,0.3)]'
                    : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{language === 'es' ? 'Por generación' : 'By generation'}</span>
              </button>
              <button
                type="button"
                onClick={() => setBrowseMode('family')}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-colors ${
                  browseMode === 'family'
                    ? 'bg-[#F5D400] text-[#050607] shadow-[0_6px_18px_rgba(245,212,0,0.3)]'
                    : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{language === 'es' ? 'Por fabricante' : 'By manufacturer'}</span>
              </button>
            </div>
          }
        />

        {/* Combined Floating Timeline + Manufacturer Filter Card */}
        <div className="evo-panel space-y-3.5 rounded-3xl p-4 sm:p-5">
          {/* Interactive Generation Timeline Pills */}
          <div
            aria-label={language === 'es' ? 'Cronología de generaciones' : 'Generation timeline'}
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5"
          >
            <button
              type="button"
              onClick={() => setActiveGen('all')}
              className={`h-9 shrink-0 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-colors ${
                activeGen === 'all'
                  ? 'bg-[#F5D400] text-[#050607]'
                  : 'bg-white/[0.05] text-[#A1A1AA] hover:bg-[#FFE54D]/[0.1] hover:text-[#FFFFFF]'
              }`}
            >
              {language === 'es' ? 'Todas las eras' : 'All eras'}
            </button>
            {GENERATION_ORDER.map((gen) => {
              const count = CONSOLES.filter((c) => c.generation === gen).length;
              if (count === 0) return null;
              const active = activeGen === gen;
              return (
                <button
                  key={gen}
                  type="button"
                  onClick={() => setActiveGen(gen)}
                  className={`h-9 shrink-0 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#087EFF] text-[#050607]'
                      : 'bg-white/[0.05] text-[#A1A1AA] hover:bg-[#FFE54D]/[0.1] hover:text-[#FFFFFF]'
                  }`}
                >
                  <span>{formatGeneration(gen)}</span>
                  <span className="font-mono-tabular ml-1.5 opacity-70">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Manufacturer Pills */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-white/[0.07] pt-3.5">
            <button
              type="button"
              onClick={() => setActiveFamily('all')}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                activeFamily === 'all'
                  ? 'bg-[#F5D400] text-[#050607]'
                  : 'bg-white/[0.05] text-[#A1A1AA] hover:bg-[#FFE54D]/[0.1] hover:text-[#FFFFFF]'
              }`}
            >
              {dict.consoles.filterAll}
            </button>
            {CONSOLE_FAMILIES.map((family) => {
              const theme = FAMILY_VISUAL_THEME[family.id];
              const active = activeFamily === family.id;
              return (
                <button
                  key={family.id}
                  type="button"
                  onClick={() => setActiveFamily(family.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#F5D400] text-[#050607]'
                      : 'bg-white/[0.05] text-[#A1A1AA] hover:bg-[#FFE54D]/[0.1] hover:text-[#FFFFFF]'
                  }`}
                >
                  <FamilyGlyph
                    family={family.id}
                    color={active ? '#050607' : theme.accent}
                    className="h-3.5 w-3.5"
                  />
                  <span>{family.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Explorer Split: Left System Gallery + Right Sticky Museum Dossier */}
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.28fr)_minmax(360px,0.72fr)]">
          <div className="space-y-9">
            {browseMode === 'generation'
              ? GENERATION_ORDER.filter((gen) =>
                  filteredConsoles.some((c) => c.generation === gen)
                ).map((gen) => {
                  const items = filteredConsoles.filter((c) => c.generation === gen);
                  return (
                    <section key={gen} className="space-y-3.5">
                      <div className="flex items-baseline justify-between px-1">
                        <h2 className="font-display text-3xl font-extrabold tracking-wide text-[#FFFFFF]">
                          {formatGeneration(gen)}
                        </h2>
                        <span className="font-mono-tabular rounded-full bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-[#A1A1AA]">
                          {items.length} {language === 'es' ? 'sistemas' : 'systems'}
                        </span>
                      </div>
                      <div className="grid gap-3.5 sm:grid-cols-2">
                        {items.map((item) => {
                          const selected = item.id === selectedConsole.id;
                          const theme = FAMILY_VISUAL_THEME[item.family];
                          const compat = getCompatibilityLabel(item);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSelectedConsoleId(item.id)}
                              className={`evo-tile relative flex items-center justify-between gap-4 overflow-hidden rounded-3xl border p-5 text-left transition-colors ${
                                selected
                                  ? 'border-[#F5D400] ring-2 ring-[#F5D400]/40'
                                  : 'border-[#252A30] bg-[#0D0F12] hover:border-white/[0.22]'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-4">
                                <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#050607] p-2">
                                  {item.imageUrl ? (
                                    <img
                                      src={item.imageUrl}
                                      alt={`${item.name} hardware`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full object-contain"
                                    />
                                  ) : (
                                    <span className="text-center text-[9px] text-[#71717A]">
                                      {language === 'es' ? 'Foto pendiente' : 'Photo unavailable'}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-bold text-white">{item.shortName}</p>
                                  <p className="mt-1 truncate text-xs text-[#A1A1AA]">
                                    {item.familyLabel} · {item.years}
                                  </p>
                                  <p className={`mt-1 truncate text-xs ${compat.color}`}>{compat.text}</p>
                                </div>
                              </div>
                              <span className="shrink-0 rounded-lg bg-[#15181D] px-2.5 py-1 font-mono-tabular text-[10px] text-[#A1A1AA]">
                                {item.generation}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              : CONSOLE_FAMILIES.filter((f) =>
                  filteredConsoles.some((c) => c.family === f.id)
                ).map((family) => {
                  const items = filteredConsoles.filter((c) => c.family === family.id);
                  const theme = FAMILY_VISUAL_THEME[family.id];
                  return (
                    <section key={family.id} className="space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 items-center justify-center rounded-2xl"
                            style={{ backgroundColor: `${theme.accent}22` }}
                          >
                            <FamilyGlyph
                              family={family.id}
                              color={theme.accent}
                              className="h-4.5 w-4.5"
                            />
                          </span>
                          <h2
                            className="font-display text-3xl font-extrabold tracking-wide"
                            style={{ color: theme.accent }}
                          >
                            {family.label}
                          </h2>
                        </div>
                        <span className="text-xs text-[#A1A1AA]">
                          {language === 'es' ? family.taglineEs : family.taglineEn}
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {items.map((item) => {
                          const selected = item.id === selectedConsole.id;
                          const compat = getCompatibilityLabel(item);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSelectedConsoleId(item.id)}
                              className={`evo-panel flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left transition-colors ${
                                selected
                                  ? 'border-[#F5D400] bg-[#1B1618] ring-1 ring-[#F5D400]/50'
                                  : 'hover:border-white/[0.18] hover:bg-[#191B23]'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-4">
                                <span
                                  className="font-display w-16 shrink-0 text-2xl font-extrabold"
                                  style={{ color: theme.accent }}
                                >
                                  {item.monogram}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-bold text-[#FFFFFF]">
                                    {item.name}
                                  </p>
                                  <p className="font-mono-tabular text-xs text-[#A1A1AA]">
                                    {item.years} · {formatGeneration(item.generation)}
                                  </p>
                                </div>
                              </div>
                              <span className={`shrink-0 text-xs font-semibold ${compat.color}`}>
                                {compat.text}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
          </div>

          {/* Right Sticky Museum Specification Dossier */}
          <aside
            className="evo-panel-strong relative self-start overflow-hidden rounded-[28px] p-7 xl:sticky xl:top-24"
          >
            <div aria-hidden="true" className="evo-dot-grid pointer-events-none absolute inset-0 opacity-45" />

            <div className="relative z-10">
              <div className="mb-6 flex h-40 items-center justify-center overflow-hidden rounded-2xl bg-[#050607] p-5">
                {selectedConsole.imageUrl ? (
                  <img
                    src={selectedConsole.imageUrl}
                    alt={`${selectedConsole.name} hardware`}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <span className="text-center text-xs text-[#71717A]">
                    {language === 'es' ? 'Fotografía pendiente' : 'Hardware photo unavailable'}
                  </span>
                )}
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span
                    className="font-mono-tabular inline-flex rounded-full px-3 py-1 text-[10px] font-bold tracking-[0.14em] uppercase"
                    style={{
                      backgroundColor: `${selectedTheme.accent}22`,
                      color: selectedTheme.accent,
                    }}
                  >
                    {selectedConsole.familyLabel} · {formatGeneration(selectedConsole.generation)}
                  </span>
                  <h2 className="font-display mt-3 text-5xl leading-[0.88] font-extrabold text-[#FFFFFF]">
                    {selectedConsole.shortName}
                  </h2>
                  <p className="mt-1.5 text-xs text-[#A1A1AA]">{selectedConsole.name}</p>
                </div>
                <div
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl border"
                  style={{
                    borderColor: `${selectedTheme.accent}45`,
                    backgroundColor: `${selectedTheme.accent}18`,
                  }}
                >
                  <FamilyGlyph
                    family={selectedConsole.family}
                    color={selectedTheme.accent}
                    className="h-8 w-8"
                  />
                </div>
              </div>

              <dl className="mt-6 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl bg-black/35 p-4">
                  <dt className="text-[#A1A1AA]">{language === 'es' ? 'Período' : 'Era'}</dt>
                  <dd className="font-mono-tabular mt-1 text-base font-bold text-[#FFFFFF]">
                    {selectedConsole.years}
                  </dd>
                </div>
                <div className="rounded-2xl bg-black/35 p-4">
                  <dt className="text-[#A1A1AA]">
                    {selectedAreDemoOnly
                      ? language === 'es'
                        ? 'Títulos demo'
                        : 'Demo titles'
                      : language === 'es'
                      ? 'Títulos'
                      : 'Titles'}
                  </dt>
                  <dd className="font-mono-tabular mt-1 text-base font-bold text-[#F5D400]">
                    {selectedGamesCount}
                  </dd>
                </div>
                <div className="col-span-2 rounded-2xl bg-black/35 p-4">
                  <dt className="text-[#A1A1AA]">
                    {language === 'es'
                      ? 'Compatibilidad / Disponibilidad'
                      : 'Compatibility / Availability'}
                  </dt>
                  <dd className={`mt-1 text-sm font-bold ${selectedCompat.color}`}>
                    {selectedCompat.text}
                  </dd>
                </div>
              </dl>

              <p className="mt-5 text-xs leading-relaxed text-[#D6D3CB]">
                {language === 'es'
                  ? selectedConsole.statusNoteEs
                  : selectedConsole.statusNoteEn}
              </p>

              <div className="mt-5 rounded-2xl bg-black/45 p-4 ring-1 ring-inset ring-white/[0.08]">
                <p className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
                  <Cpu className="h-3.5 w-3.5 text-[#087EFF]" aria-hidden="true" />
                  <span>
                    {language === 'es' ? 'Emulador asociado' : 'Associated emulator'}
                  </span>
                </p>
                <p className="mt-1.5 text-sm font-bold text-[#FFFFFF]">
                  {selectedEmulator ? selectedEmulator.name : dict.consoles.noEmulator}
                </p>
                {selectedEmulator && (
                  <p className="font-mono-tabular mt-1 text-xs text-[#A1A1AA]">
                    {selectedRuntime?.installed
                      ? `${language === 'es' ? 'Detectado' : 'Detected'} · ${selectedRuntime.detectedVersion || 'OK'}`
                      : selectedEmulator.integrationMethod}
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-col gap-2.5">
                {selectedGamesCount > 0 && (
                  <ConsoleButton
                    variant="primary"
                    size="lg"
                    onClick={() => onViewPlatformGames(selectedConsole.id)}
                    className="w-full"
                  >
                    <span>{dict.consoles.viewGames}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </ConsoleButton>
                )}
                {selectedEmulator && (
                  <ConsoleButton
                    variant="secondary"
                    size="lg"
                    onClick={() => onOpenEmulator(selectedEmulator.id)}
                    className="w-full"
                  >
                    <SlidersHorizontal className="h-4 w-4 text-[#087EFF]" aria-hidden="true" />
                    <span>{dict.consoles.openEmulator}</span>
                  </ConsoleButton>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
