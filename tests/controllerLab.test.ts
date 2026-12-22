import assert from 'node:assert/strict';
import {
  buildDiagnosticReport,
  compareDiagnosticReports,
  computeConditionScore,
  CONTROLLER_COMPATIBILITY_MATRIX,
  correlateFaults,
  evaluateButtonDiagnostics,
  evaluatePollingStability,
  evaluateStickDrift,
  evaluateStickTravel,
  evaluateTriggerChannel,
  extractHardwareIds,
  formatControllerReportMarkdown,
  identifyControllerProfile,
  loadControllerReportHistory,
  loadSavedControllerReports,
  matchNativeWindowsController,
  mergeControllerSources,
  saveControllerReport,
  applySoftwareCalibration,
} from '../src/services/controllerLab.ts';
import type { NativeWindowsControllerDevice } from '../src/types/platform.ts';
import type { StorageLike } from '../src/services/storage.ts';
import {
  isExclusiveControllerMode,
  resolveInputFocusMode,
} from '../src/hooks/useInputNav.ts';
import {
  CONTROLLER_VISUAL_REGISTRY,
  resolveVisualProfile,
} from '../src/services/controllerVisualRegistry.ts';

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
      supportsIndependentMotors: true,
      battery: {
        available: false,
        levelLabel: null,
        powerSource: 'wired',
        note: 'USB wired',
      },
      buttonCount: 17,
      axisCount: 4,
      firmwareVersion: null,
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
      pressedHistory: new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
      chatterCounts: {},
      totalCount: 18,
    }),
    polling: evaluatePollingStability({
      intervalsMs: [8, 8.1, 7.9, 8.2, 8.0, 8.1, 8.0, 8.0, 7.9, 8.1],
    }),
    vibration: {
      supported: true,
      independentMotors: false,
      tested: true,
      passed: true,
      commandLatencyMs: 1.2,
      leftMotorTested: true,
      rightMotorTested: true,
      note: 'OK',
    },
    language: 'es',
  });

  assert.equal(report.overallStatus, 'healthy');
  assert.ok(report.condition.score >= 90);
  const md = formatControllerReportMarkdown(report, 'es');
  assert.ok(md.includes('PlayStation 5 DualSense'));
  assert.ok(md.includes('HEALTHY'));

  const mem = makeMemoryStorage();
  saveControllerReport(report, mem);
  const loaded = loadSavedControllerReports(mem);
  assert.equal(loaded[report.controllerId]?.profile.modelId, 'ps5');
  const history = loadControllerReportHistory(report.controllerId, mem);
  assert.equal(history.length, 1);
});

test('applySoftwareCalibration zeroes deadzone and removes center offset', () => {
  const zeroed = applySoftwareCalibration(0.06, -0.04, {
    centerX: 0.05,
    centerY: -0.03,
    deadzonePct: 8,
    outerScale: 1,
  });
  assert.deepEqual(zeroed, { x: 0, y: 0 });

  const pushed = applySoftwareCalibration(0.95, 0, {
    centerX: 0.05,
    centerY: 0,
    deadzonePct: 10,
    outerScale: 1,
  });
  assert.ok(pushed.x > 0.85);
});

test('evaluatePollingStability computes percentiles, jitter, and pauses accurately', () => {
  const polling = evaluatePollingStability({
    intervalsMs: [8, 8, 8, 8, 8, 8, 8, 8, 16, 45],
    uiDeliveryDelaysMs: [1.5, 2.0],
    droppedPackets: 1,
    spikeTimestampsMs: [1000],
  });
  assert.equal(polling.sampleCount, 10);
  assert.equal(polling.medianIntervalMs, 8);
  assert.equal(polling.pauseCount, 1);
  assert.equal(polling.droppedPackets, 1);
  assert.ok(polling.p95IntervalMs >= 16);
  assert.ok(polling.jitterMs > 0);
});

