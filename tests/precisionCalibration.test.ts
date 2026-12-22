import assert from 'node:assert/strict';
import {
  buildDeviceIdentityKey,
  createDefaultStickConfig,
  createInitialFilterState,
  deleteCalibrationProfile,
  evaluateGuided360Analysis,
  evaluateResponseCurve,
  loadCalibrationProfiles,
  parseImportedCalibrationProfile,
  runCalibrationPipeline,
  saveCalibrationProfile,
} from '../src/services/precisionCalibration.ts';
import type { StorageLike } from '../src/services/storage.ts';

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test('Original preset preserves raw coordinates without modification', () => {
  const cfg = createDefaultStickConfig('original');
  const out = runCalibrationPipeline(0.42, -0.73, cfg);
  assert.equal(out.x, 0.42);
  assert.equal(out.y, -0.73);
  assert.equal(out.deltaX, 0);
  assert.equal(out.deltaY, 0);
});

test('Center correction + normalization recenters offset stick and reaches full outer bound', () => {
  const cfg = {
    ...createDefaultStickConfig('custom'),
    enabled: true,
    centerX: 0.1,
    centerY: -0.05,
    deadzonePct: 0,
  };
  const centered = runCalibrationPipeline(0.1, -0.05, cfg);
  assert.equal(centered.x, 0);
  assert.equal(centered.y, 0);

  const fullRight = runCalibrationPipeline(1.0, -0.05, cfg);
  assert.ok(fullRight.x >= 0.999);
});

test('Circular, axial, and custom deadzones + anti-deadzone behave deterministically', () => {
  const circular = {
    ...createDefaultStickConfig('custom'),
    enabled: true,
    deadzoneMode: 'circular' as const,
    deadzonePct: 10,
  };
  const inside = runCalibrationPipeline(0.06, 0.06, circular);
  assert.equal(inside.inDeadzone, true);
  assert.equal(inside.x, 0);
  assert.equal(inside.y, 0);

  const axial = {
    ...createDefaultStickConfig('custom'),
    enabled: true,
    deadzoneMode: 'axial' as const,
    axialDeadzoneXPct: 15,
    axialDeadzoneYPct: 5,
  };
  const axOut = runCalibrationPipeline(0.1, 0.5, axial);
  assert.equal(axOut.x, 0);
  assert.ok(axOut.y > 0.4);

  const anti = {
    ...createDefaultStickConfig('custom'),
    enabled: true,
    deadzoneMode: 'circular' as const,
    deadzonePct: 10,
    antiDeadzonePct: 15,
  };
  const antiOut = runCalibrationPipeline(0.15, 0, anti);
  assert.ok(antiOut.x >= 0.15);
});

test('Response curves (linear, exponential, progressive, custom) map [0,1] monotonically', () => {
  const lin = evaluateResponseCurve(0.5, 'linear', 1.5, [0.2, 0.5, 0.8, 1]);
  const exp = evaluateResponseCurve(0.5, 'exponential', 2.0, [0.2, 0.5, 0.8, 1]);
  const prog = evaluateResponseCurve(0.5, 'progressive', 2.0, [0.2, 0.5, 0.8, 1]);
  const cust = evaluateResponseCurve(0.5, 'custom', 1.0, [0.1, 0.35, 0.75, 1]);

  assert.equal(lin, 0.5);
  assert.equal(exp, 0.25);
  assert.ok(prog > exp && prog < lin);
  assert.equal(cust, 0.35);
});

test('Asymmetry compensation, axis inversion, diagonals, and outer limits clamp safely', () => {
  const cfg = {
    ...createDefaultStickConfig('custom'),
    enabled: true,
    asymmetryGainX: 1.2,
    asymmetryGainY: 0.8,
    invertX: true,
    invertY: false,
    outerLimitPct: 90,
  };
  const diag = runCalibrationPipeline(0.7, 0.7, cfg);
  assert.ok(diag.x < 0);
  assert.ok(diag.y > 0);
  assert.ok(Math.abs(diag.x) <= 1 && Math.abs(diag.y) <= 1);

  const sat = runCalibrationPipeline(1, 1, {
    ...createDefaultStickConfig('custom'),
    enabled: true,
    sensitivityX: 2.0,
    sensitivityY: 2.0,
    outerLimitPct: 100,
  });
  assert.ok(sat.saturated);
  assert.ok(sat.x <= 1 && sat.y <= 1);
});

test('Jitter filter and EMA smoothing attenuate micro-noise without breaking large moves', () => {
  const cfg = {
    ...createDefaultStickConfig('custom'),
    enabled: true,
    jitterFilterStrength: 0.8, // 0.02 threshold
    smoothingAlpha: 0.5,
  };
  let state = createInitialFilterState();
  const s1 = runCalibrationPipeline(0.5, 0, cfg, state);
  state = s1.nextState;
  const micro = runCalibrationPipeline(0.505, 0, cfg, state);
  assert.equal(micro.x, s1.x);

  const large = runCalibrationPipeline(0.9, 0, cfg, micro.nextState);
  assert.ok(large.x > s1.x && large.x < 0.9);
});

test('evaluateGuided360Analysis detects full coverage vs uncovered quadrants', () => {
  const fullCircle = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
  const fullRes = evaluateGuided360Analysis(fullCircle, 'XInput');
  assert.equal(fullRes.angularCoveragePct, 100);
  assert.equal(fullRes.uncoveredSectors.length, 0);

  const halfOnly = Array.from({ length: 36 }, (_, i) => {
    const a = (i / 36) * Math.PI;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
  const halfRes = evaluateGuided360Analysis(halfOnly, 'HID');
  assert.ok(halfRes.angularCoveragePct <= 55);
  assert.ok(halfRes.uncoveredSectors.length > 10);
});

test('Calibration profiles bind to device VID/PID, persist, delete, and validate imports', () => {
  const mem = makeMemoryStorage();
  const ds3Key = buildDeviceIdentityKey({
    vendorId: '054C',
    productId: '0268',
    modelId: 'ps3',
  });
  const xboxKey = buildDeviceIdentityKey({
    vendorId: '045E',
    productId: '0B12',
    modelId: 'xbox-series',
  });

  const saved = saveCalibrationProfile(
    {
      id: 'ds3-p1',
      name: 'DS3 Precision',
      presetId: 'precision',
      deviceIdentityKey: ds3Key,
      vendorId: '054C',
      productId: '0268',
      modelName: 'DualShock 3',
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
      left: createDefaultStickConfig('precision'),
      right: createDefaultStickConfig('precision'),
    },
    mem
  );
  assert.equal(saved.length, 1);
  assert.equal(loadCalibrationProfiles(xboxKey, mem).length, 0);

  const imported = parseImportedCalibrationProfile(
    JSON.stringify(saved[0]),
    ds3Key,
    '054C',
    '0268',
    'DualShock 3'
  );
  assert.equal(imported.name, 'DS3 Precision');

  assert.throws(() =>
    parseImportedCalibrationProfile(
      JSON.stringify(saved[0]),
      xboxKey,
      '045E',
      '0B12',
      'Xbox Series'
    )
  );

  const afterDel = deleteCalibrationProfile('ds3-p1', ds3Key, mem);
  assert.equal(afterDel.length, 0);
});

console.log(`\nPrecision Calibration tests: ${passed} passed.`);
