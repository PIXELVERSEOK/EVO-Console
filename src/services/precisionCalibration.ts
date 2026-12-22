import { StickSample } from './controllerLab';
import { StorageLike } from './storage';

export type StickSide = 'left' | 'right';
export type DeadzoneMode = 'circular' | 'axial' | 'custom';
export type ResponseCurveType = 'linear' | 'exponential' | 'progressive' | 'custom';
export type CalibrationPresetId =
  | 'original'
  | 'precision'
  | 'competitive'
  | 'smooth'
  | 'custom';

export type Guided360StageId =
  | 'rest'
  | 'horizontal'
  | 'vertical'
  | 'diagonals'
  | 'circle'
  | 'perimeter'
  | 'return_center';

export const GUIDED_360_STAGES: Array<{
  id: Guided360StageId;
  durationMs: number;
  titleEs: string;
  titleEn: string;
  instructionEs: string;
  instructionEn: string;
}> = [
  {
    id: 'rest',
    durationMs: 1800,
    titleEs: '1. Reposo inicial',
    titleEn: '1. Initial rest',
    instructionEs: 'Suelta el stick completamente sin tocarlo.',
    instructionEn: 'Leave the stick completely untouched.',
  },
  {
    id: 'horizontal',
    durationMs: 2200,
    titleEs: '2. Movimiento horizontal',
    titleEn: '2. Horizontal sweep',
    instructionEs: 'Mueve el stick de extremo izquierdo a extremo derecho.',
    instructionEn: 'Move the stick from full left to full right.',
  },
  {
    id: 'vertical',
    durationMs: 2200,
    titleEs: '3. Movimiento vertical',
    titleEn: '3. Vertical sweep',
    instructionEs: 'Mueve el stick de extremo superior a extremo inferior.',
    instructionEn: 'Move the stick from full top to full bottom.',
  },
  {
    id: 'diagonals',
    durationMs: 2400,
    titleEs: '4. Diagonales',
    titleEn: '4. Diagonals',
    instructionEs: 'Alcanza las cuatro esquinas diagonales.',
    instructionEn: 'Reach all four diagonal corners.',
  },
  {
    id: 'circle',
    durationMs: 3200,
    titleEs: '5. Giro circular completo',
    titleEn: '5. Full circular sweep',
    instructionEs: 'Realiza 2 giros completos suaves alrededor del borde.',
    instructionEn: 'Perform 2 smooth full rotations around the outer gate.',
  },
  {
    id: 'perimeter',
    durationMs: 2500,
    titleEs: '6. Recorrido por el borde',
    titleEn: '6. Outer perimeter',
    instructionEs: 'Mantén presión contra el anillo físico sin despegar.',
    instructionEn: 'Trace against the physical outer ring.',
  },
  {
    id: 'return_center',
    durationMs: 1500,
    titleEs: '7. Retorno al centro',
    titleEn: '7. Return to center',
    instructionEs: 'Suelta el stick y deja que vuelva solo al centro.',
    instructionEn: 'Release the stick and let it self-center.',
  },
];

export interface StickCalibrationConfig {
  enabled: boolean;
  centerX: number; // [-0.35, 0.35]
  centerY: number; // [-0.35, 0.35]
  deadzoneMode: DeadzoneMode;
  deadzonePct: number; // [0, 40]
  axialDeadzoneXPct: number; // [0, 40]
  axialDeadzoneYPct: number; // [0, 40]
  customDeadzoneInnerPct: number; // [0, 35]
  customDeadzoneOuterPct: number; // [0, 25]
  antiDeadzonePct: number; // [0, 25]
  sensitivityX: number; // [0.25, 2.5]
  sensitivityY: number; // [0.25, 2.5]
  asymmetryGainX: number; // [0.7, 1.4]
  asymmetryGainY: number; // [0.7, 1.4]
  curveType: ResponseCurveType;
  curveExponent: number; // [1.0, 3.5]
  customCurvePoints: [number, number, number, number]; // [0..1] at 25%, 50%, 75%, 100%
  jitterFilterStrength: number; // [0, 1] -> micro-delta threshold up to 0.025
  smoothingAlpha: number; // [0, 0.85] -> low-pass EMA
  invertX: boolean;
  invertY: boolean;
  outerLimitPct: number; // [50, 120]
}

