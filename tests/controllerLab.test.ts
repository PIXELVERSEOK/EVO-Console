import assert from 'node:assert/strict';
import {
  buildDiagnosticReport,
  CONTROLLER_COMPATIBILITY_MATRIX,
  evaluateButtonDiagnostics,
  evaluateStickDrift,
  evaluateStickTravel,
  evaluateTriggerChannel,
  extractHardwareIds,
  formatControllerReportMarkdown,
  identifyControllerProfile,
  loadSavedControllerReports,
  matchNativeWindowsController,
  saveControllerReport,
} from '../src/services/controllerLab.ts';
import type { NativeWindowsControllerDevice } from '../src/types/platform.ts';
import type { StorageLike } from '../src/services/storage.ts';

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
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

test('extractHardwareIds parses Chromium, Firefox, and Windows PnP VID/PID formats', () => {
  assert.deepEqual(
    extractHardwareIds('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)'),
    { vendorId: '045E', productId: '0B12' }
  );
  assert.deepEqual(extractHardwareIds('054c-0ce6-DualSense Wireless Controller'), {
    vendorId: '054C',
    productId: '0CE6',
  });
  assert.deepEqual(extractHardwareIds('HID\\VID_057E&PID_2009\\7&1A2B3C'), {
    vendorId: '057E',
    productId: '2009',
  });
  assert.deepEqual(extractHardwareIds('Generic Virtual Pad'), {
    vendorId: null,
    productId: null,
  });
});

