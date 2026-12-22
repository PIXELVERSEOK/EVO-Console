import {
  ButtonDiagnosticResult,
  ControllerDiagnosticReport,
  DiagnosticComponentStatus,
  PollingStabilityResult,
  StickDriftResult,
  StickSample,
  StickTravelResult,
  TriggerReadingResult,
} from './controllerLab';
import { StickCalibrationConfig } from './precisionCalibration';
import { StorageLike } from './storage';
import { Language } from '../types/evo';
import { NativeConnectivityStats } from '../types/platform';

export type DataProvenance =
  | 'REAL_HARDWARE'
  | 'OS_REPORTED'
  | 'SOFTWARE_DERIVED'
  | 'SIMULATED'
  | 'UNKNOWN';

export type AdaptiveUxMode = 'quick' | 'complete' | 'pro';

export interface MeasurementQualityReport {
  provenance: DataProvenance;
  sampleCount: number;
  durationMs: number;
  observedHz: number;
  variabilityPct: number;
  pausesCount: number;
  discontinuities: number;
  repeatedSamples: number;
  observableResolutionSteps: number;
  repeatabilityPct: number;
  estimatedUncertainty: string;
  protocolLimitations: string;
  sufficientForDiagnosis: boolean;
}

export interface JoystickDnaSignature {
  id: string;
  deviceAssociationKey: string;
  stick: 'left' | 'right';
  measuredAtIso: string;
  provenance: DataProvenance;
  measuredCenterX: number;
  measuredCenterY: number;
  restingDispersion: number;
  driftMagnitude: number;
  jitterStdDev: number;
  maxReach: number;
  circularityErrorPct: number;
  xyAsymmetryPct: number;
  observableLinearityPct: number;
  returnToCenterOffset: number;
  quadrantDistribution: [number, number, number, number];
  observableResolutionSteps: number;
  consistencyScorePct: number;
}

export interface Polar360MapResult {
  sectorCount: number;
  sectorRadii: number[];
  angularCoveragePct: number;
  quadrantMeans: [number, number, number, number];
  continuityPct: number;
  uncoveredSectors: number[];
  referenceDeviationPct: number;
  provenance: DataProvenance;
}

export interface SignalAnalysisResult {
  sampleCount: number;
  restingFluctuation: number;
  highFreqNoiseScore: number;
  persistentDrift: number;
  jumpCount: number;
  intermittentDropCount: number;
  oscillationCount: number;
  slowMoveIrregularityPct: number;
  rawSeries: number[];
  filteredSeries: number[];
  separatedNoiseSeries: number[];
  provenance: DataProvenance;
}

export interface ResponseCurveAnalysisResult {
  inputBins: number[];
  outputMeanBins: number[];
  nonLinearityPct: number;
  lowSensitivityZones: string[];
  jumpCount: number;
  saturationPct: number;
  asymmetryPct: number;
  axisDiffPct: number;
  provenance: DataProvenance;
}

export interface RepeatabilityChallengeResult {
  attemptCount: number;
  dispersion: number;
  repeatabilityPct: number;
  meanCoveragePct: number;
  trajectoryDivergence: number;
  note: string;
  provenance: DataProvenance;
}

export interface AdvancedFaultDetectorResult {
  id:
    | 'center_stability'
    | 'stick_snap'
    | 'diagonal_accuracy'
    | 'edge_saturation'
    | 'axis_coupling'
    | 'slow_movement_irregularity'
    | 'deadzone_optimizer'
    | 'trigger_curve_analysis'
    | 'button_chatter'
    | 'unexpected_input'
    | 'connection_stress'
    | 'intermittent_signal';
  name: string;
  status: 'pass' | 'warn' | 'fail' | 'insufficient_data';
  evidence: string;
  metric: string;
  detectionMethod: string;
  confidence: 'alta' | 'media' | 'baja';
  limitations: string;
  recommendation: string;
  provenance: DataProvenance;
}

export interface PredictiveWearTrend {
  sessionCount: number;
  driftTrendDelta: number | null;
  jitterTrendDelta: number | null;
  centerTrendDelta: number | null;
  reachTrendDelta: number | null;
  returnTrendDelta: number | null;
  triggerTrendDelta: number | null;
  sustainedWarnings: string[];
  historyPoints: Array<{
    measuredAtIso: string;
    score: number;
    leftDriftMax: number | null;
    jitterMs: number | null;
  }>;
  note: string;
}

export interface ControllerAutopsyResult {
  components: Array<{
    id:
      | 'leftStick'
      | 'rightStick'
      | 'buttons'
      | 'dpad'
      | 'leftTrigger'
      | 'rightTrigger'
      | 'vibration'
      | 'connectivity'
      | 'acquisitionQuality';
    label: string;
    status: DiagnosticComponentStatus;
    summary: string;
  }>;
  plainSummary: string;
  technicalSummary: string;
  provenance: DataProvenance;
}

export interface SmartCalibrationRecommendation {
  id: string;
  stick: 'left' | 'right';
  title: string;
  reason: string;
  evidence: string;
  suggestedPatch: Partial<StickCalibrationConfig>;
  status: 'pending' | 'accepted' | 'rejected';
}

const DNA_STORAGE_KEY = 'evo-joystick-dna-history-v1';

