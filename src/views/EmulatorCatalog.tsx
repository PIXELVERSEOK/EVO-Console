import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpDown, Check, Heart, Search, Settings2 } from 'lucide-react';
import { CONSOLES } from '../data/consoles';
import { EMULATORS_BY_ID } from '../data/emulators';
import { Dictionary } from '../data/i18n';
import { EmulatorRuntimeStatus } from '../types/platform';
import { GameItem, Language } from '../types/evo';
import { GameCover } from '../components/GameCover';
import { ConsolePageHeader } from '../components/ConsolePrimitives';

const EMULATOR_SYSTEM_IDS = [
  'atari',
  'nes',
  'snes',
  'n64',
  'gb',
  'gba',
  'nds',
  'gamecube',
  'wii',
  'ps1',
  'ps2',
  'psp',
  'ps3',
  'mastersystem',
  'genesis',
  'dreamcast',
  'mame',
  'neogeo',
  'xbox',
  'xbox360',
];

interface EmulatorCatalogProps {
  games: GameItem[];
  favoriteIds: string[];
  emulatorStatuses: EmulatorRuntimeStatus[];
  language: Language;
  dict: Dictionary;
  onOpenGame: (game: GameItem) => void;
  onToggleFavorite: (gameId: string) => void;
  onOpenConfig: () => void;
}

