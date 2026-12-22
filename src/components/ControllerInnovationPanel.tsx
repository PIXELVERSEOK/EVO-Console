import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Compass,
  Cpu,
  Dna,
  Eye,
  HeartPulse,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  TrendingUp,
  X,
} from 'lucide-react';
import { ConsoleButton } from './ConsolePrimitives';
import {
  ButtonDiagnosticResult,
  ControllerDiagnosticReport,
  ControllerProfile,
  PollingStabilityResult,
  StickDriftResult,
  StickSample,
  StickTravelResult,
  TriggerReadingResult,
} from '../services/controllerLab';
import {
  AdaptiveUxMode,
  analyzePredictiveWearTrend,
  analyzeResponseCurveIntelligence,
  analyzeSignalMicroJitter,
  buildControllerAutopsy,
  buildDeviceAssociationKey,
  computeJoystickDnaSignature,
  computePolar360Map,
  DataProvenance,
  evaluateMeasurementQuality,
  evaluateRepeatabilityChallenge,
  generateSmartCalibrationRecommendations,
  JoystickDnaSignature,
  loadJoystickDnaHistory,
  runAdvancedFaultDetectors,
  saveJoystickDnaSignature,
  SmartCalibrationRecommendation,
} from '../services/controllerInnovation';
import { Language } from '../types/evo';
import { NativeConnectivityStats, NativeWindowsControllerDevice } from '../types/platform';

interface ControllerInnovationPanelProps {
  profile: ControllerProfile;
  nativeDevice?: NativeWindowsControllerDevice;
  source: 'native' | 'browser';
  axes: readonly number[];
  leftDrift: StickDriftResult | null;
  rightDrift: StickDriftResult | null;
  leftTravel: StickTravelResult | null;
  rightTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  polling: PollingStabilityResult | null;
  intervalsMs: readonly number[];
  connectivity: NativeConnectivityStats | null;
  report: ControllerDiagnosticReport;
  history: readonly ControllerDiagnosticReport[];
  language: Language;
  onRunQuickTest: () => void;
  onCancelQuickTest: () => void;
  quickTesting: boolean;
}