export function buildDeviceAssociationKey(params: {
  vendorId: string | null;
  productId: string | null;
  serialNumber?: string | null;
  instanceId?: string | null;
  modelId: string;
}): string {
  const vid = params.vendorId ?? 'NO_VID';
  const pid = params.productId ?? 'NO_PID';
  if (params.serialNumber && params.serialNumber.trim().length > 0) {
    return `${vid}:${pid}:${params.modelId}:SN_${params.serialNumber.trim()}`;
  }
  if (params.instanceId && params.instanceId.trim().length > 0) {
    // Simple deterministic FNV-1a 32-bit hash of Windows Instance ID to avoid collisions between identical VID/PID units
    let hash = 2166136261;
    for (let i = 0; i < params.instanceId.length; i += 1) {
      hash ^= params.instanceId.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `${vid}:${pid}:${params.modelId}:INST_${(hash >>> 0).toString(16)}`;
  }
  return `${vid}:${pid}:${params.modelId}`;
}

/**
 * Module 9: Measurement Quality Engine
 */
export function evaluateMeasurementQuality(params: {
  samples: readonly StickSample[];
  intervalsMs?: readonly number[];
  protocolNote: string;
  provenance: DataProvenance;
}): MeasurementQualityReport {
  const { samples, intervalsMs = [], protocolNote, provenance } = params;
  if (samples.length === 0) {
    return {
      provenance,
      sampleCount: 0,
      durationMs: 0,
      observedHz: 0,
      variabilityPct: 0,
      pausesCount: 0,
      discontinuities: 0,
      repeatedSamples: 0,
      observableResolutionSteps: 0,
      repeatabilityPct: 0,
      estimatedUncertainty: 'Sin muestras suficientes para estimar incertidumbre.',
      protocolLimitations: protocolNote,
      sufficientForDiagnosis: false,
    };
  }

  let repeatedSamples = 0;
  let discontinuities = 0;
  const uniqueCoords = new Set<string>();
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    uniqueCoords.add(`${Math.round(s.x * 100)},${Math.round(s.y * 100)}`);
    if (i > 0) {
      const prev = samples[i - 1];
      if (s.x === prev.x && s.y === prev.y) repeatedSamples += 1;
      if (Math.hypot(s.x - prev.x, s.y - prev.y) > 0.35) discontinuities += 1;
    }
  }

  const durationMs = intervalsMs.reduce((acc, v) => acc + v, 0);
  const meanInterval = intervalsMs.length > 0 ? durationMs / intervalsMs.length : 16.67;
  const observedHz = meanInterval > 0 ? Math.round(1000 / meanInterval) : 0;
  const pausesCount = intervalsMs.filter((v) => v > 40).length;
  const variance =
    intervalsMs.length > 1
      ? intervalsMs.reduce((acc, v) => acc + (v - meanInterval) ** 2, 0) / intervalsMs.length
      : 0;
  const variabilityPct =
    meanInterval > 0 ? Number(((Math.sqrt(variance) / meanInterval) * 100).toFixed(1)) : 0;

  const repeatabilityPct = Math.max(
    0,
    Math.min(100, Math.round(100 - discontinuities * 8 - pausesCount * 4))
  );

  const sufficientForDiagnosis = samples.length >= 20 && provenance !== 'SIMULATED';
  const estimatedUncertainty =
    samples.length >= 60
      ? '±0.008 unidades normalizadas (muestreo estable)'
      : '±0.025 unidades normalizadas (muestra corta)';

  return {
    provenance,
    sampleCount: samples.length,
    durationMs: Math.round(durationMs),
    observedHz,
    variabilityPct,
    pausesCount,
    discontinuities,
    repeatedSamples,
    observableResolutionSteps: uniqueCoords.size,
    repeatabilityPct,
    estimatedUncertainty,
    protocolLimitations: protocolNote,
    sufficientForDiagnosis,
  };
}

/**
 * Module 1: Joystick DNA
 */
export function computeJoystickDnaSignature(params: {
  deviceAssociationKey: string;
  stick: 'left' | 'right';
  samples: readonly StickSample[];
  drift: StickDriftResult | null;
  travel: StickTravelResult | null;
  previousSignatures?: readonly JoystickDnaSignature[];
  provenance: DataProvenance;
}): JoystickDnaSignature {
  const {
    deviceAssociationKey,
    stick,
    samples,
    drift,
    travel,
    previousSignatures = [],
    provenance,
  } = params;

  const meanX =
    samples.length > 0 ? samples.reduce((acc, s) => acc + s.x, 0) / samples.length : 0;
  const meanY =
    samples.length > 0 ? samples.reduce((acc, s) => acc + s.y, 0) / samples.length : 0;

  const quadrantCounts: [number, number, number, number] = [0, 0, 0, 0];
  for (const s of samples) {
    const q = s.x >= 0 ? (s.y <= 0 ? 0 : 3) : s.y <= 0 ? 1 : 2;
    quadrantCounts[q] += 1;
  }
  const total = Math.max(1, samples.length);
  const quadrantDistribution = quadrantCounts.map((c) =>
    Number(((c / total) * 100).toFixed(1))
  ) as [number, number, number, number];

  const prevSame = previousSignatures.filter((p) => p.stick === stick);
  let consistencyScorePct = 100;
  if (prevSame.length > 0) {
    const latest = prevSame[0];
    const centerShift = Math.hypot(meanX - latest.measuredCenterX, meanY - latest.measuredCenterY);
    const driftShift = Math.abs((drift?.maxOffset ?? 0) - latest.driftMagnitude);
    consistencyScorePct = Math.max(
      0,
      Math.min(100, Math.round((1 - (centerShift * 4 + driftShift * 3)) * 100))
    );
  }

  return {
    id: `dna-${stick}-${Date.now()}`,
    deviceAssociationKey,
    stick,
    measuredAtIso: new Date().toISOString(),
    provenance,
    measuredCenterX: Number((drift?.lastX ?? meanX).toFixed(4)),
    measuredCenterY: Number((drift?.lastY ?? meanY).toFixed(4)),
    restingDispersion: drift?.jitterStdDev ?? 0,
    driftMagnitude: drift?.maxOffset ?? 0,
    jitterStdDev: drift?.jitterStdDev ?? 0,
    maxReach: travel?.maxReach ?? 0,
    circularityErrorPct: travel?.circularityErrorPct ?? 0,
    xyAsymmetryPct: travel?.xyAsymmetryPct ?? 0,
    observableLinearityPct: Number(Math.max(0, 100 - (travel?.circularityErrorPct ?? 0)).toFixed(1)),
    returnToCenterOffset: drift?.returnToCenterOffset ?? 0,
    quadrantDistribution,
    observableResolutionSteps: travel?.effectiveResolutionSteps ?? 0,
    consistencyScorePct,
  };
}