export function EmulatorCatalog({
  games,
  favoriteIds,
  emulatorStatuses,
  language,
  dict,
  onOpenGame,
  onToggleFavorite,
  onOpenConfig,
}: EmulatorCatalogProps) {
  const [selectedConsoleId, setSelectedConsoleId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [alphabetical, setAlphabetical] = useState(true);

  const consoles = useMemo(
    () => EMULATOR_SYSTEM_IDS.map((id) => CONSOLES.find((console) => console.id === id)).filter((item) => item !== undefined),
    []
  );
  const selectedConsole = consoles.find((console) => console.id === selectedConsoleId) ?? null;
  const selectedGames = useMemo(() => {
    if (!selectedConsole) return [];
    const searchTerm = query.trim().toLocaleLowerCase();
    return games
      .filter((game) => game.platformId === selectedConsole.id)
      .filter((game) => !favoritesOnly || favoriteIds.includes(game.id))
      .filter((game) => !searchTerm || game.title.toLocaleLowerCase().includes(searchTerm))
      .sort((a, b) => (alphabetical ? a.title.localeCompare(b.title) : b.year - a.year));
  }, [alphabetical, favoriteIds, favoritesOnly, games, query, selectedConsole]);

  const runtimeFor = (emulatorId: string | null) =>
    emulatorStatuses.find((status) => status.emulatorId === emulatorId);
  const emulatorIdsFor = (consoleId: string) => {
    const console = CONSOLES.find((item) => item.id === consoleId);
    return console?.emulatorIds ?? (console?.emulatorId ? [console.emulatorId] : []);
  };
  const emulatorLabel = (consoleId: string) => {
    const ids = emulatorIdsFor(consoleId);
    if (!ids.length) return language === 'es' ? 'No asociado' : 'Not associated';
    return ids
      .map((id) => {
        const installed = runtimeFor(id)?.installed;
        const label = EMULATORS_BY_ID[id]?.name ?? id;
        return `${label}: ${installed ? (language === 'es' ? 'instalado' : 'installed') : (language === 'es' ? 'no detectado' : 'not detected')}`;
      })
      .join(' · ');
  };

  const headerActions = (
    <button
      type="button"
      onClick={onOpenConfig}
      className="inline-flex items-center gap-2 rounded-full border border-[#252A30] bg-[#0D0F12] px-4 py-2.5 text-xs font-semibold text-[#A1A1AA] transition-colors hover:border-[#F5D400] hover:text-white"
    >
      <Settings2 className="h-4 w-4" aria-hidden="true" />
      {language === 'es' ? 'Configurar emuladores' : 'Configure emulators'}
    </button>
  );

  if (selectedConsole) {
    const systemGames = games.filter((game) => game.platformId === selectedConsole.id);
    const runtime = emulatorIdsFor(selectedConsole.id)
      .map((id) => runtimeFor(id))
      .find((status) => status?.installed);
    return (
      <div className="evo-view-enter">
        <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedConsoleId(null);
                setQuery('');
                setFavoritesOnly(false);
              }}
              className="inline-flex items-center gap-2 rounded-full border border-[#252A30] bg-[#0D0F12] px-4 py-2.5 text-xs font-semibold text-[#A1A1AA] hover:border-[#087EFF] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {language === 'es' ? 'Todas las consolas' : 'All systems'}
            </button>
            {headerActions}
          </div>

          <section className="grid gap-6 overflow-hidden rounded-[28px] border border-[#252A30] bg-[#0D0F12] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="relative flex min-h-64 items-center justify-center bg-[#050607] p-8">
              {selectedConsole.imageUrl ? (
                <img
                  src={selectedConsole.imageUrl}
                  alt={`${selectedConsole.name} hardware`}
                  className="max-h-72 w-full object-contain"
                  decoding="async"
                />
              ) : (
                <p className="max-w-xs text-center text-sm text-[#71717A]">
                  {language === 'es' ? 'Fotografía de hardware pendiente' : 'Hardware photo unavailable'}
                </p>
              )}
              <span className="absolute top-4 left-4 rounded-full border border-[#252A30] bg-[#0D0F12]/90 px-3 py-1 font-mono-tabular text-[10px] text-[#A1A1AA]">
                {selectedConsole.generation}
              </span>
            </div>
            <div className="flex flex-col justify-center p-6 sm:p-8 lg:p-10">
              <p className="font-mono-tabular text-[11px] font-bold tracking-[0.16em] text-[#087EFF]">
                {selectedConsole.familyLabel.toUpperCase()} · {selectedConsole.years}
              </p>
              <h1 className="font-display mt-3 text-5xl leading-none font-extrabold tracking-tight text-white sm:text-6xl">
                {selectedConsole.name}
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#A1A1AA]">
                {language === 'es' ? selectedConsole.statusNoteEs : selectedConsole.statusNoteEn}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <div className="rounded-xl border border-[#252A30] bg-[#050607] px-4 py-3">
                  <p className="font-mono-tabular text-[10px] tracking-wide text-[#71717A] uppercase">
                    {language === 'es' ? 'Juegos detectados' : 'Games detected'}
                  </p>
                  <p className="mt-1 text-2xl font-bold text-white">{systemGames.length}</p>
                </div>
                <div className="rounded-xl border border-[#252A30] bg-[#050607] px-4 py-3">
                  <p className="font-mono-tabular text-[10px] tracking-wide text-[#71717A] uppercase">
                    {language === 'es' ? 'Emulador' : 'Emulator'}
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#F5D400]">{emulatorLabel(selectedConsole.id)}</p>
                  {runtime?.detectedVersion && <p className="mt-1 text-[10px] text-[#A1A1AA]">{runtime.detectedVersion}</p>}
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono-tabular text-[10px] font-bold tracking-[0.16em] text-[#71717A]">
                  {language === 'es' ? 'BIBLIOTECA DEL SISTEMA' : 'SYSTEM LIBRARY'}
                </p>
                <h2 className="font-display mt-1 text-3xl font-bold text-white">
                  {language === 'es' ? 'Tus juegos' : 'Your games'}
                  <span className="ml-3 font-mono-tabular text-base font-medium text-[#71717A]">
                    {selectedGames.length} / {systemGames.length}
                  </span>
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={favoritesOnly}
                  onClick={() => setFavoritesOnly((value) => !value)}
                  className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors ${
                    favoritesOnly
                      ? 'border-[#F5D400] bg-[#F5D400]/10 text-[#F5D400]'
                      : 'border-[#252A30] bg-[#0D0F12] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${favoritesOnly ? 'fill-current' : ''}`} aria-hidden="true" />
                  {language === 'es' ? 'Favoritos' : 'Favorites'}
                </button>
                <button
                  type="button"
                  onClick={() => setAlphabetical((value) => !value)}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-[#252A30] bg-[#0D0F12] px-4 text-xs font-semibold text-[#A1A1AA] hover:text-white"
                >
                  <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
                  {alphabetical
                    ? language === 'es'
                      ? 'A–Z'
                      : 'A–Z'
                    : language === 'es'
                      ? 'Más recientes'
                      : 'Newest'}
                </button>
                <label className="relative min-w-[220px] flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#71717A]" aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={language === 'es' ? 'Buscar juego…' : 'Search games…'}
                    className="h-10 w-full rounded-full border border-[#252A30] bg-[#0D0F12] pr-4 pl-10 text-xs text-white placeholder:text-[#71717A]"
                  />
                </label>
              </div>
            </div>

            {selectedGames.length > 0 ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-7">
                {selectedGames.map((game) => {
                  const isFavorite = favoriteIds.includes(game.id);
                  return (
                    <article key={game.id} className="group min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenGame(game)}
                        aria-label={`${language === 'es' ? 'Abrir juego' : 'Open game'}: ${game.title}`}
                        className="block w-full overflow-hidden rounded-2xl border border-[#252A30] bg-[#0D0F12] text-left transition-transform hover:-translate-y-1 hover:border-[#087EFF]"
                      >
                        <GameCover
                          game={game}
                          priority={false}
                          language={language}
                          className="aspect-[3/4] w-full"
                        />
                      </button>
                      <div className="flex items-start justify-between gap-2 px-1 pt-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenGame(game)}
                          className="min-w-0 text-left text-xs font-semibold text-white hover:text-[#F5D400]"
                        >
                          <span className="line-clamp-2">{game.title}</span>
                          {game.isDemoData && (
                            <span className="mt-1 inline-block rounded bg-[#F5D400]/10 px-1.5 py-0.5 font-mono-tabular text-[9px] text-[#F5D400]">
                              DEMO
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(game.id)}
                          aria-label={
                            isFavorite
                              ? language === 'es'
                                ? 'Quitar favorito'
                                : 'Remove favorite'
                              : language === 'es'
                                ? 'Añadir favorito'
                                : 'Add favorite'
                          }
                          className={`shrink-0 rounded-full p-1.5 ${
                            isFavorite ? 'text-[#F5D400]' : 'text-[#71717A] hover:text-[#F5D400]'
                          }`}
                        >
                          {isFavorite ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-[24px] border border-dashed border-[#252A30] bg-[#0D0F12]/60 px-6 py-16 text-center">
                <p className="font-display text-2xl font-bold text-white">
                  {systemGames.length === 0
                    ? language === 'es'
                      ? 'No hay juegos detectados'
                      : 'No games detected'
                    : language === 'es'
                      ? 'No hay coincidencias'
                      : 'No matches'}
                </p>
                <p className="mx-auto mt-2 max-w-lg text-sm text-[#A1A1AA]">
                  {systemGames.length === 0
                    ? language === 'es'
                      ? 'EVO no inventa juegos ni archivos. Añade una biblioteca compatible para que aparezca aquí.'
                      : 'EVO does not invent games or files. Connect a supported library for games to appear here.'
                    : language === 'es'
                      ? 'Prueba otra búsqueda o desactiva el filtro de favoritos.'
                      : 'Try another search or turn off the favorites filter.'}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  const filteredConsoles = consoles.filter((console) => {
    const term = query.trim().toLocaleLowerCase();
    return (
      !term ||
      console.name.toLocaleLowerCase().includes(term) ||
      console.familyLabel.toLocaleLowerCase().includes(term) ||
      console.generation.toLocaleLowerCase().includes(term)
    );
  });

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-7 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <ConsolePageHeader
            kicker={language === 'es' ? 'BIBLIOTECA DE CONSOLAS' : 'CONSOLE LIBRARY'}
            title={language === 'es' ? 'Emulación' : 'Emulators'}
            subtitle={
              language === 'es'
                ? 'Elige un sistema para explorar los juegos detectados en tu biblioteca.'
                : 'Choose a system to browse games detected in your library.'
            }
          />
          {headerActions}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A30] pb-4">
          <p className="font-mono-tabular text-[11px] font-bold tracking-[0.12em] text-[#A1A1AA]">
            {filteredConsoles.length} {language === 'es' ? 'SISTEMAS' : 'SYSTEMS'}
          </p>
          <label className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#71717A]" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={language === 'es' ? 'Buscar consola…' : 'Search systems…'}
              className="h-11 w-full rounded-full border border-[#252A30] bg-[#0D0F12] pr-4 pl-11 text-sm text-white placeholder:text-[#71717A]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filteredConsoles.map((console) => {
            const count = games.filter((game) => game.platformId === console.id).length;
            const runtime = emulatorIdsFor(console.id)
              .map((id) => runtimeFor(id))
              .find((status) => status?.installed) ?? runtimeFor(console.emulatorId);
            return (
              <button
                key={console.id}
                type="button"
                onClick={() => {
                  setSelectedConsoleId(console.id);
                  setQuery('');
                }}
                className="group relative overflow-hidden rounded-[22px] border border-[#252A30] bg-[#0D0F12] text-left transition-[border-color,transform] hover:-translate-y-1 hover:border-[#F5D400] focus-visible:border-[#087EFF]"
              >
                <div className="relative flex aspect-[1.65/1] items-center justify-center overflow-hidden bg-[#050607] p-5">
                  {console.imageUrl ? (
                    <img
                      src={console.imageUrl}
                      alt={`${console.name} console`}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <span className="text-center text-xs font-medium text-[#71717A]">
                      {language === 'es' ? 'Fotografía pendiente' : 'Photo unavailable'}
                    </span>
                  )}
                  <span className="absolute top-3 right-3 rounded-full border border-[#252A30] bg-[#050607]/85 px-2.5 py-1 font-mono-tabular text-[9px] text-[#A1A1AA]">
                    {console.generation}
                  </span>
                  <span className="absolute bottom-3 left-3 rounded-full bg-[#050607]/90 px-2.5 py-1 font-mono-tabular text-[9px] font-bold text-[#F5D400]">
                    {runtime?.installed
                      ? language === 'es'
                        ? 'EMULADOR LISTO'
                        : 'EMULATOR READY'
                      : emulatorLabel(console.id).toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-[#252A30] px-4 py-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">{console.name}</p>
                    <p className="mt-1 text-xs text-[#A1A1AA]">
                      {console.familyLabel} · {console.years}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[#15181D] px-2.5 py-1.5 font-mono-tabular text-xs font-bold text-white">
                    {count} {language === 'es' ? 'JUEGOS' : 'GAMES'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