test('identifyControllerProfile classifies all 8 target controller families and protocols', () => {
  assert.equal(CONTROLLER_COMPATIBILITY_MATRIX.length, 8);

  const xbox360 = identifyControllerProfile({
    id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)',
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  assert.equal(xbox360.modelId, 'xbox-360');
  assert.equal(xbox360.protocol, 'XInput');
  assert.equal(xbox360.capabilities.analogTriggers, true);

  const xboxOne = identifyControllerProfile({
    id: 'Xbox One S Controller (Vendor: 045e Product: 02ea)',
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  assert.equal(xboxOne.modelId, 'xbox-one');

  const xboxSeries = identifyControllerProfile({
    id: 'Xbox Series X Controller (Vendor: 045e Product: 0b12)',
    mapping: 'standard',
    buttonsCount: 18,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  assert.equal(xboxSeries.modelId, 'xbox-series');

  const ps3 = identifyControllerProfile({
    id: 'PLAYSTATION(R)3 Controller (Vendor: 054c Product: 0268)',
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: false,
  });
  assert.equal(ps3.modelId, 'ps3');
  assert.equal(ps3.protocol, 'HID');

  const ps4 = identifyControllerProfile({
    id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
    mapping: 'standard',
    buttonsCount: 18,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  assert.equal(ps4.modelId, 'ps4');

  const ps5 = identifyControllerProfile({
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    mapping: 'standard',
    buttonsCount: 18,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  assert.equal(ps5.modelId, 'ps5');

  const switchPro = identifyControllerProfile({
    id: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',
    mapping: 'standard',
    buttonsCount: 18,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  assert.equal(switchPro.modelId, 'switch-pro');
  assert.equal(switchPro.capabilities.analogTriggers, false);

  const generic = identifyControllerProfile({
    id: 'USB Gamepad (Vendor: 0079 Product: 0006)',
    mapping: '',
    buttonsCount: 12,
    axesCount: 2,
    hasVibrationActuator: false,
  });
  assert.equal(generic.modelId, 'generic-usb');
  assert.equal(generic.protocol, 'DirectInput');
});

test('matchNativeWindowsController enriches protocol from Windows PnP metadata', () => {
  const nativeList: NativeWindowsControllerDevice[] = [
    {
      id: 'xinput-slot-0',
      modelId: 'xbox-series',
      modelName: 'Microsoft Xbox Series X|S Controller',
      family: 'xbox',
      manufacturer: 'Microsoft',
      product: 'Xbox Wireless Controller',
      serialNumber: null,
      vendorId: '045E',
      productId: '0B12',
      instanceId: 'HID\\VID_045E&PID_0B12&IG_00\\1234',
      devicePath: null,
      hidInterfaces: [],
      protocol: 'XInput',
      driverHint: null,
      status: 'OK',
      readable: true,
      readError: null,
      xinputSlot: 0,
      supportsRumble: true,
      buttonCount: 17,
      axisCount: 4,
    },
  ];
  const matched = matchNativeWindowsController(
    'Xbox Wireless Controller (Vendor: 045e Product: 0b12)',
    nativeList
  );
  assert.ok(matched);
  const profile = identifyControllerProfile({
    id: 'Xbox Wireless Controller (Vendor: 045e Product: 0b12)',
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: true,
    nativeMatch: matched,
  });
  assert.equal(profile.protocol, 'XInput');
  assert.equal(profile.protocolSource, 'windows-native');
});

test('evaluateStickDrift distinguishes optimal center, minor offset, and drift', () => {
  const optimal = evaluateStickDrift([
    { x: 0.004, y: -0.006 },
    { x: -0.005, y: 0.003 },
  ]);
  assert.equal(optimal.driftDetected, false);
  assert.equal(optimal.centerQuality, 'optimal');

  const minor = evaluateStickDrift([
    { x: 0.05, y: 0.01 },
    { x: 0.048, y: 0.012 },
  ]);
  assert.equal(minor.driftDetected, false);
  assert.equal(minor.centerQuality, 'minor_offset');

  const drift = evaluateStickDrift([
    { x: 0.14, y: -0.08 },
    { x: 0.15, y: -0.07 },
  ]);
  assert.equal(drift.driftDetected, true);
  assert.equal(drift.centerQuality, 'drift_detected');
  assert.ok(drift.recommendedDeadzonePct >= 15);
});

test('evaluateStickTravel calculates 360-degree sector coverage and circularity error', () => {
  const circleSamples = Array.from({ length: 32 }, (_, idx) => {
    const theta = (idx / 32) * Math.PI * 2;
    return { x: Math.cos(theta), y: Math.sin(theta) };
  });
  const travel = evaluateStickTravel(circleSamples, 16);
  assert.equal(travel.coveragePct, 100);
  assert.equal(travel.sectorsVisited, 16);
  assert.ok(travel.maxReach >= 0.99);
  assert.ok(travel.circularityErrorPct <= 1.0);
});

test('evaluateTriggerChannel separates analog triggers from digital triggers', () => {
  const analog = evaluateTriggerChannel([0, 0.12, 0.35, 0.68, 0.95, 1]);
  assert.equal(analog.isAnalog, true);
  assert.equal(analog.minSeen, 0);
  assert.equal(analog.maxSeen, 1);

  const digital = evaluateTriggerChannel([0, 0, 1, 1, 0]);
  assert.equal(digital.isAnalog, false);
});

test('evaluateButtonDiagnostics detects stuck and chattering buttons', () => {
  const result = evaluateButtonDiagnostics({
    restingValues: [0, 0, 1, 0],
    pressedHistory: new Set([0, 2]),
    chatterCounts: { 1: 3 },
    totalCount: 4,
  });
  assert.deepEqual(result.stuckIndices, [2]);
  assert.deepEqual(result.chatterIndices, [1]);
  assert.deepEqual(result.untestedIndices, [1, 3]);
  assert.equal(result.testedCount, 2);
});

test('buildDiagnosticReport, Markdown export, and report storage round-trip cleanly', () => {
  const profile = identifyControllerProfile({
    id: 'DualSense Wireless Controller (Vendor: 054c Product: 0ce6)',
    mapping: 'standard',
    buttonsCount: 18,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  const report = buildDiagnosticReport({
    controllerId: 'DualSense Wireless Controller (Vendor: 054c Product: 0ce6)',
    profile,
    sampleRateHz: 60,
    leftStickDrift: evaluateStickDrift([{ x: 0.01, y: 0.01 }]),
    rightStickDrift: evaluateStickDrift([{ x: 0.01, y: -0.01 }]),
    leftStickTravel: evaluateStickTravel([{ x: 1, y: 0 }]),
    rightStickTravel: null,
    leftTrigger: evaluateTriggerChannel([0, 0.5, 1]),
    rightTrigger: evaluateTriggerChannel([0, 0.4, 1]),
    buttons: evaluateButtonDiagnostics({
      restingValues: Array(18).fill(0),
      pressedHistory: new Set([0, 1, 2, 3]),
      chatterCounts: {},
      totalCount: 18,
    }),
    vibration: { supported: true, tested: true, passed: true, note: 'OK' },
    language: 'es',
  });

  assert.equal(report.overallStatus, 'healthy');
  const md = formatControllerReportMarkdown(report, 'es');
  assert.ok(md.includes('PlayStation 5 DualSense'));
  assert.ok(md.includes('HEALTHY'));

  const mem = makeMemoryStorage();
  saveControllerReport(report, mem);
  const loaded = loadSavedControllerReports(mem);
  assert.equal(loaded[report.controllerId]?.profile.modelId, 'ps5');
});

console.log(`\nController Lab tests: ${passed} passed.`);
