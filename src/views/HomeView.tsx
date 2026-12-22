import { useState } from 'react';
import {
  ArrowRight,
  Clock,
  Cpu,
  Gamepad2,
  Heart,
  Library,
  Monitor,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ConnectedGamepadInfo,
  GameItem,
  Language,
  PerformanceProfileId,
  SectionId,
} from '../types/evo';
import { EmulatorRuntimeStatus, PlatformConnectionState } from '../types/platform';
import { Dictionary } from '../data/i18n';
import { CONSOLES, CONSOLES_BY_ID } from '../data/consoles';
import { EMULATORS_BY_ID } from '../data/emulators';
import { getGameVerificationStatus, resolveGameMedia } from '../services/mediaResolver';
import { GameCover } from '../components/GameCover';
import { FAMILY_VISUAL_THEME, FamilyGlyph } from '../components/EvoIdentity';
import { ConsoleButton, ConsoleSectionHeader } from '../components/ConsolePrimitives';

interface HomeViewProps {
  games: GameItem[];
  recentIds: string[];
  favoriteIds: string[];
  playTimes: Record<string, number>;
  lastPlayedMap: Record<string, string>;
  language: Language;
  dict: Dictionary;
  activeProfile: PerformanceProfileId;
  gamepads: ConnectedGamepadInfo[];
  showDemoMarkers: boolean;
  connection: PlatformConnectionState;
  emulatorStatuses: EmulatorRuntimeStatus[];
  onOpenGame: (game: GameItem) => void;
  onToggleFavorite: (gameId: string) => void;
  onNavigate: (section: SectionId) => void;
  onSelectConsole: (consoleId: string) => void;
  onOpenEmulator: (emulatorId: string) => void;
  onOpenQuickMenu: () => void;
}

const QUICK_CONSOLE_IDS = [
  'ps2',
  'ps3',
  'ps1',
  'gamecube',
  'psp',
  'dreamcast',
  'snes',
  'n64',
  'xbox',
];

