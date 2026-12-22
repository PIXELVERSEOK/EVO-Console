import assert from 'node:assert/strict';
import {
  buildDiagnosticReport,
  evaluateButtonDiagnostics,
  evaluateStickDrift,
  evaluateStickTravel,
  identifyControllerProfile,
} from '../src/services/controllerLab.ts';
import {
  analyzePredictiveWearTrend,
  analyzeResponseCurveIntelligence,
  analyzeSignalMicroJitter,
  buildControllerAutopsy,
  buildDeviceAssociationKey,
  computeJoystickDnaSignature,
  computePolar360Map,
  evaluateMeasurementQuality,
  evaluateRepeatabilityChallenge,
  generateSmartCalibrationRecommendations,
  loadJoystickDnaHistory,
  runAdvancedFaultDetectors,
  saveJoystickDnaSignature,
} from '../src/services/controllerInnovation.ts';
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

test('buildDeviceAssociationKey distinguishes identical VID/PID units by serial or instanceId', () => {
  const unitA = buildDeviceAssociationKey({
    vendorId: '054C',
    productId: '0268',
    instanceId: 'USB\\VID_054C&PID_0268\\PORT_1',
    modelId: 'ps3',
  });
  const unitB = buildDeviceAssociationKey({
    vendorId: '054C',
    productId: '0268',
    instanceId: 'USB\\VID_054C&PID_0268\\PORT_2',
    modelId: 'ps3',
  });
  assert.notEqual(unitA, unitB);
});

test('MeasurementQualityEngine tags SIMULATED data as insufficient for real diagnosis', () => {
  const samples = Array.from({ length: 40 }, () => ({ x: 0.01, y: 0.01 }));
  const simQuality = evaluateMeasurementQuality({
    samples,
    intervalsMs: Array(39).fill(8),
    protocolNote: 'Synthetic test',
    provenance: 'SIMULATED',
  });
  assert.equal(simQuality.provenance, 'SIMULATED');
  assert.equal(simQuality.sufficientForDiagnosis, false);

  const realQuality = evaluateMeasurementQuality({
    samples,
    intervalsMs: Array(39).fill(8),
    protocolNote: 'XInput',
    provenance: 'REAL_HARDWARE',
  });
  assert.equal(realQuality.provenance, 'REAL_HARDWARE');
  assert.equal(realQuality.sufficientForDiagnosis, true);
  assert.equal(realQuality.observedHz, 125);
});

test('Joystick DNA computes signature, saves history, and scores consistency', () => {
  const mem = makeMemoryStorage();
  const key = '054C:0268:ps3:INST_1';
  const samples = Array.from({ length: 30 }, () => ({ x: 0.02, y: -0.01 }));
  const drift = evaluateStickDrift(samples);
  const travel = evaluateStickTravel([{ x: 1, y: 0 }, { x: 0, y: 1 }]);

  const sig1 = computeJoystickDnaSignature({
    deviceAssociationKey: key,
    stick: 'left',
    samples,
    drift,
    travel,
    provenance: 'SIMULATED',
  });
  const hist1 = saveJoystickDnaSignature(sig1, mem);
  assert.equal(hist1.length, 1);

  const sig2 = computeJoystickDnaSignature({
    deviceAssociationKey: key,
    stick: 'left',
    samples,
    drift,
    travel,
    previousSignatures: loadJoystickDnaHistory(key, mem),
    provenance: 'SIMULATED',
  });
  assert.equal(sig2.consistencyScorePct, 100);
});

test('Polar 360 Map, Micro-Jitter Signal Analysis, and Response Curve Intelligence work on synthetic waves', () => {
  const circle = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
  const polar = computePolar360Map(circle, 24, 'SIMULATED');
  assert.equal(polar.angularCoveragePct, 100);
  assert.equal(polar.uncoveredSectors.length, 0);

  const jitterWave = Array.from({ length: 30 }, (_, i) => ({
    x: i % 2 === 0 ? 0.06 : 0.01,
    y: 0,
  }));
  const sig = analyzeSignalMicroJitter(jitterWave, 'SIMULATED');
  assert.ok(sig.oscillationCount > 10);
  assert.equal(sig.rawSeries.length, 30);
  assert.equal(sig.filteredSeries.length, 30);

  const curve = analyzeResponseCurveIntelligence(circle, 'SIMULATED');
  assert.equal(curve.inputBins.length, 5);
});