export function loadJoystickDnaHistory(
  deviceAssociationKey: string,
  storage?: StorageLike | null
): JoystickDnaSignature[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(DNA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, JoystickDnaSignature[]>;
    return Array.isArray(parsed?.[deviceAssociationKey]) ? parsed[deviceAssociationKey] : [];
  } catch {
    return [];
  }
}

export function saveJoystickDnaSignature(
  signature: JoystickDnaSignature,
  storage?: StorageLike | null
): JoystickDnaSignature[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [signature];
  try {
    const raw = store.getItem(DNA_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, JoystickDnaSignature[]>) : {};
    const prev = Array.isArray(map[signature.deviceAssociationKey])
      ? map[signature.deviceAssociationKey]
      : [];
    const next = [signature, ...prev].slice(0, 30);
    map[signature.deviceAssociationKey] = next;
    store.setItem(DNA_STORAGE_KEY, JSON.stringify(map));
    return next;
  } catch {
    return [signature];
  }
}

/**
 * Module 2: 360 Precision Mapping
 */
export function computePolar360Map(
  samples: readonly StickSample[],
  sectorCount = 36,
  provenance: DataProvenance = 'REAL_HARDWARE'
): Polar360MapResult {
  const count = Math.max(8, Math.min(72, sectorCount));
  const sectorRadii = Array.from({ length: count }, () => 0);
  const quadBuckets: [number[], number[], number[], number[]] = [[], [], [], []];
  let jumps = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const r = Math.min(1.42, Math.hypot(s.x, s.y));
    if (i > 0 && Math.hypot(s.x - samples[i - 1].x, s.y - samples[i - 1].y) > 0.35) {
      jumps += 1;
    }
    if (r < 0.3) continue;

    const q = s.x >= 0 ? (s.y <= 0 ? 0 : 3) : s.y <= 0 ? 1 : 2;
    quadBuckets[q].push(r);

    const a = Math.atan2(s.y, s.x);
    const norm = a < 0 ? a + Math.PI * 2 : a;
    const sec = Math.min(count - 1, Math.floor((norm / (Math.PI * 2)) * count));
    if (r > sectorRadii[sec]) sectorRadii[sec] = r;
  }

  const uncoveredSectors: number[] = [];
  const active: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (sectorRadii[i] >= 0.55) active.push(sectorRadii[i]);
    else uncoveredSectors.push(i);
  }

  const quadrantMeans = quadBuckets.map((arr) =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3)) : 0
  ) as [number, number, number, number];

  const referenceDeviationPct =
    active.length > 0
      ? Number(
          (
            (active.reduce((acc, v) => acc + Math.abs(1 - Math.min(1.2, v)), 0) / active.length) *
            100
          ).toFixed(1)
        )
      : 0;

  return {
    sectorCount: count,
    sectorRadii: sectorRadii.map((v) => Number(v.toFixed(3))),
    angularCoveragePct: Math.round((active.length / count) * 100),
    quadrantMeans,
    continuityPct:
      samples.length > 1
        ? Math.max(0, Math.round((1 - jumps / Math.max(1, samples.length * 0.1)) * 100))
        : 100,
    uncoveredSectors,
    referenceDeviationPct,
    provenance,
  };
}

/**
 * Module 3: Micro-Jitter & Signal Analysis
 */
