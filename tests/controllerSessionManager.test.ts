import assert from 'node:assert/strict';
import {
  ControllerSessionManager,
  resolveModelCapabilities,
} from '../src/services/controllerSessionManager.ts';
import {
  identifyControllerProfile,
  saveControllerReport,
  loadControllerReportHistory,
  UnifiedControllerInput,
} from '../src/services/controllerLab.ts';
import { resolveVisualProfile } from '../src/services/controllerVisualRegistry.ts';
import { saveCalibrationProfile } from '../src/services/precisionCalibration.ts';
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

function makePad(params: {
  key: string;
  id: string;
  label: string;
  axes?: number[];
  pressedButtons?: number[];
}): UnifiedControllerInput {
  const buttons = Array.from({ length: 19 }, (_, idx) => ({
    pressed: params.pressedButtons?.includes(idx) ?? false,
    touched: params.pressedButtons?.includes(idx) ?? false,
    value: params.pressedButtons?.includes(idx) ? 1 : 0,
  }));
  return {
    key: params.key,
    source: 'browser',
    browserIndex: 0,
    id: params.id,
    mapping: 'standard',
    connected: true,
    timestamp: performance.now(),
    axes: params.axes ?? [0, 0, 0, 0],
    buttons,
    hasVibration: false,
    packetNumber: null,
  };
}

// 1. Isolated sessions + switching cancels active tests without cross-contamination
{
  const manager = new ControllerSessionManager();
  const dsPad = makePad({
    key: 'ds5-1',
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    label: 'Sony DualSense',
    axes: [0.02, -0.01, 0, 0],
    pressedButtons: [0],
  });
  const dsProfile = identifyControllerProfile({
    id: dsPad.id,
    mapping: 'standard',
    buttonsCount: 19,
    axesCount: 4,
    hasVibrationActuator: false,
  });

  const xbPad = makePad({
    key: 'xb-1',
    id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
    label: 'Xbox Controller',
    axes: [0.15, 0.12, 0, 0],
    pressedButtons: [1],
  });
  const xbProfile = identifyControllerProfile({
    id: xbPad.id,
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: true,
  });

  const dsSession = manager.selectDevice(dsPad, dsProfile);
  manager.startTest(dsSession.associationKey, 'drift');
  manager.ingestFrame(dsSession.associationKey, dsPad, 100, 1000);
  assert.equal(dsSession.activeTestKind, 'drift');
  assert.equal(dsSession.driftLeftSamples.length, 1);

  // Switch to Xbox pad -> DualSense active test should be cleanly cancelled
  const xbSession = manager.selectDevice(xbPad, xbProfile);
  assert.equal(dsSession.activeTestKind, 'none');
  assert.equal(xbSession.activeTestKind, 'none');
  assert.notEqual(dsSession.associationKey, xbSession.associationKey);

  manager.ingestFrame(xbSession.associationKey, xbPad, 116, 1016);
  assert.equal(dsSession.pressedHistory.has(1), false, 'Xbox button press must not leak into DualSense session');
  assert.equal(xbSession.pressedHistory.has(0), false, 'DualSense button press must not leak into Xbox session');

  // Disconnect DualSense -> cancels active test & cleans up
  manager.startTest(dsSession.associationKey, 'travel');
  manager.handleDisconnect(dsSession.associationKey);
  assert.equal(dsSession.activeTestKind, 'none');
  assert.equal(dsSession.travelLeftSamples.length, 0);
}

// 2. Per-model capabilities & distinct DualSense vs DualSense Edge visual identity
{
  const ds5Profile = identifyControllerProfile({
    id: 'Sony DualSense (Vendor: 054c Product: 0ce6)',
    mapping: 'standard',
    buttonsCount: 19,
    axesCount: 4,
    hasVibrationActuator: false,
  });
  const ds5Caps = resolveModelCapabilities({ profile: ds5Profile });
  assert.equal(ds5Caps.touchpadClick, 'available');
  assert.equal(ds5Caps.touchpadCoordinates, 'not_exposed_by_protocol');
  assert.equal(ds5Caps.gyroAccel, 'not_exposed_by_protocol');

  const switchProfile = identifyControllerProfile({
    id: 'Nintendo Switch Pro Controller (Vendor: 057e Product: 2009)',
    mapping: 'standard',
    buttonsCount: 17,
    axesCount: 4,
    hasVibrationActuator: true,
  });
  const switchCaps = resolveModelCapabilities({ profile: switchProfile });
  assert.equal(switchCaps.analogTriggers, 'unsupported');
  assert.equal(switchCaps.touchpadClick, 'unsupported');

  const ps5Visual = resolveVisualProfile({
    modelId: 'ps5',
    modelName: 'DualSense',
    vendorId: '054C',
    productId: '0CE6',
  });
  const ps5EdgeVisual = resolveVisualProfile({
    modelId: 'ps5-edge',
    modelName: 'DualSense Edge',
    vendorId: '054C',
    productId: '0DF2',
  });
  assert.notEqual(ps5Visual.shellPath, ps5EdgeVisual.shellPath, 'DualSense Edge must have distinct shell silhouette');
  assert.equal(ps5Visual.features.fnPaddles, false);
  assert.equal(ps5EdgeVisual.features.fnPaddles, true);
}

// 3. Immutable historical reports unaffected by calibration profile updates
{
  const storage = makeMemoryStorage();
  const manager = new ControllerSessionManager();
  const pad = makePad({
    key: 'ds5-hist',
    id: 'DualSense Wireless Controller (054c:0ce6)',
    label: 'Sony DualSense',
  });
  const profile = identifyControllerProfile({
    id: pad.id,
    mapping: 'standard',
    buttonsCount: 19,
    axesCount: 4,
    hasVibrationActuator: false,
  });
  const session = manager.selectDevice(pad, profile);
  const snap = manager.getDiagnosticsSnapshot(
    session.associationKey,
    pad,
    profile,
    null,
    250,
    'es'
  );
  saveControllerReport(snap.report, storage);

  const makeStick = (centerX = 0, centerY = 0, deadzonePct = 8) => ({
    enabled: true,
    centerX,
    centerY,
    deadzoneMode: 'circular' as const,
    deadzonePct,
    axialDeadzoneXPct: 0,
    axialDeadzoneYPct: 0,
    customDeadzoneInnerPct: 0,
    customDeadzoneOuterPct: 0,
    antiDeadzonePct: 0,
    sensitivityX: 1,
    sensitivityY: 1,
    asymmetryGainX: 1,
    asymmetryGainY: 1,
    curveType: 'linear' as const,
    curveExponent: 1,
    customCurvePoints: [0.25, 0.5, 0.75, 1] as [number, number, number, number],
    jitterFilterStrength: 0.2,
    smoothingAlpha: 0.1,
    invertX: false,
    invertY: false,
    outerLimitPct: 100,
  });

  // Change calibration profile afterwards
  saveCalibrationProfile(
    {
      id: 'custom-test',
      name: 'Custom',
      presetId: 'custom',
      deviceIdentityKey: session.associationKey,
      vendorId: '054C',
      productId: '0CE6',
      modelName: 'Sony DualSense',
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
      left: makeStick(0.05, -0.04, 12),
      right: makeStick(0, 0, 8),
    },
    storage
  );

  const history = loadControllerReportHistory(pad.id, storage);
  assert.equal(history.length, 1);
  assert.equal(history[0].condition.score, snap.report.condition.score);
}

console.log('controllerSessionManager.test.ts: all assertions passed');