export interface CalibrationFilterState {
  lastRawX: number;
  lastRawY: number;
  lastOutX: number;
  lastOutY: number;
  initialized: boolean;
}

export interface CalibrationPipelineOutput {
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  deltaX: number;
  deltaY: number;
  rawMagnitude: number;
  calibratedMagnitude: number;
  inDeadzone: boolean;
  saturated: boolean;
  nextState: CalibrationFilterState;
}

export interface ControllerCalibrationProfile {
  id: string;
  name: string;
  presetId: CalibrationPresetId;
  deviceIdentityKey: string;
  vendorId: string | null;
  productId: string | null;
  modelName: string;
  createdAtIso: string;
  updatedAtIso: string;
  left: StickCalibrationConfig;
  right: StickCalibrationConfig;
}

export interface Guided360Analysis {
  sampleCount: number;
  angularCoveragePct: number;
  sectorsVisited: number;
  totalSectors: number;
  uncoveredSectors: number[];
  sectorPeaks: number[];
  maxReach: number;
  minOuterReach: number;
  quadrantPeaks: [number, number, number, number];
  circularityErrorPct: number;
  continuityScorePct: number;
  jumpCount: number;
  saturationCount: number;
  xyAsymmetryPct: number;
  repeatabilityPct: number;
  effectiveResolutionSteps: number;
  deficientZones: string[];
  protocolNote: string;
}

const PROFILES_STORAGE_KEY = 'evo-precision-calibration-profiles-v1';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function createDefaultStickConfig(
  preset: CalibrationPresetId = 'original'
): StickCalibrationConfig {
  const base: StickCalibrationConfig = {
    enabled: preset !== 'original',
    centerX: 0,
    centerY: 0,
    deadzoneMode: 'circular',
    deadzonePct: 0,
    axialDeadzoneXPct: 0,
    axialDeadzoneYPct: 0,
    customDeadzoneInnerPct: 5,
    customDeadzoneOuterPct: 2,
    antiDeadzonePct: 0,
    sensitivityX: 1,
    sensitivityY: 1,
    asymmetryGainX: 1,
    asymmetryGainY: 1,
    curveType: 'linear',
    curveExponent: 1.4,
    customCurvePoints: [0.22, 0.5, 0.78, 1],
    jitterFilterStrength: 0,
    smoothingAlpha: 0,
    invertX: false,
    invertY: false,
    outerLimitPct: 100,
  };

  if (preset === 'precision') {
    return {
      ...base,
      enabled: true,
      deadzonePct: 6,
      curveType: 'progressive',
      curveExponent: 1.65,
      jitterFilterStrength: 0.25,
      smoothingAlpha: 0.18,
    };
  }
  if (preset === 'competitive') {
    return {
      ...base,
      enabled: true,
      deadzonePct: 4,
      antiDeadzonePct: 4,
      sensitivityX: 1.1,
      sensitivityY: 1.1,
      curveType: 'exponential',
      curveExponent: 1.35,
      jitterFilterStrength: 0.1,
      smoothingAlpha: 0,
    };
  }
  if (preset === 'smooth') {
    return {
      ...base,
      enabled: true,
      deadzonePct: 8,
      curveType: 'progressive',
      curveExponent: 2.0,
      jitterFilterStrength: 0.45,
      smoothingAlpha: 0.35,
    };
  }
  return base;
}

export function createInitialFilterState(): CalibrationFilterState {
  return {
    lastRawX: 0,
    lastRawY: 0,
    lastOutX: 0,
    lastOutY: 0,
    initialized: false,
  };
}

/**
 * Evaluates normalized response curve f(t) in [0, 1] -> [0, 1].
 */