test('correlateFaults and computeConditionScore flag confirmed drift and stuck buttons', () => {
  const profile = identifyControllerProfile({
    id: 'PLAYSTATION(R)3 Controller (Vendor: 054c Product: 0268)',
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  const driftSamples = Array.from({ length: 40 }, () => ({ x: 0.16, y: -0.05 }));
  const leftDrift = evaluateStickDrift(driftSamples);
  const buttons = evaluateButtonDiagnostics({
    restingValues: [1, 0, 0, 0],
    pressedHistory: new Set([0, 1]),
    chatterCounts: { 2: 3 },
    totalCount: 4,
  });

  const findings = correlateFaults({
    leftStickDrift: leftDrift,
    rightStickDrift: null,
    leftStickTravel: null,
    rightStickTravel: null,
    leftTrigger: null,
    rightTrigger: null,
    buttons,
    polling: null,
    connectivity: {
      disconnectCount: 3,
      reconnectCount: 3,
      readErrors: 2,
      hidErrors: 0,
      xinputErrors: 2,
      protocolChanges: 0,
      events: [],
    },
    language: 'es',
  });

  assert.ok(findings.some((f) => f.id === 'left_stick-drift' && f.classification === 'confirmed_fault'));
  assert.ok(findings.some((f) => f.id === 'buttons-stuck' && f.classification === 'confirmed_fault'));
  assert.ok(findings.some((f) => f.id === 'connectivity-disconnects'));

  const score = computeConditionScore({
    profile,
    leftStickDrift: leftDrift,
    rightStickDrift: null,
    leftStickTravel: null,
    rightStickTravel: null,
    leftTrigger: null,
    rightTrigger: null,
    buttons,
    polling: null,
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
    battery: null,
    connectivity: null,
  });
  assert.ok(score.score <= 60);
  assert.equal(score.componentStatuses.leftStick, 'fault');
  assert.equal(score.componentStatuses.buttons, 'fault');
  assert.equal(score.componentStatuses.battery, 'unavailable');

  const prev = buildDiagnosticReport({
    controllerId: 'ps3',
    profile,
    sampleRateHz: 120,
    leftStickDrift: leftDrift,
    rightStickDrift: null,
    leftStickTravel: null,
    rightStickTravel: null,
    leftTrigger: null,
    rightTrigger: null,
    buttons,
    vibration: {
      supported: true,
      independentMotors: true,
      tested: true,
      passed: true,
      commandLatencyMs: 1,
      leftMotorTested: true,
      rightMotorTested: true,
      note: 'OK',
    },
    language: 'es',
  });
  const fixed = buildDiagnosticReport({
    controllerId: 'ps3',
    profile,
    sampleRateHz: 120,
    leftStickDrift: evaluateStickDrift([{ x: 0.01, y: 0.01 }]),
    rightStickDrift: null,
    leftStickTravel: null,
    rightStickTravel: null,
    leftTrigger: null,
    rightTrigger: null,
    buttons: evaluateButtonDiagnostics({
      restingValues: [0, 0, 0, 0],
      pressedHistory: new Set([0, 1, 2, 3]),
      chatterCounts: {},
      totalCount: 4,
    }),
    vibration: prev.vibration,
    language: 'es',
  });
  const cmp = compareDiagnosticReports(prev, fixed, 'es');
  assert.ok(cmp.scoreDelta > 0);
});

test('InputFocusMode enforces exclusive capture in Controller Lab and priority for MODAL', () => {
  assert.equal(
    resolveInputFocusMode({ isModalOpen: false, activeSection: 'home', isCalibrating: false }),
    'DEFAULT_NAVIGATION'
  );
  assert.equal(
    resolveInputFocusMode({ isModalOpen: false, activeSection: 'controller-lab', isCalibrating: false }),
    'CONTROLLER_TEST'
  );
  assert.equal(
    resolveInputFocusMode({ isModalOpen: false, activeSection: 'controller-lab', isCalibrating: true }),
    'CALIBRATION'
  );
  assert.equal(
    resolveInputFocusMode({ isModalOpen: true, activeSection: 'controller-lab', isCalibrating: true }),
    'MODAL'
  );

  assert.equal(isExclusiveControllerMode('CONTROLLER_TEST'), true);
  assert.equal(isExclusiveControllerMode('CALIBRATION'), true);
  assert.equal(isExclusiveControllerMode('DEFAULT_NAVIGATION'), false);
  assert.equal(isExclusiveControllerMode('MODAL'), false);
});

test('mergeControllerSources fuses Native HID + Gamepad API without hiding secondary controllers', () => {
  const dualSenseNative: NativeWindowsControllerDevice = {
    id: 'hid-054C-0CE6-0',
    modelId: 'ps5',
    modelName: 'Sony PlayStation 5 DualSense',
    family: 'playstation',
    manufacturer: 'Sony Interactive Entertainment',
    product: 'DualSense Wireless Controller',
    serialNumber: null,
    firmwareVersion: '0x0100',
    vendorId: '054C',
    productId: '0CE6',
    instanceId: 'HID\\VID_054C&PID_0CE6&MI_03\\7&1CD61B2E&0&0000',
    devicePath: '\\\\?\\hid#vid_054c&pid_0ce6&mi_03',
    hidInterfaces: ['HID UsagePage=0x01 Usage=0x05 (64B)'],
    protocol: 'HID',
    driverHint: null,
    status: 'OK',
    readable: true,
    readError: null,
    xinputSlot: null,
    supportsRumble: false,
    supportsIndependentMotors: false,
    battery: { available: false, levelLabel: null, powerSource: 'unknown', note: 'N/D' },
    buttonCount: 16,
    axisCount: 9,
  };

  const browserDualSense = {
    key: 'browser-0',
    source: 'browser' as const,
    browserIndex: 0,
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    mapping: 'standard',
    connected: true,
    timestamp: 100,
    buttons: [{ pressed: true, value: 1 }],
    axes: [0.5, 0, 0, 0],
    hasVibration: true,
  };

  const browserXbox = {
    key: 'browser-1',
    source: 'browser' as const,
    browserIndex: 1,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)',
    mapping: 'standard',
    connected: true,
    timestamp: 101,
    buttons: [{ pressed: false, value: 0 }],
    axes: [0, 0, 0, 0],
    hasVibration: true,
  };

  // Case 1: DualSense deduplicated (using browser live fallback before native packet arrives),
  // AND secondary Xbox controller from Gamepad API is preserved!
  const merged = mergeControllerSources([dualSenseNative], {}, [browserDualSense, browserXbox]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].nativeDevice?.modelId, 'ps5');
  assert.equal(merged[0].axes[0], 0.5);
  assert.equal(merged[1].key, 'browser-1');

  // Case 2: Unknown Sony PID does not misclassify as PS4
  const unknownSony = identifyControllerProfile({
    id: 'Sony Interactive Entertainment Device (Vendor: 054c Product: 9999)',
    mapping: 'standard',
    buttonsCount: 16,
    axesCount: 4,
    hasVibrationActuator: false,
  });
  assert.equal(unknownSony.modelId, 'generic-usb');
});

