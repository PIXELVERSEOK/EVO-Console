import { Language } from '../types/evo';
import {
  NativeBatteryInfo,
  NativeConnectivityStats,
  NativeControllerState,
  NativeWindowsControllerDevice,
} from '../types/platform';
import { StorageLike } from './storage';

export type ControllerModelId =
  | 'xbox-360'
  | 'xbox-one'
  | 'xbox-series'
  | 'ps3'
  | 'ps4'
  | 'ps5'
  | 'switch-pro'
  | 'generic-usb';

export type ControllerFamily = 'xbox' | 'playstation' | 'nintendo' | 'generic';

export type InputProtocol =
  | 'XInput'
  | 'DirectInput'
  | 'HID'
  | 'Gamepad API (Estándar)';

export type DiagnosticComponentStatus =
  | 'correct'
  | 'warning'
  | 'fault'
  | 'untested'
  | 'unsupported'
  | 'unavailable';

export interface ControllerHardwareIds {
  vendorId: string | null;
  productId: string | null;
}

export interface ControllerCapabilities {
  standardMapping: boolean;
  analogTriggers: boolean;
  rumble: boolean;
  independentMotors: boolean;
  batteryExposed: boolean;
  gyroExposed: boolean;
  touchpadExposed: boolean;
}

export interface ControllerProfile {
  modelId: ControllerModelId;
  modelName: string;
  manufacturer: string;
  family: ControllerFamily;
  vendorId: string | null;
  productId: string | null;
  protocol: InputProtocol;
  protocolSource: 'windows-native' | 'inferred' | 'browser-api';
  capabilities: ControllerCapabilities;
}

export interface StickSample {
  x: number;
  y: number;
  t?: number;
}

export interface StickDriftResult {
  sampleCount: number;
  meanOffset: number;
  maxOffset: number;
  lastX: number;
  lastY: number;
  jitterStdDev: number;
  stabilityPct: number;
  returnToCenterOffset: number;
  jumpCount: number;
  dropCount: number;
  deviationHistogram: number[];
  recommendedDeadzonePct: number;
  driftDetected: boolean;
  centerQuality: 'optimal' | 'minor_offset' | 'drift_detected';
}

export interface StickTravelResult {
  sampleCount: number;
  maxReach: number;
  minOuterReach: number;
  meanOuterReach: number;
  circularityErrorPct: number;
  xyAsymmetryPct: number;
  quadrantPeaks: [number, number, number, number];
  effectiveResolutionSteps: number;
  sectorsVisited: number;
  totalSectors: number;
  coveragePct: number;
  sectorPeaks: number[];
}

export interface StickCalibrationProfile {
  centerX: number;
  centerY: number;
  deadzonePct: number;
  outerScale: number;
}

export interface TriggerReadingResult {
  sampleCount: number;
  minSeen: number;
  maxSeen: number;
  restingOffset: number;
  returnToZeroOffset: number;
  isAnalog: boolean;
  distinctLevels: number;
  linearityErrorPct: number;
  jumpCount: number;
  restingNoise: number;
  digitalSnapDetected: boolean;
  fullTravelReached: boolean;
}

export interface ButtonTelemetryEntry {
  index: number;
  pressCount: number;
  lastPressedMs: number | null;
  minHoldMs: number | null;
  lastResponseMs: number | null;
  stuck: boolean;
  chatterCount: number;
  doubleTriggerCount: number;
  fastTransitionCount: number;
  phantomCount: number;
  anomaly: 'none' | 'stuck' | 'chatter' | 'phantom' | 'untested';
}

export interface ButtonDiagnosticResult {
  totalCount: number;
  testedCount: number;
  stuckIndices: number[];
  chatterIndices: number[];
  phantomIndices: number[];
  doubleTriggerIndices: number[];
  untestedIndices: number[];
  perButton: ButtonTelemetryEntry[];
}

export interface PollingStabilityResult {
  sampleCount: number;
  effectiveHz: number;
  meanIntervalMs: number;
  medianIntervalMs: number;
  p95IntervalMs: number;
  p99IntervalMs: number;
  minIntervalMs: number;
  maxIntervalMs: number;
  jitterMs: number;
  meanUiDeliveryDelayMs: number | null;
  droppedPackets: number;
  pauseCount: number;
  spikeTimestampsMs: number[];
  measurementNote: string;
}

export interface VibrationDiagnosticResult {
  supported: boolean;
  independentMotors: boolean;
  tested: boolean;
  passed: boolean | null;
  commandLatencyMs: number | null;
  leftMotorTested: boolean;
  rightMotorTested: boolean;
  note: string;
}

export interface FaultCorrelationFinding {
  id: string;
  classification: 'confirmed_fault' | 'hypothesis';
  confidence: 'alta' | 'media' | 'baja';
  component: 'left_stick' | 'right_stick' | 'buttons' | 'triggers' | 'connectivity' | 'vibration';
  symptom: string;
  evidence: string;
  possibleCauses: string[];
  recommendedTest: string;
  possibleFix: string;
}

export interface ConditionScoreBreakdown {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  penalties: Array<{ reason: string; points: number }>;
  componentStatuses: {
    leftStick: DiagnosticComponentStatus;
    rightStick: DiagnosticComponentStatus;
    buttons: DiagnosticComponentStatus;
    leftTrigger: DiagnosticComponentStatus;
    rightTrigger: DiagnosticComponentStatus;
    polling: DiagnosticComponentStatus;
    vibration: DiagnosticComponentStatus;
    battery: DiagnosticComponentStatus;
  };
}

export interface ControllerDiagnosticReport {
  id: string;
  evoVersion: string;
  controllerId: string;
  durationSeconds: number;
  profile: ControllerProfile;
  measuredAtIso: string;
  sampleRateHz: number | null;
  condition: ConditionScoreBreakdown;
  leftStickDrift: StickDriftResult | null;
  rightStickDrift: StickDriftResult | null;
  leftStickTravel: StickTravelResult | null;
  rightStickTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  polling: PollingStabilityResult | null;
  vibration: VibrationDiagnosticResult;
  battery: NativeBatteryInfo | null;
  connectivity: NativeConnectivityStats | null;
  findings: FaultCorrelationFinding[];
  overallStatus: 'healthy' | 'attention' | 'issue_detected' | 'incomplete';
  notes: string[];
}

export interface ReportComparison {
  previousId: string;
  currentId: string;
  scoreDelta: number;
  leftDriftDelta: number | null;
  rightDriftDelta: number | null;
  leftCircularityDelta: number | null;
  rightCircularityDelta: number | null;
  jitterDeltaMs: number | null;
  chatterDelta: number;
  summaryLines: string[];
}

export const EVO_LAB_VERSION = '0.2.0';