export function evaluateResponseCurve(
  t: number,
  curveType: ResponseCurveType,
  exponent: number,
  customPoints: readonly [number, number, number, number]
): number {
  const u = clamp(t, 0, 1);
  if (u === 0) return 0;
  if (curveType === 'linear') return u;
  if (curveType === 'exponential') {
    return Math.pow(u, clamp(exponent, 1.0, 3.5));
  }
  if (curveType === 'progressive') {
    // Smooth S-blend: finer low-end precision + fast outer ramp
    const exp = clamp(exponent, 1.0, 3.5);
    const blend = 0.35 * u + 0.65 * Math.pow(u, exp);
    return clamp(blend, 0, 1);
  }
  // Custom piecewise linear across (0,0) -> (0.25,p0) -> (0.5,p1) -> (0.75,p2) -> (1,p3)
  const anchors: Array<[number, number]> = [
    [0, 0],
    [0.25, clamp(customPoints[0], 0, 1)],
    [0.5, clamp(customPoints[1], 0, 1)],
    [0.75, clamp(customPoints[2], 0, 1)],
    [1, clamp(customPoints[3], 0, 1)],
  ];
  for (let i = 1; i < anchors.length; i += 1) {
    const [x0, y0] = anchors[i - 1];
    const [x1, y1] = anchors[i];
    if (u <= x1) {
      const localT = (u - x0) / (x1 - x0);
      return clamp(y0 + localT * (y1 - y0), 0, 1);
    }
  }
  return anchors[4][1];
}

/**
 * Deterministic stick calibration pipeline:
 * RAW INPUT -> CENTER CORRECTION -> NORMALIZATION -> ASYMMETRY CORRECTION ->
 * DEADZONE -> RESPONSE CURVE -> FILTER -> OUTPUT CLAMP.
 * Always preserves raw input and never mutates input config.
 */