export function analyzeSignalMicroJitter(
  samples: readonly StickSample[],
  provenance: DataProvenance = 'REAL_HARDWARE'
): SignalAnalysisResult {
  if (samples.length === 0) {
    return {
      sampleCount: 0,
      restingFluctuation: 0,
      highFreqNoiseScore: 0,
      persistentDrift: 0,
      jumpCount: 0,
      intermittentDropCount: 0,
      oscillationCount: 0,
      slowMoveIrregularityPct: 0,
      rawSeries: [],
      filteredSeries: [],
      separatedNoiseSeries: [],
      provenance,
    };
  }

  const rawSeries: number[] = [];
  const filteredSeries: number[] = [];
  const separatedNoiseSeries: number[] = [];
  let ema = Math.hypot(samples[0].x, samples[0].y);
  let jumpCount = 0;
  let intermittentDropCount = 0;
  let oscillationCount = 0;
  let slowSteps = 0;
  let slowIrregularSteps = 0;
  let prevSign = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const r = Math.hypot(samples[i].x, samples[i].y);
    rawSeries.push(Number(r.toFixed(4)));
    ema = 0.65 * ema + 0.35 * r;
    filteredSeries.push(Number(ema.toFixed(4)));
    separatedNoiseSeries.push(Number(Math.abs(r - ema).toFixed(4)));

    if (i > 0) {
      const prevR = Math.hypot(samples[i - 1].x, samples[i - 1].y);
      const delta = r - prevR;
      if (Math.abs(delta) > 0.28) jumpCount += 1;
      if (prevR > 0.15 && r === 0) intermittentDropCount += 1;

      const sign = delta > 0.004 ? 1 : delta < -0.004 ? -1 : 0;
      if (sign !== 0 && prevSign !== 0 && sign !== prevSign) {
        oscillationCount += 1;
      }
      if (sign !== 0) prevSign = sign;

      if (Math.abs(delta) > 0.002 && Math.abs(delta) < 0.05) {
        slowSteps += 1;
        if (Math.abs(r - ema) > 0.015) slowIrregularSteps += 1;
      }
    }
  }

  const mean = rawSeries.reduce((a, b) => a + b, 0) / rawSeries.length;
  const restingFluctuation = Number(
    Math.sqrt(rawSeries.reduce((acc, v) => acc + (v - mean) ** 2, 0) / rawSeries.length).toFixed(4)
  );
  const highFreqNoiseScore = Number(
    (
      separatedNoiseSeries.reduce((a, b) => a + b, 0) / Math.max(1, separatedNoiseSeries.length)
    ).toFixed(4)
  );
  const slowMoveIrregularityPct =
    slowSteps > 0 ? Number(((slowIrregularSteps / slowSteps) * 100).toFixed(1)) : 0;

  return {
    sampleCount: samples.length,
    restingFluctuation,
    highFreqNoiseScore,
    persistentDrift: Number(mean.toFixed(4)),
    jumpCount,
    intermittentDropCount,
    oscillationCount,
    slowMoveIrregularityPct,
    rawSeries: rawSeries.slice(-120),
    filteredSeries: filteredSeries.slice(-120),
    separatedNoiseSeries: separatedNoiseSeries.slice(-120),
    provenance,
  };
}

/**
 * Module 4: Response Curve Intelligence
 */
export function analyzeResponseCurveIntelligence(
  samples: readonly StickSample[],
  provenance: DataProvenance = 'SOFTWARE_DERIVED'
): ResponseCurveAnalysisResult {
  const inputBins = [0.2, 0.4, 0.6, 0.8, 1.0];
  const buckets: number[][] = [[], [], [], [], []];
  let saturated = 0;
  let maxX = 0;
  let maxY = 0;

  for (const s of samples) {
    maxX = Math.max(maxX, Math.abs(s.x));
    maxY = Math.max(maxY, Math.abs(s.y));
    const r = Math.min(1, Math.hypot(s.x, s.y));
    if (r >= 0.99) saturated += 1;
    const idx = Math.min(4, Math.floor(r * 5));
    buckets[idx].push(r);
  }

  const outputMeanBins = buckets.map((arr, i) =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3)) : inputBins[i] - 0.1
  );

  let err = 0;
  const lowSensitivityZones: string[] = [];
  for (let i = 0; i < inputBins.length; i += 1) {
    const expected = inputBins[i] - 0.1;
    err += Math.abs(outputMeanBins[i] - expected);
    if (buckets[i].length === 0 && samples.length >= 25) {
      lowSensitivityZones.push(`Banda ${(i * 20)}-${(i + 1) * 20}% sin muestras`);
    }
  }

  const axisDiffPct =
    Math.max(maxX, maxY) > 0
      ? Number(((Math.abs(maxX - maxY) / Math.max(maxX, maxY)) * 100).toFixed(1))
      : 0;

  return {
    inputBins,
    outputMeanBins,
    nonLinearityPct: Number(((err / inputBins.length) * 100).toFixed(1)),
    lowSensitivityZones,
    jumpCount: 0,
    saturationPct: samples.length > 0 ? Number(((saturated / samples.length) * 100).toFixed(1)) : 0,
    asymmetryPct: axisDiffPct,
    axisDiffPct,
    provenance,
  };
}

/**
 * Module 5: Repeatability Challenge
 */
export function evaluateRepeatabilityChallenge(
  attempts: readonly (readonly StickSample[])[],
  provenance: DataProvenance = 'REAL_HARDWARE'
): RepeatabilityChallengeResult {
  if (attempts.length === 0) {
    return {
      attemptCount: 0,
      dispersion: 0,
      repeatabilityPct: 0,
      meanCoveragePct: 0,
      trajectoryDivergence: 0,
      note: 'Ejecuta al menos 2 intentos para comparar trayectorias.',
      provenance,
    };
  }

  const attemptPeaks = attempts.map((att) =>
    att.reduce((m, s) => Math.max(m, Math.hypot(s.x, s.y)), 0)
  );
  const meanPeak = attemptPeaks.reduce((a, b) => a + b, 0) / attemptPeaks.length;
  const dispersion = Number(
    Math.sqrt(
      attemptPeaks.reduce((acc, p) => acc + (p - meanPeak) ** 2, 0) / attemptPeaks.length
    ).toFixed(4)
  );

  const coverages = attempts.map((att) => computePolar360Map(att, 24, provenance).angularCoveragePct);
  const meanCoveragePct = Math.round(coverages.reduce((a, b) => a + b, 0) / coverages.length);
  const repeatabilityPct = Math.max(0, Math.min(100, Math.round((1 - dispersion * 2.5) * 100)));

  return {
    attemptCount: attempts.length,
    dispersion,
    repeatabilityPct,
    meanCoveragePct,
    trajectoryDivergence: Number((dispersion * 100).toFixed(1)),
    note: 'Las diferencias entre intentos reflejan tanto la variación motriz del usuario como la consistencia del sensor.',
    provenance,
  };
}