export const CONTROLLER_COMPATIBILITY_MATRIX: Array<{
  modelId: ControllerModelId;
  label: string;
  family: ControllerFamily;
  protocols: string;
  validationNoteEs: string;
  validationNoteEn: string;
}> = [
  {
    modelId: 'xbox-360',
    label: 'Xbox 360',
    family: 'xbox',
    protocols: 'XInput / USB',
    validationNoteEs: 'Mapeo estándar, gatillos analógicos, motores independientes y batería discreta inalámbrica.',
    validationNoteEn: 'Standard mapping, analog triggers, independent motors, and wireless discrete battery.',
  },
  {
    modelId: 'xbox-one',
    label: 'Xbox One',
    family: 'xbox',
    protocols: 'XInput / HID (BT)',
    validationNoteEs: 'Mapeo estándar, gatillos analógicos y rumble estándar.',
    validationNoteEn: 'Standard mapping, analog triggers, and standard rumble.',
  },
  {
    modelId: 'xbox-series',
    label: 'Xbox Series X|S',
    family: 'xbox',
    protocols: 'XInput / HID (BT)',
    validationNoteEs: 'Soporte completo XInput; botón Share depende del driver.',
    validationNoteEn: 'Full XInput support; Share button depends on driver.',
  },
  {
    modelId: 'ps3',
    label: 'PlayStation 3 (DualShock 3)',
    family: 'playstation',
    protocols: 'DsHidMini (XInput / HID)',
    validationNoteEs: 'Lectura real vía DsHidMini (XInput o HID nativo); batería depende del modo expuesto.',
    validationNoteEn: 'Real input via DsHidMini (XInput or native HID); battery depends on exposed mode.',
  },
  {
    modelId: 'ps4',
    label: 'PlayStation 4 (DualShock 4)',
    family: 'playstation',
    protocols: 'HID / DirectInput',
    validationNoteEs: 'Mapeo estándar; giroscopio y touchpad requieren parser HID dedicado.',
    validationNoteEn: 'Standard mapping; gyro and touchpad require dedicated HID parser.',
  },
  {
    modelId: 'ps5',
    label: 'PlayStation 5 (DualSense)',
    family: 'playstation',
    protocols: 'HID / DirectInput',
    validationNoteEs: 'Gatillos adaptativos y háptica avanzada requieren HID extendido.',
    validationNoteEn: 'Adaptive triggers and advanced haptics require extended HID.',
  },
  {
    modelId: 'switch-pro',
    label: 'Nintendo Switch Pro',
    family: 'nintendo',
    protocols: 'HID / DirectInput',
    validationNoteEs: 'Gatillos ZL/ZR digitales (0/1); HD Rumble limitado fuera de HID nativo.',
    validationNoteEn: 'Digital ZL/ZR triggers (0/1); HD Rumble limited outside native HID.',
  },
  {
    modelId: 'generic-usb',
    label: 'USB / HID Genérico',
    family: 'generic',
    protocols: 'DirectInput / HID / XInput',
    validationNoteEs: 'Capacidades dependen de los ejes y botones que exponga el controlador.',
    validationNoteEn: 'Capabilities depend on the axes and buttons exposed by the driver.',
  },
];

const REPORTS_STORAGE_KEY = 'evo-controller-lab-reports-v1';
const HISTORY_STORAGE_KEY = 'evo-controller-lab-history-v1';

export function extractHardwareIds(rawId: string): ControllerHardwareIds {
  const vendorProductMatch = rawId.match(
    /Vendor:\s*([0-9a-fA-F]{4})\s+Product:\s*([0-9a-fA-F]{4})/i
  );
  if (vendorProductMatch) {
    return {
      vendorId: vendorProductMatch[1].toUpperCase(),
      productId: vendorProductMatch[2].toUpperCase(),
    };
  }

  const dashMatch = rawId.match(/\b([0-9a-fA-F]{4})-([0-9a-fA-F]{4})-/);
  if (dashMatch) {
    return {
      vendorId: dashMatch[1].toUpperCase(),
      productId: dashMatch[2].toUpperCase(),
    };
  }

  const vidPidMatch = rawId.match(/VID_([0-9a-fA-F]{4}).*PID_([0-9a-fA-F]{4})/i);
  if (vidPidMatch) {
    return {
      vendorId: vidPidMatch[1].toUpperCase(),
      productId: vidPidMatch[2].toUpperCase(),
    };
  }

  return { vendorId: null, productId: null };
}

export function matchNativeWindowsController(
  gamepadId: string,
  nativeControllers: readonly NativeWindowsControllerDevice[]
): NativeWindowsControllerDevice | null {
  if (nativeControllers.length === 0) return null;
  const ids = extractHardwareIds(gamepadId);
  const lower = gamepadId.toLowerCase();

  if (ids.vendorId && ids.productId) {
    const exact = nativeControllers.find(
      (dev) => dev.vendorId === ids.vendorId && dev.productId === ids.productId
    );
    if (exact) return exact;
  }

  if (ids.vendorId) {
    const byVendor = nativeControllers.find((dev) => dev.vendorId === ids.vendorId);
    if (byVendor) return byVendor;
  }

  return (
    nativeControllers.find((dev) => {
      const devLower = `${dev.product} ${dev.modelName}`.toLowerCase();
      return (
        (lower.includes('xbox') && devLower.includes('xbox')) ||
        (lower.includes('dualsense') && devLower.includes('dualsense')) ||
        (lower.includes('dualshock') && devLower.includes('dualshock')) ||
        (lower.includes('playstation') && devLower.includes('playstation')) ||
        (lower.includes('pro controller') && devLower.includes('pro controller'))
      );
    }) ?? null
  );
}

export function identifyControllerProfile(params: {
  id: string;
  mapping: string;
  buttonsCount: number;
  axesCount: number;
  hasVibrationActuator: boolean;
  nativeMatch?: NativeWindowsControllerDevice | null;
}): ControllerProfile {
  const { id, mapping, buttonsCount, axesCount, hasVibrationActuator, nativeMatch } = params;
  const lower = id.toLowerCase();
  const parsedIds = extractHardwareIds(id);
  const vendorId = parsedIds.vendorId ?? nativeMatch?.vendorId ?? null;
  const productId = parsedIds.productId ?? nativeMatch?.productId ?? null;

  let modelId: ControllerModelId = 'generic-usb';
  let modelName = id.replace(/\s*\(STANDARD GAMEPAD.*?\)/i, '').trim() || 'Mando USB / HID';
  let manufacturer = nativeMatch?.manufacturer ?? 'Genérico / Desconocido';
  let family: ControllerFamily = 'generic';
  let analogTriggers = buttonsCount >= 8;

  if (vendorId === '045E' || lower.includes('xbox') || lower.includes('xinput')) {
    manufacturer = 'Microsoft';
    family = 'xbox';
    if (
      productId === '028E' ||
      productId === '028F' ||
      productId === '0291' ||
      productId === '0719' ||
      lower.includes('xbox 360') ||
      lower.includes('360')
    ) {
      modelId = 'xbox-360';
      modelName = 'Xbox 360 Controller';
    } else if (
      productId === '0B12' ||
      productId === '0B13' ||
      productId === '0B20' ||
      productId === '0B22' ||
      lower.includes('series')
    ) {
      modelId = 'xbox-series';
      modelName = 'Xbox Series X|S Controller';
    } else {
      modelId = 'xbox-one';
      modelName = lower.includes('xbox one') || productId ? 'Xbox One Controller' : 'Xbox Controller';
    }
  } else if (
    vendorId === '054C' ||
    lower.includes('dualsense') ||
    lower.includes('dualshock') ||
    lower.includes('playstation') ||
    lower.includes('sony')
  ) {
    manufacturer = 'Sony Interactive Entertainment';
    family = 'playstation';
    if (productId === '0DF2' || lower.includes('dualsense edge')) {
      modelId = 'ps5';
      modelName = 'PlayStation 5 DualSense Edge';
    } else if (
      productId === '0CE6' ||
      lower.includes('dualsense') ||
      lower.includes('0ce6')
    ) {
      modelId = 'ps5';
      modelName = 'PlayStation 5 DualSense';
    } else if (
      productId === '05C4' ||
      productId === '09CC' ||
      productId === '0BA0' ||
      lower.includes('dualshock 4') ||
      lower.includes('wireless controller')
    ) {
      modelId = 'ps4';
      modelName = 'PlayStation 4 DualShock 4';
    } else if (
      productId === '0268' ||
      lower.includes('playstation 3') ||
      lower.includes('dualshock 3') ||
      lower.includes('sixaxis')
    ) {
      modelId = 'ps3';
      modelName = 'PlayStation 3 DualShock 3';
    } else {
      modelId = 'generic-usb';
      family = 'generic';
      modelName = 'Sony PlayStation HID Device';
    }
  } else if (
    vendorId === '057E' ||
    lower.includes('switch pro') ||
    lower.includes('pro controller') ||
    lower.includes('nintendo')
  ) {
    manufacturer = 'Nintendo';
    family = 'nintendo';
    modelId = 'switch-pro';
    modelName = 'Nintendo Switch Pro Controller';
    analogTriggers = false;
  } else if (axesCount < 4) {
    analogTriggers = false;
  }

  let protocol: InputProtocol = 'Gamepad API (Estándar)';
  let protocolSource: ControllerProfile['protocolSource'] = 'browser-api';

  if (nativeMatch && nativeMatch.protocol !== 'Desconocido') {
    protocol =
      nativeMatch.protocol === 'XInput' ||
      nativeMatch.protocol === 'DirectInput' ||
      nativeMatch.protocol === 'HID'
        ? nativeMatch.protocol
        : 'Gamepad API (Estándar)';
    protocolSource = 'windows-native';
  } else if (lower.includes('xinput') || modelId === 'xbox-360') {
    protocol = 'XInput';
    protocolSource = 'inferred';
  } else if (
    family === 'playstation' ||
    family === 'nintendo' ||
    lower.includes('hid') ||
    lower.includes('wireless controller')
  ) {
    protocol = 'HID';
    protocolSource = 'inferred';
  } else if (mapping !== 'standard') {
    protocol = 'DirectInput';
    protocolSource = 'inferred';
  }

  return {
    modelId,
    modelName,
    manufacturer,
    family,
    vendorId,
    productId,
    protocol,
    protocolSource,
    capabilities: {
      standardMapping: mapping === 'standard',
      analogTriggers,
      rumble: hasVibrationActuator,
      independentMotors: Boolean(nativeMatch?.supportsIndependentMotors || protocol === 'XInput'),
      batteryExposed: Boolean(nativeMatch?.battery.available),
      gyroExposed: false,
      touchpadExposed: false,
    },
  };
}