export function runCalibrationPipeline(
  rawX: number,
  rawY: number,
  config: StickCalibrationConfig,
  prevState?: CalibrationFilterState
): CalibrationPipelineOutput {
  const rx = clamp(rawX, -1, 1);
  const ry = clamp(rawY, -1, 1);
  const rawMagnitude = Math.hypot(rx, ry);

  if (!config.enabled) {
    return {
      rawX: rx,
      rawY: ry,
      x: rx,
      y: ry,
      deltaX: 0,
      deltaY: 0,
      rawMagnitude: Number(rawMagnitude.toFixed(4)),
      calibratedMagnitude: Number(rawMagnitude.toFixed(4)),
      inDeadzone: false,
      saturated: Math.abs(rx) >= 0.999 || Math.abs(ry) >= 0.999,
      nextState: {
        lastRawX: rx,
        lastRawY: ry,
        lastOutX: rx,
        lastOutY: ry,
        initialized: true,
      },
    };
  }

  // 1. Center correction & inversion
  const cx = clamp(config.centerX, -0.35, 0.35);
  const cy = clamp(config.centerY, -0.35, 0.35);
  let x = (rx - cx) * (config.invertX ? -1 : 1);
  let y = (ry - cy) * (config.invertY ? -1 : 1);

  // 2. Normalization for remaining span after center shift
  const normSpanX = x >= 0 ? Math.max(0.2, 1 - cx) : Math.max(0.2, 1 + cx);
  const normSpanY = y >= 0 ? Math.max(0.2, 1 - cy) : Math.max(0.2, 1 + cy);
  x = clamp(x / normSpanX, -1.25, 1.25);
  y = clamp(y / normSpanY, -1.25, 1.25);

  // 3. Asymmetry & sensitivity scaling
  x *= clamp(config.asymmetryGainX, 0.7, 1.4) * clamp(config.sensitivityX, 0.25, 2.5);
  y *= clamp(config.asymmetryGainY, 0.7, 1.4) * clamp(config.sensitivityY, 0.25, 2.5);

  // 4. Deadzone + Anti-deadzone + 5. Response curve
  let inDeadzone = false;
  const antiDz = clamp(config.antiDeadzonePct / 100, 0, 0.25);

  if (config.deadzoneMode === 'axial') {
    const dzX = clamp(config.axialDeadzoneXPct / 100, 0, 0.4);
    const dzY = clamp(config.axialDeadzoneYPct / 100, 0, 0.4);

    const mapAxis = (val: number, dz: number): number => {
      const av = Math.abs(val);
      if (av <= dz) return 0;
      const rescaled = clamp((av - dz) / Math.max(0.05, 1 - dz), 0, 1);
      const curved = evaluateResponseCurve(
        rescaled,
        config.curveType,
        config.curveExponent,
        config.customCurvePoints
      );
      const boosted = curved > 0 ? antiDz + curved * (1 - antiDz) : 0;
      return Math.sign(val) * boosted;
    };

    x = mapAxis(x, dzX);
    y = mapAxis(y, dzY);
    inDeadzone = x === 0 && y === 0;
  } else {
    const innerDz =
      config.deadzoneMode === 'custom'
        ? clamp(config.customDeadzoneInnerPct / 100, 0, 0.35)
        : clamp(config.deadzonePct / 100, 0, 0.4);
    const outerDz =
      config.deadzoneMode === 'custom'
        ? clamp(config.customDeadzoneOuterPct / 100, 0, 0.25)
        : 0;

    const r = Math.hypot(x, y);
    if (r <= innerDz || r === 0) {
      x = 0;
      y = 0;
      inDeadzone = true;
    } else {
      const activeSpan = Math.max(0.08, 1 - innerDz - outerDz);
      const rescaled = clamp((r - innerDz) / activeSpan, 0, 1);
      const curved = evaluateResponseCurve(
        rescaled,
        config.curveType,
        config.curveExponent,
        config.customCurvePoints
      );
      const boosted = antiDz + curved * (1 - antiDz);
      const scale = boosted / r;
      x *= scale;
      y *= scale;
    }
  }

  // 6. Jitter filter + low-pass EMA smoothing (zero allocation)
  const state = prevState ?? createInitialFilterState();
  if (state.initialized) {
    const jitterThreshold = clamp(config.jitterFilterStrength, 0, 1) * 0.025;
    if (jitterThreshold > 0 && Math.hypot(x - state.lastOutX, y - state.lastOutY) < jitterThreshold) {
      x = state.lastOutX;
      y = state.lastOutY;
    }
    const alpha = clamp(config.smoothingAlpha, 0, 0.85);
    if (alpha > 0) {
      x = alpha * state.lastOutX + (1 - alpha) * x;
      y = alpha * state.lastOutY + (1 - alpha) * y;
    }
  }

  // 7. Outer limit & final clamp [-1, 1]
  const limit = clamp(config.outerLimitPct / 100, 0.5, 1.2);
  x = Number(clamp(x * limit, -1, 1).toFixed(4));
  y = Number(clamp(y * limit, -1, 1).toFixed(4));

  const calibratedMagnitude = Math.hypot(x, y);
  const saturated =
    calibratedMagnitude >= 0.999 || Math.abs(x) >= 0.999 || Math.abs(y) >= 0.999;

  return {
    rawX: rx,
    rawY: ry,
    x,
    y,
    deltaX: Number((x - rx).toFixed(4)),
    deltaY: Number((y - ry).toFixed(4)),
    rawMagnitude: Number(rawMagnitude.toFixed(4)),
    calibratedMagnitude: Number(calibratedMagnitude.toFixed(4)),
    inDeadzone,
    saturated,
    nextState: {
      lastRawX: rx,
      lastRawY: ry,
      lastOutX: x,
      lastOutY: y,
      initialized: true,
    },
  };
}

