import { useMemo, useState } from 'react';
import { Heart, LayoutGrid, Library, RefreshCw, Rows3, Search, X } from 'lucide-react';
import { GameItem, GameVerificationStatus, Language } from '../types/evo';
import { CONSOLES, CONSOLES_BY_ID } from '../data/consoles';
import { Dictionary } from '../data/i18n';
import { getGameVerificationStatus } from '../services/mediaResolver';
import { GameCover } from '../components/GameCover';
import {
  ConsoleButton,
  ConsoleEmptyState,
  ConsolePageHeader,
  EVO_INPUT_CLASS,
  EVO_SELECT_CLASS,
} from '../components/ConsolePrimitives';

interface LibraryViewProps {
  games: GameItem[];
  favoriteIds: string[];
  recentIds: string[];
  playTimes: Record<string, number>;
  initialPlatformFilter: string;
  hideUninstalledDemo: boolean;
  showDemoMarkers: boolean;
  isLinuxConnected?: boolean;
  libraryLoading?: boolean;
  language: Language;
  dict: Dictionary;
  onPlatformFilterChange: (platformId: string) => void;
  onOpenGame: (game: GameItem) => void;
  onToggleFavorite: (gameId: string) => void;
  onRescanLibrary?: () => void;
}

type LibraryTab = 'all' | 'favorites' | 'recent';
type SortMode = 'recent' | 'alpha' | 'year' | 'time';
type DensityMode = 'poster' | 'list';
type VerificationFilter = 'all' | GameVerificationStatus;

