import { Language } from '../types/evo';
import { NativeWindowsControllerDevice } from '../types/platform';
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

export interface ControllerHardwareIds {
  vendorId: string | null;
  productId: string | null;
}

export interface ControllerCapabilities {
  standardMapping: boolean;
  analogTriggers: boolean;
  rumble: boolean;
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
}

export interface StickDriftResult {
  sampleCount: number;
  meanOffset: number;
  maxOffset: number;
  lastX: number;
  lastY: number;
  recommendedDeadzonePct: number;
  driftDetected: boolean;
  centerQuality: 'optimal' | 'minor_offset' | 'drift_detected';
}

export interface StickTravelResult {
  sampleCount: number;
  maxReach: number;
  meanOuterReach: number;
  circularityErrorPct: number;
  sectorsVisited: number;
  totalSectors: number;
  coveragePct: number;
  sectorPeaks: number[];
}

export interface TriggerReadingResult {
  minSeen: number;
  maxSeen: number;
  restingOffset: number;
  isAnalog: boolean;
  distinctLevels: number;
}

export interface ButtonDiagnosticResult {
  totalCount: number;
  testedCount: number;
  stuckIndices: number[];
  chatterIndices: number[];
  untestedIndices: number[];
}

export interface VibrationDiagnosticResult {
  supported: boolean;
  tested: boolean;
  passed: boolean | null;
  note: string;
}