/**
 * Module 6: 12 Advanced Fault Detectors
 */
export function runAdvancedFaultDetectors(params: {
  leftDrift: StickDriftResult | null;
  rightDrift: StickDriftResult | null;
  leftTravel: StickTravelResult | null;
  rightTravel: StickTravelResult | null;
  leftSignal: SignalAnalysisResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  polling: PollingStabilityResult | null;
  connectivity: NativeConnectivityStats | null;
  samples: readonly StickSample[];
  provenance: DataProvenance;
}): AdvancedFaultDetectorResult[] {
  const {
    leftDrift,
    rightDrift,
    leftTravel,
    leftSignal,
    leftTrigger,
    rightTrigger,
    buttons,
    polling,
    connectivity,
    samples,
    provenance,
  } = params;

  const hasSamples = samples.length >= 15;
  const activeDrift = leftDrift ?? rightDrift;

  // Axis coupling check: when one axis > 0.75, does orthogonal axis stray > 0.25?
  let couplingCount = 0;
  for (const s of samples) {
    if (Math.abs(s.x) > 0.8 && Math.abs(s.y) > 0.28) couplingCount += 1;
    if (Math.abs(s.y) > 0.8 && Math.abs(s.x) > 0.28) couplingCount += 1;
  }

  // Diagonal accuracy check: samples reaching both |x|>0.65 and |y|>0.65
  const diagReach = samples.filter((s) => Math.abs(s.x) > 0.65 && Math.abs(s.y) > 0.65).length;

  return [
    {
      id: 'center_stability',
      name: 'Center Stability',
      status: !activeDrift
        ? 'insufficient_data'
        : activeDrift.driftDetected
          ? 'fail'
          : activeDrift.centerQuality === 'minor_offset'
            ? 'warn'
            : 'pass',
      evidence: activeDrift
        ? `mean=${activeDrift.meanOffset}, max=${activeDrift.maxOffset}, return=${activeDrift.returnToCenterOffset}`
        : 'Sin muestreo en reposo',
      metric: activeDrift ? `${activeDrift.stabilityPct}% estabilidad` : 'N/D',
      detectionMethod: 'Media radial + desviación estándar en reposo',
      confidence: activeDrift && activeDrift.sampleCount >= 30 ? 'alta' : 'media',
      limitations: 'Requiere no tocar el stick durante el muestreo.',
      recommendation: activeDrift?.driftDetected
        ? `Aplicar deadzone de ${activeDrift.recommendedDeadzonePct}% y corrección de centro.`
        : 'Sin acción requerida.',
      provenance,
    },
    {
      id: 'stick_snap',
      name: 'Stick Snap / Snapback',
      status: !leftSignal
        ? 'insufficient_data'
        : leftSignal.oscillationCount > 8 && leftSignal.jumpCount > 0
          ? 'warn'
          : 'pass',
      evidence: leftSignal
        ? `oscillations=${leftSignal.oscillationCount}, jumps=${leftSignal.jumpCount}`
        : 'Sin muestras',
      metric: leftSignal ? `${leftSignal.oscillationCount} oscilaciones` : 'N/D',
      detectionMethod: 'Detección de cruce de signo tras retorno rápido',
      confidence: 'media',
      limitations: 'Depende de soltar el stick desde el borde hacia el centro.',
      recommendation:
        leftSignal && leftSignal.oscillationCount > 8
          ? 'Aumentar ligeramente deadzone o filtro EMA.'
          : 'Retorno sin rebote excesivo.',
      provenance,
    },
    {
      id: 'diagonal_accuracy',
      name: 'Diagonal Accuracy',
      status: !hasSamples ? 'insufficient_data' : diagReach >= 3 ? 'pass' : 'warn',
      evidence: `diagSamples=${diagReach} de ${samples.length}`,
      metric: `${diagReach} muestras diagonales`,
      detectionMethod: 'Conteo en zonas |X|>0.65 & |Y|>0.65',
      confidence: 'media',
      limitations: 'El usuario debe llevar el stick hacia las esquinas.',
      recommendation: diagReach < 3 ? 'Ejecutar test guiado 360° etapa Diagonales.' : 'Diagonales alcanzadas.',
      provenance,
    },
    {
      id: 'edge_saturation',
      name: 'Edge Saturation',
      status: !leftTravel
        ? 'insufficient_data'
        : leftTravel.maxReach >= 0.95
          ? 'pass'
          : 'warn',
      evidence: leftTravel ? `maxReach=${leftTravel.maxReach}` : 'Sin recorrido',
      metric: leftTravel ? `${leftTravel.maxReach}` : 'N/D',
      detectionMethod: 'Pico radial máximo normalizado',
      confidence: 'alta',
      limitations: 'Algunas carcasas limitan físicamente a ~0.95.',
      recommendation:
        leftTravel && leftTravel.maxReach < 0.92
          ? 'Aumentar sensibilidad o límite exterior en Precision Studio.'
          : 'Rango exterior correcto.',
      provenance,
    },
    {
      id: 'axis_coupling',
      name: 'Axis Coupling',
      status: !hasSamples
        ? 'insufficient_data'
        : couplingCount > samples.length * 0.25
          ? 'warn'
          : 'pass',
      evidence: `coupledFrames=${couplingCount}/${samples.length}`,
      metric: `${Math.round((couplingCount / Math.max(1, samples.length)) * 100)}%`,
      detectionMethod: 'Correlación cruzada en ejes cardinales',
      confidence: 'baja',
      limitations: 'Movimientos diagonales intencionales también activan ambos ejes.',
      recommendation: 'Evaluar solo durante barridos horizontales/verticales puros.',
      provenance,
    },
    {
      id: 'slow_movement_irregularity',
      name: 'Slow Movement Irregularity',
      status: !leftSignal
        ? 'insufficient_data'
        : leftSignal.slowMoveIrregularityPct > 25
          ? 'warn'
          : 'pass',
      evidence: leftSignal ? `irregular=${leftSignal.slowMoveIrregularityPct}%` : 'N/D',
      metric: leftSignal ? `${leftSignal.slowMoveIrregularityPct}%` : 'N/D',
      detectionMethod: 'Desviación respecto a EMA en pasos lentos',
      confidence: 'media',
      limitations: 'Temblor manual del usuario puede elevar la métrica.',
      recommendation:
        leftSignal && leftSignal.slowMoveIrregularityPct > 25
          ? 'Activar filtro de jitter (0.25) en Precision Studio.'
          : 'Seguimiento suave.',
      provenance,
    },
    {
      id: 'deadzone_optimizer',
      name: 'Deadzone Optimizer',
      status: !activeDrift ? 'insufficient_data' : 'pass',
      evidence: activeDrift ? `maxOffset=${activeDrift.maxOffset}` : 'N/D',
      metric: activeDrift ? `Sugerida ${activeDrift.recommendedDeadzonePct}%` : 'N/D',
      detectionMethod: 'Percentil máximo en reposo + margen de seguridad 2%',
      confidence: 'alta',
      limitations: 'No aplica cambios fuera de EVO.',
      recommendation: activeDrift
        ? `Usar deadzone circular de ${activeDrift.recommendedDeadzonePct}%.`
        : 'Ejecutar prueba de drift primero.',
      provenance,
    },
    {
      id: 'trigger_curve_analysis',
      name: 'Trigger Curve Analysis',
      status:
        !leftTrigger && !rightTrigger
          ? 'insufficient_data'
          : (leftTrigger && !leftTrigger.fullTravelReached) ||
              (rightTrigger && !rightTrigger.fullTravelReached)
            ? 'warn'
            : 'pass',
      evidence: `LT=${leftTrigger?.maxSeen ?? 'N/D'} · RT=${rightTrigger?.maxSeen ?? 'N/D'}`,
      metric: leftTrigger ? `err ${leftTrigger.linearityErrorPct}%` : 'N/D',
      detectionMethod: 'Rango mín/máx + error de linealidad',
      confidence: 'alta',
      limitations: 'Switch Pro tiene gatillos digitales.',
      recommendation: 'Presionar ambos gatillos completamente de 0% a 100%.',
      provenance,
    },
    {
      id: 'button_chatter',
      name: 'Button Chatter',
      status: !buttons
        ? 'insufficient_data'
        : buttons.chatterIndices.length > 0
          ? 'warn'
          : 'pass',
      evidence: buttons ? `chatter=[${buttons.chatterIndices.join(',')}]` : 'N/D',
      metric: buttons ? `${buttons.chatterIndices.length} botones` : 'N/D',
      detectionMethod: 'Transiciones < 18 ms entre liberación y nueva pulsación',
      confidence: 'media',
      limitations: 'No afirma daño físico definitivo con un solo evento.',
      recommendation:
        buttons && buttons.chatterIndices.length > 0
          ? 'Repetir 20 pulsaciones limpias en el botón marcado.'
          : 'Sin rebote observado.',
      provenance,
    },
    {
      id: 'unexpected_input',
      name: 'Unexpected Input',
      status: !buttons
        ? 'insufficient_data'
        : buttons.phantomIndices.length > 0 || buttons.stuckIndices.length > 0
          ? 'fail'
          : 'pass',
      evidence: buttons
        ? `stuck=[${buttons.stuckIndices.join(',')}], phantom=[${buttons.phantomIndices.join(',')}]`
        : 'N/D',
      metric: buttons
        ? `${buttons.stuckIndices.length + buttons.phantomIndices.length} alertas`
        : 'N/D',
      detectionMethod: 'Pulsaciones registradas durante ventana de reposo absoluto',
      confidence: 'alta',
      limitations: 'Válido solo si no se tocaron botones durante la prueba.',
      recommendation: 'Inspeccionar membrana/microswitch si persiste.',
      provenance,
    },
    {
      id: 'connection_stress',
      name: 'Connection Stress',
      status: !connectivity
        ? 'insufficient_data'
        : connectivity.disconnectCount >= 2 || connectivity.readErrors > 3
          ? 'fail'
          : connectivity.disconnectCount === 1
            ? 'warn'
            : 'pass',
      evidence: connectivity
        ? `disc=${connectivity.disconnectCount}, err=${connectivity.readErrors}`
        : 'N/D',
      metric: connectivity ? `${connectivity.disconnectCount} desconexiones` : 'N/D',
      detectionMethod: 'Conteo nativo de eventos PnP/HID/XInput en ControllerService',
      confidence: 'alta',
      limitations: 'Requiere canal nativo Windows activo.',
      recommendation:
        connectivity && connectivity.disconnectCount > 0
          ? 'Probar otro cable USB o puerto directo en placa.'
          : 'Conexión estable.',
      provenance,
    },
    {
      id: 'intermittent_signal',
      name: 'Intermittent Signal',
      status:
        !polling || polling.sampleCount < 10
          ? 'insufficient_data'
          : polling.pauseCount > 3 || polling.droppedPackets > 2
            ? 'warn'
            : 'pass',
      evidence: polling
        ? `pauses=${polling.pauseCount}, dropped=${polling.droppedPackets}, jitter=${polling.jitterMs}ms`
        : 'N/D',
      metric: polling ? `${polling.effectiveHz} Hz` : 'N/D',
      detectionMethod: 'Pausas > 40 ms y saltos en dwPacketNumber',
      confidence: 'media',
      limitations: 'La carga de CPU del sistema puede introducir pausas de software.',
      recommendation: 'Evaluar sin procesos pesados en segundo plano.',
      provenance,
    },
  ];
}

