import {
  buildDiagnosticReport,
  ControllerDiagnosticReport,
  ControllerProfile,
  evaluateButtonDiagnostics,
  evaluatePollingStability,
  evaluateStickDrift,
  evaluateStickTravel,
  evaluateTriggerChannel,
  PollingStabilityResult,
  StickDriftResult,
  StickSample,
  StickTravelResult,
  TriggerReadingResult,
  UnifiedControllerInput,
  VibrationDiagnosticResult,
} from './controllerLab';
import { buildDeviceAssociationKey } from './controllerInnovation';
import { Language } from '../types/evo';
import { NativeConnectivityStats } from '../types/platform';

export type CapabilityAvailability =
  | 'available'
  | 'unsupported'
  | 'not_exposed_by_protocol'
  | 'untested'
  | 'fault_detected';

export interface ModelCapabilityMatrix {
  modelId: string;
  protocol: string;
  analogSticks: CapabilityAvailability;
  analogTriggers: CapabilityAvailability;
  dpad: CapabilityAvailability;
  faceButtons: CapabilityAvailability;
  rumble: CapabilityAvailability;
  independentMotors: CapabilityAvailability;
  touchpadClick: CapabilityAvailability;
  touchpadCoordinates: CapabilityAvailability;
  gyroAccel: CapabilityAvailability;
  battery: CapabilityAvailability;
}

export function resolveModelCapabilities(params: {
  profile: ControllerProfile;
  leftStickFault?: boolean;
  rightStickFault?: boolean;
  buttonFault?: boolean;
}): ModelCapabilityMatrix {
  const { profile, leftStickFault, rightStickFault, buttonFault } = params;
  const isPs5 = profile.modelId === 'ps5';
  const isSwitchPro = profile.modelId === 'switch-pro';
  const isXInput = profile.protocol === 'XInput';

  return {
    modelId: profile.modelId,
    protocol: profile.protocol,
    analogSticks: leftStickFault || rightStickFault ? 'fault_detected' : 'available',
    analogTriggers: isSwitchPro
      ? 'unsupported'
      : profile.capabilities.analogTriggers
        ? 'available'
        : 'not_exposed_by_protocol',
    dpad: 'available',
    faceButtons: buttonFault ? 'fault_detected' : 'available',
    rumble: profile.capabilities.rumble
      ? 'available'
      : isPs5
        ? 'not_exposed_by_protocol'
        : 'unsupported',
    independentMotors:
      profile.capabilities.rumble && (profile.capabilities.independentMotors || isXInput)
        ? 'available'
        : 'not_exposed_by_protocol',
    touchpadClick: isPs5 ? 'available' : 'unsupported',
    touchpadCoordinates: 'not_exposed_by_protocol',
    gyroAccel: 'not_exposed_by_protocol',
    battery: profile.capabilities.batteryExposed ? 'available' : 'not_exposed_by_protocol',
  };
}

export interface FrequencyMetrics {
  /** Estimated hardware/OS packet rate when native packet_number or nativeTimestampUs is available, otherwise null. */
  nativeEngineHz: number | null;
  /** UI render/frame rate (distinct from hardware polling rate). */
  uiRenderHz: number | null;
  note: string;
}

export interface IsolatedControllerSession {
  associationKey: string;
  controllerKey: string;
  controllerId: string;
  startedAtMs: number;
  lastFrameAtMs: number;
  activeTestKind: 'none' | 'drift' | 'travel' | 'quick' | 'suite';
  testCancelled: boolean;
  pressedHistory: Set<number>;
  prevPressed: boolean[];
  pressCounts: Record<number, number>;
  lastPressedMs: Record<number, number>;
  lastResponseMs: Record<number, number>;
  lastReleasePerf: Record<number, number>;
  chatterCounts: Record<number, number>;
  doubleTriggerCounts: Record<number, number>;
  fastTransitionCounts: Record<number, number>;
  phantomCounts: Record<number, number>;
  restingValues: number[];
  ltSamples: number[];
  rtSamples: number[];
  intervalsMs: number[];
  uiDelaysMs: number[];
  spikeTimestampsMs: number[];
  lastNativeUs: number | null;
  lastPacketNumber: number | null;
  droppedPackets: number;
  driftLeftSamples: StickSample[];
  driftRightSamples: StickSample[];
  travelLeftSamples: StickSample[];
  travelRightSamples: StickSample[];
  leftDrift: StickDriftResult | null;
  rightDrift: StickDriftResult | null;
  leftTravel: StickTravelResult | null;
  rightTravel: StickTravelResult | null;
  vibration: VibrationDiagnosticResult;
}

