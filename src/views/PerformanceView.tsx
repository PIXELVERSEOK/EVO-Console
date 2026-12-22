import { useEffect, useState } from 'react';
import { Activity, Cpu, Fan, Gauge, RefreshCw, Thermometer } from 'lucide-react';
import { Language, PerformanceProfileId, PerformanceProfileState } from '../types/evo';
import { HardwareDetectionResult, PerformanceProfileResult } from '../types/platform';
import { PLANNED_LINUX_SERVICES } from '../services/linuxBridge';
import { Dictionary } from '../data/i18n';
import {
  ConsoleButton,
  ConsolePageHeader,
  ConsoleSectionHeader,
  EVO_SELECT_CLASS,
} from '../components/ConsolePrimitives';

interface PerformanceViewProps {
  performance: PerformanceProfileState;
  hardware: HardwareDetectionResult;
  profileFeedback: PerformanceProfileResult | null;
  language: Language;
  dict: Dictionary;
  onRefreshHardware: () => Promise<HardwareDetectionResult>;
  onUpdatePerformance: (next: PerformanceProfileState) => void;
}

interface TelemetrySample {
  id: number;
  atIso: string;
  source: 'browser-only' | 'linux-daemon' | 'windows-native';
  cpuUsagePct: number | null;
  gpuUsagePct: number | null;
  cpuTempC: number | null;
  gpuTempC: number | null;
  powerTdpWatts: number | null;
  fanRpm: number | null;
}

function RadialGauge({
  value,
  max,
  unit,
  color,
  label,
}: {
  value: number | null;
  max: number;
  unit: string;
  color: string;
  label: string;
}) {
  const size = 128;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = value !== null ? Math.min(1, Math.max(0, value / max)) : 0;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div className="relative flex h-[128px] w-[128px] shrink-0 items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-label={label}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={strokeWidth}
          strokeDasharray={value === null ? '4 6' : undefined}
        />
        {value !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`font-display text-3xl leading-none font-extrabold tabular-nums ${
            value !== null ? 'text-[#FFFFFF]' : 'text-[#A1A1AA]'
          }`}
        >
          {value !== null ? value.toFixed(unit === 'W' ? 1 : 0) : '—'}
        </span>
        <span className="font-mono-tabular mt-0.5 text-[10px] font-bold text-[#A1A1AA] uppercase">
          {value !== null ? unit : 'N/A'}
        </span>
      </div>
    </div>
  );
}