export function HomeView({
  games,
  recentIds,
  favoriteIds,
  playTimes,
  lastPlayedMap,
  language,
  dict,
  activeProfile,
  gamepads,
  showDemoMarkers,
  connection,
  emulatorStatuses,
  onOpenGame,
  onToggleFavorite,
  onNavigate,
  onSelectConsole,
  onOpenEmulator,
  onOpenQuickMenu,
}: HomeViewProps) {
  const gamesById = Object.fromEntries(games.map((g) => [g.id, g]));
  const recentGames = recentIds
    .map((id) => gamesById[id])
    .filter(Boolean) as GameItem[];
  const favoriteGames = favoriteIds
    .map((id) => gamesById[id])
    .filter(Boolean) as GameItem[];
  const defaultFeatured: GameItem | undefined = recentGames[0] || games[0];
  const [spotlightId, setSpotlightId] = useState<string>(defaultFeatured?.id ?? '');

  const featured: GameItem | undefined = gamesById[spotlightId] || defaultFeatured;
  const featuredPlatform = featured ? CONSOLES_BY_ID[featured.platformId] : undefined;
  const featuredHours = featured
    ? ((playTimes[featured.id] ?? featured.playTimeMinutes) / 60).toFixed(1)
    : '0.0';
  const featuredIsFav = featured ? favoriteIds.includes(featured.id) : false;

  const spotlightStripGames = (recentGames.length > 0 ? recentGames : games).slice(0, 5);

  const quickConsoles = QUICK_CONSOLE_IDS.map((id) => CONSOLES_BY_ID[id]).filter(
    Boolean
  );

  // Honest count unit based on actual data mode rather than hardcoding "demo"
  const demoGamesCount = games.filter((g) => getGameVerificationStatus(g) === 'DEMO').length;
  const allAreDemo = games.length > 0 && demoGamesCount === games.length;
  const libraryCountUnit = allAreDemo
    ? dict.verification.DEMO.toLowerCase()
    : language === 'es'
    ? 'títulos'
    : 'titles';

  // Derive recently used emulators strictly from recent games
  const statusByEmuId = Object.fromEntries(
    emulatorStatuses.map((s) => [s.emulatorId, s])
  );
  const recentEmulatorIds: string[] = [];
  for (const g of recentGames) {
    const plat = CONSOLES_BY_ID[g.platformId];
    if (plat?.emulatorId && !recentEmulatorIds.includes(plat.emulatorId)) {
      recentEmulatorIds.push(plat.emulatorId);
    }
    if (recentEmulatorIds.length >= 4) break;
  }

  // Derive honest activity timeline strictly from real stored timestamps
  const activityEntries = recentGames
    .map((game) => {
      const iso = lastPlayedMap[game.id] ?? game.lastPlayedIso;
      if (!iso) return null;
      return { game, iso, platform: CONSOLES_BY_ID[game.platformId] };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .sort((a, b) => new Date(b.iso).getTime() - new Date(a.iso).getTime())
    .slice(0, 4);

  const installedEmulatorCount = emulatorStatuses.filter((e) => e.installed).length;

  const profileLabels: Record<PerformanceProfileId, string> = {
    silent: dict.performance.profileSilent,
    balanced: dict.performance.profileBalanced,
    performance: dict.performance.profilePerf,
    custom: dict.performance.profileCustom,
  };

  const featuredBanner = featured ? resolveGameMedia(featured, 'banner') : null;
  const featuredFamily = featuredPlatform?.family || 'playstation';
  const featuredTheme = FAMILY_VISUAL_THEME[featuredFamily];
  const featuredStatus = featured ? getGameVerificationStatus(featured) : 'UNVERIFIED';
  const emptyLibraryTitle =
    connection.mode === 'windows'
      ? language === 'es'
        ? 'Sin juegos detectados en Windows'
        : 'No Windows games detected'
      : connection.mode === 'linux'
        ? language === 'es'
          ? 'Sin juegos indexados en Linux'
          : 'No Linux games indexed'
        : language === 'es'
          ? 'Tu biblioteca está vacía'
          : 'Your library is empty';
  const emptyLibraryDescription =
    connection.mode === 'windows'
      ? language === 'es'
        ? 'Escanea tus bibliotecas de Steam, Epic, GOG, Heroic o añade carpetas de ROMs desde Configuración → Sistema.'
        : 'Scan your Steam, Epic, GOG, Heroic libraries or add ROM folders in Settings → System.'
      : connection.mode === 'linux'
        ? language === 'es'
          ? 'EVO no mezcla datos DEMO cuando el modo LINUX está activo. Conecta el servicio local en Configuración → Sistema para cargar Steam, Heroic, Lutris, juegos nativos y ROMs.'
          : 'EVO never mixes DEMO entries into LINUX mode. Connect the local daemon in Settings → System to load Steam, Heroic, Lutris, native titles, and ROMs.'
        : language === 'es'
          ? 'Cuando haya juegos detectados aparecerán aquí. Puedes configurar una fuente desde Ajustes.'
          : 'Detected games will appear here. Configure a source in Settings.';

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-12 px-4 pt-5 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        {/* ROW 1: FULL-BLEED CINEMATIC HERO STAGE WITH OVERLAPPING SELECTOR STRIP */}
        <section
          className="relative flex min-h-[500px] flex-col justify-between overflow-hidden rounded-[32px] border border-white/[0.09] shadow-[0_32px_80px_rgba(0,0,0,0.65)] sm:min-h-[550px] 2xl:min-h-[590px]"
          style={{
            backgroundImage: `radial-gradient(ellipse 72% 78% at 82% 24%, ${featuredTheme.softGlow} 0%, transparent 62%), radial-gradient(circle at 12% 88%, rgba(245,212,0,0.14) 0%, transparent 48%), linear-gradient(135deg, ${featuredTheme.deepBg} 0%, #0E0F14 54%, #050607 100%)`,
          }}
        >
          {/* Dot matrix industrial texture */}
          <div
            aria-hidden="true"
            className="evo-dot-grid pointer-events-none absolute inset-0 opacity-60"
          />

          {/* Verified Artwork Banner OR Atmospheric Hardware Monogram */}
          {featured && featuredBanner?.verified && featuredBanner.url ? (
            <img
              key={featured.id}
              src={featuredBanner.url}
              alt={featured.title}
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 ease-out"
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-6 hidden -translate-y-[58%] flex-col items-end select-none md:flex lg:right-14"
            >
              <div
                className="flex h-44 w-44 items-center justify-center rounded-full border opacity-80 lg:h-60 lg:w-60"
                style={{
                  borderColor: `${featuredTheme.accent}35`,
                  backgroundImage: `radial-gradient(circle, ${featuredTheme.softGlow} 0%, transparent 68%)`,
                }}
              >
                <FamilyGlyph
                  family={featuredFamily}
                  color={featuredTheme.accent}
                  className="h-20 w-20 opacity-45 lg:h-28 lg:w-28"
                />
              </div>
              <span
                className="font-display mt-3 text-7xl leading-none font-extrabold tracking-[0.12em] opacity-18 lg:text-[116px]"
                style={{ color: featuredTheme.accent }}
              >
                {featuredPlatform?.monogram || 'EVO'}
              </span>
            </div>
          )}

          {/* Layered atmospheric scrims */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050607]/96 via-[#050607]/74 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050607] via-[#050607]/28 to-transparent"
          />

          {/* Top subtle metadata bar */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 pt-6 sm:px-10 sm:pt-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular inline-flex items-center rounded-full bg-[#F5D400] px-3.5 py-1 text-[10px] font-bold tracking-[0.16em] text-[#050607] uppercase">
                {dict.home.featuredLabel}
              </span>
              {featured && (
                <span className="font-mono-tabular inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3.5 py-1 text-[11px] font-semibold text-[#FFFFFF] backdrop-blur-md">
                  <span style={{ color: featuredTheme.accent }}>
                    {featuredPlatform?.shortName}
                  </span>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span>{featured.year}</span>
                </span>
              )}
              {featured && showDemoMarkers && (
                <span
                  className={`font-mono-tabular rounded-full px-3 py-1 text-[10px] font-bold tracking-[0.12em] ${
                    featuredStatus === 'REAL'
                      ? 'bg-[#087EFF]/18 text-[#087EFF]'
                      : 'bg-[#F5D400]/18 text-[#F5D400]'
                  }`}
                >
                  {dict.verification[featuredStatus]}
                </span>
              )}
            </div>

            <span className="font-mono-tabular hidden text-[10px] font-semibold tracking-[0.22em] text-[#A1A1AA]/70 uppercase sm:inline">
              {featured
                ? dict.home.typographicSleeveLabel
                : connection.mode === 'linux'
                ? language === 'es'
                  ? 'SIN BIBLIOTECA SINCRONIZADA'
                  : 'NO SYNCED LIBRARY'
                : connection.mode === 'windows'
                  ? language === 'es'
                    ? 'INTEGRACIÓN WINDOWS PENDIENTE'
                    : 'WINDOWS INTEGRATION PENDING'
                : 'EVO KINETIC OS'}
            </span>
          </div>

          {/* Center-Left Editorial Title & CTA */}
          <div className="relative z-10 flex-1 px-4 pt-10 pb-6 sm:px-10 sm:pt-16">
            {featured ? (
              <div className="max-w-2xl">
                <h1
                  className="font-display text-5xl leading-[0.86] font-extrabold tracking-tight text-[#FFFFFF] sm:text-7xl lg:text-[88px]"
                  style={{ textWrap: 'balance' }}
                >
                  {featured.title}
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#D6D3CB]/88 sm:text-[15px]">
                  {language === 'es' ? featured.summaryEs : featured.summaryEn}
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-[#A1A1AA]">
                  <span className="rounded-full bg-white/[0.06] px-3 py-1 font-medium text-[#FFFFFF]">
                    {featuredPlatform?.familyLabel || featuredTheme.label}
                  </span>
                  <span className="rounded-full bg-white/[0.06] px-3 py-1 font-medium text-[#D6D3CB]">
                    {featured.genre}
                  </span>
                  <span className="font-mono-tabular rounded-full bg-white/[0.06] px-3 py-1 font-semibold text-[#087EFF]">
                    {featuredHours} h {dict.home.hoursPlayed}
                  </span>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    data-game-id={featured.id}
                    onClick={() => onOpenGame(featured)}
                    className="inline-flex h-12 shrink-0 items-center gap-2.5 rounded-full bg-[#F5D400] px-8 text-sm font-bold whitespace-nowrap text-[#050607] shadow-[0_14px_34px_rgba(245,212,0,0.34)] transition-[transform,background-color] hover:bg-[#FFE54D] active:scale-[0.97]"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>{dict.home.resume}</span>
                  </button>
                  <ConsoleButton
                    variant={featuredIsFav ? 'platinum' : 'secondary'}
                    size="lg"
                    onClick={() => onToggleFavorite(featured.id)}
                    aria-label={
                      featuredIsFav ? dict.modal.favoriteRemove : dict.modal.favoriteAdd
                    }
                  >
                    <Heart
                      className={`h-4 w-4 ${featuredIsFav ? 'fill-current' : ''}`}
                      aria-hidden="true"
                    />
                    <span>
                      {featuredIsFav
                        ? dict.modal.favoriteRemove
                        : dict.modal.favoriteAdd}
                    </span>
                  </ConsoleButton>
                </div>
              </div>
            ) : (
              <div className="max-w-2xl">
                <p className="font-mono-tabular text-xs font-semibold tracking-[0.16em] text-[#F5D400]">
                  {connection.mode.toUpperCase()} · {connection.status}
                </p>
                <h1 className="font-display mt-3 max-w-full break-words text-4xl leading-[0.94] font-extrabold tracking-tight text-[#FFFFFF] sm:text-6xl">
                  {emptyLibraryTitle}
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                  {emptyLibraryDescription}
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <ConsoleButton
                    variant="primary"
                    size="md"
                    className="!max-w-full !shrink !whitespace-normal !px-3"
                    onClick={() => onNavigate('settings')}
                  >
                    <span>
                      {connection.mode === 'linux'
                        ? language === 'es'
                          ? 'Revisar conexión'
                          : 'Check connection'
                        : language === 'es'
                          ? 'Ajustes'
                          : 'Settings'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </ConsoleButton>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Overlapping Spotlight Selector Strip */}
          {spotlightStripGames.length > 0 && (
            <div className="relative z-10 border-t border-white/[0.08] bg-[#050607]/55 px-4 py-4 backdrop-blur-xl sm:px-8">
              <div className="no-scrollbar flex items-center gap-3 overflow-x-auto pb-0.5">
                {spotlightStripGames.map((game) => {
                  const platform = CONSOLES_BY_ID[game.platformId];
                  const isSpot = featured ? game.id === featured.id : false;
                  const gTheme = FAMILY_VISUAL_THEME[platform?.family || 'playstation'];
                  return (
                    <button
                      key={game.id}
                      type="button"
                      data-game-id={game.id}
                      onMouseEnter={() => setSpotlightId(game.id)}
                      onFocus={() => setSpotlightId(game.id)}
                      onClick={() => onOpenGame(game)}
                      className={`group flex min-w-[215px] flex-1 items-center gap-3 rounded-2xl p-2 text-left transition-all ${
                        isSpot
                          ? 'bg-[#F5D400] text-[#050607] shadow-[0_14px_32px_rgba(0,0,0,0.45)]'
                          : 'bg-white/[0.06] text-[#FFFFFF] hover:bg-[#FFE54D]/[0.12]'
                      }`}
                    >
                      <GameCover
                        game={game}
                        role="thumb"
                        priority
                        language={language}
                        showFamilyEdge={false}
                        className="h-14 w-11 shrink-0 rounded-xl"
                      />
                      <div className="min-w-0 flex-1 pr-1">
                        <p className="truncate text-xs font-bold leading-tight">
                          {game.title}
                        </p>
                        <p
                          className={`font-mono-tabular mt-0.5 truncate text-[10px] font-semibold ${
                            isSpot ? 'text-[#050607]/65' : 'text-[#A1A1AA]'
                          }`}
                        >
                          <span style={!isSpot ? { color: gTheme.accent } : undefined}>
                            {platform?.shortName}
                          </span>{' '}
                          · {game.year}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* ROW 2: 4-COLUMN BENTO QUICK ACCESS */}
        <section aria-label={dict.home.quickAccess} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="evo-tile group relative flex items-center justify-between gap-4 overflow-hidden rounded-3xl border border-white/[0.08] p-6 text-left"
            style={{
              backgroundImage:
                'radial-gradient(circle at 90% 10%, rgba(245,212,0,0.22) 0%, transparent 58%), linear-gradient(160deg, #191415 0%, #101116 100%)',
            }}
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#F5D400] text-[#050607] shadow-[0_10px_24px_rgba(245,212,0,0.3)]">
                <Library className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display truncate text-3xl leading-none font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.home.openLibrary}
                </p>
                <p className="font-mono-tabular mt-1 truncate text-xs text-[#A1A1AA]">
                  {games.length} {libraryCountUnit} · {dict.home.libraryAccessDesc}
                </p>
              </div>
            </div>
            <ArrowRight
              className="h-5 w-5 shrink-0 text-[#A1A1AA] transition-transform group-hover:translate-x-1 group-hover:text-[#F5D400]"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('consoles')}
            className="evo-tile group relative flex items-center justify-between gap-4 overflow-hidden rounded-3xl border border-white/[0.08] p-6 text-left"
            style={{
              backgroundImage:
                'radial-gradient(circle at 90% 10%, rgba(8,126,255,0.2) 0%, transparent 58%), linear-gradient(160deg, #10191A 0%, #101116 100%)',
            }}
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#087EFF] text-[#050607] shadow-[0_10px_24px_rgba(8,126,255,0.26)]">
                <Gamepad2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display truncate text-3xl leading-none font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.consoles.title}
                </p>
                <p className="font-mono-tabular mt-1 truncate text-xs text-[#A1A1AA]">
                  {CONSOLES.length} · {dict.home.consolesAccessDesc}
                </p>
              </div>
            </div>
            <ArrowRight
              className="h-5 w-5 shrink-0 text-[#A1A1AA] transition-transform group-hover:translate-x-1 group-hover:text-[#087EFF]"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('pc-games')}
            className="evo-tile group relative flex items-center justify-between gap-4 overflow-hidden rounded-3xl border border-white/[0.08] p-6 text-left"
            style={{
              backgroundImage:
                'radial-gradient(circle at 90% 10%, rgba(245,242,235,0.12) 0%, transparent 58%), linear-gradient(160deg, #1A1B21 0%, #101116 100%)',
            }}
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#F5D400] text-[#050607]">
                <Monitor className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display truncate text-3xl leading-none font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.pcGames.title}
                </p>
                <p className="mt-1 truncate text-xs text-[#A1A1AA]">
                  {dict.home.pcGamesAccessDesc}
                </p>
              </div>
            </div>
            <ArrowRight
              className="h-5 w-5 shrink-0 text-[#A1A1AA] transition-transform group-hover:translate-x-1 group-hover:text-[#FFFFFF]"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('controller-lab')}
            className="evo-tile group relative flex items-center justify-between gap-4 overflow-hidden rounded-3xl border border-white/[0.08] p-6 text-left"
            style={{
              backgroundImage:
                'radial-gradient(circle at 90% 10%, rgba(8,126,255,0.22) 0%, transparent 58%), linear-gradient(160deg, #0E1520 0%, #0D0F12 100%)',
            }}
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#087EFF]/18 text-[#087EFF] ring-1 ring-inset ring-[#087EFF]/35">
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display truncate text-3xl leading-none font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.controllerLab.title}
                </p>
                <p className="font-mono-tabular mt-1 truncate text-xs text-[#A1A1AA]">
                  {gamepads.length > 0
                    ? language === 'es'
                      ? `${gamepads.length} mando(s) · Diagnóstico en vivo`
                      : `${gamepads.length} controller(s) · Live diagnostics`
                    : language === 'es'
                      ? 'Drift, deadzone, ejes y vibración'
                      : 'Drift, deadzone, axes & rumble'}
                </p>
              </div>
            </div>
            <ArrowRight
              className="h-5 w-5 shrink-0 text-[#A1A1AA] transition-transform group-hover:translate-x-1 group-hover:text-[#087EFF]"
              aria-hidden="true"
            />
          </button>
        </section>

        {/* ROW 3: CONTINUE PLAYING CAROUSEL */}
        <section className="space-y-4">
          <ConsoleSectionHeader
            title={dict.home.continuePlaying}
            meta={`${recentGames.length}`}
            accentColor="#F5D400"
            action={
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="rounded-full bg-white/[0.06] px-4 py-1.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#FFE54D]/[0.12]"
              >
                {dict.home.viewAll}
              </button>
            }
          />

          {recentGames.length === 0 ? (
            <div className="evo-panel flex flex-col items-center justify-center rounded-3xl px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.06] text-[#A1A1AA]">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[#FFFFFF]">
                {language === 'es' ? 'Sin sesiones recientes' : 'No recent sessions'}
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                {language === 'es'
                  ? 'Los títulos iniciados aparecerán aquí para acceso rápido.'
                  : 'Launched titles will appear here for quick access.'}
              </p>
            </div>
          ) : (
            <div className="no-scrollbar flex gap-5 overflow-x-auto pb-2">
              {recentGames.slice(0, 6).map((game) => {
                const platform = CONSOLES_BY_ID[game.platformId];
                const isFav = favoriteIds.includes(game.id);
                const isSpotlight = featured ? game.id === featured.id : false;
                const hours = (
                  (playTimes[game.id] ?? game.playTimeMinutes) / 60
                ).toFixed(1);
                return (
                  <div
                    key={game.id}
                    className="group flex w-[184px] shrink-0 flex-col sm:w-[206px]"
                  >
                    <div className="relative">
                      <button
                        type="button"
                        data-game-id={game.id}
                        onMouseEnter={() => setSpotlightId(game.id)}
                        onFocus={() => setSpotlightId(game.id)}
                        onClick={() => onOpenGame(game)}
                        className={`evo-tile block w-full overflow-hidden rounded-2xl text-left shadow-[0_18px_40px_rgba(0,0,0,0.48)] ${
                          isSpotlight
                            ? 'ring-2 ring-[#F5D400]'
                            : 'ring-1 ring-white/[0.1] hover:ring-[#F5D400]/70'
                        }`}
                      >
                        <GameCover
                          game={game}
                          role="cover"
                          priority={isSpotlight}
                          language={language}
                          showClassification={showDemoMarkers}
                          className="aspect-[3/4] w-full"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(game.id)}
                        aria-label={
                          isFav ? dict.modal.favoriteRemove : dict.modal.favoriteAdd
                        }
                        className={`absolute top-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-md transition-all ${
                          isFav
                            ? 'bg-[#F5D400] text-[#050607] shadow-md'
                            : 'bg-[#050607]/70 text-[#FFFFFF] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[#050607]'
                        }`}
                      >
                        <Heart
                          className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between gap-2 px-0.5">
                      <h3
                        className={`truncate text-sm font-bold transition-colors ${
                          isSpotlight ? 'text-[#F5D400]' : 'text-[#FFFFFF]'
                        }`}
                      >
                        {game.title}
                      </h3>
                      <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-[#087EFF]">
                        {hours}h
                      </span>
                    </div>
                    <p className="mt-0.5 px-0.5 text-xs text-[#A1A1AA]">
                      {platform?.shortName} · {game.year}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ROW 4: ASYMMETRIC BENTO (FAVORITES + SYSTEM PULSE / EMULATORS / ACTIVITY) */}
        <section className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.75fr)]">
          {/* Favorites 2x2 Bento */}
          <div className="space-y-4">
            <ConsoleSectionHeader
              title={dict.home.favoriteGames}
              meta={String(favoriteGames.length)}
              accentColor="#087EFF"
            />

            {favoriteGames.length === 0 ? (
              <div className="evo-panel flex min-h-[220px] flex-col items-center justify-center rounded-3xl px-6 py-12 text-center">
                <p className="text-sm font-semibold text-[#FFFFFF]">
                  {dict.home.noFavorites}
                </p>
                <p className="mt-1.5 text-xs text-[#A1A1AA]">
                  {dict.home.addFavoritesHint}
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {favoriteGames.slice(0, 4).map((game) => {
                  const platform = CONSOLES_BY_ID[game.platformId];
                  const hours = (
                    (playTimes[game.id] ?? game.playTimeMinutes) / 60
                  ).toFixed(1);
                  return (
                    <button
                      key={game.id}
                      type="button"
                      data-game-id={game.id}
                      onClick={() => onOpenGame(game)}
                      className="evo-tile evo-panel flex items-center gap-4 rounded-3xl p-4 text-left hover:border-[#F5D400]/45"
                    >
                      <GameCover
                        game={game}
                        role="thumb"
                        language={language}
                        showFamilyEdge={false}
                        className="h-22 w-16 shrink-0 rounded-2xl"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-display truncate text-2xl leading-tight font-extrabold tracking-wide text-[#FFFFFF]">
                          {game.title}
                        </p>
                        <p className="mt-1 truncate text-xs text-[#A1A1AA]">
                          {platform?.shortName} · {game.genre}
                        </p>
                        <span className="font-mono-tabular mt-2 inline-flex rounded-full bg-[#087EFF]/14 px-2.5 py-0.5 text-[11px] font-semibold text-[#087EFF]">
                          {hours} h {dict.home.hoursPlayed}
                        </span>
                      </div>
                      <ArrowRight
                        className="mr-1 h-4 w-4 shrink-0 text-[#A1A1AA]"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Bento Stack: System Pulse + Recent Emulators + Activity */}
          <div className="space-y-4">
            {/* System Pulse Card */}
            <div className="evo-panel rounded-3xl p-5">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="rounded-2xl bg-white/[0.04] p-3.5 text-left transition-colors hover:bg-[#FFE54D]/[0.08]"
                >
                  <p className="text-[10px] font-semibold tracking-[0.1em] text-[#A1A1AA] uppercase">
                    {dict.home.environmentLabel}
                  </p>
                  <p className="font-mono-tabular mt-1.5 text-xs font-bold">
                    <span className="text-[#F5D400]">{connection.mode.toUpperCase()}</span>
                    <span className="mx-1.5 text-white/20">·</span>
                    <span
                      className={
                        connection.status === 'CONNECTED'
                          ? 'text-[#087EFF]'
                          : connection.status === 'ERROR'
                          ? 'text-red-400'
                          : 'text-[#FFFFFF]'
                      }
                    >
                      {connection.status}
                    </span>
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('performance')}
                  className="rounded-2xl bg-white/[0.04] p-3.5 text-left transition-colors hover:bg-[#FFE54D]/[0.08]"
                >
                  <p className="text-[10px] font-semibold tracking-[0.1em] text-[#A1A1AA] uppercase">
                    {dict.home.profileLabel}
                  </p>
                  <p className="font-display mt-1 text-2xl leading-none font-extrabold text-[#087EFF]">
                    {profileLabels[activeProfile]}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('emulators')}
                  className="rounded-2xl bg-white/[0.04] p-3.5 text-left transition-colors hover:bg-[#FFE54D]/[0.08]"
                >
                  <p className="text-[10px] font-semibold tracking-[0.1em] text-[#A1A1AA] uppercase">
                    {dict.home.emulatorsLabel}
                  </p>
                  <p className="font-mono-tabular mt-1.5 text-xs font-bold text-[#FFFFFF]">
                    {installedEmulatorCount} {language === 'es' ? 'instalados' : 'installed'}
                  </p>
                </button>

                <ConsoleButton
                  variant="platinum"
                  size="md"
                  onClick={onOpenQuickMenu}
                  className="h-auto w-full justify-between rounded-2xl px-4 py-3"
                >
                  <span className="truncate text-xs">{dict.home.openQuickMenu}</span>
                  <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                </ConsoleButton>
              </div>
            </div>

            {/* Compact Recent Emulators */}
            <div className="evo-panel rounded-3xl p-5">
              <div className="flex items-center justify-between gap-2 pb-3">
                <h3 className="font-display text-2xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.home.recentEmulators}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('emulators')}
                  className="text-xs font-semibold text-[#A1A1AA] transition-colors hover:text-[#F5D400]"
                >
                  {dict.home.viewAll}
                </button>
              </div>

              {recentEmulatorIds.length === 0 ? (
                <p className="rounded-2xl bg-white/[0.03] px-4 py-4 text-xs text-[#A1A1AA]">
                  {language === 'es'
                    ? 'Aún no hay emuladores usados en sesiones recientes.'
                    : 'No emulators used in recent sessions yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {recentEmulatorIds.map((emuId) => {
                    const emu = EMULATORS_BY_ID[emuId];
                    if (!emu) return null;
                    const runtime = statusByEmuId[emuId];
                    return (
                      <button
                        key={emuId}
                        type="button"
                        onClick={() => onOpenEmulator(emuId)}
                        className="flex w-full items-center justify-between gap-3 rounded-2xl bg-white/[0.04] px-3.5 py-2.5 text-left transition-colors hover:bg-[#FFE54D]/[0.09]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Cpu
                            className="h-4 w-4 shrink-0 text-[#087EFF]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#FFFFFF]">
                              {emu.name}
                            </p>
                            <p className="font-mono-tabular truncate text-[10px] text-[#A1A1AA]">
                              {emu.supportedPlatforms.slice(0, 3).join(', ').toUpperCase()}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`font-mono-tabular shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            runtime?.installed
                              ? 'bg-[#087EFF]/16 text-[#087EFF]'
                              : 'bg-white/[0.06] text-[#A1A1AA]'
                          }`}
                        >
                          {runtime?.installed
                            ? language === 'es'
                              ? 'Instalado'
                              : 'Installed'
                            : language === 'es'
                            ? 'No instalado'
                            : 'Not installed'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Honest Recent Activity */}
            <div className="evo-panel rounded-3xl p-5">
              <div className="flex items-center justify-between gap-2 pb-3">
                <h3 className="font-display text-2xl font-extrabold tracking-wide text-[#FFFFFF]">
                  {dict.home.recentActivity}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('captures')}
                  className="text-xs font-semibold text-[#A1A1AA] transition-colors hover:text-[#F5D400]"
                >
                  {dict.nav.captures}
                </button>
              </div>
              {activityEntries.length === 0 ? (
                <p className="rounded-2xl bg-white/[0.03] px-4 py-4 text-xs text-[#A1A1AA]">
                  {dict.home.noActivity}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {activityEntries.map(({ game, iso, platform }) => (
                    <li key={game.id}>
                      <button
                        type="button"
                        onClick={() => onOpenGame(game)}
                        className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left text-xs transition-colors hover:bg-[#FFE54D]/[0.06]"
                      >
                        <div className="min-w-0">
                          <span className="truncate font-semibold text-[#FFFFFF]">
                            {game.title}
                          </span>
                          <span className="font-mono-tabular ml-2 text-[#A1A1AA]">
                            {platform?.shortName}
                          </span>
                        </div>
                        <span className="font-mono-tabular shrink-0 text-[11px] text-[#A1A1AA]">
                          {new Date(iso).toLocaleDateString()}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* ROW 5: HARDWARE CONSOLE SHELF */}
        <section className="space-y-4">
          <ConsoleSectionHeader
            title={dict.home.quickConsoles}
            meta={`${quickConsoles.length} / ${CONSOLES.length}`}
          />

          <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2">
            {quickConsoles.map((consoleItem) => {
              const consoleGames = games.filter((g) => g.platformId === consoleItem.id);
              const count = consoleGames.length;
              const isConsoleDemoOnly =
                count > 0 &&
                consoleGames.every((g) => getGameVerificationStatus(g) === 'DEMO');
              const theme = FAMILY_VISUAL_THEME[consoleItem.family];
              return (
                <button
                  key={consoleItem.id}
                  type="button"
                  onClick={() => onSelectConsole(consoleItem.id)}
                  className="evo-tile group relative flex min-w-[164px] flex-1 flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.08] px-5 py-5 text-left transition-colors hover:border-white/[0.2]"
                  style={{
                    backgroundImage: `radial-gradient(circle at 95% 0%, ${theme.softGlow} 0%, transparent 66%), linear-gradient(165deg, ${theme.deepBg} 0%, #0E0F14 100%)`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-display text-3xl leading-none font-extrabold tracking-wider"
                      style={{ color: theme.accent }}
                    >
                      {consoleItem.monogram}
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07]">
                      <FamilyGlyph
                        family={consoleItem.family}
                        color={theme.accent}
                        className="h-4 w-4"
                      />
                    </span>
                  </div>
                  <div className="mt-6">
                    <p className="truncate text-sm font-bold text-[#FFFFFF]">
                      {consoleItem.shortName}
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-[11px] text-[#A1A1AA]">
                      {count}{' '}
                      {isConsoleDemoOnly
                        ? dict.verification.DEMO.toLowerCase()
                        : language === 'es'
                        ? 'títulos'
                        : 'titles'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