/**
 * Pure session manager isolating per-device state, test cancellation,
 * disconnect cleanup, and reconnection without cross-device contamination.
 */
export class ControllerSessionManager {
  private sessions = new Map<string, IsolatedControllerSession>();
  private activeKey: string | null = null;

  public getActiveKey(): string | null {
    return this.activeKey;
  }

  public getSession(associationKey: string): IsolatedControllerSession | null {
    return this.sessions.get(associationKey) ?? null;
  }

  public listSessionKeys(): string[] {
    return Array.from(this.sessions.keys());
  }

  public resolveAssociationKey(pad: UnifiedControllerInput, profile: ControllerProfile): string {
    return buildDeviceAssociationKey({
      vendorId: profile.vendorId,
      productId: profile.productId,
      serialNumber: pad.nativeDevice?.serialNumber,
      instanceId: pad.nativeDevice?.instanceId ?? pad.key,
      modelId: profile.modelId,
    });
  }

  public ensureSession(
    pad: UnifiedControllerInput,
    profile: ControllerProfile
  ): IsolatedControllerSession {
    const assocKey = this.resolveAssociationKey(pad, profile);
    const existing = this.sessions.get(assocKey);
    if (existing) {
      existing.controllerKey = pad.key;
      return existing;
    }

    const created: IsolatedControllerSession = {
      associationKey: assocKey,
      controllerKey: pad.key,
      controllerId: pad.id,
      startedAtMs: Date.now(),
      lastFrameAtMs: Date.now(),
      activeTestKind: 'none',
      testCancelled: false,
      pressedHistory: new Set<number>(),
      prevPressed: pad.buttons.map((b) => b.pressed),
      pressCounts: {},
      lastPressedMs: {},
      lastResponseMs: {},
      lastReleasePerf: {},
      chatterCounts: {},
      doubleTriggerCounts: {},
      fastTransitionCounts: {},
      phantomCounts: {},
      restingValues: pad.buttons.map((b) => b.value),
      ltSamples: [],
      rtSamples: [],
      intervalsMs: [],
      uiDelaysMs: [],
      spikeTimestampsMs: [],
      lastNativeUs: null,
      lastPacketNumber: null,
      droppedPackets: 0,
      driftLeftSamples: [],
      driftRightSamples: [],
      travelLeftSamples: [],
      travelRightSamples: [],
      leftDrift: null,
      rightDrift: null,
      leftTravel: null,
      rightTravel: null,
      vibration: {
        supported: profile.capabilities.rumble,
        independentMotors: profile.capabilities.independentMotors,
        tested: false,
        passed: null,
        commandLatencyMs: null,
        leftMotorTested: false,
        rightMotorTested: false,
        note: '',
      },
    };
    this.sessions.set(assocKey, created);
    return created;
  }

  public selectDevice(
    pad: UnifiedControllerInput,
    profile: ControllerProfile
  ): IsolatedControllerSession {
    const nextKey = this.resolveAssociationKey(pad, profile);
    if (this.activeKey && this.activeKey !== nextKey) {
      this.cancelActiveTest(this.activeKey);
    }
    this.activeKey = nextKey;
    return this.ensureSession(pad, profile);
  }

  public handleDisconnect(associationKey: string): void {
    this.cancelActiveTest(associationKey);
    if (this.activeKey === associationKey) {
      this.activeKey = null;
    }
  }

  public resetSession(
    pad: UnifiedControllerInput,
    profile: ControllerProfile
  ): IsolatedControllerSession {
    const assocKey = this.resolveAssociationKey(pad, profile);
    this.cancelActiveTest(assocKey);
    this.sessions.delete(assocKey);
    return this.ensureSession(pad, profile);
  }