export function applySoftwareCalibration(
  x: number,
  y: number,
  cal: StickCalibrationProfile
): { x: number; y: number } {
  const dx = x - cal.centerX;
  const dy = y - cal.centerY;
  const r = Math.hypot(dx, dy);
  const dz = Math.max(0, Math.min(0.4, cal.deadzonePct / 100));
  if (r <= dz || r === 0) {
    return { x: 0, y: 0 };
  }
  const scaledR = Math.min(1, ((r - dz) / (1 - dz)) * cal.outerScale);
  const factor = scaledR / r;
  return {
    x: Number(Math.max(-1, Math.min(1, dx * factor)).toFixed(4)),
    y: Number(Math.max(-1, Math.min(1, dy * factor)).toFixed(4)),
  };
}

export function evaluateStickDrift(
  samples: readonly StickSample[],
  driftThreshold = 0.08
): StickDriftResult {
  if (samples.length === 0) {
    return {
      sampleCount: 0,
      meanOffset: 0,
      maxOffset: 0,
      lastX: 0,
      lastY: 0,
      jitterStdDev: 0,
      stabilityPct: 100,
      returnToCenterOffset: 0,
      jumpCount: 0,
      dropCount: 0,
      deviationHistogram: [0, 0, 0, 0, 0],
      recommendedDeadzonePct: 5,
      driftDetected: false,
      centerQuality: 'optimal',
    };
  }

  const radii: number[] = [];
  let sum = 0;
  let maxOffset = 0;
  let jumpCount = 0;
  let dropCount = 0;
  // Histogram buckets: [0-0.02, 0.02-0.05, 0.05-0.08, 0.08-0.15, >0.15]
  const histogram = [0, 0, 0, 0, 0];

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const r = Math.hypot(s.x, s.y);
    radii.push(r);
    sum += r;
    if (r > maxOffset) maxOffset = r;

    if (r < 0.02) histogram[0] += 1;
    else if (r < 0.05) histogram[1] += 1;
    else if (r < 0.08) histogram[2] += 1;
    else if (r < 0.15) histogram[3] += 1;
    else histogram[4] += 1;

    if (i > 0) {
      const prev = samples[i - 1];
      const delta = Math.hypot(s.x - prev.x, s.y - prev.y);
      if (delta > 0.25) jumpCount += 1;
      if (Math.hypot(prev.x, prev.y) > 0.12 && r === 0) dropCount += 1;
    }
  }

  const meanOffset = sum / samples.length;
  const variance =
    radii.reduce((acc, r) => acc + (r - meanOffset) ** 2, 0) / samples.length;
  const jitterStdDev = Math.sqrt(variance);
  const stabilityPct = Math.max(0, Math.min(100, Math.round((1 - jitterStdDev * 10) * 100)));

  const tailCount = Math.min(10, samples.length);
  let tailSum = 0;
  for (let i = samples.length - tailCount; i < samples.length; i += 1) {
    tailSum += radii[i];
  }
  const returnToCenterOffset = tailSum / tailCount;

  const last = samples[samples.length - 1];
  const recommendedDeadzonePct = Math.min(
    25,
    Math.max(4, Math.ceil((maxOffset + 0.02) * 100))
  );
  const driftDetected = meanOffset >= driftThreshold || maxOffset >= driftThreshold * 1.45;
  const centerQuality: StickDriftResult['centerQuality'] = driftDetected
    ? 'drift_detected'
    : maxOffset >= 0.045
      ? 'minor_offset'
      : 'optimal';

  return {
    sampleCount: samples.length,
    meanOffset: Number(meanOffset.toFixed(4)),
    maxOffset: Number(maxOffset.toFixed(4)),
    lastX: Number(last.x.toFixed(4)),
    lastY: Number(last.y.toFixed(4)),
    jitterStdDev: Number(jitterStdDev.toFixed(4)),
    stabilityPct,
    returnToCenterOffset: Number(returnToCenterOffset.toFixed(4)),
    jumpCount,
    dropCount,
    deviationHistogram: histogram,
    recommendedDeadzonePct,
    driftDetected,
    centerQuality,
  };
}

export function evaluateStickTravel(
  samples: readonly StickSample[],
  totalSectors = 16
): StickTravelResult {
  const sectorPeaks = Array.from({ length: totalSectors }, () => 0);
  const quadrantPeaks: [number, number, number, number] = [0, 0, 0, 0];
  let maxReach = 0;
  let maxAbsX = 0;
  let maxAbsY = 0;
  const uniqueSteps = new Set<string>();

  for (const s of samples) {
    maxAbsX = Math.max(maxAbsX, Math.abs(s.x));
    maxAbsY = Math.max(maxAbsY, Math.abs(s.y));
    uniqueSteps.add(`${Math.round(s.x * 100)},${Math.round(s.y * 100)}`);

    const r = Math.min(1.42, Math.hypot(s.x, s.y));
    if (r > maxReach) maxReach = r;

    if (r >= 0.25) {
      const q = s.x >= 0 ? (s.y <= 0 ? 0 : 3) : s.y <= 0 ? 1 : 2;
      quadrantPeaks[q] = Math.max(quadrantPeaks[q], r);

      const angle = Math.atan2(s.y, s.x);
      const normalized = angle < 0 ? angle + Math.PI * 2 : angle;
      const sector = Math.min(
        totalSectors - 1,
        Math.floor((normalized / (Math.PI * 2)) * totalSectors)
      );
      if (r > sectorPeaks[sector]) {
        sectorPeaks[sector] = r;
      }
    }
  }

  const activePeaks = sectorPeaks.filter((p) => p >= 0.45);
  const sectorsVisited = activePeaks.length;
  const minOuterReach = activePeaks.length > 0 ? Math.min(...activePeaks) : 0;
  const meanOuterReach =
    activePeaks.length > 0
      ? activePeaks.reduce((acc, v) => acc + v, 0) / activePeaks.length
      : 0;
  const circularityErrorPct =
    activePeaks.length > 0
      ? (activePeaks.reduce((acc, v) => acc + Math.abs(1 - Math.min(1.25, v)), 0) /
          activePeaks.length) *
        100
      : 0;
  const xyAsymmetryPct =
    Math.max(maxAbsX, maxAbsY) > 0
      ? (Math.abs(maxAbsX - maxAbsY) / Math.max(maxAbsX, maxAbsY)) * 100
      : 0;

  return {
    sampleCount: samples.length,
    maxReach: Number(maxReach.toFixed(3)),
    minOuterReach: Number(minOuterReach.toFixed(3)),
    meanOuterReach: Number(meanOuterReach.toFixed(3)),
    circularityErrorPct: Number(circularityErrorPct.toFixed(1)),
    xyAsymmetryPct: Number(xyAsymmetryPct.toFixed(1)),
    quadrantPeaks: quadrantPeaks.map((v) => Number(v.toFixed(3))) as [
      number,
      number,
      number,
      number,
    ],
    effectiveResolutionSteps: uniqueSteps.size,
    sectorsVisited,
    totalSectors,
    coveragePct: Math.round((sectorsVisited / totalSectors) * 100),
    sectorPeaks: sectorPeaks.map((v) => Number(v.toFixed(3))),
  };
}

