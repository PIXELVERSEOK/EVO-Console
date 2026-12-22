import { useMemo, useState } from 'react';
import { Camera, FolderOpen, HardDrive, ImageOff, Play } from 'lucide-react';
import { GameItem, Language } from '../types/evo';
import { PlatformConnectionState } from '../types/platform';
import { CONSOLES_BY_ID } from '../data/consoles';
import { Dictionary } from '../data/i18n';
import { GameCover } from '../components/GameCover';
import {
  ConsoleButton,
  ConsoleEmptyState,
  ConsolePageHeader,
  EVO_SELECT_CLASS,
} from '../components/ConsolePrimitives';

interface CapturesViewProps {
  games: GameItem[];
  recentIds: string[];
  playTimes: Record<string, number>;
  lastPlayedMap: Record<string, string>;
  savesPath: string;
  language: Language;
  connection: PlatformConnectionState;
  dict: Dictionary;
  onOpenGame: (game: GameItem) => void;
  onConfigureSaves: () => void;
}

export function CapturesView({
  games,
  recentIds,
  playTimes,
  lastPlayedMap,
  savesPath,
  language,
  connection,
  dict,
  onOpenGame,
  onConfigureSaves,
}: CapturesViewProps) {
  const [tab, setTab] = useState<'saves' | 'captures'>('saves');
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date' | 'alpha'>('date');

  const gamesById = useMemo(
    () => Object.fromEntries(games.map((g) => [g.id, g])),
    [games]
  );

  const orderedGames = useMemo(() => {
    const base =
      gameFilter === 'all'
        ? [
            ...recentIds.map((id) => gamesById[id]).filter(Boolean),
            ...games.filter((g) => !recentIds.includes(g.id)),
          ]
        : games.filter((g) => g.id === gameFilter);

    const list = base as GameItem[];
    if (sortBy === 'alpha') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return [...list].sort((a, b) => {
      const aIso = lastPlayedMap[a.id] ?? a.lastPlayedIso;
      const bIso = lastPlayedMap[b.id] ?? b.lastPlayedIso;
      const aTime = aIso ? new Date(aIso).getTime() : 0;
      const bTime = bIso ? new Date(bIso).getTime() : 0;
      return bTime - aTime;
    });
  }, [games, gamesById, recentIds, gameFilter, sortBy, lastPlayedMap]);

  const [selectedSaveGameId, setSelectedSaveGameId] = useState<string>(
    orderedGames[0]?.id || games[0]?.id || ''
  );
  const previewGame: GameItem | undefined =
    gamesById[selectedSaveGameId] || orderedGames[0] || games[0];
  const previewIso = previewGame
    ? (lastPlayedMap[previewGame.id] ?? previewGame.lastPlayedIso)
    : null;
  const previewHours = previewGame
    ? ((playTimes[previewGame.id] ?? previewGame.playTimeMinutes) / 60).toFixed(1)
    : '0.0';

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker={language === 'es' ? 'GALERÍA Y DATOS DE PARTIDA' : 'MEDIA & SAVE DATA'}
          title={dict.captures.title}
          subtitle={dict.captures.subtitle}
          actions={
            <div className="evo-panel flex gap-1 rounded-full p-1">
              <button
                type="button"
                onClick={() => setTab('saves')}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-5 text-xs font-bold whitespace-nowrap transition-colors ${
                  tab === 'saves'
                    ? 'bg-[#F5D400] text-[#050607] shadow-[0_6px_18px_rgba(245,212,0,0.3)]'
                    : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                }`}
              >
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{dict.captures.tabSaves}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('captures')}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-5 text-xs font-bold whitespace-nowrap transition-colors ${
                  tab === 'captures'
                    ? 'bg-[#F5D400] text-[#050607] shadow-[0_6px_18px_rgba(245,212,0,0.3)]'
                    : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
                }`}
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{dict.captures.tabCaptures}</span>
              </button>
            </div>
          }
        />

        {/* Storage & Filter Floating Pill Toolbar */}
        <div className="evo-panel flex flex-wrap items-center justify-between gap-4 rounded-3xl px-5 py-4">
          <div className="flex min-w-0 flex-wrap items-center gap-4">
            <div className="min-w-0">
              <p className="font-mono-tabular text-[10px] font-bold tracking-[0.14em] text-[#A1A1AA] uppercase">
                {dict.captures.savesPathLabel}
              </p>
              <p className="font-mono-tabular mt-0.5 truncate text-xs font-semibold text-[#FFFFFF]">
                {savesPath}
              </p>
            </div>
            <span className="font-mono-tabular rounded-full bg-[#087EFF]/14 px-3 py-1 text-[11px] font-bold text-[#087EFF]">
              {connection.mode.toUpperCase()} · {connection.status}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              aria-label={language === 'es' ? 'Filtrar por juego' : 'Filter by game'}
              className={`${EVO_SELECT_CLASS} h-10 text-xs font-semibold`}
            >
              <option value="all">{language === 'es' ? 'Todos los juegos' : 'All games'}</option>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'date' | 'alpha')}
              aria-label={language === 'es' ? 'Ordenar' : 'Sort'}
              className={`${EVO_SELECT_CLASS} h-10 text-xs font-semibold`}
            >
              <option value="date">{language === 'es' ? 'Por fecha' : 'By date'}</option>
              <option value="alpha">{language === 'es' ? 'Alfabético' : 'Alphabetical'}</option>
            </select>

            <ConsoleButton variant="secondary" size="sm" onClick={onConfigureSaves} className="h-10">
              <FolderOpen className="h-3.5 w-3.5 text-[#F5D400]" aria-hidden="true" />
              <span>{dict.captures.configureSaves}</span>
            </ConsoleButton>
          </div>
        </div>

        {tab === 'captures' ? (
          <section className="space-y-5">
            <p className="max-w-4xl px-1 text-xs leading-relaxed text-[#A1A1AA]">
              {dict.captures.honestyBanner}
            </p>
            <ConsoleEmptyState
              icon={<ImageOff className="h-6 w-6" aria-hidden="true" />}
              title={dict.captures.emptyCapturesTitle}
              description={`${dict.captures.emptyCapturesDesc} · ${dict.captures.pendingDaemon}`}
              accent="blue"
            />
          </section>
        ) : !previewGame ? (
          <ConsoleEmptyState
            icon={<HardDrive className="h-6 w-6" aria-hidden="true" />}
            title={language === 'es' ? 'Sin registros de partidas' : 'No save records'}
            description={dict.captures.honestyBanner}
            accent="neutral"
          />
        ) : (
          /* Save Data Queue + Sticky 16:9 Preview Inspector */
          <section className="grid gap-8 xl:grid-cols-[minmax(0,1.22fr)_minmax(360px,0.78fr)]">
            <div className="space-y-2.5 self-start">
              {orderedGames.map((game) => {
                const platform = CONSOLES_BY_ID[game.platformId];
                const lastIso = lastPlayedMap[game.id] ?? game.lastPlayedIso;
                const hours = (
                  (playTimes[game.id] ?? game.playTimeMinutes) / 60
                ).toFixed(1);
                const selected = game.id === previewGame.id;
                return (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => setSelectedSaveGameId(game.id)}
                    className={`flex w-full items-center justify-between gap-4 rounded-2xl border p-3.5 text-left transition-all ${
                      selected
                        ? 'border-[#F5D400] bg-[#1C1618] shadow-[0_14px_30px_rgba(0,0,0,0.4)]'
                        : 'border-white/[0.07] bg-[#121319] hover:border-white/[0.18] hover:bg-[#181A22]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <GameCover
                        game={game}
                        role="thumb"
                        language={language}
                        showFamilyEdge={false}
                        className="h-16 w-12 shrink-0 rounded-xl"
                      />
                      <div className="min-w-0">
                        <h3
                          className={`font-display truncate text-2xl leading-none font-extrabold tracking-wide ${
                            selected ? 'text-[#F5D400]' : 'text-[#FFFFFF]'
                          }`}
                        >
                          {game.title}
                        </h3>
                        <p className="mt-1 text-xs text-[#A1A1AA]">
                          {platform?.shortName} ·{' '}
                          <span className="font-mono-tabular">{hours} h</span>
                          {lastIso && (
                            <>
                              {' '}
                              ·{' '}
                              <span className="font-mono-tabular text-[#D6D3CB]">
                                {new Date(lastIso).toLocaleDateString()}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono-tabular shrink-0 rounded-full px-3 py-1 text-[10px] font-bold ${
                        lastIso
                          ? 'bg-[#087EFF]/16 text-[#087EFF]'
                          : 'bg-white/[0.06] text-[#A1A1AA]'
                      }`}
                    >
                      {lastIso ? 'Slot 01' : dict.captures.emptySlot}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Sticky 16:9 Preview Inspector */}
            <aside className="evo-panel-strong self-start overflow-hidden rounded-[28px] p-6 xl:sticky xl:top-24">
              <div className="relative overflow-hidden rounded-2xl bg-[#050607] ring-1 ring-white/[0.1]">
                <GameCover
                  game={previewGame}
                  role="banner"
                  priority
                  language={language}
                  showFamilyEdge={false}
                  className="aspect-[16/9] w-full"
                />
              </div>

              <div className="mt-5 space-y-5">
                <div>
                  <span className="font-mono-tabular inline-flex rounded-full bg-[#087EFF]/14 px-3 py-1 text-[10px] font-bold text-[#087EFF]">
                    {CONSOLES_BY_ID[previewGame.platformId]?.shortName} · {previewGame.region}
                  </span>
                  <h2 className="font-display mt-2.5 text-4xl leading-none font-extrabold text-[#FFFFFF]">
                    {previewGame.title}
                  </h2>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl bg-black/35 p-3.5">
                    <dt className="text-[#A1A1AA]">{dict.modal.playTime}</dt>
                    <dd className="font-mono-tabular mt-1 text-base font-bold text-[#FFFFFF]">
                      {previewHours} h
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-black/35 p-3.5">
                    <dt className="text-[#A1A1AA]">{dict.captures.lastRecord}</dt>
                    <dd className="font-mono-tabular mt-1 text-base font-bold text-[#D6D3CB]">
                      {previewIso ? new Date(previewIso).toLocaleDateString() : '—'}
                    </dd>
                  </div>
                  <div className="col-span-2 rounded-2xl bg-black/35 p-3.5">
                    <dt className="text-[#A1A1AA]">
                      {language === 'es' ? 'Espacio en disco' : 'Disk usage'}
                    </dt>
                    <dd className="font-mono-tabular mt-1 text-xs text-[#A1A1AA]">
                      {language === 'es'
                        ? 'No verificado (requiere daemon Linux)'
                        : 'Unverified (requires Linux daemon)'}
                    </dd>
                  </div>
                </dl>

                <div className="grid grid-cols-3 gap-2.5">
                  {[1, 2, 3].map((slot) => {
                    const hasRecord = slot === 1 && Boolean(previewIso);
                    return (
                      <div
                        key={slot}
                        className={`rounded-2xl p-3 text-xs ring-1 ring-inset ${
                          hasRecord
                            ? 'bg-[#087EFF]/12 ring-[#087EFF]/35'
                            : 'bg-white/[0.04] ring-white/[0.08]'
                        }`}
                      >
                        <p className="font-mono-tabular font-bold text-[#FFFFFF]">
                          S0{slot}
                        </p>
                        <p className="mt-1 truncate text-[11px] text-[#A1A1AA]">
                          {hasRecord && previewIso
                            ? new Date(previewIso).toLocaleDateString()
                            : '—'}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <ConsoleButton
                  variant="primary"
                  size="lg"
                  onClick={() => onOpenGame(previewGame)}
                  className="w-full"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>{dict.captures.openGame}</span>
                </ConsoleButton>
              </div>
            </aside>
          </section>
        )}
      </div>
    </div>
  );
}