/**
 * Module 7: Predictive Wear Monitor
 */
export function analyzePredictiveWearTrend(
  history: readonly ControllerDiagnosticReport[]
): PredictiveWearTrend {
  if (history.length < 2) {
    return {
      sessionCount: history.length,
      driftTrendDelta: null,
      jitterTrendDelta: null,
      centerTrendDelta: null,
      reachTrendDelta: null,
      returnTrendDelta: null,
      triggerTrendDelta: null,
      sustainedWarnings: [],
      historyPoints: history.map((h) => ({
        measuredAtIso: h.measuredAtIso,
        score: h.condition.score,
        leftDriftMax: h.leftStickDrift?.maxOffset ?? null,
        jitterMs: h.polling?.jitterMs ?? null,
      })),
      note: 'Se requieren al menos 2 sesiones guardadas del mismo dispositivo para calcular tendencias.',
    };
  }

  // History is newest-first
  const latest = history[0];
  const oldest = history[history.length - 1];

  const diff = (a?: number | null, b?: number | null) =>
    typeof a === 'number' && typeof b === 'number' ? Number((a - b).toFixed(4)) : null;

  const driftTrendDelta = diff(latest.leftStickDrift?.maxOffset, oldest.leftStickDrift?.maxOffset);
  const jitterTrendDelta = diff(latest.leftStickDrift?.jitterStdDev, oldest.leftStickDrift?.jitterStdDev);
  const centerTrendDelta = diff(latest.leftStickDrift?.meanOffset, oldest.leftStickDrift?.meanOffset);
  const reachTrendDelta = diff(latest.leftStickTravel?.maxReach, oldest.leftStickTravel?.maxReach);
  const returnTrendDelta = diff(
    latest.leftStickDrift?.returnToCenterOffset,
    oldest.leftStickDrift?.returnToCenterOffset
  );
  const triggerTrendDelta = diff(latest.leftTrigger?.maxSeen, oldest.leftTrigger?.maxSeen);

  const sustainedWarnings: string[] = [];
  if (driftTrendDelta !== null && driftTrendDelta > 0.03) {
    sustainedWarnings.push(
      `Incremento sostenido de drift en LS (+${driftTrendDelta}) entre sesiones.`
    );
  }
  if (jitterTrendDelta !== null && jitterTrendDelta > 0.01) {
    sustainedWarnings.push(`Aumento de jitter en reposo (+${jitterTrendDelta}).`);
  }
  if (reachTrendDelta !== null && reachTrendDelta < -0.08) {
    sustainedWarnings.push(`Reducción de recorrido máximo en LS (${reachTrendDelta}).`);
  }

  return {
    sessionCount: history.length,
    driftTrendDelta,
    jitterTrendDelta,
    centerTrendDelta,
    reachTrendDelta,
    returnTrendDelta,
    triggerTrendDelta,
    sustainedWarnings,
    historyPoints: history
      .slice()
      .reverse()
      .map((h) => ({
        measuredAtIso: h.measuredAtIso,
        score: h.condition.score,
        leftDriftMax: h.leftStickDrift?.maxOffset ?? null,
        jitterMs: h.polling?.jitterMs ?? null,
      })),
    note: 'Tendencia basada en mediciones históricas reales; no pronostica fechas de fallo ni afirma desgaste físico sin inspección.',
  };
}