export function evaluateGuided360Analysis(
  samples: readonly StickSample[],
  protocolLabel = 'XInput / HID'
): Guided360Analysis {
  const totalSectors = 36;
  const sectorPeaks = Array.from({ length: totalSectors }, () => 0);
  const quadrantPeaks: [number, number, number, number] = [0, 0, 0, 0];
  let maxReach = 0;
  let maxAbsX = 0;
  let maxAbsY = 0;
  let jumpCount = 0;
  let saturationCount = 0;
  const uniqueSteps = new Set<string>();
  const sectorSamples: number[][] = Array.from({ length: totalSectors }, () => []);

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    maxAbsX = Math.max(maxAbsX, Math.abs(s.x));
    maxAbsY = Math.max(maxAbsY, Math.abs(s.y));
    uniqueSteps.add(`${Math.round(s.x * 100)},${Math.round(s.y * 100)}`);
    if (Math.abs(s.x) >= 0.995 || Math.abs(s.y) >= 0.995) {
      saturationCount += 1;
    }

    const r = Math.min(1.42, Math.hypot(s.x, s.y));
    if (r > maxReach) maxReach = r;

    if (i > 0) {
      const prev = samples[i - 1];
      if (Math.hypot(s.x - prev.x, s.y - prev.y) > 0.35) {
        jumpCount += 1;
      }
    }

    if (r >= 0.35) {
      const q = s.x >= 0 ? (s.y <= 0 ? 0 : 3) : s.y <= 0 ? 1 : 2;
      quadrantPeaks[q] = Math.max(quadrantPeaks[q], r);

      const angle = Math.atan2(s.y, s.x);
      const normAngle = angle < 0 ? angle + Math.PI * 2 : angle;
      const sector = Math.min(
        totalSectors - 1,
        Math.floor((normAngle / (Math.PI * 2)) * totalSectors)
      );
      sectorSamples[sector].push(r);
      if (r > sectorPeaks[sector]) {
        sectorPeaks[sector] = r;
      }
    }
  }

  const uncoveredSectors: number[] = [];
  const activePeaks: number[] = [];
  for (let i = 0; i < totalSectors; i += 1) {
    if (sectorPeaks[i] >= 0.55) {
      activePeaks.push(sectorPeaks[i]);
    } else {
      uncoveredSectors.push(i);
    }
  }

  const sectorsVisited = activePeaks.length;
  const minOuterReach = activePeaks.length > 0 ? Math.min(...activePeaks) : 0;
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
  const continuityScorePct =
    samples.length > 1
      ? Math.max(0, Math.round((1 - jumpCount / Math.max(1, samples.length * 0.1)) * 100))
      : 100;

  // Repeatability across sectors with >=2 samples
  const spreadList: number[] = [];
  for (const list of sectorSamples) {
    if (list.length >= 2) {
      spreadList.push(Math.max(...list) - Math.min(...list));
    }
  }
  const repeatabilityPct =
    spreadList.length > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              (1 - spreadList.reduce((a, b) => a + b, 0) / spreadList.length) * 100
            )
          )
        )
      : 100;

  const deficientZones: string[] = [];
  if (uncoveredSectors.length > 0) {
    deficientZones.push(`${uncoveredSectors.length} sectores sin cobertura completa`);
  }
  if (quadrantPeaks.some((q) => q > 0 && q < 0.85)) {
    deficientZones.push('Cuadrante con recorrido reducido (<0.85)');
  }
  if (jumpCount > 2) {
    deficientZones.push(`${jumpCount} saltos bruscos detectados`);
  }

  return {
    sampleCount: samples.length,
    angularCoveragePct: Math.round((sectorsVisited / totalSectors) * 100),
    sectorsVisited,
    totalSectors,
    uncoveredSectors,
    sectorPeaks: sectorPeaks.map((v) => Number(v.toFixed(3))),
    maxReach: Number(maxReach.toFixed(3)),
    minOuterReach: Number(minOuterReach.toFixed(3)),
    quadrantPeaks: quadrantPeaks.map((v) => Number(v.toFixed(3))) as [
      number,
      number,
      number,
      number,
    ],
    circularityErrorPct: Number(circularityErrorPct.toFixed(1)),
    continuityScorePct,
    jumpCount,
    saturationCount,
    xyAsymmetryPct: Number(xyAsymmetryPct.toFixed(1)),
    repeatabilityPct,
    effectiveResolutionSteps: uniqueSteps.size,
    deficientZones,
    protocolNote: `Nota técnica: los bordes cuadrados o circulares dependen del anillo físico del mando y de ${protocolLabel}; la circularidad perfecta no es obligatoria en todos los modelos.`,
  };
}