export interface ControllerDiagnosticReport {
  id: string;
  controllerId: string;
  profile: ControllerProfile;
  measuredAtIso: string;
  sampleRateHz: number | null;
  leftStickDrift: StickDriftResult | null;
  rightStickDrift: StickDriftResult | null;
  leftStickTravel: StickTravelResult | null;
  rightStickTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  vibration: VibrationDiagnosticResult;
  overallStatus: 'healthy' | 'attention' | 'issue_detected' | 'incomplete';
  notes: string[];
}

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
    validationNoteEs: 'Mapeo estándar, gatillos analógicos y vibración dual.',
    validationNoteEn: 'Standard mapping, analog triggers, and dual rumble.',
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
    protocols: 'HID / DirectInput',
    validationNoteEs: 'Requiere driver compatible en Windows; rumble varía según driver.',
    validationNoteEn: 'Requires compatible Windows driver; rumble varies by driver.',
  },
  {
    modelId: 'ps4',
    label: 'PlayStation 4 (DualShock 4)',
    family: 'playstation',
    protocols: 'HID / DirectInput',
    validationNoteEs: 'Mapeo estándar en WebView2; giroscopio y panel táctil no expuestos por Gamepad API.',
    validationNoteEn: 'Standard mapping in WebView2; gyro and touchpad are not exposed by Gamepad API.',
  },
  {
    modelId: 'ps5',
    label: 'PlayStation 5 (DualSense)',
    family: 'playstation',
    protocols: 'HID / DirectInput',
    validationNoteEs: 'Gatillos adaptativos y háptica avanzada requieren HID nativo; rumble básico vía Gamepad API.',
    validationNoteEn: 'Adaptive triggers and advanced haptics require native HID; basic rumble via Gamepad API.',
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

  if (
    vendorId === '045E' ||
    lower.includes('xbox') ||
    lower.includes('xinput')
  ) {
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
    } else if (
      productId === '02D1' ||
      productId === '02DD' ||
      productId === '02E3' ||
      productId === '02EA' ||
      productId === '02FD' ||
      productId === '0B00' ||
      productId === '0B0A' ||
      lower.includes('xbox one') ||
      lower.includes('xbox wireless')
    ) {
      modelId = 'xbox-one';
      modelName = 'Xbox One Controller';
    } else {
      modelId = 'xbox-one';
      modelName = 'Xbox Controller';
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
    if (
      productId === '0CE6' ||
      productId === '0DF2' ||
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
      modelId = 'ps4';
      modelName = 'PlayStation Controller';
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
      gyroExposed: false,
      touchpadExposed: false,
    },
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
      recommendedDeadzonePct: 5,
      driftDetected: false,
      centerQuality: 'optimal',
    };
  }

  let sum = 0;
  let maxOffset = 0;
  for (const s of samples) {
    const r = Math.hypot(s.x, s.y);
    sum += r;
    if (r > maxOffset) maxOffset = r;
  }
  const meanOffset = sum / samples.length;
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
  let maxReach = 0;

  for (const s of samples) {
    const r = Math.min(1.42, Math.hypot(s.x, s.y));
    if (r > maxReach) maxReach = r;
    if (r >= 0.25) {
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

  return {
    sampleCount: samples.length,
    maxReach: Number(maxReach.toFixed(3)),
    meanOuterReach: Number(meanOuterReach.toFixed(3)),
    circularityErrorPct: Number(circularityErrorPct.toFixed(1)),
    sectorsVisited,
    totalSectors,
    coveragePct: Math.round((sectorsVisited / totalSectors) * 100),
    sectorPeaks: sectorPeaks.map((v) => Number(v.toFixed(3))),
  };
}

export function evaluateTriggerChannel(samples: readonly number[]): TriggerReadingResult {
  if (samples.length === 0) {
    return {
      minSeen: 0,
      maxSeen: 0,
      restingOffset: 0,
      isAnalog: false,
      distinctLevels: 0,
    };
  }
  let minSeen = 1;
  let maxSeen = 0;
  const buckets = new Set<number>();
  for (const val of samples) {
    const clamped = Math.max(0, Math.min(1, val));
    if (clamped < minSeen) minSeen = clamped;
    if (clamped > maxSeen) maxSeen = clamped;
    buckets.add(Math.round(clamped * 20));
  }
  const hasIntermediate = samples.some((val) => val > 0.03 && val < 0.97);
  return {
    minSeen: Number(minSeen.toFixed(3)),
    maxSeen: Number(maxSeen.toFixed(3)),
    restingOffset: Number(samples[0].toFixed(3)),
    isAnalog: hasIntermediate || buckets.size > 3,
    distinctLevels: buckets.size,
  };
}

export function evaluateButtonDiagnostics(params: {
  restingValues: readonly number[];
  pressedHistory: ReadonlySet<number>;
  chatterCounts: Readonly<Record<number, number>>;
  totalCount: number;
}): ButtonDiagnosticResult {
  const { restingValues, pressedHistory, chatterCounts, totalCount } = params;
  const stuckIndices: number[] = [];
  const chatterIndices: number[] = [];
  const untestedIndices: number[] = [];

  for (let i = 0; i < totalCount; i += 1) {
    if ((restingValues[i] ?? 0) > 0.5) {
      stuckIndices.push(i);
    }
    if ((chatterCounts[i] ?? 0) >= 2) {
      chatterIndices.push(i);
    }
    if (!pressedHistory.has(i)) {
      untestedIndices.push(i);
    }
  }

  return {
    totalCount,
    testedCount: pressedHistory.size,
    stuckIndices,
    chatterIndices,
    untestedIndices,
  };
}

export function buildDiagnosticReport(params: {
  controllerId: string;
  profile: ControllerProfile;
  sampleRateHz: number | null;
  leftStickDrift: StickDriftResult | null;
  rightStickDrift: StickDriftResult | null;
  leftStickTravel: StickTravelResult | null;
  rightStickTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
  vibration: VibrationDiagnosticResult;
  language: Language;
}): ControllerDiagnosticReport {
  const {
    controllerId,
    profile,
    sampleRateHz,
    leftStickDrift,
    rightStickDrift,
    leftStickTravel,
    rightStickTravel,
    leftTrigger,
    rightTrigger,
    buttons,
    vibration,
    language,
  } = params;

  const notes: string[] = [];
  const es = language === 'es';

  const hasDrift = Boolean(leftStickDrift?.driftDetected || rightStickDrift?.driftDetected);
  const hasStuckOrChatter = Boolean(
    (buttons?.stuckIndices.length ?? 0) > 0 || (buttons?.chatterIndices.length ?? 0) > 0
  );
  const hasMinorOffset = Boolean(
    leftStickDrift?.centerQuality === 'minor_offset' ||
      rightStickDrift?.centerQuality === 'minor_offset'
  );

  if (hasDrift) {
    notes.push(
      es
        ? 'Se detectó drift en reposo por encima del umbral recomendado (≥ 0.08).'
        : 'Resting stick drift detected above the recommended threshold (>= 0.08).'
    );
  }
  if (hasStuckOrChatter) {
    notes.push(
      es
        ? 'Se detectaron botones atascados en reposo o con rebote eléctrico rápido.'
        : 'Stuck buttons at rest or rapid electrical chatter detected.'
    );
  }
  if (!leftStickDrift || !rightStickDrift) {
    notes.push(
      es
        ? 'Ejecuta la prueba de drift con ambos sticks sueltos para completar la medición.'
        : 'Run the drift test with both sticks untouched to complete the measurement.'
    );
  }
  if (!profile.capabilities.rumble) {
    notes.push(
      es
        ? 'El navegador o controlador no expone vibrationActuator para pruebas de vibración.'
        : 'Browser or driver does not expose vibrationActuator for rumble testing.'
    );
  }

  let overallStatus: ControllerDiagnosticReport['overallStatus'] = 'healthy';
  if (hasDrift || hasStuckOrChatter) {
    overallStatus = 'issue_detected';
  } else if (!leftStickDrift && !rightStickDrift && !leftStickTravel && !buttons) {
    overallStatus = 'incomplete';
  } else if (hasMinorOffset || (buttons && buttons.testedCount === 0)) {
    overallStatus = 'attention';
  }

  return {
    id: `${profile.modelId}-${Date.now()}`,
    controllerId,
    profile,
    measuredAtIso: new Date().toISOString(),
    sampleRateHz,
    leftStickDrift,
    rightStickDrift,
    leftStickTravel,
    rightStickTravel,
    leftTrigger,
    rightTrigger,
    buttons,
    vibration,
    overallStatus,
    notes,
  };
}

export function formatControllerReportMarkdown(
  report: ControllerDiagnosticReport,
  language: Language
): string {
  const es = language === 'es';
  const lines: string[] = [
    `# EVO Controller Lab — ${es ? 'Informe Técnico' : 'Technical Report'}`,
    '',
    `- **${es ? 'Modelo' : 'Model'}:** ${report.profile.modelName}`,
    `- **${es ? 'Fabricante' : 'Manufacturer'}:** ${report.profile.manufacturer}`,
    `- **VID / PID:** ${report.profile.vendorId ?? 'N/D'} / ${report.profile.productId ?? 'N/D'}`,
    `- **${es ? 'Protocolo' : 'Protocol'}:** ${report.profile.protocol} (${report.profile.protocolSource})`,
    `- **${es ? 'Fecha' : 'Timestamp'}:** ${report.measuredAtIso}`,
    `- **${es ? 'Frecuencia muestreo' : 'Sampling rate'}:** ${report.sampleRateHz ? `${report.sampleRateHz} Hz` : 'N/D'}`,
    `- **${es ? 'Estado general' : 'Overall status'}:** ${report.overallStatus.toUpperCase()}`,
    '',
    `## ${es ? 'Sticks (Drift y Deadzone)' : 'Sticks (Drift & Deadzone)'}`,
    `- **LS:** ${
      report.leftStickDrift
        ? `${report.leftStickDrift.centerQuality} | mean=${report.leftStickDrift.meanOffset} | max=${report.leftStickDrift.maxOffset} | deadzone=${report.leftStickDrift.recommendedDeadzonePct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    `- **RS:** ${
      report.rightStickDrift
        ? `${report.rightStickDrift.centerQuality} | mean=${report.rightStickDrift.meanOffset} | max=${report.rightStickDrift.maxOffset} | deadzone=${report.rightStickDrift.recommendedDeadzonePct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    '',
    `## ${es ? 'Recorrido y Circularidad' : 'Travel & Circularity'}`,
    `- **LS:** ${
      report.leftStickTravel
        ? `reach=${report.leftStickTravel.maxReach} | coverage=${report.leftStickTravel.coveragePct}% | err=${report.leftStickTravel.circularityErrorPct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    `- **RS:** ${
      report.rightStickTravel
        ? `reach=${report.rightStickTravel.maxReach} | coverage=${report.rightStickTravel.coveragePct}% | err=${report.rightStickTravel.circularityErrorPct}%`
        : es
          ? 'No medido'
          : 'Not measured'
    }`,
    '',
    `## ${es ? 'Botones, Gatillos y Vibración' : 'Buttons, Triggers & Rumble'}`,
    `- **${es ? 'Botones probados' : 'Buttons tested'}:** ${
      report.buttons ? `${report.buttons.testedCount}/${report.buttons.totalCount}` : 'N/D'
    }`,
    `- **${es ? 'Botones atascados / rebote' : 'Stuck / chatter'}:** ${
      report.buttons
        ? `stuck=[${report.buttons.stuckIndices.join(', ')}] chatter=[${report.buttons.chatterIndices.join(', ')}]`
        : 'N/D'
    }`,
    `- **LT / L2:** ${
      report.leftTrigger
        ? `${report.leftTrigger.isAnalog ? 'Analog' : 'Digital'} (${report.leftTrigger.minSeen}..${report.leftTrigger.maxSeen})`
        : 'N/D'
    }`,
    `- **RT / R2:** ${
      report.rightTrigger
        ? `${report.rightTrigger.isAnalog ? 'Analog' : 'Digital'} (${report.rightTrigger.minSeen}..${report.rightTrigger.maxSeen})`
        : 'N/D'
    }`,
    `- **${es ? 'Vibración' : 'Vibration'}:** ${report.vibration.note}`,
  ];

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
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