test('Controller Visual Registry defines 11 distinct profiles with accurate DualSense/Xbox/Switch layouts', () => {
  const keys = Object.keys(CONTROLLER_VISUAL_REGISTRY);
  assert.equal(keys.length, 11);

  const ps5 = resolveVisualProfile({ modelId: 'ps5', vendorId: '054C', productId: '0CE6' });
  assert.equal(ps5.visualId, 'ps5');
  assert.equal(ps5.features.touchpad, true);
  assert.equal(ps5.features.muteButton, true);
  assert.notEqual(ps5.shellPath, CONTROLLER_VISUAL_REGISTRY['ps3'].shellPath);

  const edge = resolveVisualProfile({ modelId: 'ps5', vendorId: '054C', productId: '0DF2' });
  assert.equal(edge.visualId, 'ps5-edge');
  assert.equal(edge.features.fnPaddles, true);

  const joyL = resolveVisualProfile({ modelId: 'generic-usb', vendorId: '057E', productId: '2006' });
  assert.equal(joyL.visualId, 'joycon-l');
  assert.equal(joyL.sticks.length, 1);

  const joyR = resolveVisualProfile({ modelId: 'generic-usb', vendorId: '057E', productId: '2007' });
  assert.equal(joyR.visualId, 'joycon-r');
  assert.equal(joyR.sticks.length, 1);
});

console.log(`\nController Lab tests: ${passed} passed.`);
