import { useEffect, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { appDataDir, join } from '@tauri-apps/api/path';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Heart,
  Play,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { GameItem, Language } from '../types/evo';
import {
  EmulatorRuntimeStatus,
  GameMetadataCacheEntry,
  GameLaunchResult,
  MetadataProviderStatus,
  PlatformConnectionState,
} from '../types/platform';
import { CONSOLES_BY_ID } from '../data/consoles';
import { EMULATORS_BY_ID } from '../data/emulators';
import { Dictionary } from '../data/i18n';
import {
  getGameVerificationStatus,
  registerScannedGameMedia,
  resolveGameMedia,
} from '../services/mediaResolver';
import { FAMILY_VISUAL_THEME, FamilyGlyph } from './EvoIdentity';
import { GameCover } from './GameCover';
import { ConsoleButton } from './ConsolePrimitives';

interface GameDetailModalProps {
  game: GameItem | null;
  launchEnabled: boolean;
  language: Language;
  dict: Dictionary;
  isFavorite: boolean;
  playTimeMinutes: number;
  lastPlayedIso: string | null;
  connection: PlatformConnectionState;
  emulatorStatuses: EmulatorRuntimeStatus[];
  onClose: () => void;
  onToggleFavorite: (gameId: string) => void;
  onOpenEmulator?: (emulatorId: string) => void;
  onRequestLaunch: (gameId: string, emulatorId?: string) => Promise<GameLaunchResult>;
  metadataProviderStatuses: MetadataProviderStatus[];
  onSearchMetadata?: (
    gameId: string,
    providerId: 'igdb' | 'screenscraper' | 'steamgriddb'
  ) => Promise<GameMetadataCacheEntry[]>;
  onConfirmMetadata?: (
    gameId: string,
    providerId: 'igdb' | 'screenscraper' | 'steamgriddb',
    externalId: string
  ) => Promise<void>;
  onGetMetadataForGame?: (gameId: string) => Promise<GameMetadataCacheEntry[]>;
}

export function GameDetailModal({
  game,
  launchEnabled,
  language,
  dict,
  isFavorite,
  playTimeMinutes,
  lastPlayedIso,
  connection: _connection,
  emulatorStatuses,
  onClose,
  onToggleFavorite,
  onOpenEmulator,
  onRequestLaunch,
  metadataProviderStatuses,
  onSearchMetadata,
  onConfirmMetadata,
  onGetMetadataForGame,
}: GameDetailModalProps) {
  const [launchResult, setLaunchResult] = useState<GameLaunchResult | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);
  const [selectedEmulatorId, setSelectedEmulatorId] = useState<string | null>(null);
  const [metadataCandidates, setMetadataCandidates] = useState<GameMetadataCacheEntry[]>([]);
  const [metadataAssetUrls, setMetadataAssetUrls] = useState<Record<string, string>>({});
  const [metadataLoadError, setMetadataLoadError] = useState<string | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const launchBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMetadataCandidates([]);
    setMetadataAssetUrls({});
    setMetadataLoadError(null);
    if (!game || !onGetMetadataForGame) return;
    let active = true;
    void onGetMetadataForGame(game.id)
      .then((entries) => {
        if (active) setMetadataCandidates(entries);
      })
      .catch((error: unknown) => {
        if (active) {
          setMetadataLoadError(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      active = false;
    };
  }, [game?.id, onGetMetadataForGame]);

  useEffect(() => {
    if (!metadataCandidates.length) return;
    let active = true;
    void (async () => {
      const base = await appDataDir();
      const urls: Record<string, string> = {};
      for (const candidate of metadataCandidates) {
        for (const [kind, relativePath] of [
          ['cover', candidate.coverPath],
          ['background', candidate.backgroundPath],
        ] as const) {
          if (!relativePath) continue;
          const path = await join(base, 'assets', ...relativePath.split('/'));
          urls[`${candidate.providerId}|${candidate.externalId}|${kind}`] = convertFileSrc(path);
        }
      }
      if (!active) return;
      setMetadataAssetUrls(urls);
      registerScannedGameMedia(
        metadataCandidates
          .filter((candidate) => candidate.confirmedByUser)
          .map((candidate) => ({
            gameId: candidate.gameId,
            coverUrl:
              urls[`${candidate.providerId}|${candidate.externalId}|cover`] ?? undefined,
            coverAspect: 'portrait' as const,
            heroUrl:
              urls[`${candidate.providerId}|${candidate.externalId}|background`] ?? undefined,
            heroAspect: 'landscape' as const,
            source: 'metadata_provider' as const,
            verified: true,
            originNote: candidate.providerId,
            verifiedAtIso: candidate.cachedAtIso,
          }))
          .filter((entry) => entry.coverUrl || entry.heroUrl)
      );
    })().catch((error: unknown) => {
      if (active) {
        setMetadataLoadError(error instanceof Error ? error.message : String(error));
      }
    });
    return () => {
      active = false;
    };
  }, [metadataCandidates]);

  useEffect(() => {
    setLaunchResult(null);
    setIsLaunching(false);
    setMetadataCandidates([]);
    setMetadataLoading(false);
    setSelectedEmulatorId(game?.emulatorId ?? game?.emulatorOptions?.[0] ?? null);
    if (game) {
      window.setTimeout(() => launchBtnRef.current?.focus(), 20);
    }
  }, [game?.id, game?.emulatorId, game?.emulatorOptions]);

  if (!game) return null;

  const platform = CONSOLES_BY_ID[game.platformId];
  const family = platform?.family || 'playstation';
  const familyTheme = FAMILY_VISUAL_THEME[family];
  const bannerMedia = resolveGameMedia(game, 'banner');
  const verificationStatus = getGameVerificationStatus(game);
  const verificationLabel = dict.verification[verificationStatus];
  const emulatorId =
    game.sourceId === 'roms-emulator'
      ? selectedEmulatorId ?? game.emulatorId ?? null
      : game.emulatorId ?? platform?.emulatorId ?? null;
  const emulator = emulatorId ? EMULATORS_BY_ID[emulatorId] : null;
  const runtimeEmu = emulator
    ? emulatorStatuses.find((e) => e.emulatorId === emulator.id)
    : undefined;
  const emulatorChoiceBlocked =
    game.sourceId === 'roms-emulator' &&
    (emulatorId === 'retroarch' ||
      !runtimeEmu?.installed ||
      (emulatorId === 'xemu' && game.systemConfigRequired === true) ||
      (emulatorId === 'mame' && game.compatibilityStatus !== 'verified') ||
      (emulatorId === 'xenia' && game.compatibilityStatus === 'not_compatible'));
  const canLaunchSelected = launchEnabled && !emulatorChoiceBlocked;
  const hours = (playTimeMinutes / 60).toFixed(1);

  const installStateLabel =
    game.recordType === 'DEMO' || game.installState === 'demo_only'
      ? language === 'es'
        ? 'Solo DEMO · No instalado'
        : 'DEMO only · Not installed'
      : game.installState === 'installed'
      ? language === 'es'
        ? 'Instalado (verificado)'
        : 'Installed (verified)'
      : game.installState === 'not_installed'
      ? language === 'es'
        ? 'No instalado'
        : 'Not installed'
      : runtimeEmu?.installed
      ? language === 'es'
        ? 'Emulador instalado'
        : 'Emulator installed'
      : language === 'es'
      ? 'Estado desconocido'
      : 'Unknown state';

  const availabilityLabel =
    game.availabilityState === 'available'
      ? language === 'es'
        ? 'Disponible'
        : 'Available'
      : game.availabilityState === 'demo_virtual'
      ? language === 'es'
        ? 'Virtual (DEMO)'
        : 'Virtual (DEMO)'
      : game.availabilityState === 'missing_files'
      ? language === 'es'
        ? 'Archivos faltantes'
        : 'Missing files'
      : game.availabilityState === 'unknown'
      ? language === 'es'
        ? 'Desconocida'
        : 'Unknown'
      : language === 'es'
      ? 'Sin conexión'
      : 'Offline';

  const compatibilityLabel =
    game.sourceId !== 'roms-emulator' && game.sourceId !== 'demo-catalog'
      ? game.originLabel || game.sourceId
      : platform?.readiness === 'experimental_future'
      ? language === 'es'
        ? 'Experimental'
        : 'Experimental'
      : platform?.readiness === 'native_or_stream_future'
      ? language === 'es'
        ? 'Sin emulación verificada'
        : 'No verified emulation'
      : language === 'es'
      ? 'Previsto en Linux'
      : 'Planned on Linux';

  const handleLaunch = async () => {
    if (!canLaunchSelected) return;
    setIsLaunching(true);
    try {
      const result = await onRequestLaunch(game.id, emulatorId ?? undefined);
      setLaunchResult(result);
    } finally {
      setIsLaunching(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="evo-game-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-lg sm:p-6"
      onClick={onClose}
    >
      <div
        className="evo-modal-enter relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-y-auto rounded-[28px] bg-[#0D0F12] shadow-[0_40px_110px_rgba(0,0,0,0.92)] ring-1 ring-white/[0.12]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Atmospheric header */}
        <div
          className="relative h-48 w-full shrink-0 overflow-hidden sm:h-56"
          style={{
            backgroundImage: `radial-gradient(ellipse 75% 110% at 80% 10%, ${familyTheme.softGlow} 0%, transparent 65%), linear-gradient(155deg, ${familyTheme.deepBg} 0%, #0D0F12 80%)`,
          }}
        >
          <div aria-hidden="true" className="evo-dot-grid pointer-events-none absolute inset-0 opacity-65" />
          {!bannerMedia.verified && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-14 top-1/2 -translate-y-1/2 opacity-[0.09]"
            >
              <FamilyGlyph family={family} color={familyTheme.accent} className="h-44 w-44" />
            </div>
          )}
          {bannerMedia.verified && bannerMedia.url && (
            <img
              src={bannerMedia.url}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover object-center opacity-60"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0D0F12] via-[#0D0F12]/45 to-transparent"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.modal.close}
            className="absolute top-4 right-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-[#FFFFFF] ring-1 ring-inset ring-white/[0.16] backdrop-blur-md transition-colors hover:bg-[#F5D400] hover:text-[#050607] hover:ring-[#F5D400]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="relative z-10 -mt-28 grid gap-7 px-6 pb-9 sm:px-10 md:grid-cols-[248px_1fr]">
          <div className="mx-auto w-48 shrink-0 md:mx-0 md:w-full">
            <div className="overflow-hidden rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.85)] ring-1 ring-white/[0.16]">
              <GameCover
                game={game}
                role="cover"
                priority
                language={language}
                className="aspect-[3/4] w-full"
              />
            </div>

            {emulator && onOpenEmulator && (
              <ConsoleButton
                variant="secondary"
                size="md"
                onClick={() => {
                  onClose();
                  onOpenEmulator(emulator.id);
                }}
                className="mt-3 w-full"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#F5D400]" aria-hidden="true" />
                <span>{emulator.name}</span>
              </ConsoleButton>
            )}
          </div>

          <div className="space-y-6 pt-2 md:pt-10">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#A1A1AA]">
                <span className="font-mono-tabular font-bold" style={{ color: familyTheme.accent }}>
                  {platform?.shortName || game.platformId.toUpperCase()}
                </span>
                <span className="text-white/25">·</span>
                <span>{platform?.familyLabel || familyTheme.label}</span>
                <span className="text-white/25">·</span>
                <span className="font-mono-tabular">{game.year}</span>
                <span className="text-white/25">·</span>
                <span>{game.genre}</span>
                <span className="text-white/25">·</span>
                <span
                  className={
                    verificationStatus === 'REAL'
                      ? 'font-mono-tabular font-bold text-[#087EFF]'
                      : 'font-mono-tabular font-bold text-[#F5D400]'
                  }
                >
                  {verificationLabel}
                </span>
              </div>

              <h2
                id="evo-game-modal-title"
                className="font-display mt-2 text-5xl leading-[0.88] font-extrabold tracking-tight text-[#FFFFFF] sm:text-6xl"
                style={{ textWrap: 'balance' }}
              >
                {game.title}
              </h2>

              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#C9C7C0]">
                {language === 'es' ? game.summaryEs : game.summaryEn}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {game.sourceId === 'roms-emulator' && (game.emulatorOptions?.length ?? 0) > 1 && (
                <label className="flex min-h-12 items-center gap-3 rounded-full border border-[#252A30] bg-[#15181D] px-4 text-xs text-[#A1A1AA]">
                  <span>{language === 'es' ? 'Emulador' : 'Emulator'}</span>
                  <select
                    value={emulatorId ?? ''}
                    onChange={(event) => setSelectedEmulatorId(event.target.value)}
                    className="max-w-48 bg-transparent font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#087EFF]"
                    aria-label={language === 'es' ? 'Elegir emulador' : 'Choose emulator'}
                  >
                    {game.emulatorOptions?.map((option) => {
                      const status = emulatorStatuses.find((item) => item.emulatorId === option);
                      const name = EMULATORS_BY_ID[option]?.name ?? option;
                      return (
                        <option key={option} value={option} className="bg-[#0D0F12] text-white">
                          {name}{status?.installed ? '' : language === 'es' ? ' (no instalado)' : ' (not installed)'}
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}
              {game.sourceId === 'roms-emulator' && game.compatibilityWarning && (
                <p className="max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                  {game.compatibilityWarning}
                </p>
              )}
              <button
                ref={launchBtnRef}
                type="button"
                onClick={() => void handleLaunch()}
                disabled={isLaunching || !canLaunchSelected}
                className={`inline-flex h-12 shrink-0 items-center gap-2.5 rounded-full px-8 text-sm font-bold whitespace-nowrap transition-[transform,background-color,opacity] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${
                  canLaunchSelected
                    ? 'bg-[#F5D400] text-[#050607] shadow-[0_12px_30px_rgba(245,212,0,0.2)] hover:bg-[#FFE54D]'
                    : 'bg-[#252A30] text-[#A1A1AA]'
                }`}
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>
                  {isLaunching
                    ? language === 'es'
                      ? 'Validando…'
                      : 'Checking…'
                    : language === 'es'
                      ? 'Jugar'
                      : 'Play'}
                </span>
              </button>
              {!canLaunchSelected && (
                <p className="max-w-xs text-[11px] leading-relaxed text-[#A1A1AA]">
                  {language === 'es'
                    ? 'Jugar se activa cuando el archivo y el lanzador compatible están disponibles.'
                    : 'Play becomes available when the game file and compatible launcher are available.'}
                </p>
              )}

              <ConsoleButton
                variant="secondary"
                size="lg"
                onClick={() => onToggleFavorite(game.id)}
                className={
                  isFavorite
                    ? '!bg-[#F5D400] !text-[#050607] !ring-[#F5D400] hover:!bg-white'
                    : ''
                }
              >
                <Heart
                  className={`h-4 w-4 ${isFavorite ? 'fill-current text-[#F5D400]' : ''}`}
                  aria-hidden="true"
                />
                <span>{isFavorite ? dict.modal.favoriteRemove : dict.modal.favoriteAdd}</span>
              </ConsoleButton>
            </div>

            {onSearchMetadata && metadataProviderStatuses.some((provider) => provider.ready) && (
              <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#0D0F12] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-white">
                    {language === 'es' ? 'Metadatos y carátulas' : 'Metadata and covers'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {metadataProviderStatuses
                      .filter((provider) => provider.ready)
                      .map((provider) => (
                        <ConsoleButton
                          key={provider.id}
                          variant="secondary"
                          size="sm"
                          disabled={metadataLoading}
                          onClick={async () => {
                            setMetadataLoading(true);
                            try {
                              setMetadataCandidates(await onSearchMetadata(game.id, provider.id));
                            } finally {
                              setMetadataLoading(false);
                            }
                          }}
                        >
                          {provider.id}
                        </ConsoleButton>
                      ))}
                  </div>
                </div>
                {metadataLoading && (
                  <p className="text-xs text-[#A1A1AA]">
                    {language === 'es' ? 'Consultando proveedor…' : 'Searching provider…'}
                  </p>
                )}
                {metadataLoadError && (
                  <p className="text-xs text-red-300">{metadataLoadError}</p>
                )}
                {metadataCandidates.map((candidate) => (
                  <div
                    key={`${candidate.providerId}-${candidate.externalId}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] px-3 py-2"
                  >
                    {metadataAssetUrls[
                      `${candidate.providerId}|${candidate.externalId}|cover`
                    ] && (
                      <img
                        src={
                          metadataAssetUrls[
                            `${candidate.providerId}|${candidate.externalId}|cover`
                          ]
                        }
                        alt=""
                        className="h-16 w-11 rounded object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white">{candidate.title}</p>
                      <p className="mt-1 text-[11px] text-[#A1A1AA]">
                        {candidate.providerId} · {candidate.externalId} ·{' '}
                        {candidate.verified
                          ? language === 'es'
                            ? 'Coincidencia exacta'
                            : 'Exact match'
                          : language === 'es'
                            ? 'Pendiente de confirmación'
                            : 'Confirmation required'}
                      </p>
                    </div>
                    {onConfirmMetadata && (
                      <ConsoleButton
                        variant={candidate.verified ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={async () => {
                          await onConfirmMetadata(
                            candidate.gameId,
                            candidate.providerId as
                              | 'igdb'
                              | 'screenscraper'
                              | 'steamgriddb',
                            candidate.externalId
                          );
                          setMetadataCandidates((entries) =>
                            entries.map((entry) =>
                              entry.providerId === candidate.providerId &&
                              entry.externalId === candidate.externalId
                                ? { ...entry, confirmedByUser: true }
                                : entry
                            )
                          );
                        }}
                      >
                        {language === 'es' ? 'Confirmar' : 'Confirm'}
                      </ConsoleButton>
                    )}
                  </div>
                ))}
              </div>
            )}

            {launchResult && launchResult.ok && (
              <div className="flex items-start gap-3 rounded-2xl bg-[#087EFF]/12 p-4 text-xs leading-relaxed text-[#CCFBF1] ring-1 ring-inset ring-[#087EFF]/35">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#087EFF]" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[#087EFF]">
                    {language === 'es'
                      ? launchResult.launchMethod === 'delegated'
                        ? 'Solicitud enviada al launcher'
                        : launchResult.launchMethod === 'emulator'
                          ? 'Emulador iniciado'
                          : 'Proceso del juego iniciado'
                      : launchResult.launchMethod === 'delegated'
                        ? 'Request sent to launcher'
                        : launchResult.launchMethod === 'emulator'
                          ? 'Emulator started'
                          : 'Game process started'}
                  </p>
                  <p className="font-mono-tabular mt-1 text-[#E5E7EB]">
                    {launchResult.emulatorId ?? launchResult.sourceId}
                    {launchResult.pid !== null ? ` · PID ${launchResult.pid}` : ''}
                    {launchResult.launchMethod === 'delegated'
                      ? language === 'es'
                        ? ' · EVO no confirmó que el juego arrancara'
                        : ' · EVO did not confirm the game started'
                      : launchResult.launchMethod === 'emulator'
                        ? language === 'es'
                          ? ' · carga de ROM no confirmada'
                          : ' · ROM load not confirmed'
                        : ''}
                  </p>
                </div>
              </div>
            )}

            {launchResult && !launchResult.ok && (
              <div className="flex items-start gap-3 rounded-2xl bg-red-500/[0.12] p-4 text-xs leading-relaxed text-red-100 ring-1 ring-inset ring-red-400/35">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-red-200">
                      {language === 'es' ? 'No se pudo lanzar el juego' : 'Launch blocked'}
                    </span>
                    <span className="font-mono-tabular text-xs text-red-200/80">
                      {launchResult.errorCode}
                    </span>
                  </div>
                  <p className="text-[#FFFFFF]">{launchResult.message}</p>
                  {launchResult.missingRequirements.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-red-100/90">
                      {launchResult.missingRequirements.map((req) => (
                        <li key={req}>{req}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-white/[0.04] p-5 text-xs ring-1 ring-inset ring-white/[0.07] sm:grid-cols-3">
              <div>
                <dt className="text-[#A1A1AA]">{dict.modal.playTime}</dt>
                <dd className="font-display mt-1 text-2xl font-bold text-[#FFFFFF] tabular-nums">
                  {hours} h
                </dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">{dict.modal.size}</dt>
                <dd className="font-display mt-1 text-2xl font-bold text-[#FFFFFF] tabular-nums">
                  {game.estimatedSizeGb} GB
                </dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">{dict.modal.region}</dt>
                <dd className="font-mono-tabular mt-2 text-xs font-semibold text-[#FFFFFF]">
                  {game.region}
                </dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">
                  <span className="inline-flex items-center gap-1">
                    <Cpu className="h-3.5 w-3.5 text-[#087EFF]" aria-hidden="true" />
                    {language === 'es' ? 'Origen / Emulador' : 'Source / Emulator'}
                  </span>
                </dt>
                <dd className="mt-1.5 text-xs font-semibold text-[#087EFF]">
                  {emulator ? emulator.name : game.originLabel || game.sourceId}
                </dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">
                  {language === 'es' ? 'Instalación' : 'Install state'}
                </dt>
                <dd className="mt-1.5 text-xs font-medium text-[#FFFFFF]">{installStateLabel}</dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">
                  {language === 'es' ? 'Disponibilidad' : 'Availability'}
                </dt>
                <dd className="mt-1.5 text-xs font-medium text-[#F5D400]">
                  {availabilityLabel} · {compatibilityLabel}
                </dd>
              </div>
            </dl>

            {game.romSetId && (
              <p className="rounded-xl border border-[#252A30] bg-[#050607] px-4 py-3 font-mono-tabular text-xs text-[#A1A1AA]">
                {language === 'es' ? 'ROM set' : 'ROM set'}: {game.romSetId}
                {game.romSetVersion
                  ? ` · ${game.romSetVersion}`
                  : language === 'es'
                    ? ' · versión MAME no detectada'
                    : ' · MAME version not detected'}
              </p>
            )}

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
                <HardDrive className="h-3.5 w-3.5 text-[#087EFF]" aria-hidden="true" />
                <span>{language === 'es' ? 'Ruta del juego' : 'Game file path'}</span>
              </div>
              <p className="font-mono-tabular overflow-x-auto rounded-2xl bg-[#050607] px-4 py-3 text-xs break-all text-[#A1A1AA] ring-1 ring-inset ring-[#252A30]">
                {game.executablePath ||
                  game.romPaths?.[0] ||
                  (language === 'es' ? 'No detectada en este sistema' : 'Not detected on this system')}
              </p>
            </div>

            <div className="rounded-2xl border border-[#252A30] bg-[#0D0F12] p-4 text-xs">
              <p className="font-mono-tabular font-semibold text-[#A1A1AA]">
                {language === 'es' ? 'Última ejecución' : 'Last played'}
              </p>
              <p className="mt-1.5 font-semibold text-white">
                {lastPlayedIso
                  ? new Date(lastPlayedIso).toLocaleString(language === 'es' ? 'es-ES' : 'en-US')
                  : language === 'es'
                    ? 'Sin registro'
                    : 'Not recorded'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