export function ControllerInnovationPanel({
  profile,
  nativeDevice,
  source,
  axes,
  leftDrift,
  rightDrift,
  leftTravel,
  rightTravel,
  leftTrigger,
  rightTrigger,
  buttons,
  polling,
  intervalsMs,
  connectivity,
  report,
  history,
  language,
  onRunQuickTest,
  onCancelQuickTest,
  quickTesting,
}: ControllerInnovationPanelProps) {
  const es = language === 'es';
  const [uxMode, setUxMode] = useState<AdaptiveUxMode>('complete');
  const [polarSectors, setPolarSectors] = useState<number>(36);
  const [dnaStick, setDnaStick] = useState<'left' | 'right'>('left');

  const provenance: DataProvenance =
    source === 'native' ? 'REAL_HARDWARE' : 'OS_REPORTED';

  const deviceAssocKey = useMemo(
    () =>
      buildDeviceAssociationKey({
        vendorId: profile.vendorId,
        productId: profile.productId,
        serialNumber: nativeDevice?.serialNumber,
        instanceId: nativeDevice?.instanceId,
        modelId: profile.modelId,
      }),
    [
      profile.vendorId,
      profile.productId,
      nativeDevice?.serialNumber,
      nativeDevice?.instanceId,
      profile.modelId,
    ]
  );

  // Live bounded sample buffer for Innovation analyzers
  const liveSamplesRef = useRef<StickSample[]>([]);
  const lx = axes[dnaStick === 'left' ? 0 : 2] ?? 0;
  const ly = axes[dnaStick === 'left' ? 1 : 3] ?? 0;

  useEffect(() => {
    liveSamplesRef.current.push({ x: lx, y: ly });
    if (liveSamplesRef.current.length > 240) liveSamplesRef.current.shift();
  }, [lx, ly]);

  // Repeatability Challenge attempts
  const [recordingAttempt, setRecordingAttempt] = useState(false);
  const currentAttemptRef = useRef<StickSample[]>([]);
  const [attempts, setAttempts] = useState<StickSample[][]>([]);

  useEffect(() => {
    if (recordingAttempt) {
      currentAttemptRef.current.push({ x: lx, y: ly });
    }
  }, [recordingAttempt, lx, ly]);

  const toggleAttempt = () => {
    if (recordingAttempt) {
      setRecordingAttempt(false);
      if (currentAttemptRef.current.length > 0) {
        setAttempts((prev) => [...prev, [...currentAttemptRef.current]].slice(-5));
      }
      currentAttemptRef.current = [];
    } else {
      currentAttemptRef.current = [];
      setRecordingAttempt(true);
    }
  };

  // DNA history
  const [dnaHistory, setDnaHistory] = useState<JoystickDnaSignature[]>(() =>
    loadJoystickDnaHistory(deviceAssocKey)
  );
  useEffect(() => {
    setDnaHistory(loadJoystickDnaHistory(deviceAssocKey));
  }, [deviceAssocKey]);

  const quality = useMemo(
    () =>
      evaluateMeasurementQuality({
        samples: liveSamplesRef.current,
        intervalsMs,
        protocolNote: `${profile.protocol} (${profile.protocolSource})`,
        provenance,
      }),
    [lx, ly, intervalsMs.length, profile.protocol, profile.protocolSource, provenance]
  );

  const polarMap = useMemo(
    () => computePolar360Map(liveSamplesRef.current, polarSectors, provenance),
    [lx, ly, polarSectors, provenance]
  );

  const signalAnalysis = useMemo(
    () => analyzeSignalMicroJitter(liveSamplesRef.current, provenance),
    [lx, ly, provenance]
  );

  const curveIntel = useMemo(
    () => analyzeResponseCurveIntelligence(liveSamplesRef.current, 'SOFTWARE_DERIVED'),
    [lx, ly]
  );

  const repeatability = useMemo(
    () => evaluateRepeatabilityChallenge(attempts, provenance),
    [attempts, provenance]
  );

  const faultDetectors = useMemo(
    () =>
      runAdvancedFaultDetectors({
        leftDrift,
        rightDrift,
        leftTravel,
        rightTravel,
        leftSignal: signalAnalysis,
        leftTrigger,
        rightTrigger,
        buttons,
        polling,
        connectivity,
        samples: liveSamplesRef.current,
        provenance,
      }),
    [
      leftDrift,
      rightDrift,
      leftTravel,
      rightTravel,
      signalAnalysis,
      leftTrigger,
      rightTrigger,
      buttons,
      polling,
      connectivity,
      provenance,
    ]
  );

  const wearTrend = useMemo(() => analyzePredictiveWearTrend(history), [history]);

  const autopsy = useMemo(
    () =>
      buildControllerAutopsy({
        report,
        quality,
        detectors: faultDetectors,
        language,
      }),
    [report, quality, faultDetectors, language]
  );

  const [recommendations, setRecommendations] = useState<SmartCalibrationRecommendation[]>([]);
  const [previewRecId, setPreviewRecId] = useState<string | null>(null);

  useEffect(() => {
    setRecommendations(
      generateSmartCalibrationRecommendations({
        leftDrift,
        rightDrift,
        leftTravel,
        rightTravel,
      })
    );
  }, [leftDrift, rightDrift, leftTravel, rightTravel]);

  const saveCurrentDna = () => {
    const sig = computeJoystickDnaSignature({
      deviceAssociationKey: deviceAssocKey,
      stick: dnaStick,
      samples: liveSamplesRef.current,
      drift: dnaStick === 'left' ? leftDrift : rightDrift,
      travel: dnaStick === 'left' ? leftTravel : rightTravel,
      previousSignatures: dnaHistory,
      provenance,
    });
    setDnaHistory(saveJoystickDnaSignature(sig));
  };

  // Build SVG polylines for Signal Raw vs Filtered
  const buildWavePoly = (series: readonly number[]) => {
    if (series.length < 2) return '';
    return series
      .map((v, i) => {
        const x = (i / (series.length - 1)) * 300;
        const y = 62 - Math.min(1, v) * 56;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="space-y-6">
      {/* MODULE 10: ADAPTIVE UX MODE BAR + PROVENANCE BADGE */}
      <div className="evo-panel-strong rounded-[28px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'quick', label: 'QUICK', desc: es ? 'Guiado simple' : 'Simple guided' },
              { id: 'complete', label: 'COMPLETE', desc: es ? 'Autopsia integral' : 'Full autopsy' },
              { id: 'pro', label: 'PRO', desc: es ? 'DNA, Polar & Señal' : 'DNA, Polar & Signal' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setUxMode(m.id)}
              title={m.desc}
              className={`rounded-full px-4 py-2 text-xs font-bold transition-all ${
                uxMode === m.id
                  ? 'bg-[#F5D400] text-[#050607]'
                  : 'bg-white/[0.06] text-[#A1A1AA] hover:text-white'
              }`}
            >
              {m.label} · <span className="font-normal opacity-85">{m.desc}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-tabular rounded-full bg-[#087EFF]/16 px-3 py-1 text-[10px] font-bold text-[#60B4FF] ring-1 ring-inset ring-[#087EFF]/35">
            PROVENANCE: {provenance}
          </span>
          <span className="font-mono-tabular rounded-full bg-white/[0.06] px-3 py-1 text-[10px] text-[#A1A1AA]">
            {quality.sampleCount} {es ? 'muestras' : 'samples'} · {quality.observedHz} Hz
          </span>
        </div>
      </div>

      {/* QUICK MODE: GUIDED 1-CLICK SIMPLE FLOW */}
      {uxMode === 'quick' && (
        <div className="evo-panel rounded-[28px] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-2xl font-bold text-white">
                {es ? 'Diagnóstico Rápido Guiado' : 'Quick Guided Check'}
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                {es
                  ? 'Paso 1: Deja el mando quieto y pulsa Iniciar. Paso 2: Pulsa los botones y mueve los sticks.'
                  : 'Step 1: Leave controller still and press Start. Step 2: Press buttons and move sticks.'}
              </p>
            </div>
            <div className="flex gap-2">
              {quickTesting ? (
                <ConsoleButton variant="danger" size="sm" onClick={onCancelQuickTest}>
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  {es ? 'Cancelar' : 'Cancel'}
                </ConsoleButton>
              ) : (
                <ConsoleButton variant="primary" size="sm" onClick={onRunQuickTest}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {es ? 'Iniciar chequeo rápido' : 'Start quick check'}
                </ConsoleButton>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0B0D11] p-4 space-y-2">
            <p className="text-sm font-bold text-white">{autopsy.plainSummary}</p>
            <p className="text-xs text-[#A1A1AA]">{quality.estimatedUncertainty}</p>
          </div>
        </div>
      )}

      {/* MODULE 8: CONTROLLER AUTOPSY + MODULE 11: RECOMMENDATIONS (COMPLETE & PRO) */}
      {(uxMode === 'complete' || uxMode === 'pro') && (
        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="evo-panel-strong rounded-[28px] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <HeartPulse className="h-5 w-5 text-[#F5D400]" aria-hidden="true" />
                Controller Autopsy
              </h3>
              <span className="font-mono-tabular text-xs text-[#087EFF]">
                {report.condition.score}/100 ({report.condition.grade})
              </span>
            </div>
            <p className="text-xs text-[#D4D4D8]">{autopsy.plainSummary}</p>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {autopsy.components.map((comp) => (
                <div
                  key={comp.id}
                  className={`rounded-xl border p-3 ${
                    comp.status === 'fault'
                      ? 'border-red-500/45 bg-red-500/10'
                      : comp.status === 'warning'
                        ? 'border-[#F5D400]/45 bg-[#F5D400]/10'
                        : comp.status === 'correct'
                          ? 'border-emerald-500/35 bg-emerald-500/8'
                          : 'border-white/[0.08] bg-[#0B0D11]'
                  }`}
                >
                  <p className="text-xs font-bold text-white">{comp.label}</p>
                  <p className="font-mono-tabular mt-1 text-[10px] text-[#A1A1AA]">
                    {comp.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* MODULE 11: SMART RECOMMENDATIONS */}
          <div className="evo-panel rounded-[28px] p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#087EFF]" aria-hidden="true" />
              {es ? 'Recomendaciones Inteligentes' : 'Smart Recommendations'}
            </h3>
            {recommendations.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">
                {es
                  ? 'No se requieren correcciones o aún faltan muestras suficientes (mín. 20 en reposo/recorrido).'
                  : 'No adjustments needed or insufficient samples yet (min. 20).'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{rec.title}</span>
                      <span className="font-mono-tabular text-[10px] text-[#087EFF] uppercase">
                        {rec.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A1A1AA]">{rec.reason}</p>
                    {previewRecId === rec.id && (
                      <pre className="rounded bg-[#050607] p-2 font-mono-tabular text-[10px] text-[#F5D400]">
                        {JSON.stringify(rec.suggestedPatch)}
                      </pre>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewRecId((cur) => (cur === rec.id ? null : rec.id))
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-[10px] font-bold text-white"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        {es ? 'Previsualizar' : 'Preview'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRecommendations((prev) =>
                            prev.map((r) => (r.id === rec.id ? { ...r, status: 'accepted' } : r))
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-300"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {es ? 'Aceptar' : 'Accept'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRecommendations((prev) =>
                            prev.map((r) => (r.id === rec.id ? { ...r, status: 'rejected' } : r))
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-red-500/20 px-2.5 py-1 text-[10px] font-bold text-red-300"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                        {es ? 'Rechazar' : 'Reject'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODULE 6: 12 ADVANCED FAULT DETECTORS (COMPLETE & PRO) */}
      {(uxMode === 'complete' || uxMode === 'pro') && (
        <div className="evo-panel rounded-[28px] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#F5D400]" aria-hidden="true" />
              {es ? '12 Detectores Especializados de Fallas' : '12 Advanced Fault Detectors'}
            </h3>
            <span className="font-mono-tabular text-[10px] text-[#A1A1AA]">
              REAL EVIDENCE · LIMITATIONS DISCLOSED
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {faultDetectors.map((det) => (
              <div
                key={det.id}
                className={`rounded-2xl border p-3.5 space-y-1.5 ${
                  det.status === 'fail'
                    ? 'border-red-500/45 bg-red-500/10'
                    : det.status === 'warn'
                      ? 'border-[#F5D400]/40 bg-[#F5D400]/8'
                      : det.status === 'pass'
                        ? 'border-emerald-500/30 bg-emerald-500/6'
                        : 'border-white/[0.08] bg-[#0B0D11]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{det.name}</span>
                  <span className="font-mono-tabular text-[9px] font-bold uppercase text-[#60B4FF]">
                    {det.status}
                  </span>
                </div>
                <p className="font-mono-tabular text-[11px] font-semibold text-[#F5D400]">
                  {det.metric}
                </p>
                <p className="font-mono-tabular text-[10px] text-[#D4D4D8]">{det.evidence}</p>
                <p className="text-[10px] text-[#9CA3AF]">
                  <strong>{es ? 'Límite:' : 'Limit:'}</strong> {det.limitations}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PRO MODE: DNA, POLAR 360, MICRO-JITTER WAVEFORM, REPEATABILITY, PREDICTIVE WEAR & QUALITY */}
      {uxMode === 'pro' && (
        <div className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            {/* MODULE 1: JOYSTICK DNA */}
            <div className="evo-panel-strong rounded-[28px] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                  <Dna className="h-5 w-5 text-[#087EFF]" aria-hidden="true" />
                  Joystick DNA
                </h3>
                <div className="flex gap-1.5">
                  {(['left', 'right'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setDnaStick(s)}
                      className={`rounded-full px-3 py-1 text-[10px] font-bold ${
                        dnaStick === s
                          ? 'bg-[#F5D400] text-[#050607]'
                          : 'bg-white/[0.06] text-[#A1A1AA]'
                      }`}
                    >
                      {s.toUpperCase()}
                    </button>
                  ))}
                  <ConsoleButton variant="primary" size="sm" onClick={saveCurrentDna}>
                    {es ? 'Guardar firma DNA' : 'Save DNA'}
                  </ConsoleButton>
                </div>
              </div>
              <p className="font-mono-tabular text-[10px] text-[#9CA3AF]">
                ID Asociación: {deviceAssocKey}
              </p>
              <div className="max-h-40 overflow-y-auto space-y-2 text-xs">
                {dnaHistory.length === 0 ? (
                  <p className="text-[#7E8594]">
                    {es ? 'Sin firmas DNA guardadas aún.' : 'No DNA signatures saved yet.'}
                  </p>
                ) : (
                  dnaHistory.slice(0, 5).map((sig) => (
                    <div
                      key={sig.id}
                      className="rounded-xl bg-[#0B0D11] px-3 py-2 flex items-center justify-between font-mono-tabular text-[10px]"
                    >
                      <span className="text-white">
                        {sig.stick.toUpperCase()} · C=({sig.measuredCenterX},{sig.measuredCenterY}) ·
                        Drift {sig.driftMagnitude} · Cons {sig.consistencyScorePct}%
                      </span>
                      <span className="text-[#7E8594]">
                        {new Date(sig.measuredAtIso).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* MODULE 2: 360 PRECISION MAPPING */}
            <div className="evo-panel-strong rounded-[28px] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                  <Compass className="h-5 w-5 text-[#F5D400]" aria-hidden="true" />
                  360 Precision Mapping ({polarSectors})
                </h3>
                <div className="flex gap-1">
                  {[12, 24, 36, 72].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPolarSectors(n)}
                      className={`font-mono-tabular rounded-full px-2.5 py-1 text-[10px] font-bold ${
                        polarSectors === n
                          ? 'bg-[#087EFF] text-[#050607]'
                          : 'bg-white/[0.06] text-[#A1A1AA]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-[140px_1fr] gap-4 items-center">
                <svg viewBox="0 0 120 120" className="h-32 w-32 rounded-2xl bg-[#050607]">
                  <circle cx="60" cy="60" r="48" fill="none" stroke="#1E2430" />
                  {polarMap.sectorRadii.map((r, i) => {
                    const a = (i / polarMap.sectorCount) * Math.PI * 2;
                    const len = Math.min(1, r) * 48;
                    return (
                      <line
                        key={i}
                        x1="60"
                        y1="60"
                        x2={60 + Math.cos(a) * len}
                        y2={60 + Math.sin(a) * len}
                        stroke={r >= 0.55 ? '#087EFF' : '#3F3F46'}
                        strokeWidth="2"
                      />
                    );
                  })}
                </svg>
                <div className="grid grid-cols-2 gap-2 font-mono-tabular text-[10px]">
                  <div className="rounded-lg bg-[#0B0D11] p-2">
                    <span className="text-[#7E8594] block">COBERTURA</span>
                    <span className="text-white font-bold">{polarMap.angularCoveragePct}%</span>
                  </div>
                  <div className="rounded-lg bg-[#0B0D11] p-2">
                    <span className="text-[#7E8594] block">CONTINUIDAD</span>
                    <span className="text-white font-bold">{polarMap.continuityPct}%</span>
                  </div>
                  <div className="rounded-lg bg-[#0B0D11] p-2">
                    <span className="text-[#7E8594] block">DESV. REF</span>
                    <span className="text-white font-bold">{polarMap.referenceDeviationPct}%</span>
                  </div>
                  <div className="rounded-lg bg-[#0B0D11] p-2">
                    <span className="text-[#7E8594] block">NO CUBIERTOS</span>
                    <span className="text-[#F5D400] font-bold">
                      {polarMap.uncoveredSectors.length}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            {/* MODULE 3: MICRO-JITTER & SIGNAL ANALYSIS */}
            <div className="evo-panel rounded-[28px] p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                  <Activity className="h-5 w-5 text-[#087EFF]" aria-hidden="true" />
                  Micro-Jitter & Signal (Raw vs Filtered)
                </h3>
                <span className="font-mono-tabular text-[10px] text-[#F5D400]">
                  Noise {signalAnalysis.highFreqNoiseScore} · Osc {signalAnalysis.oscillationCount}
                </span>
              </div>
              <svg viewBox="0 0 300 68" className="h-20 w-full rounded-xl bg-[#050607]">
                <polyline
                  fill="none"
                  stroke="#087EFF"
                  strokeOpacity="0.65"
                  strokeWidth="1.4"
                  points={buildWavePoly(signalAnalysis.rawSeries)}
                />
                <polyline
                  fill="none"
                  stroke="#F5D400"
                  strokeWidth="1.6"
                  points={buildWavePoly(signalAnalysis.filteredSeries)}
                />
              </svg>
              <p className="font-mono-tabular text-[10px] text-[#A1A1AA]">
                No-Lin Respuesta: {curveIntel.nonLinearityPct}% · Asim Ejes: {curveIntel.axisDiffPct}% ·
                Irregularidad Lenta: {signalAnalysis.slowMoveIrregularityPct}%
              </p>
            </div>

            {/* MODULE 5 & 7: REPEATABILITY CHALLENGE + PREDICTIVE WEAR MONITOR */}
            <div className="evo-panel rounded-[28px] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-[#F5D400]" aria-hidden="true" />
                  Repeatability & Predictive Wear
                </h3>
                <div className="flex gap-1.5">
                  <ConsoleButton
                    variant={recordingAttempt ? 'danger' : 'secondary'}
                    size="sm"
                    onClick={toggleAttempt}
                  >
                    {recordingAttempt ? (
                      <>
                        <Square className="h-3 w-3" aria-hidden="true" />
                        Stop Intento
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" aria-hidden="true" />
                        Grabar Intento ({attempts.length})
                      </>
                    )}
                  </ConsoleButton>
                  {attempts.length > 0 && (
                    <ConsoleButton
                      variant="ghost"
                      size="sm"
                      onClick={() => setAttempts([])}
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    </ConsoleButton>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono-tabular text-[10px]">
                <div className="rounded-lg bg-[#0B0D11] p-2.5">
                  <span className="text-[#7E8594] block">REPETIBILIDAD ({repeatability.attemptCount})</span>
                  <span className="text-white font-bold">
                    {repeatability.repeatabilityPct}% · disp {repeatability.dispersion}
                  </span>
                </div>
                <div className="rounded-lg bg-[#0B0D11] p-2.5">
                  <span className="text-[#7E8594] block">WEAR MONITOR ({wearTrend.sessionCount} ses)</span>
                  <span className="text-[#087EFF] font-bold">
                    Drift Δ {wearTrend.driftTrendDelta ?? 'N/D'}
                  </span>
                </div>
              </div>
              {wearTrend.sustainedWarnings.length > 0 && (
                <p className="text-xs text-[#F5D400]">{wearTrend.sustainedWarnings.join(' · ')}</p>
              )}
              <p className="text-[10px] text-[#7E8594]">{wearTrend.note}</p>
            </div>
          </div>

          {/* MODULE 9: MEASUREMENT QUALITY ENGINE AUDIT */}
          <div className="evo-panel rounded-[28px] p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 font-mono-tabular text-white">
              <Cpu className="h-4 w-4 text-[#087EFF]" aria-hidden="true" />
              <span>
                Quality Engine: {quality.observedHz} Hz · Var {quality.variabilityPct}% · Pausas{' '}
                {quality.pausesCount} · Disc {quality.discontinuities} · Rep {quality.repeatedSamples} ·{' '}
                {quality.estimatedUncertainty}
              </span>
            </div>
            <span className="font-mono-tabular text-[10px] text-[#9CA3AF]">
              {quality.protocolLimitations}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