export function PerformanceView({
  performance,
  hardware,
  profileFeedback,
  language,
  dict,
  onRefreshHardware,
  onUpdatePerformance,
}: PerformanceViewProps) {
  const probe = hardware.browserProbe;
  const sensors = hardware.sensors;
  const nativeInfo = hardware.nativeSystemInfo;
  const nativeRamGb =
    nativeInfo?.totalMemoryBytes !== null && nativeInfo?.totalMemoryBytes !== undefined
      ? nativeInfo.totalMemoryBytes / 1024 ** 3
      : null;

  const [history, setHistory] = useState<TelemetrySample[]>(() => [
    {
      id: 1,
      atIso: hardware.browserProbe.measuredAtIso,
      source: hardware.source,
      cpuUsagePct: hardware.sensors.cpuUsagePct,
      gpuUsagePct: hardware.sensors.gpuUsagePct,
      cpuTempC: hardware.sensors.cpuTempC,
      gpuTempC: hardware.sensors.gpuTempC,
      powerTdpWatts: hardware.sensors.powerTdpWatts,
      fanRpm: hardware.sensors.fanRpm,
    },
  ]);

  // Append genuine readings whenever hardware object updates
  useEffect(() => {
    setHistory((prev) => {
      const nextSample: TelemetrySample = {
        id: Date.now(),
        atIso: hardware.browserProbe.measuredAtIso,
        source: hardware.source,
        cpuUsagePct: hardware.sensors.cpuUsagePct,
        gpuUsagePct: hardware.sensors.gpuUsagePct,
        cpuTempC: hardware.sensors.cpuTempC,
        gpuTempC: hardware.sensors.gpuTempC,
        powerTdpWatts: hardware.sensors.powerTdpWatts,
        fanRpm: hardware.sensors.fanRpm,
      };
      if (prev.length > 0 && prev[prev.length - 1].atIso === nextSample.atIso) {
        return prev;
      }
      return [...prev, nextSample].slice(-12);
    });
  }, [hardware]);

  const handleRefresh = async () => {
    await onRefreshHardware();
  };

  const profiles: {
    id: PerformanceProfileId;
    name: string;
    desc: string;
    tdpHint: string;
    tier: number;
  }[] = [
    {
      id: 'silent',
      name: dict.performance.profileSilent,
      desc: dict.performance.profileSilentDesc,
      tdpHint: '10–15 W',
      tier: 1,
    },
    {
      id: 'balanced',
      name: dict.performance.profileBalanced,
      desc: dict.performance.profileBalancedDesc,
      tdpHint: '18–28 W',
      tier: 2,
    },
    {
      id: 'performance',
      name: dict.performance.profilePerf,
      desc: dict.performance.profilePerfDesc,
      tdpHint: '35–54 W',
      tier: 3,
    },
    {
      id: 'custom',
      name: dict.performance.profileCustom,
      desc: dict.performance.profileCustomDesc,
      tdpHint: `${performance.customTdpWatts} W`,
      tier: 4,
    },
  ];

  const diagnosticCards = [
    {
      id: 'cpu',
      title: 'CPU',
      icon: Cpu,
      primaryLabel: dict.performance.cpuUsage,
      primaryVal: sensors.cpuUsagePct,
      primaryUnit: '%',
      primaryMax: 100,
      secondaryLabel: dict.performance.cpuTemp,
      secondaryVal: sensors.cpuTempC,
      secondaryUnit: '°C',
      secondarySource: 'k10temp / coretemp',
      historyKey: 'cpuUsagePct' as const,
      accent: '#F5D400',
      glow: 'rgba(245, 212, 0, 0.16)',
    },
    {
      id: 'gpu',
      title: 'GPU',
      icon: Gauge,
      primaryLabel: dict.performance.gpuUsage,
      primaryVal: sensors.gpuUsagePct,
      primaryUnit: '%',
      primaryMax: 100,
      secondaryLabel: dict.performance.gpuTemp,
      secondaryVal: sensors.gpuTempC,
      secondaryUnit: '°C',
      secondarySource: 'DRM / amdgpu_top',
      historyKey: 'gpuUsagePct' as const,
      accent: '#087EFF',
      glow: 'rgba(8, 126, 255, 0.16)',
    },
    {
      id: 'thermal',
      title: language === 'es' ? 'Energía y térmica' : 'Power & thermal',
      icon: Thermometer,
      primaryLabel: dict.performance.powerTdp,
      primaryVal: sensors.powerTdpWatts,
      primaryUnit: 'W',
      primaryMax: 65,
      secondaryLabel: dict.performance.fanSpeed,
      secondaryVal: sensors.fanRpm,
      secondaryUnit: 'RPM',
      secondarySource: 'RAPL / hwmon',
      historyKey: 'powerTdpWatts' as const,
      accent: '#F5D400',
      glow: 'rgba(245, 212, 0, 0.15)',
    },
  ];

  const getServiceStatus = (svcId: string) => {
    if (svcId === 'input' || svcId === 'saves') {
      return {
        label: language === 'es' ? 'Futuro' : 'Planned',
        className: 'bg-white/[0.06] text-[#A1A1AA]',
      };
    }
    if (svcId === 'hwmon') {
      if (hardware.sensorsAvailable) {
        return {
          label: language === 'es' ? 'Activo' : 'Active',
          className: 'bg-[#087EFF]/18 text-[#087EFF]',
        };
      }
      if (hardware.source === 'linux-daemon') {
        return {
          label: language === 'es' ? 'Sin sensores' : 'No sensors',
          className: 'bg-[#F5D400]/18 text-[#F5D400]',
        };
      }
    }
    if (hardware.source === 'linux-daemon') {
      return {
        label: language === 'es' ? 'Daemon activo' : 'Daemon active',
        className: 'bg-[#087EFF]/18 text-[#087EFF]',
      };
    }
    return {
      label: language === 'es' ? 'Pendiente' : 'Pending',
      className: 'bg-white/[0.06] text-[#A1A1AA]',
    };
  };

  const renderSparkline = (values: (number | null)[], max: number, stroke: string) => {
    const hasRealData = values.some((v) => v !== null);
    if (!hasRealData) {
      return (
        <div className="flex h-14 items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-black/30 px-3">
          <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.12em] text-[#A1A1AA]">
            {language === 'es' ? 'SIN TELEMETRÍA DEL DAEMON' : 'NO DAEMON TELEMETRY'}
          </span>
        </div>
      );
    }

    const w = 280;
    const h = 52;
    const denom = Math.max(1, values.length - 1);
    const segments: string[][] = [];
    let currentSegment: string[] = [];

    values.forEach((val, idx) => {
      if (val === null) {
        if (currentSegment.length > 0) {
          segments.push(currentSegment);
          currentSegment = [];
        }
        return;
      }
      const x = (idx / denom) * w;
      const clamped = Math.min(max, Math.max(0, val));
      const y = h - 5 - (clamped / max) * (h - 10);
      currentSegment.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    });
    if (currentSegment.length > 0) {
      segments.push(currentSegment);
    }

    return (
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-14 w-full rounded-2xl bg-black/35 ring-1 ring-inset ring-white/[0.06]"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {segments.map((seg, segIdx) => {
          if (seg.length === 1) {
            const [cx, cy] = seg[0].split(',');
            return <circle key={segIdx} cx={cx} cy={cy} r="3" fill={stroke} />;
          }
          return (
            <polyline
              key={segIdx}
              fill="none"
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={seg.join(' ')}
            />
          );
        })}
      </svg>
    );
  };

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-10 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker={language === 'es' ? 'DIAGNÓSTICO Y ENERGÍA' : 'SYSTEM DIAGNOSTICS'}
          title={dict.performance.title}
          subtitle={`${dict.performance.subtitle} ${dict.performance.honestyBanner}`}
          actions={
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`font-mono-tabular rounded-full px-4 py-1.5 text-[11px] font-bold tracking-[0.08em] ${
                  hardware.sensorsAvailable
                    ? 'bg-[#087EFF]/16 text-[#087EFF]'
                    : 'bg-white/[0.07] text-[#FFFFFF]'
                }`}
              >
                {hardware.source === 'windows-native'
                  ? 'WINDOWS · NATIVE'
                  : hardware.sensorsAvailable
                    ? 'DAEMON · LIVE'
                    : 'BROWSER · READ-ONLY'}
              </span>
              <ConsoleButton
                variant="secondary"
                size="md"
                onClick={() => void handleRefresh()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{dict.performance.refreshProbe}</span>
              </ConsoleButton>
            </div>
          }
        />

        {/* Top Hardware Snapshot Tiles */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="evo-panel rounded-3xl p-6">
            <p className="text-xs font-medium text-[#A1A1AA]">{dict.performance.cpuCores}</p>
            <p className="font-display mt-1.5 text-5xl leading-none font-extrabold text-[#FFFFFF] tabular-nums">
              {nativeInfo
                ? (nativeInfo.logicalProcessorCount ?? '—')
                : (probe.cpuLogicalCores ?? '—')}
            </p>
            <p className="mt-2 line-clamp-2 text-[11px] text-[#A1A1AA]">
              {nativeInfo?.cpuName || (nativeInfo ? nativeInfo.architecture : 'navigator.hardwareConcurrency')}
            </p>
          </div>

          <div className="evo-panel rounded-3xl p-6">
            <p className="text-xs font-medium text-[#A1A1AA]">{dict.performance.ramApprox}</p>
            <p className="font-display mt-1.5 text-5xl leading-none font-extrabold text-[#087EFF] tabular-nums">
              {nativeInfo
                ? (nativeRamGb !== null ? nativeRamGb.toFixed(1) : '—')
                : (probe.approxRamGb !== null ? `~${probe.approxRamGb}` : '—')}
              {(nativeInfo ? nativeRamGb !== null : probe.approxRamGb !== null) && (
                <span className="ml-1 text-xl font-bold text-[#A1A1AA]">GB</span>
              )}
            </p>
            <p className="mt-2 text-[11px] text-[#A1A1AA]">
              {nativeInfo
                ? (language === 'es' ? 'Memoria física (Windows)' : 'Physical memory (Windows)')
                : probe.approxRamGb !== null
                  ? 'navigator.deviceMemory'
                  : dict.performance.notAvailableWeb}
            </p>
          </div>

          <div className="evo-panel rounded-3xl p-6">
            <p className="text-xs font-medium text-[#A1A1AA]">
              {nativeInfo
                ? (language === 'es' ? 'Sistema operativo' : 'Operating system')
                : dict.performance.displayInfo}
            </p>
            <p className="font-display mt-2 text-4xl leading-none font-extrabold text-[#FFFFFF] tabular-nums">
              {nativeInfo ? `${nativeInfo.osName} ${nativeInfo.osVersion}` : probe.screenResolution}
            </p>
            <p className="mt-2 line-clamp-2 text-[11px] text-[#A1A1AA]">
              {nativeInfo
                ? `Build ${nativeInfo.osBuild} · ${nativeInfo.architecture} · ${probe.screenResolution}`
                : `DPR ${probe.devicePixelRatio}x`}
            </p>
          </div>

          <div className="evo-panel rounded-3xl p-6">
            <p className="text-xs font-medium text-[#A1A1AA]">{dict.performance.gpuWebgl}</p>
            <p className="mt-2 line-clamp-2 text-sm leading-snug font-bold text-[#FFFFFF]">
              {nativeInfo
                ? (nativeInfo.gpuNames.join(', ') || (language === 'es' ? 'No detectada' : 'Not detected'))
                : (probe.gpuRenderer || dict.performance.notAvailableWeb)}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#A1A1AA]">
              {nativeInfo
                ? (language === 'es' ? 'Adaptadores de vídeo Windows' : 'Windows display adapters')
                : (probe.gpuVendor || 'WEBGL_debug_renderer_info')}
            </p>
          </div>
        </section>

        {/* Cockpit Radial Gauges + Sparklines */}
        <section className="grid gap-5 lg:grid-cols-3">
          {diagnosticCards.map((card) => {
            const Icon = card.icon;
            const series = history.map((s) => s[card.historyKey]);
            return (
              <div
                key={card.id}
                className="evo-panel flex flex-col justify-between gap-5 rounded-[28px] p-6"
                style={{
                  backgroundImage: `radial-gradient(circle at 92% 8%, ${card.glow} 0%, transparent 56%), linear-gradient(165deg, #16171F 0%, #0E0F14 100%)`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-2xl"
                      style={{ backgroundColor: `${card.accent}22`, color: card.accent }}
                    >
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <h2 className="font-display text-3xl leading-none font-extrabold tracking-wide text-[#FFFFFF]">
                      {card.title}
                    </h2>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                    {card.secondarySource}
                  </span>
                </div>

                {/* Radial Gauge + Primary Meta */}
                <div className="flex items-center gap-5">
                  <RadialGauge
                    value={card.primaryVal}
                    max={card.primaryMax}
                    unit={card.primaryUnit}
                    color={card.accent}
                    label={card.primaryLabel}
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-xs font-medium text-[#A1A1AA]">{card.primaryLabel}</p>
                    <p className="text-xs leading-relaxed text-[#D6D3CB]">
                      <span className="flex items-center gap-1.5 text-[#A1A1AA]">
                        {card.id === 'thermal' && <Fan className="h-3.5 w-3.5" aria-hidden="true" />}
                        {card.secondaryLabel}
                      </span>
                      <span className="font-mono-tabular mt-0.5 block text-sm font-bold text-[#FFFFFF]">
                        {card.secondaryVal !== null
                          ? `${card.secondaryVal.toFixed(card.secondaryUnit === 'RPM' ? 0 : 1)} ${card.secondaryUnit}`
                          : dict.performance.notAvailableWeb}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Session Sparkline */}
                {renderSparkline(series, card.primaryMax, card.accent)}
              </div>
            );
          })}
        </section>

        {/* Power Profiles */}
        <section className="space-y-5">
          <ConsoleSectionHeader title={dict.performance.profilesSection} accentColor="#F5D400" />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {profiles.map((prof) => {
              const isActive = performance.activeProfile === prof.id;
              return (
                <button
                  key={prof.id}
                  type="button"
                  onClick={() => onUpdatePerformance({ ...performance, activeProfile: prof.id })}
                  className={`evo-tile flex flex-col justify-between rounded-3xl border p-6 text-left transition-all ${
                    isActive
                      ? 'border-[#F5D400] bg-[#1C1618] ring-2 ring-[#F5D400]/35 shadow-[0_18px_40px_rgba(245,212,0,0.16)]'
                      : 'border-white/[0.08] bg-[#13141B] hover:border-white/[0.2]'
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`font-display text-3xl leading-none font-extrabold ${
                          isActive ? 'text-[#F5D400]' : 'text-[#FFFFFF]'
                        }`}
                      >
                        {prof.name}
                      </span>
                      <span className="font-mono-tabular rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-bold text-[#087EFF]">
                        {prof.tdpHint}
                      </span>
                    </div>
                    <div className="mt-4 flex gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 flex-1 rounded-full ${
                            step <= prof.tier
                              ? isActive
                                ? 'bg-[#F5D400]'
                                : 'bg-[#087EFF]/70'
                              : 'bg-white/[0.09]'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="mt-4 text-xs leading-relaxed text-[#A1A1AA]">{prof.desc}</p>
                  </div>
                  <p
                    className={`font-mono-tabular mt-5 text-[11px] font-bold tracking-[0.08em] uppercase ${
                      isActive ? 'text-[#F5D400]' : 'text-[#A1A1AA]'
                    }`}
                  >
                    {isActive
                      ? language === 'es'
                        ? 'Perfil activo'
                        : 'Active profile'
                      : language === 'es'
                      ? 'Seleccionar perfil'
                      : 'Select profile'}
                  </p>
                </button>
              );
            })}
          </div>

          {profileFeedback && (
            <p className="evo-panel rounded-2xl px-5 py-3.5 text-xs text-[#D6D3CB]">
              {profileFeedback.message}
              {profileFeedback.error ? ` (${profileFeedback.error})` : ''}
            </p>
          )}

          {performance.activeProfile === 'custom' && (
            <div className="evo-panel grid gap-6 rounded-3xl p-6 sm:grid-cols-2 sm:p-8 lg:grid-cols-4">
              <label className="space-y-3 text-xs">
                <span className="flex justify-between text-[#A1A1AA]">
                  <span>{dict.performance.targetTdp}</span>
                  <span className="font-mono-tabular font-bold text-[#F5D400]">
                    {performance.customTdpWatts} W
                  </span>
                </span>
                <input
                  type="range"
                  min={8}
                  max={65}
                  value={performance.customTdpWatts}
                  onChange={(e) =>
                    onUpdatePerformance({
                      ...performance,
                      customTdpWatts: Number(e.target.value),
                    })
                  }
                  className="evo-slider w-full"
                />
              </label>

              <label className="space-y-2 text-xs">
                <span className="block pl-1 text-[#A1A1AA]">{dict.performance.fpsCap}</span>
                <select
                  value={performance.customFpsCap}
                  onChange={(e) =>
                    onUpdatePerformance({
                      ...performance,
                      customFpsCap: Number(e.target.value),
                    })
                  }
                  className={`${EVO_SELECT_CLASS} font-mono-tabular w-full`}
                >
                  <option value={30}>30 FPS</option>
                  <option value={40}>40 FPS</option>
                  <option value={60}>60 FPS</option>
                  <option value={90}>90 FPS</option>
                  <option value={120}>120 FPS</option>
                </select>
              </label>

              <label className="space-y-2 text-xs">
                <span className="block pl-1 text-[#A1A1AA]">{dict.performance.cpuGovernor}</span>
                <select
                  value={performance.customGovernor}
                  onChange={(e) =>
                    onUpdatePerformance({
                      ...performance,
                      customGovernor: e.target.value as 'powersave' | 'schedutil' | 'performance',
                    })
                  }
                  className={`${EVO_SELECT_CLASS} w-full`}
                >
                  <option value="powersave">powersave</option>
                  <option value="schedutil">schedutil</option>
                  <option value="performance">performance</option>
                </select>
              </label>

              <label className="space-y-2 text-xs">
                <span className="block pl-1 text-[#A1A1AA]">{dict.performance.fanCurve}</span>
                <select
                  value={performance.customFanCurve}
                  onChange={(e) =>
                    onUpdatePerformance({
                      ...performance,
                      customFanCurve: e.target.value as 'quiet' | 'standard' | 'aggressive',
                    })
                  }
                  className={`${EVO_SELECT_CLASS} w-full`}
                >
                  <option value="quiet">Quiet</option>
                  <option value="standard">Standard</option>
                  <option value="aggressive">Aggressive</option>
                </select>
              </label>
            </div>
          )}
        </section>

        {/* Session Measurement History + IPC Architecture */}
        <section className="grid gap-8 xl:grid-cols-2">
          <div className="space-y-3">
            <ConsoleSectionHeader
              title={language === 'es' ? 'Historial de mediciones' : 'Measurement history'}
              accentColor="#087EFF"
              action={<Activity className="h-4 w-4 text-[#087EFF]" aria-hidden="true" />}
            />
            <div className="evo-panel overflow-x-auto rounded-3xl">
              <table className="w-full min-w-[440px] text-left text-xs">
                <thead className="border-b border-white/[0.08] text-[#A1A1AA]">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">
                      {language === 'es' ? 'Hora' : 'Time'}
                    </th>
                    <th className="px-3 py-3.5 font-semibold">
                      {language === 'es' ? 'Origen' : 'Source'}
                    </th>
                    <th className="px-3 py-3.5 text-right font-semibold">CPU</th>
                    <th className="px-3 py-3.5 text-right font-semibold">GPU</th>
                    <th className="px-5 py-3.5 text-right font-semibold">TDP</th>
                  </tr>
                </thead>
                <tbody className="font-mono-tabular divide-y divide-white/[0.05]">
                  {[...history].reverse().map((sample) => (
                    <tr key={sample.id}>
                      <td className="px-5 py-3 text-[#FFFFFF]">
                        {new Date(sample.atIso).toLocaleTimeString()}
                      </td>
                      <td className="px-3 py-3 text-[#A1A1AA]">
                        {sample.source === 'linux-daemon'
                          ? 'linux'
                          : sample.source === 'windows-native'
                            ? 'windows'
                            : 'browser'}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-[#F5D400]">
                        {sample.cpuUsagePct !== null ? `${sample.cpuUsagePct.toFixed(0)}%` : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-[#087EFF]">
                        {sample.gpuUsagePct !== null ? `${sample.gpuUsagePct.toFixed(0)}%` : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-[#D6D3CB]">
                        {sample.powerTdpWatts !== null
                          ? `${sample.powerTdpWatts.toFixed(1)}W`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3">
            <ConsoleSectionHeader title={dict.performance.architectureTitle} />
            <div className="evo-panel overflow-x-auto rounded-3xl">
              <table className="w-full min-w-[460px] text-left text-xs">
                <thead className="border-b border-white/[0.08] text-[#A1A1AA]">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Endpoint</th>
                    <th className="px-3 py-3.5 font-semibold">Linux</th>
                    <th className="px-5 py-3.5 text-right font-semibold">
                      {language === 'es' ? 'Estado' : 'Status'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {PLANNED_LINUX_SERVICES.map((svc) => {
                    const st = getServiceStatus(svc.id);
                    return (
                      <tr key={svc.id}>
                        <td className="font-mono-tabular px-5 py-3 text-[#FFFFFF]">
                          {svc.endpoint}
                        </td>
                        <td className="px-3 py-3 text-[#087EFF]">{svc.linuxComponent}</td>
                        <td className="px-5 py-3 text-right">
                          <span className={`font-mono-tabular inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${st.className}`}>
                            {st.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