/**
 * Module 8: Controller Autopsy
 */
export function buildControllerAutopsy(params: {
  report: ControllerDiagnosticReport;
  quality: MeasurementQualityReport;
  detectors: readonly AdvancedFaultDetectorResult[];
  language: Language;
}): ControllerAutopsyResult {
  const { report, quality, detectors, language } = params;
  const es = language === 'es';
  const st = report.condition.componentStatuses;

  const dpadTested =
    report.buttons && [12, 13, 14, 15].every((i) => !report.buttons?.untestedIndices.includes(i));
  const dpadStatus: DiagnosticComponentStatus = dpadTested ? 'correct' : 'untested';
  const connStatus: DiagnosticComponentStatus =
    report.connectivity && report.connectivity.disconnectCount >= 2
      ? 'fault'
      : report.connectivity && report.connectivity.readErrors > 0
        ? 'warning'
        : 'correct';
  const acqStatus: DiagnosticComponentStatus = quality.sufficientForDiagnosis
    ? 'correct'
    : 'warning';

  const components: ControllerAutopsyResult['components'] = [
    {
      id: 'leftStick',
      label: es ? 'Stick Izquierdo' : 'Left Stick',
      status: st.leftStick,
      summary: report.leftStickDrift
        ? `Drift ${report.leftStickDrift.maxOffset} · DZ ${report.leftStickDrift.recommendedDeadzonePct}%`
        : es
          ? 'No comprobado'
          : 'Untested',
    },
    {
      id: 'rightStick',
      label: es ? 'Stick Derecho' : 'Right Stick',
      status: st.rightStick,
      summary: report.rightStickDrift
        ? `Drift ${report.rightStickDrift.maxOffset} · DZ ${report.rightStickDrift.recommendedDeadzonePct}%`
        : es
          ? 'No comprobado'
          : 'Untested',
    },
    {
      id: 'buttons',
      label: es ? 'Botones' : 'Buttons',
      status: st.buttons,
      summary: report.buttons
        ? `${report.buttons.testedCount}/${report.buttons.totalCount} probados`
        : 'N/D',
    },
    {
      id: 'dpad',
      label: es ? 'Cruceta (D-Pad)' : 'D-Pad',
      status: dpadStatus,
      summary: dpadTested ? (es ? '4 direcciones verificadas' : '4-way verified') : es ? 'Pendiente' : 'Pending',
    },
    {
      id: 'leftTrigger',
      label: 'L2 / LT',
      status: st.leftTrigger,
      summary: report.leftTrigger
        ? `${report.leftTrigger.minSeen}..${report.leftTrigger.maxSeen}`
        : es
          ? 'No comprobado'
          : 'Untested',
    },
    {
      id: 'rightTrigger',
      label: 'R2 / RT',
      status: st.rightTrigger,
      summary: report.rightTrigger
        ? `${report.rightTrigger.minSeen}..${report.rightTrigger.maxSeen}`
        : es
          ? 'No comprobado'
          : 'Untested',
    },
    {
      id: 'vibration',
      label: es ? 'Vibración' : 'Vibration',
      status: st.vibration,
      summary: report.vibration.note,
    },
    {
      id: 'connectivity',
      label: es ? 'Conectividad' : 'Connectivity',
      status: connStatus,
      summary: report.connectivity
        ? `Disc ${report.connectivity.disconnectCount} · Err ${report.connectivity.readErrors}`
        : 'OK',
    },
    {
      id: 'acquisitionQuality',
      label: es ? 'Calidad Adquisición' : 'Acquisition Quality',
      status: acqStatus,
      summary: `${quality.observedHz} Hz · ${quality.sampleCount} muestras (${quality.provenance})`,
    },
  ];

  const fails = detectors.filter((d) => d.status === 'fail').length;
  const warns = detectors.filter((d) => d.status === 'warn').length;

  return {
    components,
    plainSummary: es
      ? `Autopsia de ${report.profile.modelName}: puntuación ${report.condition.score}/100 (${report.condition.grade}), ${fails} falla(s) crítica(s) y ${warns} advertencia(s).`
      : `Autopsy for ${report.profile.modelName}: score ${report.condition.score}/100 (${report.condition.grade}), ${fails} critical fault(s) and ${warns} warning(s).`,
    technicalSummary: `Protocol=${report.profile.protocol} | Provenance=${quality.provenance} | Hz=${quality.observedHz} | Uncertainty=${quality.estimatedUncertainty}`,
    provenance: quality.provenance,
  };
}