export function evaluateTriggerChannel(samples: readonly number[]): TriggerReadingResult {
  if (samples.length === 0) {
    return {
      sampleCount: 0,
      minSeen: 0,
      maxSeen: 0,
      restingOffset: 0,
      returnToZeroOffset: 0,
      isAnalog: false,
      distinctLevels: 0,
      linearityErrorPct: 0,
      jumpCount: 0,
      restingNoise: 0,
      digitalSnapDetected: false,
      fullTravelReached: false,
    };
  }
  let minSeen = 1;
  let maxSeen = 0;
  let jumpCount = 0;
  const buckets = new Set<number>();
  const lowSamples: number[] = [];

  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(0, Math.min(1, samples[i]));
    if (clamped < minSeen) minSeen = clamped;
    if (clamped > maxSeen) maxSeen = clamped;
    buckets.add(Math.round(clamped * 32));
    if (clamped < 0.08) lowSamples.push(clamped);
    if (i > 0 && Math.abs(clamped - samples[i - 1]) > 0.65) {
      jumpCount += 1;
    }
  }

  const hasIntermediate = samples.some((val) => val > 0.03 && val < 0.97);
  const isAnalog = hasIntermediate || buckets.size > 3;
  const digitalSnapDetected = maxSeen > 0.9 && !hasIntermediate;

  // Linearity check on ascending values
  const sortedUnique = Array.from(new Set(samples.map((s) => Number(s.toFixed(3))))).sort(
    (a, b) => a - b
  );
  let linearityErrorPct = 0;
  if (sortedUnique.length >= 4) {
    let errSum = 0;
    for (let i = 0; i < sortedUnique.length; i += 1) {
      const expected = i / (sortedUnique.length - 1);
      errSum += Math.abs(sortedUnique[i] - expected);
    }
    linearityErrorPct = Number(((errSum / sortedUnique.length) * 100).toFixed(1));
  }

  const restingNoise =
    lowSamples.length > 1
      ? Number((Math.max(...lowSamples) - Math.min(...lowSamples)).toFixed(4))
      : 0;

  return {
    sampleCount: samples.length,
    minSeen: Number(minSeen.toFixed(3)),
    maxSeen: Number(maxSeen.toFixed(3)),
    restingOffset: Number(samples[0].toFixed(3)),
    returnToZeroOffset: Number(samples[samples.length - 1].toFixed(3)),
    isAnalog,
    distinctLevels: buckets.size,
    linearityErrorPct,
    jumpCount,
    restingNoise,
    digitalSnapDetected,
    fullTravelReached: maxSeen >= 0.95 && minSeen <= 0.05,
  };
}

export function evaluateButtonDiagnostics(params: {
  restingValues: readonly number[];
  pressedHistory: ReadonlySet<number>;
  chatterCounts: Readonly<Record<number, number>>;
  pressCounts?: Readonly<Record<number, number>>;
  lastPressedMs?: Readonly<Record<number, number>>;
  lastResponseMs?: Readonly<Record<number, number>>;
  doubleTriggerCounts?: Readonly<Record<number, number>>;
  fastTransitionCounts?: Readonly<Record<number, number>>;
  phantomCounts?: Readonly<Record<number, number>>;
  totalCount: number;
}): ButtonDiagnosticResult {
  const {
    restingValues,
    pressedHistory,
    chatterCounts,
    pressCounts = {},
    lastPressedMs = {},
    lastResponseMs = {},
    doubleTriggerCounts = {},
    fastTransitionCounts = {},
    phantomCounts = {},
    totalCount,
  } = params;
  const stuckIndices: number[] = [];
  const chatterIndices: number[] = [];
  const phantomIndices: number[] = [];
  const doubleTriggerIndices: number[] = [];
  const untestedIndices: number[] = [];
  const perButton: ButtonTelemetryEntry[] = [];

  for (let i = 0; i < totalCount; i += 1) {
    const stuck = (restingValues[i] ?? 0) > 0.5;
    const chatterCount = chatterCounts[i] ?? 0;
    const doubleTriggerCount = doubleTriggerCounts[i] ?? 0;
    const fastTransitionCount = fastTransitionCounts[i] ?? 0;
    const phantomCount = phantomCounts[i] ?? 0;
    const tested = pressedHistory.has(i);

    if (stuck) stuckIndices.push(i);
    if (chatterCount >= 2) chatterIndices.push(i);
    if (phantomCount >= 1) phantomIndices.push(i);
    if (doubleTriggerCount >= 2) doubleTriggerIndices.push(i);
    if (!tested) untestedIndices.push(i);

    const anomaly: ButtonTelemetryEntry['anomaly'] = stuck
      ? 'stuck'
      : chatterCount >= 2
        ? 'chatter'
        : phantomCount >= 1
          ? 'phantom'
          : !tested
            ? 'untested'
            : 'none';

    perButton.push({
      index: i,
      pressCount: pressCounts[i] ?? (tested ? 1 : 0),
      lastPressedMs: lastPressedMs[i] ?? null,
      minHoldMs: null,
      lastResponseMs: lastResponseMs[i] ?? null,
      stuck,
      chatterCount,
      doubleTriggerCount,
      fastTransitionCount,
      phantomCount,
      anomaly,
    });
  }

  return {
    totalCount,
    testedCount: pressedHistory.size,
    stuckIndices,
    chatterIndices,
    phantomIndices,
    doubleTriggerIndices,
    untestedIndices,
    perButton,
  };
}