  public startTest(
    associationKey: string,
    kind: 'drift' | 'travel' | 'quick' | 'suite'
  ): boolean {
    const s = this.sessions.get(associationKey);
    if (!s) return false;
    s.activeTestKind = kind;
    s.testCancelled = false;
    if (kind === 'drift' || kind === 'quick' || kind === 'suite') {
      s.driftLeftSamples = [];
      s.driftRightSamples = [];
    }
    if (kind === 'travel') {
      s.travelLeftSamples = [];
      s.travelRightSamples = [];
      s.leftTravel = null;
      s.rightTravel = null;
    }
    return true;
  }

  public cancelActiveTest(associationKey: string): void {
    const s = this.sessions.get(associationKey);
    if (!s) return;
    if (s.activeTestKind !== 'none') {
      s.testCancelled = true;
      s.activeTestKind = 'none';
    }
  }

  public finishDriftTest(associationKey: string): {
    left: StickDriftResult | null;
    right: StickDriftResult | null;
  } {
    const s = this.sessions.get(associationKey);
    if (!s || s.testCancelled) {
      return { left: null, right: null };
    }
    s.activeTestKind = 'none';
    s.leftDrift = evaluateStickDrift(s.driftLeftSamples);
    s.rightDrift = evaluateStickDrift(s.driftRightSamples);
    return { left: s.leftDrift, right: s.rightDrift };
  }

  public finishTravelTest(associationKey: string): {
    left: StickTravelResult | null;
    right: StickTravelResult | null;
  } {
    const s = this.sessions.get(associationKey);
    if (!s || s.testCancelled) {
      return { left: null, right: null };
    }
    s.activeTestKind = 'none';
    s.leftTravel = evaluateStickTravel(s.travelLeftSamples);
    s.rightTravel = evaluateStickTravel(s.travelRightSamples);
    return { left: s.leftTravel, right: s.rightTravel };
  }

  public ingestFrame(
    associationKey: string,
    pad: UnifiedControllerInput,
    nowPerf: number,
    nowEpoch: number
  ): void {
    const s = this.sessions.get(associationKey);
    if (!s) return;
    s.lastFrameAtMs = nowEpoch;

    if (typeof pad.nativeTimestampUs === 'number' && pad.nativeTimestampUs > 0) {
      if (s.lastNativeUs !== null && pad.nativeTimestampUs > s.lastNativeUs) {
        const dtMs = (pad.nativeTimestampUs - s.lastNativeUs) / 1000;
        s.intervalsMs.push(dtMs);
        if (s.intervalsMs.length > 360) s.intervalsMs.shift();
        if (dtMs > 30) {
          s.spikeTimestampsMs.push(nowEpoch);
          if (s.spikeTimestampsMs.length > 20) s.spikeTimestampsMs.shift();
        }
      }
      s.lastNativeUs = pad.nativeTimestampUs;
      if (pad.timestamp > 0) {
        const deliveryMs = Math.max(0, Math.min(250, nowEpoch - pad.timestamp));
        s.uiDelaysMs.push(deliveryMs);
        if (s.uiDelaysMs.length > 200) s.uiDelaysMs.shift();
      }
    }

    if (typeof pad.packetNumber === 'number') {
      if (s.lastPacketNumber !== null && pad.packetNumber > s.lastPacketNumber + 4) {
        s.droppedPackets += 1;
      }
      s.lastPacketNumber = pad.packetNumber;
    }

    pad.buttons.forEach((btn, idx) => {
      const prev = s.prevPressed[idx] ?? false;
      if (btn.pressed) {
        s.pressedHistory.add(idx);
        if (!prev) {
          s.pressCounts[idx] = (s.pressCounts[idx] ?? 0) + 1;
          const prevPress = s.lastPressedMs[idx] ?? 0;
          if (prevPress > 0) {
            const delta = nowPerf - prevPress;
            s.lastResponseMs[idx] = Number(delta.toFixed(1));
            if (delta < 85) {
              s.doubleTriggerCounts[idx] = (s.doubleTriggerCounts[idx] ?? 0) + 1;
            }
          }
          s.lastPressedMs[idx] = nowEpoch;

          const lastRel = s.lastReleasePerf[idx] ?? 0;
          if (lastRel > 0 && nowPerf - lastRel < 18) {
            s.chatterCounts[idx] = (s.chatterCounts[idx] ?? 0) + 1;
            s.fastTransitionCounts[idx] = (s.fastTransitionCounts[idx] ?? 0) + 1;
          }
          if (s.activeTestKind === 'drift') {
            s.phantomCounts[idx] = (s.phantomCounts[idx] ?? 0) + 1;
          }
        }
      } else if (prev) {
        s.lastReleasePerf[idx] = nowPerf;
      }
      s.prevPressed[idx] = btn.pressed;
    });

    if (pad.buttons[6]) {
      s.ltSamples.push(pad.buttons[6].value);
      if (s.ltSamples.length > 600) s.ltSamples.shift();
    }
    if (pad.buttons[7]) {
      s.rtSamples.push(pad.buttons[7].value);
      if (s.rtSamples.length > 600) s.rtSamples.shift();
    }

    const lx = pad.axes[0] ?? 0;
    const ly = pad.axes[1] ?? 0;
    const rx = pad.axes[2] ?? 0;
    const ry = pad.axes[3] ?? 0;

    if (s.activeTestKind === 'drift' || s.activeTestKind === 'quick' || s.activeTestKind === 'suite') {
      s.driftLeftSamples.push({ x: lx, y: ly, t: nowPerf });
      s.driftRightSamples.push({ x: rx, y: ry, t: nowPerf });
    }
    if (s.activeTestKind === 'travel') {
      s.travelLeftSamples.push({ x: lx, y: ly, t: nowPerf });
      s.travelRightSamples.push({ x: rx, y: ry, t: nowPerf });
    }
  }