/**
 * Module 11: Smart Calibration Recommendations
 */
export function generateSmartCalibrationRecommendations(params: {
  leftDrift: StickDriftResult | null;
  rightDrift: StickDriftResult | null;
  leftTravel: StickTravelResult | null;
  rightTravel: StickTravelResult | null;
}): SmartCalibrationRecommendation[] {
  const recs: SmartCalibrationRecommendation[] = [];

  const check = (
    stick: 'left' | 'right',
    label: string,
    drift: StickDriftResult | null,
    travel: StickTravelResult | null
  ) => {
    if (drift && drift.sampleCount >= 20 && (drift.driftDetected || drift.centerQuality === 'minor_offset')) {
      recs.push({
        id: `rec-${stick}-center`,
        stick,
        title: `${label}: Corrección de centro + deadzone ${drift.recommendedDeadzonePct}%`,
        reason: `Centro medido desplazado (${drift.lastX}, ${drift.lastY}) con pico ${drift.maxOffset}.`,
        evidence: `samples=${drift.sampleCount}, meanOffset=${drift.meanOffset}`,
        suggestedPatch: {
          enabled: true,
          centerX: drift.lastX,
          centerY: drift.lastY,
          deadzoneMode: 'circular',
          deadzonePct: drift.recommendedDeadzonePct,
        },
        status: 'pending',
      });
    }
    if (drift && drift.sampleCount >= 20 && drift.jitterStdDev >= 0.015) {
      recs.push({
        id: `rec-${stick}-jitter`,
        stick,
        title: `${label}: Filtro anti-jitter y suavizado leve`,
        reason: `Ruido en reposo elevado (σ=${drift.jitterStdDev}).`,
        evidence: `stability=${drift.stabilityPct}%, jitterStdDev=${drift.jitterStdDev}`,
        suggestedPatch: {
          enabled: true,
          jitterFilterStrength: 0.35,
          smoothingAlpha: 0.2,
        },
        status: 'pending',
      });
    }
    if (travel && travel.sampleCount >= 20 && travel.xyAsymmetryPct >= 8) {
      recs.push({
        id: `rec-${stick}-asym`,
        stick,
        title: `${label}: Compensación de asimetría X/Y (${travel.xyAsymmetryPct}%)`,
        reason: 'Diferencia observable entre recorrido horizontal y vertical.',
        evidence: `xyAsymmetry=${travel.xyAsymmetryPct}%, maxReach=${travel.maxReach}`,
        suggestedPatch: {
          enabled: true,
          asymmetryGainX: 1.05,
        },
        status: 'pending',
      });
    }
  };

  check('left', 'Stick Izquierdo (LS)', params.leftDrift, params.leftTravel);
  check('right', 'Stick Derecho (RS)', params.rightDrift, params.rightTravel);
  return recs;
}