export function evaluatePollingStability(params: {
  intervalsMs: readonly number[];
  uiDeliveryDelaysMs?: readonly number[];
  droppedPackets?: number;
  spikeTimestampsMs?: readonly number[];
}): PollingStabilityResult {
  const {
    intervalsMs,
    uiDeliveryDelaysMs = [],
    droppedPackets = 0,
    spikeTimestampsMs = [],
  } = params;

  if (intervalsMs.length === 0) {
    return {
      sampleCount: 0,
      effectiveHz: 0,
      meanIntervalMs: 0,
      medianIntervalMs: 0,
      p95IntervalMs: 0,
      p99IntervalMs: 0,
      minIntervalMs: 0,
      maxIntervalMs: 0,
      jitterMs: 0,
      meanUiDeliveryDelayMs: null,
      droppedPackets,
      pauseCount: 0,
      spikeTimestampsMs: [],
      measurementNote:
        'Medición de intervalo por software (polling/IPC). No mide latencia física botón-pantalla.',
    };
  }

  const sorted = [...intervalsMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / sorted.length;
  const percentile = (p: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  const median = percentile(0.5);
  const p95 = percentile(0.95);
  const p99 = percentile(0.99);
  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / sorted.length;
  const jitterMs = Math.sqrt(variance);
  const effectiveHz = mean > 0 ? Math.round(1000 / mean) : 0;
  const pauseCount = sorted.filter((v) => v > 40).length;

  const meanUiDeliveryDelayMs =
    uiDeliveryDelaysMs.length > 0
      ? Number(
          (
            uiDeliveryDelaysMs.reduce((acc, v) => acc + v, 0) / uiDeliveryDelaysMs.length
          ).toFixed(2)
        )
      : null;

  return {
    sampleCount: sorted.length,
    effectiveHz,
    meanIntervalMs: Number(mean.toFixed(2)),
    medianIntervalMs: Number(median.toFixed(2)),
    p95IntervalMs: Number(p95.toFixed(2)),
    p99IntervalMs: Number(p99.toFixed(2)),
    minIntervalMs: Number(sorted[0].toFixed(2)),
    maxIntervalMs: Number(sorted[sorted.length - 1].toFixed(2)),
    jitterMs: Number(jitterMs.toFixed(2)),
    meanUiDeliveryDelayMs,
    droppedPackets,
    pauseCount,
    spikeTimestampsMs: spikeTimestampsMs.slice(-15),
    measurementNote:
      'Latencia medida por software entre recepción nativa e interfaz; no equivale a latencia física botón-pantalla sin sensor externo.',
  };
}

export function correlateFaults(params: {
  leftStickDrift: StickDriftResult | null;
  rightStickDrift: StickDriftResult | null;
  leftStickTravel: StickTravelResult | null;
  rightStickTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  polling: PollingStabilityResult | null;
  connectivity: NativeConnectivityStats | null;
  language: Language;
}): FaultCorrelationFinding[] {
  const findings: FaultCorrelationFinding[] = [];
  const es = params.language === 'es';

  const checkStick = (
    side: 'left_stick' | 'right_stick',
    label: string,
    drift: StickDriftResult | null,
    travel: StickTravelResult | null
  ) => {
    if (drift?.driftDetected) {
      findings.push({
        id: `${side}-drift`,
        classification: drift.sampleCount >= 30 ? 'confirmed_fault' : 'hypothesis',
        confidence: drift.sampleCount >= 30 ? 'alta' : 'media',
        component: side,
        symptom: es
          ? `${label}: drift persistente en reposo (máx ${drift.maxOffset.toFixed(3)})`
          : `${label}: persistent resting drift (max ${drift.maxOffset.toFixed(3)})`,
        evidence: `mean=${drift.meanOffset}, max=${drift.maxOffset}, return=${drift.returnToCenterOffset}, jitter=${drift.jitterStdDev}`,
        possibleCauses: es
          ? [
              'Desgaste del potenciómetro o pista resistiva',
              'Resorte de centrado fatigado o suciedad interna',
              'Calibración de fábrica desplazada',
            ]
          : [
              'Potentiometer wear or dirty track',
              'Fatigued centering spring',
              'Offset factory calibration',
            ],
        recommendedTest: es
          ? 'Repetir prueba de drift tras 10 giros completos y probar deadzone en software.'
          : 'Re-run drift test after 10 full rotations and check software deadzone.',
        possibleFix: es
          ? `Aplicar deadzone mínima de ${drift.recommendedDeadzonePct}% o limpiar/reemplazar el módulo analógico.`
          : `Apply at least ${drift.recommendedDeadzonePct}% deadzone or clean/replace the stick module.`,
      });
    } else if (drift && (drift.jitterStdDev >= 0.018 || drift.jumpCount > 0)) {
      findings.push({
        id: `${side}-jitter`,
        classification: 'hypothesis',
        confidence: 'media',
        component: side,
        symptom: es
          ? `${label}: ruido o saltos en reposo`
          : `${label}: resting noise or sudden jumps`,
        evidence: `jitterStdDev=${drift.jitterStdDev}, jumps=${drift.jumpCount}, stability=${drift.stabilityPct}%`,
        possibleCauses: es
          ? ['Contacto intermitente en el potenciómetro', 'Interferencia eléctrica o cable USB']
          : ['Intermittent potentiometer wiper', 'Electrical noise or USB cable'],
        recommendedTest: es
          ? 'Ejecutar prueba de estabilidad de 30 s sin tocar el mando.'
          : 'Run a 30s stability test without touching the stick.',
        possibleFix: es
          ? 'Limpieza con limpiacontactos o revisión de soldaduras.'
          : 'Clean potentiometer contacts or inspect solder joints.',
      });
    }

    if (travel && travel.sectorsVisited > 0 && travel.maxReach < 0.85) {
      findings.push({
        id: `${side}-short-travel`,
        classification: 'hypothesis',
        confidence: 'media',
        component: side,
        symptom: es
          ? `${label}: recorrido máximo reducido (${travel.maxReach})`
          : `${label}: reduced maximum travel (${travel.maxReach})`,
        evidence: `maxReach=${travel.maxReach}, circularityErr=${travel.circularityErrorPct}%, coverage=${travel.coveragePct}%`,
        possibleCauses: es
          ? ['Carcasa o suciedad bloqueando el borde', 'Límite eléctrico sin alcanzar extremo']
          : ['Housing obstruction', 'Worn potentiometer failing to reach rail'],
        recommendedTest: es
          ? 'Verificar recorrido en los 4 cuadrantes lentamente.'
          : 'Slowly verify reach across all 4 quadrants.',
        possibleFix: es
          ? 'Limpiar cúpula del stick o recalibrar rango externo.'
          : 'Clean stick dome or recalibrate outer range.',
      });
    }
  };

  checkStick('left_stick', 'Stick Izquierdo (LS)', params.leftStickDrift, params.leftStickTravel);
  checkStick('right_stick', 'Stick Derecho (RS)', params.rightStickDrift, params.rightStickTravel);

  if (params.buttons) {
    if (params.buttons.stuckIndices.length > 0) {
      findings.push({
        id: 'buttons-stuck',
        classification: 'confirmed_fault',
        confidence: 'alta',
        component: 'buttons',
        symptom: es
          ? `Botón(es) atascado(s) en reposo: [${params.buttons.stuckIndices.join(', ')}]`
          : `Stuck button(s) at rest: [${params.buttons.stuckIndices.join(', ')}]`,
        evidence: `stuckIndices=${params.buttons.stuckIndices.join(',')}`,
        possibleCauses: es
          ? ['Goma conductiva vencida o suciedad', 'Corto en membrana o microswitch']
          : ['Collapsed conductive rubber', 'Membrane/microswitch short'],
        recommendedTest: es
          ? 'Pulsar repetidamente el botón afectado y observar liberación.'
          : 'Press and release the affected button repeatedly.',
        possibleFix: es
          ? 'Limpiar membrana conductiva o reemplazar microswitch.'
          : 'Clean conductive pad or replace microswitch.',
      });
    }
    if (params.buttons.chatterIndices.length > 0) {
      findings.push({
        id: 'buttons-chatter',
        classification: 'hypothesis',
        confidence: 'media',
        component: 'buttons',
        symptom: es
          ? `Rebote eléctrico (chatter) detectado en botones [${params.buttons.chatterIndices.join(', ')}]`
          : `Electrical chatter detected on buttons [${params.buttons.chatterIndices.join(', ')}]`,
        evidence: `chatterIndices=${params.buttons.chatterIndices.join(',')}`,
        possibleCauses: es
          ? ['Desgaste de contacto metálico/carbón', 'Microswitch rebotando']
          : ['Worn contact pad', 'Bouncing microswitch'],
        recommendedTest: es
          ? 'Realizar 20 pulsaciones limpias en la prueba individual de botones.'
          : 'Perform 20 clean presses in the individual button test.',
        possibleFix: es
          ? 'Limpiar contactos o aplicar debounce en software/emulador.'
          : 'Clean contacts or enable software debounce.',
      });
    }
  }

  const checkTrigger = (name: string, trig: TriggerReadingResult | null) => {
    if (!trig) return;
    if (trig.maxSeen > 0.2 && !trig.fullTravelReached) {
      findings.push({
        id: `trigger-${name}-incomplete`,
        classification: 'hypothesis',
        confidence: 'media',
        component: 'triggers',
        symptom: es
          ? `Gatillo ${name} sin recorrido completo (${trig.minSeen}..${trig.maxSeen})`
          : `Trigger ${name} incomplete travel (${trig.minSeen}..${trig.maxSeen})`,
        evidence: `min=${trig.minSeen}, max=${trig.maxSeen}, linearityErr=${trig.linearityErrorPct}%`,
        possibleCauses: es
          ? ['Tope mecánico sucio', 'Sensor Hall o potenciómetro descalibrado']
          : ['Dirty mechanical stop', 'Uncalibrated Hall/potentiometer sensor'],
        recommendedTest: es
          ? 'Presionar lentamente de 0% a 100% observando el gráfico de linealidad.'
          : 'Press slowly from 0% to 100% watching the linearity chart.',
        possibleFix: es
          ? 'Limpiar mecanismo del gatillo y revisar resorte.'
          : 'Clean trigger mechanism and inspect spring.',
      });
    }
  };
  checkTrigger('L2/LT', params.leftTrigger);
  checkTrigger('R2/RT', params.rightTrigger);

  if (
    params.polling &&
    (params.polling.droppedPackets > 2 || params.polling.jitterMs > 12)
  ) {
    findings.push({
      id: 'polling-instability',
      classification: 'hypothesis',
      confidence: 'media',
      component: 'connectivity',
      symptom: es
        ? `Inestabilidad temporal de reportes (jitter ${params.polling.jitterMs} ms)`
        : `Report timing instability (jitter ${params.polling.jitterMs} ms)`,
      evidence: `hz=${params.polling.effectiveHz}, p95=${params.polling.p95IntervalMs}ms, p99=${params.polling.p99IntervalMs}ms, dropped=${params.polling.droppedPackets}`,
      possibleCauses: es
        ? ['Cable USB defectuoso o puerto con ahorro de energía', 'Interferencia Bluetooth']
        : ['Faulty USB cable or USB power saving', 'Bluetooth interference'],
      recommendedTest: es
        ? 'Ejecutar prueba de estabilidad conectando directo a puerto USB trasero.'
        : 'Run stability test connected directly to a rear USB port.',
      possibleFix: es
        ? 'Cambiar cable USB o desactivar suspensión selectiva USB en Windows.'
        : 'Replace USB cable or disable USB selective suspend in Windows.',
    });
  }

  if (params.connectivity && params.connectivity.disconnectCount >= 2) {
    findings.push({
      id: 'connectivity-disconnects',
      classification: 'confirmed_fault',
      confidence: 'alta',
      component: 'connectivity',
      symptom: es
        ? `Desconexiones recurrentes detectadas (${params.connectivity.disconnectCount})`
        : `Recurring disconnects detected (${params.connectivity.disconnectCount})`,
      evidence: `disconnects=${params.connectivity.disconnectCount}, reconnects=${params.connectivity.reconnectCount}, errors=${params.connectivity.readErrors}`,
      possibleCauses: es
        ? ['Falso contacto en conector Mini-USB/USB-C', 'Puerto USB inestable o driver DsHidMini']
        : ['Loose Mini-USB/USB-C connector', 'Unstable USB port or driver reset'],
      recommendedTest: es
        ? 'Mover suavemente el cable cerca del conector durante la prueba de conectividad.'
        : 'Gently wiggle the cable near the port during connectivity monitoring.',
      possibleFix: es
        ? 'Reemplazar cable USB o revisar soldadura del puerto en la placa.'
        : 'Replace USB cable or inspect USB port solder joints.',
    });
  }

  return findings;
}

export function computeConditionScore(params: {
  profile: ControllerProfile;
  leftStickDrift: StickDriftResult | null;
  rightStickDrift: StickDriftResult | null;
  leftStickTravel: StickTravelResult | null;
  rightStickTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  polling: PollingStabilityResult | null;
  vibration: VibrationDiagnosticResult;
  battery: NativeBatteryInfo | null;
  connectivity: NativeConnectivityStats | null;
}): ConditionScoreBreakdown {
  let score = 100;
  const penalties: Array<{ reason: string; points: number }> = [];
  const deduct = (reason: string, points: number) => {
    score = Math.max(0, score - points);
    penalties.push({ reason, points });
  };

  const stickStatus = (
    drift: StickDriftResult | null,
    travel: StickTravelResult | null,
    name: string
  ): DiagnosticComponentStatus => {
    if (!drift && !travel) return 'untested';
    if (drift?.driftDetected) {
      deduct(`${name}: drift en reposo (${drift.maxOffset.toFixed(3)})`, 22);
      return 'fault';
    }
    if (travel && travel.sectorsVisited > 0 && travel.maxReach < 0.8) {
      deduct(`${name}: recorrido reducido (${travel.maxReach})`, 14);
      return 'warning';
    }
    if (drift?.centerQuality === 'minor_offset' || (drift && drift.jitterStdDev >= 0.018)) {
      deduct(`${name}: offset menor o ruido`, 8);
      return 'warning';
    }
    return 'correct';
  };

  const leftStick = stickStatus(params.leftStickDrift, params.leftStickTravel, 'LS');
  const rightStick = stickStatus(params.rightStickDrift, params.rightStickTravel, 'RS');

  let buttons: DiagnosticComponentStatus = 'untested';
  if (params.buttons && params.buttons.testedCount > 0) {
    if (params.buttons.stuckIndices.length > 0) {
      deduct(`Botones atascados (${params.buttons.stuckIndices.length})`, 25);
      buttons = 'fault';
    } else if (
      params.buttons.chatterIndices.length > 0 ||
      params.buttons.phantomIndices.length > 0
    ) {
      deduct('Rebote eléctrico o pulsación fantasma en botones', 12);
      buttons = 'warning';
    } else if (params.buttons.testedCount < Math.min(12, params.buttons.totalCount)) {
      buttons = 'warning';
    } else {
      buttons = 'correct';
    }
  }

  const trigStatus = (
    trig: TriggerReadingResult | null,
    label: string
  ): DiagnosticComponentStatus => {
    if (!params.profile.capabilities.analogTriggers && !trig) return 'unsupported';
    if (!trig || trig.maxSeen < 0.05) return 'untested';
    if (!trig.fullTravelReached) {
      deduct(`${label}: sin recorrido completo`, 10);
      return 'warning';
    }
    if (trig.jumpCount > 2) {
      deduct(`${label}: saltos bruscos de lectura`, 8);
      return 'warning';
    }
    return 'correct';
  };

  const leftTrigger = trigStatus(params.leftTrigger, 'L2/LT');
  const rightTrigger = trigStatus(params.rightTrigger, 'R2/RT');

  let polling: DiagnosticComponentStatus = 'untested';
  if (params.polling && params.polling.sampleCount >= 10) {
    if (params.polling.pauseCount > 3 || params.polling.droppedPackets > 5) {
      deduct('Inestabilidad o pausas en flujo de entrada', 12);
      polling = 'warning';
    } else {
      polling = 'correct';
    }
  }

  if (params.connectivity && params.connectivity.disconnectCount >= 2) {
    deduct(`Desconexiones recurrentes (${params.connectivity.disconnectCount})`, 18);
  }

  const vibration: DiagnosticComponentStatus = !params.vibration.supported
    ? 'unsupported'
    : !params.vibration.tested
      ? 'untested'
      : params.vibration.passed
        ? 'correct'
        : 'fault';

  const battery: DiagnosticComponentStatus = !params.battery
    ? 'unavailable'
    : params.battery.available
      ? 'correct'
      : 'unavailable';

  const grade: ConditionScoreBreakdown['grade'] =
    score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  return {
    score,
    grade,
    penalties,
    componentStatuses: {
      leftStick,
      rightStick,
      buttons,
      leftTrigger,
      rightTrigger,
      polling,
      vibration,
      battery,
    },
  };
}

export function buildDiagnosticReport(params: {
  controllerId: string;
  profile: ControllerProfile;
  durationSeconds?: number;
  sampleRateHz: number | null;
  leftStickDrift: StickDriftResult | null;
  rightStickDrift: StickDriftResult | null;
  leftStickTravel: StickTravelResult | null;
  rightStickTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  polling?: PollingStabilityResult | null;
  vibration: VibrationDiagnosticResult;
  battery?: NativeBatteryInfo | null;
  connectivity?: NativeConnectivityStats | null;
  language: Language;
}): ControllerDiagnosticReport {
  const {
    controllerId,
    profile,
    durationSeconds = 0,
    sampleRateHz,
    leftStickDrift,
    rightStickDrift,
    leftStickTravel,
    rightStickTravel,
    leftTrigger,
    rightTrigger,
    buttons,
    polling = null,
    vibration,
    battery = null,
    connectivity = null,
    language,
  } = params;

  const condition = computeConditionScore({
    profile,
    leftStickDrift,
    rightStickDrift,
    leftStickTravel,
    rightStickTravel,
    leftTrigger,
    rightTrigger,
    buttons,
    polling,
    vibration,
    battery,
    connectivity,
  });

  const findings = correlateFaults({
    leftStickDrift,
    rightStickDrift,
    leftStickTravel,
    rightStickTravel,
    leftTrigger,
    rightTrigger,
    buttons,
    polling,
    connectivity,
    language,
  });

  const notes: string[] = [];
  const es = language === 'es';
  if (!leftStickDrift || !rightStickDrift) {
    notes.push(
      es
        ? 'Ejecuta la prueba de drift con ambos sticks sueltos para completar la medición.'
        : 'Run the drift test with both sticks untouched to complete the measurement.'
    );
  }
  if (!battery || !battery.available) {
    notes.push(
      battery?.note ??
        (es
          ? 'Batería no disponible mediante este protocolo.'
          : 'Battery unavailable via this protocol.')
    );
  }

  const hasConfirmedFault = findings.some((f) => f.classification === 'confirmed_fault');
  const hasAnyTest = Boolean(
    leftStickDrift || rightStickDrift || leftStickTravel || (buttons && buttons.testedCount > 0)
  );

  let overallStatus: ControllerDiagnosticReport['overallStatus'] = 'healthy';
  if (hasConfirmedFault || condition.score < 60) {
    overallStatus = 'issue_detected';
  } else if (!hasAnyTest) {
    overallStatus = 'incomplete';
  } else if (findings.length > 0 || condition.score < 90) {
    overallStatus = 'attention';
  }

  return {
    id: `${profile.modelId}-${Date.now()}`,
    evoVersion: EVO_LAB_VERSION,
    controllerId,
    durationSeconds,
    profile,
    measuredAtIso: new Date().toISOString(),
    sampleRateHz,
    condition,
    leftStickDrift,
    rightStickDrift,
    leftStickTravel,
    rightStickTravel,
    leftTrigger,
    rightTrigger,
    buttons,
    polling,
    vibration,
    battery,
    connectivity,
    findings,
    overallStatus,
    notes,
  };
}

export function compareDiagnosticReports(
  previous: ControllerDiagnosticReport,
  current: ControllerDiagnosticReport,
  language: Language
): ReportComparison {
  const es = language === 'es';
  const scoreDelta = current.condition.score - previous.condition.score;
  const leftDriftDelta =
    previous.leftStickDrift && current.leftStickDrift
      ? Number((current.leftStickDrift.maxOffset - previous.leftStickDrift.maxOffset).toFixed(4))
      : null;
  const rightDriftDelta =
    previous.rightStickDrift && current.rightStickDrift
      ? Number((current.rightStickDrift.maxOffset - previous.rightStickDrift.maxOffset).toFixed(4))
      : null;
  const leftCircularityDelta =
    previous.leftStickTravel && current.leftStickTravel
      ? Number(
          (
            current.leftStickTravel.circularityErrorPct -
            previous.leftStickTravel.circularityErrorPct
          ).toFixed(1)
        )
      : null;
  const rightCircularityDelta =
    previous.rightStickTravel && current.rightStickTravel
      ? Number(
          (
            current.rightStickTravel.circularityErrorPct -
            previous.rightStickTravel.circularityErrorPct
          ).toFixed(1)
        )
      : null;
  const jitterDeltaMs =
    previous.polling && current.polling
      ? Number((current.polling.jitterMs - previous.polling.jitterMs).toFixed(2))
      : null;
  const prevChatter = previous.buttons?.chatterIndices.length ?? 0;
  const currChatter = current.buttons?.chatterIndices.length ?? 0;
  const chatterDelta = currChatter - prevChatter;

  const summaryLines: string[] = [
    es
      ? `Puntuación: ${previous.condition.score} → ${current.condition.score} (${scoreDelta >= 0 ? '+' : ''}${scoreDelta})`
      : `Score: ${previous.condition.score} -> ${current.condition.score} (${scoreDelta >= 0 ? '+' : ''}${scoreDelta})`,
  ];
  if (leftDriftDelta !== null) {
    summaryLines.push(`LS Drift Δ: ${leftDriftDelta >= 0 ? '+' : ''}${leftDriftDelta}`);
  }
  if (rightDriftDelta !== null) {
    summaryLines.push(`RS Drift Δ: ${rightDriftDelta >= 0 ? '+' : ''}${rightDriftDelta}`);
  }

  return {
    previousId: previous.id,
    currentId: current.id,
    scoreDelta,
    leftDriftDelta,
    rightDriftDelta,
    leftCircularityDelta,
    rightCircularityDelta,
    jitterDeltaMs,
    chatterDelta,
    summaryLines,
  };
}

export function formatControllerReportMarkdown(
  report: ControllerDiagnosticReport,
  language: Language
): string {
  const es = language === 'es';
  const lines: string[] = [
    `# EVO Controller Lab v${report.evoVersion} — ${es ? 'Informe Técnico' : 'Technical Report'}`,
    '',
    `- **${es ? 'Modelo' : 'Model'}:** ${report.profile.modelName}`,
    `- **${es ? 'Fabricante' : 'Manufacturer'}:** ${report.profile.manufacturer}`,
    `- **VID / PID:** ${report.profile.vendorId ?? 'N/D'} / ${report.profile.productId ?? 'N/D'}`,
    `- **${es ? 'Protocolo' : 'Protocol'}:** ${report.profile.protocol} (${report.profile.protocolSource})`,
    `- **${es ? 'Fecha' : 'Timestamp'}:** ${report.measuredAtIso}`,
    `- **${es ? 'Duración sesión' : 'Duration'}:** ${report.durationSeconds}s`,
    `- **${es ? 'Puntuación de condición' : 'Condition score'}:** ${report.condition.score}/100 (${report.condition.grade})`,
    `- **${es ? 'Estado general' : 'Overall status'}:** ${report.overallStatus.toUpperCase()}`,
    '',
    `## ${es ? 'Sticks (Drift, Jitter y Deadzone)' : 'Sticks (Drift, Jitter & Deadzone)'}`,
    `- **LS:** ${
      report.leftStickDrift
        ? `${report.leftStickDrift.centerQuality} | mean=${report.leftStickDrift.meanOffset} | max=${report.leftStickDrift.maxOffset} | jitter=${report.leftStickDrift.jitterStdDev} | deadzone=${report.leftStickDrift.recommendedDeadzonePct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    `- **RS:** ${
      report.rightStickDrift
        ? `${report.rightStickDrift.centerQuality} | mean=${report.rightStickDrift.meanOffset} | max=${report.rightStickDrift.maxOffset} | jitter=${report.rightStickDrift.jitterStdDev} | deadzone=${report.rightStickDrift.recommendedDeadzonePct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    '',
    `## ${es ? 'Recorrido y Circularidad' : 'Travel & Circularity'}`,
    `- **LS:** ${
      report.leftStickTravel
        ? `reach=${report.leftStickTravel.maxReach} | coverage=${report.leftStickTravel.coveragePct}% | err=${report.leftStickTravel.circularityErrorPct}% | asym=${report.leftStickTravel.xyAsymmetryPct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    `- **RS:** ${
      report.rightStickTravel
        ? `reach=${report.rightStickTravel.maxReach} | coverage=${report.rightStickTravel.coveragePct}% | err=${report.rightStickTravel.circularityErrorPct}% | asym=${report.rightStickTravel.xyAsymmetryPct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    '',
    `## ${es ? 'Polling, Latencia de Software y Conectividad' : 'Polling, Software Timing & Connectivity'}`,
    `- **Polling:** ${
      report.polling && report.polling.sampleCount > 0
        ? `${report.polling.effectiveHz} Hz | med=${report.polling.medianIntervalMs}ms | p95=${report.polling.p95IntervalMs}ms | p99=${report.polling.p99IntervalMs}ms | jitter=${report.polling.jitterMs}ms`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    `- **${es ? 'Batería' : 'Battery'}:** ${report.battery?.available ? report.battery.levelLabel : report.battery?.note ?? 'N/D'}`,
    '',
    `## ${es ? 'Botones, Gatillos y Vibración' : 'Buttons, Triggers & Rumble'}`,
    `- **${es ? 'Botones probados' : 'Buttons tested'}:** ${
      report.buttons ? `${report.buttons.testedCount}/${report.buttons.totalCount}` : 'N/D'
    }`,
    `- **LT / L2:** ${
      report.leftTrigger
        ? `${report.leftTrigger.isAnalog ? 'Analog' : 'Digital'} (${report.leftTrigger.minSeen}..${report.leftTrigger.maxSeen}, linErr=${report.leftTrigger.linearityErrorPct}%)`
        : 'N/D'
    }`,
    `- **RT / R2:** ${
      report.rightTrigger
        ? `${report.rightTrigger.isAnalog ? 'Analog' : 'Digital'} (${report.rightTrigger.minSeen}..${report.rightTrigger.maxSeen}, linErr=${report.rightTrigger.linearityErrorPct}%)`
        : 'N/D'
    }`,
    `- **${es ? 'Vibración' : 'Vibration'}:** ${report.vibration.note}`,
  ];

  if (report.findings.length > 0) {
    lines.push(
      '',
      `## ${es ? 'Fallas y Hallazgos Correlacionados' : 'Correlated Faults & Findings'}`,
      ...report.findings.map(
        (f) => `- **[${f.classification.toUpperCase()} · ${f.confidence}]** ${f.symptom} — *${f.possibleFix}*`
      )
    );
  }

  if (report.notes.length > 0) {
    lines.push('', `## ${es ? 'Observaciones' : 'Notes'}`, ...report.notes.map((n) => `- ${n}`));
  }

  return lines.join('\n');
}

export function loadSavedControllerReports(
  storage?: StorageLike | null
): Record<string, ControllerDiagnosticReport> {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return {};
  try {
    const raw = store.getItem(REPORTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, ControllerDiagnosticReport>;
  } catch {
    return {};
  }
}

export function loadControllerReportHistory(
  controllerId: string,
  storage?: StorageLike | null
): ControllerDiagnosticReport[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, ControllerDiagnosticReport[]>;
    return Array.isArray(parsed?.[controllerId]) ? parsed[controllerId] : [];
  } catch {
    return [];
  }
}

export function saveControllerReport(
  report: ControllerDiagnosticReport,
  storage?: StorageLike | null
): Record<string, ControllerDiagnosticReport> {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  const current = loadSavedControllerReports(store);
  const next = {
    ...current,
    [report.controllerId]: report,
  };
  if (store) {
    try {
      store.setItem(REPORTS_STORAGE_KEY, JSON.stringify(next));
      const rawHist = store.getItem(HISTORY_STORAGE_KEY);
      const histMap = rawHist
        ? (JSON.parse(rawHist) as Record<string, ControllerDiagnosticReport[]>)
        : {};
      const prevList = Array.isArray(histMap[report.controllerId])
        ? histMap[report.controllerId]
        : [];
      histMap[report.controllerId] = [report, ...prevList].slice(0, 20);
      store.setItem(HISTORY_STORAGE_KEY, JSON.stringify(histMap));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export interface UnifiedControllerInput {
  key: string;
  source: 'native' | 'browser';
  browserIndex: number | null;
  id: string;
  mapping: string;
  connected: boolean;
  timestamp: number;
  nativeTimestampUs?: number;
  packetNumber?: number | null;
  buttons: Array<{ pressed: boolean; value: number }>;
  axes: number[];
  hasVibration: boolean;
  nativeDevice?: NativeWindowsControllerDevice;
}

/**
 * Merges Native Windows HID/XInput devices with Web Gamepad API snapshots without
 * discarding secondary controllers or duplicating the same physical device.
 */
export function mergeControllerSources(
  nativeDevices: readonly NativeWindowsControllerDevice[],
  nativeStates: Readonly<Record<string, NativeControllerState>>,
  browserSnapshots: readonly UnifiedControllerInput[]
): UnifiedControllerInput[] {
  const result: UnifiedControllerInput[] = [];
  const consumedBrowserKeys = new Set<string>();

  for (const dev of nativeDevices) {
    if (!dev.readable) continue;

    // Find matching browser snapshot (by VID/PID or model name) in case we need fallback live inputs or rumble
    const matchingBrowser = browserSnapshots.find((b) => {
      if (consumedBrowserKeys.has(b.key)) return false;
      const bIds = extractHardwareIds(b.id);
      if (dev.vendorId && dev.productId && bIds.vendorId && bIds.productId) {
        return bIds.vendorId === dev.vendorId && bIds.productId === dev.productId;
      }
      const matched = matchNativeWindowsController(b.id, [dev]);
      return Boolean(matched);
    });

    if (matchingBrowser) {
      consumedBrowserKeys.add(matchingBrowser.key);
    }

    const st = nativeStates[dev.id];
    const useBrowserLive = !st && Boolean(matchingBrowser);

    result.push({
      key: `native-${dev.id}`,
      source: 'native',
      browserIndex: matchingBrowser?.browserIndex ?? null,
      id: `${dev.modelName} (${dev.vendorId ?? 'HID'}:${dev.productId ?? '0000'})`,
      mapping: 'standard',
      connected: st ? st.connected : true,
      timestamp: st ? st.timestampMs : matchingBrowser?.timestamp ?? 0,
      nativeTimestampUs: st?.nativeTimestampUs,
      packetNumber: st?.packetNumber ?? null,
      buttons: st
        ? st.buttons
        : useBrowserLive && matchingBrowser
          ? matchingBrowser.buttons
          : Array.from({ length: Math.max(17, dev.buttonCount) }, () => ({
              pressed: false,
              value: 0,
            })),
      axes: st
        ? st.axes
        : useBrowserLive && matchingBrowser
          ? matchingBrowser.axes
          : [0, 0, 0, 0],
      hasVibration: dev.supportsRumble || Boolean(matchingBrowser?.hasVibration),
      nativeDevice: dev,
    });
  }

  for (const b of browserSnapshots) {
    if (!consumedBrowserKeys.has(b.key)) {
      result.push(b);
    }
  }

  return result;
}