test('Repeatability Challenge, 12 Fault Detectors, Autopsy, Wear Monitor & Smart Recommendations', () => {
  const att1 = [{ x: 0.9, y: 0 }, { x: 0, y: 0.9 }];
  const att2 = [{ x: 0.88, y: 0 }, { x: 0, y: 0.89 }];
  const rep = evaluateRepeatabilityChallenge([att1, att2], 'SIMULATED');
  assert.equal(rep.attemptCount, 2);
  assert.ok(rep.repeatabilityPct > 80);

  const driftSamples = Array.from({ length: 30 }, () => ({ x: 0.14, y: 0.02 }));
  const leftDrift = evaluateStickDrift(driftSamples);
  const detectors = runAdvancedFaultDetectors({
    leftDrift,
    rightDrift: null,
    leftTravel: evaluateStickTravel([{ x: 0.98, y: 0 }]),
    rightTravel: null,
    leftSignal: analyzeSignalMicroJitter(driftSamples, 'SIMULATED'),
    leftTrigger: null,
    rightTrigger: null,
    buttons: evaluateButtonDiagnostics({
      restingValues: Array(17).fill(0),
      pressedHistory: new Set([0, 1, 2, 3]),
      chatterCounts: {},
      totalCount: 17,
    }),
    polling: null,
    connectivity: null,
    samples: driftSamples,
    provenance: 'SIMULATED',
  });
  assert.equal(detectors.length, 12);
  assert.equal(detectors.find((d) => d.id === 'center_stability')?.status, 'fail');

  const recs = generateSmartCalibrationRecommendations({
    leftDrift,
    rightDrift: null,
    leftTravel: null,
    rightTravel: null,
  });
  assert.ok(recs.some((r) => r.id === 'rec-left-center'));

  const profile = identifyControllerProfile({
    id: 'PLAYSTATION(R)3 Controller (Vendor: 054c Product: 0268)',
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  const r1 = buildDiagnosticReport({
    controllerId: 'ps3',
    profile,
    sampleRateHz: 120,
    leftStickDrift: evaluateStickDrift([{ x: 0.01, y: 0.01 }]),
    rightStickDrift: null,
    leftStickTravel: null,
    rightStickTravel: null,
    leftTrigger: null,
    rightTrigger: null,
    buttons: null,
    vibration: {
      supported: true,
      independentMotors: true,
      tested: false,
      passed: null,
      commandLatencyMs: null,
      leftMotorTested: false,
      rightMotorTested: false,
      note: '',
    },
    language: 'es',
  });
  const r2 = buildDiagnosticReport({
    controllerId: 'ps3',
    profile,
    sampleRateHz: 120,
    leftStickDrift: leftDrift,
    rightStickDrift: null,
    leftStickTravel: null,
    rightStickTravel: null,
    leftTrigger: null,
    rightTrigger: null,
    buttons: null,
    vibration: r1.vibration,
    language: 'es',
  });
  const wear = analyzePredictiveWearTrend([r2, r1]);
  assert.equal(wear.sessionCount, 2);
  assert.ok((wear.driftTrendDelta ?? 0) > 0.05);

  const quality = evaluateMeasurementQuality({
    samples: driftSamples,
    intervalsMs: Array(29).fill(8),
    protocolNote: 'XInput',
    provenance: 'SIMULATED',
  });
  const autopsy = buildControllerAutopsy({
    report: r2,
    quality,
    detectors,
    language: 'es',
  });
  assert.equal(autopsy.components.length, 9);
});

console.log(`\nController Innovation tests: ${passed} passed.`);