  public getDiagnosticsSnapshot(
    associationKey: string,
    pad: UnifiedControllerInput,
    profile: ControllerProfile,
    connectivity: NativeConnectivityStats | null,
    sampleRateHz: number | null,
    language: Language
  ): {
    leftTrigger: TriggerReadingResult | null;
    rightTrigger: TriggerReadingResult | null;
    buttons: ReturnType<typeof evaluateButtonDiagnostics>;
    polling: PollingStabilityResult;
    capabilities: ModelCapabilityMatrix;
    report: ControllerDiagnosticReport;
  } {
    const s = this.ensureSession(pad, profile);
    const leftTrigger = s.ltSamples.length > 0 ? evaluateTriggerChannel(s.ltSamples) : null;
    const rightTrigger = s.rtSamples.length > 0 ? evaluateTriggerChannel(s.rtSamples) : null;
    const buttons = evaluateButtonDiagnostics({
      restingValues: s.restingValues,
      pressedHistory: s.pressedHistory,
      chatterCounts: s.chatterCounts,
      pressCounts: s.pressCounts,
      lastPressedMs: s.lastPressedMs,
      lastResponseMs: s.lastResponseMs,
      doubleTriggerCounts: s.doubleTriggerCounts,
      fastTransitionCounts: s.fastTransitionCounts,
      phantomCounts: s.phantomCounts,
      totalCount: pad.buttons.length,
    });
    const polling = evaluatePollingStability({
      intervalsMs: s.intervalsMs,
      uiDeliveryDelaysMs: s.uiDelaysMs,
      droppedPackets: s.droppedPackets,
      spikeTimestampsMs: s.spikeTimestampsMs,
    });
    const capabilities = resolveModelCapabilities({
      profile,
      leftStickFault: Boolean(s.leftDrift?.driftDetected),
      rightStickFault: Boolean(s.rightDrift?.driftDetected),
      buttonFault: buttons.stuckIndices.length > 0,
    });
    const report = buildDiagnosticReport({
      controllerId: pad.id,
      profile,
      durationSeconds: Math.max(1, Math.round((Date.now() - s.startedAtMs) / 1000)),
      sampleRateHz,
      leftStickDrift: s.leftDrift,
      rightStickDrift: s.rightDrift,
      leftStickTravel: s.leftTravel,
      rightStickTravel: s.rightTravel,
      leftTrigger,
      rightTrigger,
      buttons,
      polling,
      vibration: {
        ...s.vibration,
        supported: profile.capabilities.rumble,
        independentMotors: profile.capabilities.independentMotors,
        note:
          s.vibration.note ||
          (profile.capabilities.rumble
            ? 'Soportada (sin probar)'
            : 'No expuesta por este protocolo'),
      },
      battery: pad.nativeDevice?.battery ?? null,
      connectivity,
      language,
    });

    return {
      leftTrigger,
      rightTrigger,
      buttons,
      polling,
      capabilities,
      report,
    };
  }
}