export function LibraryView({
  games,
  favoriteIds,
  recentIds,
  playTimes,
  initialPlatformFilter,
  hideUninstalledDemo,
  showDemoMarkers,
  isLinuxConnected = false,
  libraryLoading = false,
  language,
  dict,
  onPlatformFilterChange,
  onOpenGame,
  onToggleFavorite,
  onRescanLibrary,
}: LibraryViewProps) {
  const [tab, setTab] = useState<LibraryTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [density, setDensity] = useState<DensityMode>('poster');
  const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>('all');

  const classificationCounts = useMemo(() => {
    const counts: Record<GameVerificationStatus, number> = {
      REAL: 0,
      DEMO: 0,
      UNVERIFIED: 0,
    };
    for (const game of games) {
      counts[getGameVerificationStatus(game)] += 1;
    }
    return counts;
  }, [games]);

  const availablePlatforms = useMemo(() => {
    const ids = new Set(games.map((g) => g.platformId));
    return CONSOLES.filter((c) => ids.has(c.id));
  }, [games]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = games.filter((game) => {
      if (hideUninstalledDemo && game.recordType === 'DEMO' && !game.installedDemo) return false;
      if (tab === 'favorites' && !favoriteIds.includes(game.id)) return false;
      if (tab === 'recent' && !recentIds.includes(game.id)) return false;
      if (initialPlatformFilter !== 'all' && game.platformId !== initialPlatformFilter) return false;
      if (verificationFilter !== 'all' && getGameVerificationStatus(game) !== verificationFilter) {
        return false;
      }
      if (q) {
        const platform = CONSOLES_BY_ID[game.platformId];
        const haystack = `${game.title} ${game.genre} ${platform?.name || ''} ${platform?.familyLabel || ''} ${game.platformId}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortMode === 'alpha') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortMode === 'year') {
      sorted.sort((a, b) => b.year - a.year);
    } else if (sortMode === 'time') {
      sorted.sort(
        (a, b) => (playTimes[b.id] ?? b.playTimeMinutes) - (playTimes[a.id] ?? a.playTimeMinutes)
      );
    } else {
      sorted.sort((a, b) => {
        const idxA = recentIds.indexOf(a.id);
        const idxB = recentIds.indexOf(b.id);
        if (idxA === -1 && idxB === -1) return a.title.localeCompare(b.title);
        if (idxA === -1) return 1;
        if (idxB === -1) return -1;
        return idxA - idxB;
      });
    }
    return sorted;
  }, [
    games,
    favoriteIds,
    recentIds,
    playTimes,
    tab,
    initialPlatformFilter,
    verificationFilter,
    searchQuery,
    sortMode,
    hideUninstalledDemo,
  ]);

  const resetFilters = () => {
    setTab('all');
    setSearchQuery('');
    setSortMode('recent');
    setVerificationFilter('all');
    onPlatformFilterChange('all');
  };

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker={language === 'es' ? 'CATÁLOGO UNIFICADO' : 'UNIFIED CATALOG'}
          title={dict.library.title}
          subtitle={`${dict.library.subtitle}${showDemoMarkers ? ` · ${dict.library.demoBanner}` : ''}`}
          actions={
            <div className="flex flex-wrap items-center gap-3">
              {isLinuxConnected && onRescanLibrary && (
                <ConsoleButton
                  variant="secondary"
                  size="sm"
                  onClick={onRescanLibrary}
                  disabled={libraryLoading}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[#087EFF] ${libraryLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{language === 'es' ? 'Actualizar' : 'Rescan'}</span>
                </ConsoleButton>
              )}
              <div className="evo-panel flex items-center gap-4 rounded-2xl px-4 py-2.5">
                <p className="font-display text-3xl leading-none font-extrabold text-[#FFFFFF] tabular-nums">
                  {filteredGames.length}
                  <span className="text-lg text-[#A1A1AA]"> / {games.length}</span>
                </p>
                <div className="font-mono-tabular flex flex-wrap items-center gap-2 border-l border-white/[0.08] pl-3.5 text-[11px] text-[#A1A1AA]">
                  <span>
                    {dict.verification.REAL}{' '}
                    <strong className="text-[#087EFF]">{classificationCounts.REAL}</strong>
                  </span>
                  <span className="text-white/20">·</span>
                  <span>
                    {dict.verification.DEMO}{' '}
                    <strong className="text-[#F5D400]">{classificationCounts.DEMO}</strong>
                  </span>
                  <span className="text-white/20">·</span>
                  <span>
                    {dict.verification.UNVERIFIED}{' '}
                    <strong className="text-[#FFFFFF]">{classificationCounts.UNVERIFIED}</strong>
                  </span>
                </div>
              </div>
            </div>
          }
        />

        {/* Floating Pill Command Toolbar */}
        <div className="evo-panel space-y-4 rounded-3xl p-4 sm:p-5">
          <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="inline-flex w-fit items-center gap-1 rounded-full bg-white/[0.05] p-1">
              {([
                ['all', dict.library.tabAll],
                ['favorites', dict.library.tabFavorites],
                ['recent', dict.library.tabRecent],
              ] as [LibraryTab, string][]).map(([id, label]) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#F5D400] text-[#050607] shadow-[0_6px_18px_rgba(245,212,0,0.3)]'
                        : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-1 flex-wrap items-center gap-2.5 lg:justify-end">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={dict.library.searchPlaceholder}
                  className={`${EVO_INPUT_CLASS} w-full pr-10 pl-11`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-3.5 -translate-y-1/2 text-[#A1A1AA] hover:text-[#FFFFFF]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <select
                value={verificationFilter}
                onChange={(e) => setVerificationFilter(e.target.value as VerificationFilter)}
                aria-label={dict.verification.filterAll}
                className={`${EVO_SELECT_CLASS} text-xs font-semibold`}
              >
                <option value="all">{dict.verification.filterAll}</option>
                <option value="REAL">{dict.verification.REAL}</option>
                <option value="DEMO">{dict.verification.DEMO}</option>
                <option value="UNVERIFIED">{dict.verification.UNVERIFIED}</option>
              </select>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Sort"
                className={`${EVO_SELECT_CLASS} text-xs font-semibold`}
              >
                <option value="recent">{dict.library.sortRecent}</option>
                <option value="alpha">{dict.library.sortAlpha}</option>
                <option value="year">{dict.library.sortYear}</option>
                <option value="time">{dict.library.sortTime}</option>
              </select>

              <div className="flex items-center gap-1 rounded-full bg-white/[0.05] p-1">
                <button
                  type="button"
                  onClick={() => setDensity('poster')}
                  aria-label="Poster grid view"
                  aria-pressed={density === 'poster'}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                    density === 'poster'
                      ? 'bg-[#F5D400] text-[#050607]'
                      : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDensity('list')}
                  aria-label="List view"
                  aria-pressed={density === 'list'}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                    density === 'list'
                      ? 'bg-[#F5D400] text-[#050607]'
                      : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                  }`}
                >
                  <Rows3 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal platform quick-filter pills */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pt-1">
            <button
              type="button"
              onClick={() => onPlatformFilterChange('all')}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                initialPlatformFilter === 'all'
                  ? 'bg-[#F5D400] text-[#050607]'
                  : 'bg-white/[0.05] text-[#A1A1AA] hover:bg-[#FFE54D]/[0.1] hover:text-[#FFFFFF]'
              }`}
            >
              {dict.library.allPlatforms}
            </button>
            {availablePlatforms.map((p) => {
              const active = initialPlatformFilter === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onPlatformFilterChange(p.id)}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#087EFF] text-[#050607]'
                      : 'bg-white/[0.05] text-[#A1A1AA] hover:bg-[#FFE54D]/[0.1] hover:text-[#FFFFFF]'
                  }`}
                >
                  {p.shortName}
                </button>
              );
            })}
          </div>
        </div>

        {/* CONTENT: SPACIOUS ROUNDED POSTER WALL, CARD LIST, OR EMPTY STATE */}
        {filteredGames.length === 0 ? (
          <ConsoleEmptyState
            icon={<Library className="h-6 w-6" aria-hidden="true" />}
            title={dict.library.emptyTitle}
            description={dict.library.emptyDesc}
            accent="yellow"
            action={
              <ConsoleButton variant="primary" size="md" onClick={resetFilters}>
                {dict.library.resetFilters}
              </ConsoleButton>
            }
          />
        ) : density === 'poster' ? (
          <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {filteredGames.map((game) => {
              const platform = CONSOLES_BY_ID[game.platformId];
              const isFav = favoriteIds.includes(game.id);
              const mins = playTimes[game.id] ?? game.playTimeMinutes;
              return (
                <div key={game.id} className="group flex flex-col">
                  <div className="relative">
                    <button
                      type="button"
                      data-game-id={game.id}
                      onClick={() => onOpenGame(game)}
                      className="evo-tile block w-full overflow-hidden rounded-2xl text-left shadow-[0_18px_40px_rgba(0,0,0,0.48)] ring-1 ring-white/[0.09] hover:ring-[#F5D400]"
                    >
                      <GameCover
                        game={game}
                        language={language}
                        showClassification={showDemoMarkers}
                        className="aspect-[3/4] w-full"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(game.id)}
                      aria-label={isFav ? dict.modal.favoriteRemove : dict.modal.favoriteAdd}
                      className={`absolute top-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-md transition-all ${
                        isFav
                          ? 'bg-[#F5D400] text-[#050607] shadow-md'
                          : 'bg-[#050607]/70 text-[#FFFFFF] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[#050607]'
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between gap-2 px-0.5">
                    <h3 className="truncate text-sm font-bold text-[#FFFFFF] transition-colors group-hover:text-[#F5D400]">
                      {game.title}
                    </h3>
                    <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-[#087EFF]">
                      {platform?.shortName}
                    </span>
                  </div>
                  <p className="mt-0.5 px-0.5 text-xs text-[#A1A1AA]">
                    {game.genre} · <span className="font-mono-tabular">{game.year}</span>
                    {mins > 0 && (
                      <>
                        {' · '}
                        <span className="font-mono-tabular text-[#D6D3CB]">
                          {(mins / 60).toFixed(1)}h
                        </span>
                      </>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredGames.map((game) => {
              const platform = CONSOLES_BY_ID[game.platformId];
              const isFav = favoriteIds.includes(game.id);
              const mins = playTimes[game.id] ?? game.playTimeMinutes;
              const status = getGameVerificationStatus(game);
              return (
                <div
                  key={game.id}
                  className="evo-panel group flex items-center gap-4 rounded-2xl px-4 py-3 transition-colors hover:border-white/[0.16] hover:bg-[#191B23]"
                >
                  <button
                    type="button"
                    data-game-id={game.id}
                    onClick={() => onOpenGame(game)}
                    className="flex min-w-0 flex-1 items-center gap-5 text-left"
                  >
                    <GameCover
                      game={game}
                      role="thumb"
                      language={language}
                      showFamilyEdge={false}
                      className="h-16 w-12 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-display truncate text-2xl leading-none font-extrabold tracking-wide text-[#FFFFFF] transition-colors group-hover:text-[#F5D400]">
                          {game.title}
                        </h3>
                        <span
                          className={`font-mono-tabular shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-[0.08em] ${
                            status === 'REAL'
                              ? 'bg-[#087EFF]/16 text-[#087EFF]'
                              : status === 'DEMO'
                              ? 'bg-[#F5D400]/16 text-[#F5D400]'
                              : 'bg-white/[0.08] text-[#FFFFFF]'
                          }`}
                        >
                          {dict.verification[status]}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#A1A1AA]">
                        {platform?.name} · {platform?.familyLabel} · {game.genre} ·{' '}
                        <span className="font-mono-tabular">{game.year}</span>
                      </p>
                    </div>
                    <span className="font-mono-tabular hidden w-20 shrink-0 text-right text-xs font-semibold text-[#087EFF] sm:inline">
                      {mins > 0 ? `${(mins / 60).toFixed(1)} h` : '—'}
                    </span>
                    <span className="font-mono-tabular hidden w-16 shrink-0 text-right text-xs text-[#A1A1AA] md:inline">
                      {game.estimatedSizeGb} GB
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(game.id)}
                    aria-label={isFav ? dict.modal.favoriteRemove : dict.modal.favoriteAdd}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                      isFav
                        ? 'bg-[#F5D400] text-[#050607]'
                        : 'text-[#A1A1AA] hover:bg-[#FFE54D]/[0.08] hover:text-[#FFFFFF]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