export function buildDeviceIdentityKey(params: {
  vendorId: string | null;
  productId: string | null;
  modelId: string;
  instanceId?: string | null;
}): string {
  const vid = params.vendorId ?? 'NO_VID';
  const pid = params.productId ?? 'NO_PID';
  return `${vid}:${pid}:${params.modelId}`;
}

export function loadCalibrationProfiles(
  deviceIdentityKey: string,
  storage?: StorageLike | null
): ControllerCalibrationProfile[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is ControllerCalibrationProfile =>
        Boolean(p) &&
        typeof p === 'object' &&
        (p as ControllerCalibrationProfile).deviceIdentityKey === deviceIdentityKey
    );
  } catch {
    return [];
  }
}

export function saveCalibrationProfile(
  profile: ControllerCalibrationProfile,
  storage?: StorageLike | null
): ControllerCalibrationProfile[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  let all: ControllerCalibrationProfile[] = [];
  if (store) {
    try {
      const raw = store.getItem(PROFILES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) all = parsed as ControllerCalibrationProfile[];
      }
    } catch {
      all = [];
    }
  }
  const idx = all.findIndex((p) => p.id === profile.id);
  if (idx >= 0) {
    all[idx] = profile;
  } else {
    all.unshift(profile);
  }
  if (store) {
    try {
      store.setItem(PROFILES_STORAGE_KEY, JSON.stringify(all.slice(0, 40)));
    } catch {
      // Ignore quota errors
    }
  }
  return all.filter((p) => p.deviceIdentityKey === profile.deviceIdentityKey);
}

export function deleteCalibrationProfile(
  profileId: string,
  deviceIdentityKey: string,
  storage?: StorageLike | null
): ControllerCalibrationProfile[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ControllerCalibrationProfile[];
    const next = parsed.filter((p) => p.id !== profileId);
    store.setItem(PROFILES_STORAGE_KEY, JSON.stringify(next));
    return next.filter((p) => p.deviceIdentityKey === deviceIdentityKey);
  } catch {
    return [];
  }
}

export function parseImportedCalibrationProfile(
  jsonText: string,
  targetDeviceKey: string,
  targetVendorId: string | null,
  targetProductId: string | null,
  targetModelName: string
): ControllerCalibrationProfile {
  const parsed = JSON.parse(jsonText) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El archivo de perfil no tiene un formato JSON válido.');
  }
  const obj = parsed as Partial<ControllerCalibrationProfile>;
  if (!obj.left || !obj.right || typeof obj.name !== 'string') {
    throw new Error('El perfil importado no contiene configuraciones válidas de sticks.');
  }
  if (
    obj.vendorId &&
    targetVendorId &&
    (obj.vendorId !== targetVendorId || obj.productId !== targetProductId)
  ) {
    throw new Error(
      `El perfil pertenece a ${obj.vendorId}:${obj.productId} y no coincide con este mando (${targetVendorId}:${targetProductId}).`
    );
  }
  const now = new Date().toISOString();
  return {
    id: `imported-${Date.now()}`,
    name: obj.name.trim() || 'Imported Profile',
    presetId: 'custom',
    deviceIdentityKey: targetDeviceKey,
    vendorId: targetVendorId,
    productId: targetProductId,
    modelName: targetModelName,
    createdAtIso: now,
    updatedAtIso: now,
    left: { ...createDefaultStickConfig('custom'), ...obj.left },
    right: { ...createDefaultStickConfig('custom'), ...obj.right },
  };
}
