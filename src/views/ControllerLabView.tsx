import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Activity,
  AlertTriangle,
  Battery,
  CheckCircle2,
  ClipboardCopy,
  Crosshair,
  Download,
  FileText,
  Gamepad2,
  HeartPulse,
  History,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Square,
  Timer,
  Usb,
  Vibrate,
  Wrench,
} from 'lucide-react';
import { ConsoleButton, ConsolePageHeader } from '../components/ConsolePrimitives';
import {
  PollingTimelineChart,
  StickCloudAndHistogram,
  TriggerLinearityChart,
} from '../components/ControllerDiagnosticsCharts';
import { ControllerVisualizer } from '../components/ControllerVisualizer';
import { ControllerInnovationPanel } from '../components/ControllerInnovationPanel';
import { PrecisionCalibrationStudio } from '../components/PrecisionCalibrationStudio';
import { Dictionary } from '../data/i18n';
import {
  buildDiagnosticReport,
  compareDiagnosticReports,
  computeConditionScore,
  CONTROLLER_COMPATIBILITY_MATRIX,
  ControllerDiagnosticReport,
  ControllerFamily,
  ControllerModelId,
  ControllerProfile,
  correlateFaults,
  DiagnosticComponentStatus,
  evaluateButtonDiagnostics,
  evaluatePollingStability,
  evaluateStickDrift,
  evaluateStickTravel,
  evaluateTriggerChannel,
  formatControllerReportMarkdown,
  identifyControllerProfile,
  InputProtocol,
  loadControllerReportHistory,
  loadSavedControllerReports,
  mergeControllerSources,
  saveControllerReport,
  StickCalibrationProfile,
  StickDriftResult,
  StickSample,
  StickTravelResult,
  UnifiedControllerInput,
  VibrationDiagnosticResult,
} from '../services/controllerLab';
import { Language } from '../types/evo';
import {
  EvoPlatform,
  NativeConnectivityStats,
  NativeControllerScanResult,
  NativeControllerState,
  NativeWindowsControllerDevice,
} from '../types/platform';

interface ControllerLabViewProps {
  language: Language;
  dict: Dictionary;
  platform: EvoPlatform;
  onCalibrationModeChange?: (calibrating: boolean) => void;
  onExitTest?: () => void;
}

type LabTabId = 'overview' | 'studio' | 'innovation' | 'sticks' | 'telemetry' | 'suite' | 'reports';

type UnifiedGamepadSnapshot = UnifiedControllerInput;

function readRawGamepads(): Gamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  return Array.from(navigator.getGamepads()).filter((pad): pad is Gamepad => Boolean(pad));
}

function buttonLabel(index: number, family: string, modelId: string, language: Language): string {
  const es = language === 'es';
  if (family === 'playstation') {
    const selectLabel = modelId === 'ps3' ? 'SELECT' : modelId === 'ps5' ? 'Create' : 'Share';
    const startLabel = modelId === 'ps3' ? 'START' : 'Options';
    const ps = es
      ? ['Cruz ✕', 'Círculo ○', 'Cuadrado □', 'Triángulo △', 'L1', 'R1', 'L2', 'R2', selectLabel, startLabel, 'L3', 'R3', '↑', '↓', '←', '→', 'PS', 'Touchpad', 'Mute']
      : ['Cross ✕', 'Circle ○', 'Square □', 'Triangle △', 'L1', 'R1', 'L2', 'R2', selectLabel, startLabel, 'L3', 'R3', '↑', '↓', '←', '→', 'PS', 'Touchpad', 'Mute'];
    return ps[index] ?? `B${index}`;
  }
  if (family === 'nintendo') {
    return ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'][index] ?? `B${index}`;
  }
  const xbox = es
    ? ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Ver', 'Menú', 'LS', 'RS', '↑', '↓', '←', '→', 'Guía']
    : ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Guide'];
  return xbox[index] ?? `B${index}`;
}

function statusBadgeMeta(status: DiagnosticComponentStatus, es: boolean) {
  switch (status) {
    case 'correct':
      return {
        label: es ? 'Correcto' : 'Healthy',
        cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/30',
      };
    case 'warning':
      return {
        label: es ? 'Advertencia' : 'Warning',
        cls: 'bg-[#F5D400]/15 text-[#F5D400] ring-[#F5D400]/35',
      };
    case 'fault':
      return {
        label: es ? 'Falla' : 'Fault',
        cls: 'bg-red-500/18 text-red-300 ring-red-400/35',
      };
    case 'unsupported':
      return {
        label: es ? 'No compatible' : 'Unsupported',
        cls: 'bg-white/[0.06] text-[#9CA3AF] ring-white/[0.12]',
      };
    case 'unavailable':
      return {
        label: es ? 'Dato no disponible' : 'Unavailable',
        cls: 'bg-white/[0.06] text-[#9CA3AF] ring-white/[0.12]',
      };
    default:
      return {
        label: es ? 'No comprobado' : 'Untested',
        cls: 'bg-[#087EFF]/14 text-[#60B4FF] ring-[#087EFF]/30',
      };
  }
}

export function ControllerLabView({
  language,
  dict,
  platform,
  onCalibrationModeChange,
  onExitTest,
}: ControllerLabViewProps) {
  const es = language === 'es';
  const labels = dict.controllerLab;
  const runningInTauri = isTauri();

  const [activeTab, setActiveTab] = useState<LabTabId>('overview');
  const [controllerExpanded, setControllerExpanded] = useState(false);
  const [browserSnapshots, setBrowserSnapshots] = useState<UnifiedGamepadSnapshot[]>([]);
  const [nativeDevices, setNativeDevices] = useState<NativeWindowsControllerDevice[]>([]);
  const [nativeStates, setNativeStates] = useState<Record<string, NativeControllerState>>({});
  const [connectivity, setConnectivity] = useState<NativeConnectivityStats | null>(null);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [selectedKey, setSelectedKey] = useState<string>('');
  const [sampleRateHz, setSampleRateHz] = useState<number | null>(null);

  // Interactive session tracking refs (avoid GC churn at 120Hz)
  const sessionStartRef = useRef<number>(Date.now());
  const pressedHistoryRef = useRef<Set<number>>(new Set());
  const prevPressedRef = useRef<boolean[]>([]);
  const pressCountsRef = useRef<Record<number, number>>({});
  const lastPressedMsRef = useRef<Record<number, number>>({});
  const lastResponseMsRef = useRef<Record<number, number>>({});
  const lastReleaseTimeRef = useRef<Record<number, number>>({});
  const chatterCountsRef = useRef<Record<number, number>>({});
  const doubleTriggerCountsRef = useRef<Record<number, number>>({});
  const fastTransitionCountsRef = useRef<Record<number, number>>({});
  const phantomCountsRef = useRef<Record<number, number>>({});
  const restingValuesRef = useRef<number[]>([]);
  const ltSamplesRef = useRef<number[]>([]);
  const rtSamplesRef = useRef<number[]>([]);

  // Polling & timing refs
  const intervalsRef = useRef<number[]>([]);
  const uiDelaysRef = useRef<number[]>([]);
  const spikeTsRef = useRef<number[]>([]);
  const lastNativeUsRef = useRef<number | null>(null);
  const lastPacketRef = useRef<number | null>(null);
  const droppedPacketsRef = useRef<number>(0);

  // Native Hz tracker
  const nativeFramesRef = useRef({ count: 0, windowStart: performance.now() });

  // Drift, Travel & Calibration state
  const [driftTesting, setDriftTesting] = useState(false);
  const driftLeftSamplesRef = useRef<StickSample[]>([]);
  const driftRightSamplesRef = useRef<StickSample[]>([]);
  const [leftDrift, setLeftDrift] = useState<StickDriftResult | null>(null);
  const [rightDrift, setRightDrift] = useState<StickDriftResult | null>(null);

  const [travelRecording, setTravelRecording] = useState(false);
  const travelLeftSamplesRef = useRef<StickSample[]>([]);
  const travelRightSamplesRef = useRef<StickSample[]>([]);
  const [leftTravel, setLeftTravel] = useState<StickTravelResult | null>(null);
  const [rightTravel, setRightTravel] = useState<StickTravelResult | null>(null);

  const [leftCal, setLeftCal] = useState<StickCalibrationProfile>({
    centerX: 0,
    centerY: 0,
    deadzonePct: 8,
    outerScale: 1,
  });
  const [rightCal, setRightCal] = useState<StickCalibrationProfile>({
    centerX: 0,
    centerY: 0,
    deadzonePct: 8,
    outerScale: 1,
  });

  // Automated test runner state
  const [suiteRunning, setSuiteRunning] = useState<string | null>(null);
  const [suiteDurationSec, setSuiteDurationSec] = useState<number>(10);
  const [suiteProgressPct, setSuiteProgressPct] = useState<number>(0);
  const suiteCancelRef = useRef<boolean>(false);

  const [testedCount, setTestedCount] = useState(0);
  const [vibIntensityPct, setVibIntensityPct] = useState<number>(75);
  const [hapticStatus, setHapticStatus] = useState<VibrationDiagnosticResult>({
    supported: false,
    independentMotors: false,
    tested: false,
    passed: null,
    commandLatencyMs: null,
    leftMotorTested: false,
    rightMotorTested: false,
    note: '',
  });

  const [savedReports, setSavedReports] = useState<Record<string, ControllerDiagnosticReport>>(
    () => loadSavedControllerReports()
  );
  const [activeReport, setActiveReport] = useState<ControllerDiagnosticReport | null>(null);
  const [compareReportId, setCompareReportId] = useState<string>('');
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const driftTestingRef = useRef(false);
  const travelRecordingRef = useRef(false);
  driftTestingRef.current = driftTesting;
  travelRecordingRef.current = travelRecording;

  useEffect(() => {
    const isCalibrating = activeTab === 'studio' || driftTesting || travelRecording;
    onCalibrationModeChange?.(isCalibrating);
    return () => {
      onCalibrationModeChange?.(false);
    };
  }, [activeTab, driftTesting, travelRecording, onCalibrationModeChange]);

  const handleScanDevices = useCallback(async () => {
    setScanning(true);
    setScanFeedback(null);
    try {
      if (platform.scanNativeControllers) {
        const res = await platform.scanNativeControllers();
        setNativeDevices(res.devices);
        setConnectivity(res.connectivity);
        const readableCount = res.devices.filter((d) => d.readable).length;
        setScanFeedback(
          res.devices.length === 0
            ? es
              ? 'Escaneo completado: 0 dispositivos de mando detectados por Windows.'
              : 'Scan complete: 0 controller devices detected by Windows.'
            : es
              ? `Escaneo completado: ${res.devices.length} dispositivo(s) detectado(s) (${readableCount} con lectura activa).`
              : `Scan complete: ${res.devices.length} device(s) detected (${readableCount} readable).`
        );
      } else {
        const pads = readRawGamepads();
        setScanFeedback(
          es
            ? `Escaneo Gamepad API: ${pads.length} mando(s) activo(s).`
            : `Gamepad API scan: ${pads.length} active controller(s).`
        );
      }
    } catch (err) {
      setScanFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  }, [es, platform]);

  // Native Tauri Windows real-time event stream (SetupAPI + HID + XInput)
  useEffect(() => {
    if (!runningInTauri || !platform.startNativeControllerStream) return;
    let active = true;
    let unlistenDevices: (() => void) | null = null;
    let unlistenStates: (() => void) | null = null;

    const setup = async () => {
      unlistenDevices = await listen<NativeControllerScanResult>(
        'evo://controllers-updated',
        (event) => {
          if (!active) return;
          setNativeDevices(event.payload.devices);
          if (event.payload.connectivity) {
            setConnectivity(event.payload.connectivity);
          }
        }
      );

      unlistenStates = await listen<NativeControllerState[]>(
        'evo://controller-states',
        (event) => {
          if (!active) return;
          const map: Record<string, NativeControllerState> = {};
          for (const st of event.payload) {
            map[st.id] = st;
          }
          setNativeStates(map);

          const now = performance.now();
          nativeFramesRef.current.count += 1;
          if (now - nativeFramesRef.current.windowStart >= 500) {
            const hz = Math.round(
              (nativeFramesRef.current.count * 1000) /
                (now - nativeFramesRef.current.windowStart)
            );
            setSampleRateHz(hz);
            nativeFramesRef.current = { count: 0, windowStart: now };
          }
        }
      );

      await platform.startNativeControllerStream?.();
    };

    void setup();

    return () => {
      active = false;
      unlistenDevices?.();
      unlistenStates?.();
      void platform.stopNativeControllerStream?.();
    };
  }, [platform, runningInTauri]);

  // Browser Gamepad API fallback
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    let hzWindowStart = performance.now();
    let mounted = true;

    const tick = (now: number) => {
      if (!mounted) return;
      const pads = readRawGamepads();
      if (pads.length === 0) {
        setBrowserSnapshots([]);
        rafId = 0;
        return;
      }

      const next: UnifiedGamepadSnapshot[] = pads.map((pad) => ({
        key: `browser-${pad.index}`,
        source: 'browser',
        browserIndex: pad.index,
        id: pad.id,
        mapping: pad.mapping,
        connected: pad.connected,
        timestamp: pad.timestamp,
        buttons: pad.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
        axes: Array.from(pad.axes),
        hasVibration: Boolean(pad.vibrationActuator),
      }));
      setBrowserSnapshots(next);

      frameCount += 1;
      if (now - hzWindowStart >= 500) {
        if (!runningInTauri) {
          setSampleRateHz(Math.round((frameCount * 1000) / (now - hzWindowStart)));
        }
        frameCount = 0;
        hzWindowStart = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const handleChange = () => {
      const pads = readRawGamepads();
      if (pads.length === 0) {
        setBrowserSnapshots([]);
        return;
      }
      if (!rafId) {
        frameCount = 0;
        hzWindowStart = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('gamepadconnected', handleChange);
    window.addEventListener('gamepaddisconnected', handleChange);
    handleChange();
    const timer = window.setInterval(() => {
      if (!rafId && readRawGamepads().length > 0) handleChange();
    }, 600);

    return () => {
      mounted = false;
      window.clearInterval(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', handleChange);
      window.removeEventListener('gamepaddisconnected', handleChange);
    };
  }, [runningInTauri]);

  // Merge native devices + browser gamepads WITHOUT duplicating physical devices or hiding other sources
  const unifiedControllers = useMemo<UnifiedGamepadSnapshot[]>(
    () => mergeControllerSources(nativeDevices, nativeStates, browserSnapshots),
    [nativeDevices, nativeStates, browserSnapshots]
  );

  const degradedNativeDevices = useMemo(
    () => nativeDevices.filter((d) => !d.readable),
    [nativeDevices]
  );

  const activePad = useMemo(() => {
    if (unifiedControllers.length === 0) return null;
    return unifiedControllers.find((c) => c.key === selectedKey) ?? unifiedControllers[0];
  }, [unifiedControllers, selectedKey]);

  const resetControllerSession = useCallback(
    (initialButtons: Array<{ pressed: boolean; value: number }>) => {
      sessionStartRef.current = Date.now();
      pressedHistoryRef.current = new Set();
      prevPressedRef.current = initialButtons.map((b) => b.pressed);
      pressCountsRef.current = {};
      lastPressedMsRef.current = {};
      lastResponseMsRef.current = {};
      lastReleaseTimeRef.current = {};
      chatterCountsRef.current = {};
      doubleTriggerCountsRef.current = {};
      fastTransitionCountsRef.current = {};
      phantomCountsRef.current = {};
      restingValuesRef.current = initialButtons.map((b) => b.value);
      ltSamplesRef.current = [];
      rtSamplesRef.current = [];
      intervalsRef.current = [];
      uiDelaysRef.current = [];
      spikeTsRef.current = [];
      lastNativeUsRef.current = null;
      lastPacketRef.current = null;
      droppedPacketsRef.current = 0;
      driftLeftSamplesRef.current = [];
      driftRightSamplesRef.current = [];
      travelLeftSamplesRef.current = [];
      travelRightSamplesRef.current = [];
      setLeftDrift(null);
      setRightDrift(null);
      setLeftTravel(null);
      setRightTravel(null);
      setTestedCount(0);
      setActiveReport(null);
      setHapticStatus({
        supported: false,
        independentMotors: false,
        tested: false,
        passed: null,
        commandLatencyMs: null,
        leftMotorTested: false,
        rightMotorTested: false,
        note: '',
      });
    },
    []
  );

  useEffect(() => {
    if (!activePad) return;
    resetControllerSession(activePad.buttons);
  }, [activePad?.key, resetControllerSession]);

  // Process live input frames (buttons, triggers, polling timing, drift, travel)
  useEffect(() => {
    if (!activePad) return;
    const nowPerf = performance.now();
    const nowEpoch = Date.now();

    // Polling timing telemetry
    if (typeof activePad.nativeTimestampUs === 'number' && activePad.nativeTimestampUs > 0) {
      if (lastNativeUsRef.current !== null && activePad.nativeTimestampUs > lastNativeUsRef.current) {
        const dtMs = (activePad.nativeTimestampUs - lastNativeUsRef.current) / 1000;
        intervalsRef.current.push(dtMs);
        if (intervalsRef.current.length > 360) intervalsRef.current.shift();
        if (dtMs > 30) {
          spikeTsRef.current.push(nowEpoch);
          if (spikeTsRef.current.length > 20) spikeTsRef.current.shift();
        }
      }
      lastNativeUsRef.current = activePad.nativeTimestampUs;
      if (activePad.timestamp > 0) {
        const deliveryMs = Math.max(0, Math.min(250, nowEpoch - activePad.timestamp));
        uiDelaysRef.current.push(deliveryMs);
        if (uiDelaysRef.current.length > 200) uiDelaysRef.current.shift();
      }
    }

    if (typeof activePad.packetNumber === 'number') {
      if (
        lastPacketRef.current !== null &&
        activePad.packetNumber > lastPacketRef.current + 1
      ) {
        // Note: dwPacketNumber only increments on state change in XInput, so gaps >1 mean rapid changes
        // Only count as dropped if >4 skipped within 1 poll interval
        if (activePad.packetNumber - lastPacketRef.current > 4) {
          droppedPacketsRef.current += 1;
        }
      }
      lastPacketRef.current = activePad.packetNumber;
    }

    activePad.buttons.forEach((btn, idx) => {
      const prev = prevPressedRef.current[idx] ?? false;
      if (btn.pressed) {
        pressedHistoryRef.current.add(idx);
        if (!prev) {
          pressCountsRef.current[idx] = (pressCountsRef.current[idx] ?? 0) + 1;
          const prevPress = lastPressedMsRef.current[idx] ?? 0;
          if (prevPress > 0) {
            const delta = nowPerf - prevPress;
            lastResponseMsRef.current[idx] = Number(delta.toFixed(1));
            if (delta < 85) {
              doubleTriggerCountsRef.current[idx] =
                (doubleTriggerCountsRef.current[idx] ?? 0) + 1;
            }
          }
          lastPressedMsRef.current[idx] = nowEpoch;

          const lastRelease = lastReleaseTimeRef.current[idx] ?? 0;
          if (lastRelease > 0 && nowPerf - lastRelease < 18) {
            chatterCountsRef.current[idx] = (chatterCountsRef.current[idx] ?? 0) + 1;
            fastTransitionCountsRef.current[idx] =
              (fastTransitionCountsRef.current[idx] ?? 0) + 1;
          }

          if (driftTestingRef.current) {
            phantomCountsRef.current[idx] = (phantomCountsRef.current[idx] ?? 0) + 1;
          }
        }
      } else if (prev) {
        lastReleaseTimeRef.current[idx] = nowPerf;
      }
      prevPressedRef.current[idx] = btn.pressed;
    });

    if (pressedHistoryRef.current.size !== testedCount) {
      setTestedCount(pressedHistoryRef.current.size);
    }

    if (activePad.buttons[6]) {
      ltSamplesRef.current.push(activePad.buttons[6].value);
      if (ltSamplesRef.current.length > 600) ltSamplesRef.current.shift();
    }
    if (activePad.buttons[7]) {
      rtSamplesRef.current.push(activePad.buttons[7].value);
      if (rtSamplesRef.current.length > 600) rtSamplesRef.current.shift();
    }

    const lx = activePad.axes[0] ?? 0;
    const ly = activePad.axes[1] ?? 0;
    const rx = activePad.axes[2] ?? 0;
    const ry = activePad.axes[3] ?? 0;

    if (driftTestingRef.current) {
      driftLeftSamplesRef.current.push({ x: lx, y: ly, t: nowPerf });
      driftRightSamplesRef.current.push({ x: rx, y: ry, t: nowPerf });
    }

    if (travelRecordingRef.current) {
      travelLeftSamplesRef.current.push({ x: lx, y: ly, t: nowPerf });
      travelRightSamplesRef.current.push({ x: rx, y: ry, t: nowPerf });
      if (travelLeftSamplesRef.current.length % 4 === 0) {
        setLeftTravel(evaluateStickTravel(travelLeftSamplesRef.current));
        setRightTravel(evaluateStickTravel(travelRightSamplesRef.current));
      }
    }
  }, [activePad, testedCount]);

  const profile = useMemo<ControllerProfile | null>(() => {
    if (!activePad) return null;
    if (activePad.nativeDevice) {
      const nd = activePad.nativeDevice;
      const protocol: InputProtocol =
        nd.protocol === 'XInput' || nd.protocol === 'DirectInput' || nd.protocol === 'HID'
          ? nd.protocol
          : 'HID';
      return {
        modelId: nd.modelId as ControllerModelId,
        modelName: nd.modelName,
        manufacturer: nd.manufacturer,
        family: nd.family as ControllerFamily,
        vendorId: nd.vendorId,
        productId: nd.productId,
        protocol,
        protocolSource: 'windows-native',
        capabilities: {
          standardMapping: true,
          analogTriggers: nd.modelId !== 'switch-pro',
          rumble: nd.supportsRumble,
          independentMotors: nd.supportsIndependentMotors,
          batteryExposed: nd.battery.available,
          gyroExposed: false,
          touchpadExposed: false,
        },
      };
    }

    return identifyControllerProfile({
      id: activePad.id,
      mapping: activePad.mapping,
      buttonsCount: activePad.buttons.length,
      axesCount: activePad.axes.length,
      hasVibrationActuator: activePad.hasVibration,
    });
  }, [activePad]);

  const leftTriggerEval = useMemo(
    () => (ltSamplesRef.current.length > 0 ? evaluateTriggerChannel(ltSamplesRef.current) : null),
    [activePad?.timestamp]
  );
  const rightTriggerEval = useMemo(
    () => (rtSamplesRef.current.length > 0 ? evaluateTriggerChannel(rtSamplesRef.current) : null),
    [activePad?.timestamp]
  );

  const buttonDiagnostics = useMemo(() => {
    if (!activePad) return null;
    return evaluateButtonDiagnostics({
      restingValues: restingValuesRef.current,
      pressedHistory: pressedHistoryRef.current,
      chatterCounts: chatterCountsRef.current,
      pressCounts: pressCountsRef.current,
      lastPressedMs: lastPressedMsRef.current,
      lastResponseMs: lastResponseMsRef.current,
      doubleTriggerCounts: doubleTriggerCountsRef.current,
      fastTransitionCounts: fastTransitionCountsRef.current,
      phantomCounts: phantomCountsRef.current,
      totalCount: activePad.buttons.length,
    });
  }, [activePad, testedCount, activePad?.timestamp]);

  const pollingStats = useMemo(
    () =>
      evaluatePollingStability({
        intervalsMs: intervalsRef.current,
        uiDeliveryDelaysMs: uiDelaysRef.current,
        droppedPackets: droppedPacketsRef.current,
        spikeTimestampsMs: spikeTsRef.current,
      }),
    [activePad?.timestamp]
  );

  const liveCondition = useMemo(() => {
    if (!profile) return null;
    return computeConditionScore({
      profile,
      leftStickDrift: leftDrift,
      rightStickDrift: rightDrift,
      leftStickTravel: leftTravel,
      rightStickTravel: rightTravel,
      leftTrigger: leftTriggerEval,
      rightTrigger: rightTriggerEval,
      buttons: buttonDiagnostics,
      polling: pollingStats,
      vibration: {
        ...hapticStatus,
        supported: profile.capabilities.rumble,
        independentMotors: profile.capabilities.independentMotors,
      },
      battery: activePad?.nativeDevice?.battery ?? null,
      connectivity,
    });
  }, [
    profile,
    leftDrift,
    rightDrift,
    leftTravel,
    rightTravel,
    leftTriggerEval,
    rightTriggerEval,
    buttonDiagnostics,
    pollingStats,
    hapticStatus,
    activePad?.nativeDevice?.battery,
    connectivity,
  ]);

  const liveFindings = useMemo(
    () =>
      correlateFaults({
        leftStickDrift: leftDrift,
        rightStickDrift: rightDrift,
        leftStickTravel: leftTravel,
        rightStickTravel: rightTravel,
        leftTrigger: leftTriggerEval,
        rightTrigger: rightTriggerEval,
        buttons: buttonDiagnostics,
        polling: pollingStats,
        connectivity,
        language,
      }),
    [
      leftDrift,
      rightDrift,
      leftTravel,
      rightTravel,
      leftTriggerEval,
      rightTriggerEval,
      buttonDiagnostics,
      pollingStats,
      connectivity,
      language,
    ]
  );

  const historyList = useMemo(
    () => (activePad ? loadControllerReportHistory(activePad.id) : []),
    [activePad?.id, savedReports]
  );

  const lastSavedForPad = activePad ? savedReports[activePad.id] ?? null : null;

  const runDriftTest = (durationMs = 2000) => {
    if (!activePad || driftTesting) return;
    driftLeftSamplesRef.current = [];
    driftRightSamplesRef.current = [];
    setDriftTesting(true);
    window.setTimeout(() => {
      setDriftTesting(false);
      const l = evaluateStickDrift(driftLeftSamplesRef.current);
      const r = evaluateStickDrift(driftRightSamplesRef.current);
      setLeftDrift(l);
      setRightDrift(r);
      setLeftCal((prev) => ({
        ...prev,
        centerX: l.lastX,
        centerY: l.lastY,
        deadzonePct: l.recommendedDeadzonePct,
      }));
      setRightCal((prev) => ({
        ...prev,
        centerX: r.lastX,
        centerY: r.lastY,
        deadzonePct: r.recommendedDeadzonePct,
      }));
    }, durationMs);
  };

  const toggleTravelTest = () => {
    if (!activePad) return;
    if (travelRecording) {
      setTravelRecording(false);
      setLeftTravel(evaluateStickTravel(travelLeftSamplesRef.current));
      setRightTravel(evaluateStickTravel(travelRightSamplesRef.current));
    } else {
      travelLeftSamplesRef.current = [];
      travelRightSamplesRef.current = [];
      setLeftTravel(null);
      setRightTravel(null);
      setTravelRecording(true);
    }
  };

  const runVibrationTest = async (mode: 'dual' | 'left' | 'right') => {
    if (!activePad || !profile) return;
    const scale = Math.max(0.1, Math.min(1, vibIntensityPct / 100));
    const strong = mode === 'right' ? 0 : scale;
    const weak = mode === 'left' ? 0 : scale;

    if (activePad.nativeDevice && platform.vibrateNativeController) {
      try {
        const res = await platform.vibrateNativeController(
          activePad.nativeDevice.id,
          strong,
          weak,
          280
        );
        setHapticStatus((prev) => ({
          supported: profile.capabilities.rumble,
          independentMotors: profile.capabilities.independentMotors,
          tested: true,
          passed: res.sent,
          commandLatencyMs: res.commandLatencyMs,
          leftMotorTested: prev.leftMotorTested || mode !== 'right',
          rightMotorTested: prev.rightMotorTested || mode !== 'left',
          note: `${res.note} (${res.commandLatencyMs} ms)`,
        }));
      } catch (err) {
        setHapticStatus((prev) => ({
          ...prev,
          supported: profile.capabilities.rumble,
          independentMotors: profile.capabilities.independentMotors,
          tested: true,
          passed: false,
          note: err instanceof Error ? err.message : String(err),
        }));
      }
      return;
    }

    const rawPad =
      activePad.browserIndex !== null
        ? readRawGamepads().find((p) => p.index === activePad.browserIndex)
        : undefined;
    const actuator = rawPad?.vibrationActuator;
    if (!actuator) {
      setHapticStatus((prev) => ({
        ...prev,
        supported: false,
        tested: true,
        passed: false,
        note: labels.vibrationUnavailable,
      }));
      return;
    }
    try {
      const t0 = performance.now();
      await actuator.playEffect('dual-rumble', {
        duration: 240,
        strongMagnitude: strong,
        weakMagnitude: weak,
      });
      const lat = Number((performance.now() - t0).toFixed(2));
      setHapticStatus((prev) => ({
        supported: true,
        independentMotors: false,
        tested: true,
        passed: true,
        commandLatencyMs: lat,
        leftMotorTested: prev.leftMotorTested || mode !== 'right',
        rightMotorTested: prev.rightMotorTested || mode !== 'left',
        note: es
          ? `Comando aceptado por Gamepad API (${lat} ms). Verifica vibración física.`
          : `Command accepted by Gamepad API (${lat} ms). Verify physical motor.`,
      }));
    } catch {
      setHapticStatus((prev) => ({
        ...prev,
        supported: true,
        tested: true,
        passed: false,
        note: es
          ? 'El controlador rechazó la prueba de vibración.'
          : 'Controller rejected the vibration effect.',
      }));
    }
  };

  const startAutomatedSuite = (mode: 'quick' | 'full' | 'stability') => {
    if (!activePad || suiteRunning) return;
    const totalSec = mode === 'quick' ? 5 : suiteDurationSec;
    suiteCancelRef.current = false;
    setSuiteRunning(mode);
    setSuiteProgressPct(0);

    // Start drift sampling during the initial window
    driftLeftSamplesRef.current = [];
    driftRightSamplesRef.current = [];
    setDriftTesting(true);

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (suiteCancelRef.current) {
        window.clearInterval(timer);
        setDriftTesting(false);
        setSuiteRunning(null);
        setSuiteProgressPct(0);
        return;
      }
      const elapsedSec = (Date.now() - startedAt) / 1000;
      const pct = Math.min(100, Math.round((elapsedSec / totalSec) * 100));
      setSuiteProgressPct(pct);

      if (elapsedSec >= totalSec) {
        window.clearInterval(timer);
        setDriftTesting(false);
        setLeftDrift(evaluateStickDrift(driftLeftSamplesRef.current));
        setRightDrift(evaluateStickDrift(driftRightSamplesRef.current));
        setSuiteRunning(null);
      }
    }, 120);
  };

  const cancelAutomatedSuite = () => {
    suiteCancelRef.current = true;
  };

  const generateReport = () => {
    if (!activePad || !profile) return;
    const durationSeconds = Math.max(
      1,
      Math.round((Date.now() - sessionStartRef.current) / 1000)
    );
    const report = buildDiagnosticReport({
      controllerId: activePad.id,
      profile,
      durationSeconds,
      sampleRateHz,
      leftStickDrift: leftDrift,
      rightStickDrift: rightDrift,
      leftStickTravel: leftTravel,
      rightStickTravel: rightTravel,
      leftTrigger: leftTriggerEval,
      rightTrigger: rightTriggerEval,
      buttons: buttonDiagnostics,
      polling: pollingStats,
      vibration: {
        ...hapticStatus,
        supported: profile.capabilities.rumble,
        independentMotors: profile.capabilities.independentMotors,
        note:
          hapticStatus.note ||
          (profile.capabilities.rumble
            ? es
              ? 'Soportada (sin probar)'
              : 'Supported (not tested)'
            : labels.vibrationUnavailable),
      },
      battery: activePad.nativeDevice?.battery ?? null,
      connectivity,
      language,
    });
    setActiveReport(report);
    setSavedReports(saveControllerReport(report));
    setActiveTab('reports');
  };

  const copyMarkdownReport = async () => {
    if (!activeReport) return;
    const md = formatControllerReportMarkdown(activeReport, language);
    try {
      await navigator.clipboard.writeText(md);
      setCopyFeedback(es ? 'Informe copiado al portapapeles.' : 'Report copied to clipboard.');
    } catch {
      setCopyFeedback(es ? 'No se pudo copiar automáticamente.' : 'Clipboard write unavailable.');
    }
    window.setTimeout(() => setCopyFeedback(null), 2400);
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const comparison = useMemo(() => {
    if (!activeReport || !compareReportId) return null;
    const prev = historyList.find((h) => h.id === compareReportId);
    if (!prev) return null;
    return compareDiagnosticReports(prev, activeReport, language);
  }, [activeReport, compareReportId, historyList, language]);

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-6 px-4 pt-6 pb-14 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker="EVO CONTROLLER LAB / HARDWARE DIAGNOSTICS"
          title={labels.title}
          subtitle={
            es
              ? 'Centro de diagnóstico hardware en tiempo real: detección nativa Windows (SetupAPI, HID, XInput, DsHidMini), calibración, análisis temporal, correlación de fallas e informes.'
              : 'Real-time hardware diagnostic center: native Windows detection, calibration, polling stability, fault correlation, and technical reporting.'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ConsoleButton
                variant="secondary"
                size="sm"
                onClick={() => void handleScanDevices()}
                disabled={scanning}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {es ? 'Escanear dispositivos' : 'Scan devices'}
              </ConsoleButton>
              {activePad && (
                <>
                  <span className="font-mono-tabular inline-flex items-center gap-2 rounded-full bg-[#087EFF]/16 px-3.5 py-2 text-xs font-bold text-[#60B4FF] ring-1 ring-inset ring-[#087EFF]/35">
                    <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                    {sampleRateHz ? `${sampleRateHz} Hz` : 'LIVE'}
                  </span>
                  <ConsoleButton
                    variant="secondary"
                    size="sm"
                    onClick={() => resetControllerSession(activePad.buttons)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {es ? 'Reiniciar' : 'Reset'}
                  </ConsoleButton>
                  <ConsoleButton variant="primary" size="sm" onClick={generateReport}>
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {es ? 'Generar informe' : 'Generate report'}
                  </ConsoleButton>
                </>
              )}
              {onExitTest && (
                <ConsoleButton variant="danger" size="sm" onClick={onExitTest}>
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  {es ? 'Finalizar prueba' : 'Exit test'}
                </ConsoleButton>
              )}
            </div>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F5D400]/30 bg-[#F5D400]/[0.07] px-4 py-2.5 text-xs">
          <span className="font-mono-tabular font-bold text-[#F5D400]">
            {es
              ? 'CAPTURA EXCLUSIVA ACTIVA · Ningún botón del mando cambiará de pantalla mientras pruebas.'
              : 'EXCLUSIVE INPUT CAPTURE · Controller buttons will not trigger global navigation.'}
          </span>
          {onExitTest && (
            <button
              type="button"
              onClick={onExitTest}
              className="font-mono-tabular text-[11px] font-bold text-white underline decoration-[#F5D400]/60 underline-offset-4 hover:text-[#F5D400]"
            >
              {es ? 'Volver a EVO Console' : 'Return to EVO Console'}
            </button>
          )}
        </div>

        {scanFeedback && (
          <div
            role="status"
            className="rounded-2xl border border-[#087EFF]/35 bg-[#087EFF]/10 px-4 py-3 text-xs font-semibold text-[#93C5FD]"
          >
            {scanFeedback}
          </div>
        )}

        {degradedNativeDevices.length > 0 && (
          <section className="space-y-2">
            {degradedNativeDevices.map((dev) => (
              <div
                key={dev.id}
                className="flex items-start gap-3 rounded-2xl border border-[#F5D400]/40 bg-[#F5D400]/10 p-4 text-xs"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F5D400]" aria-hidden="true" />
                <div>
                  <p className="font-bold text-white">
                    {dev.modelName} ({dev.vendorId}:{dev.productId}) —{' '}
                    {es ? 'Detectado sin lectura activa' : 'Detected without readable input'}
                  </p>
                  <p className="mt-1 text-[#E5E7EB]">{dev.readError}</p>
                </div>
              </div>
            ))}
          </section>
        )}

        {!activePad || !profile || !liveCondition ? (
          <section className="evo-panel-strong relative overflow-hidden rounded-[32px] p-8 sm:p-12">
            <div
              aria-hidden="true"
              className="evo-telemetry-grid pointer-events-none absolute inset-0 opacity-50"
            />
            <div className="relative z-10 mx-auto max-w-3xl text-center">
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-[#F5D400]/12 text-[#F5D400] ring-1 ring-inset ring-[#F5D400]/35">
                <Radio className="h-9 w-9" aria-hidden="true" />
              </div>
              <h2 className="font-display mt-6 text-4xl font-extrabold tracking-wide text-white sm:text-5xl">
                {es ? 'Conecta un mando y pulsa Escanear' : 'Connect a controller and scan'}
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                {es
                  ? 'Conecta tu DualShock 3 (con DsHidMini), DualShock 4, DualSense, Xbox o mando USB HID y pulsa «Escanear dispositivos».'
                  : 'Connect your DualShock 3 (with DsHidMini), DualShock 4, DualSense, Xbox, or USB HID gamepad and click Scan devices.'}
              </p>
              <div className="mt-7 flex justify-center">
                <ConsoleButton
                  variant="primary"
                  size="lg"
                  onClick={() => void handleScanDevices()}
                  disabled={scanning}
                >
                  <RefreshCw
                    className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {es ? 'Escanear dispositivos' : 'Scan devices'}
                </ConsoleButton>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* DIAGNOSTIC CENTER SUMMARY BAR */}
            <section className="evo-panel-strong rounded-[28px] p-5 sm:p-6">
              <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
                <div className="flex flex-col justify-between gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular inline-flex items-center gap-1.5 rounded-full bg-[#087EFF]/16 px-3 py-1 text-[10px] font-bold tracking-[0.14em] text-[#60B4FF] uppercase">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#087EFF]" />
                          {labels.connected}
                        </span>
                        <span className="font-mono-tabular rounded-full bg-[#F5D400]/16 px-3 py-1 text-[10px] font-bold tracking-[0.12em] text-[#F5D400]">
                          {profile.protocol}
                        </span>
                        {activePad.nativeDevice?.driverHint && (
                          <span className="font-mono-tabular rounded-full bg-white/[0.08] px-3 py-1 text-[10px] font-semibold text-white">
                            {activePad.nativeDevice.driverHint}
                          </span>
                        )}
                      </div>
                      <h2 className="font-display mt-2.5 text-3xl leading-none font-extrabold tracking-wide text-white sm:text-4xl">
                        {profile.modelName}
                      </h2>
                      <p className="mt-1 text-xs text-[#A1A1AA]">
                        {profile.manufacturer} · VID {profile.vendorId ?? 'N/D'} / PID{' '}
                        {profile.productId ?? 'N/D'}
                        {activePad.nativeDevice?.firmwareVersion
                          ? ` · FW ${activePad.nativeDevice.firmwareVersion}`
                          : ''}
                      </p>
                    </div>

                    {unifiedControllers.length > 1 && (
                      <select
                        value={activePad.key}
                        onChange={(e) => setSelectedKey(e.target.value)}
                        aria-label={es ? 'Mando seleccionado' : 'Selected controller'}
                        className="evo-select h-10 rounded-xl border border-white/[0.1] bg-[#0B0D11] px-3 text-xs text-white"
                      >
                        {unifiedControllers.map((item, i) => (
                          <option key={item.key} value={item.key}>
                            #{i + 1} · {item.id}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Component Status Pills (Strict 6-State Honesty) */}
                  <div className="flex flex-wrap gap-2">
                    {[
                      { k: 'LS', s: liveCondition.componentStatuses.leftStick },
                      { k: 'RS', s: liveCondition.componentStatuses.rightStick },
                      { k: es ? 'Botones' : 'Buttons', s: liveCondition.componentStatuses.buttons },
                      { k: 'L2/LT', s: liveCondition.componentStatuses.leftTrigger },
                      { k: 'R2/RT', s: liveCondition.componentStatuses.rightTrigger },
                      { k: 'Polling', s: liveCondition.componentStatuses.polling },
                      { k: es ? 'Vibración' : 'Rumble', s: liveCondition.componentStatuses.vibration },
                      { k: es ? 'Batería' : 'Battery', s: liveCondition.componentStatuses.battery },
                    ].map((item) => {
                      const meta = statusBadgeMeta(item.s, es);
                      return (
                        <span
                          key={item.k}
                          className={`font-mono-tabular inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold ring-1 ring-inset ${meta.cls}`}
                        >
                          <span className="text-white/75">{item.k}:</span>
                          <span>{meta.label}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Condition Score 0-100 + Battery + Last Diagnostic */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4">
                    <span className="font-mono-tabular block text-[10px] font-bold text-[#7E8594]">
                      {es ? 'CONDICIÓN (0-100)' : 'CONDITION (0-100)'}
                    </span>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span
                        className={`font-display text-4xl font-extrabold ${
                          liveCondition.score >= 90
                            ? 'text-emerald-400'
                            : liveCondition.score >= 70
                              ? 'text-[#F5D400]'
                              : 'text-red-400'
                        }`}
                      >
                        {liveCondition.score}
                      </span>
                      <span className="font-mono-tabular text-sm font-bold text-[#A1A1AA]">
                        ({liveCondition.grade})
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-[#7E8594]">
                      {liveFindings.length > 0
                        ? `${liveFindings.length} ${es ? 'alerta(s)' : 'alert(s)'}`
                        : es
                          ? 'Sin fallas detectadas'
                          : 'No faults detected'}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4">
                    <span className="font-mono-tabular flex items-center gap-1.5 text-[10px] font-bold text-[#7E8594]">
                      <Battery className="h-3.5 w-3.5 text-[#087EFF]" aria-hidden="true" />
                      {es ? 'BATERÍA / ENERGÍA' : 'BATTERY / POWER'}
                    </span>
                    <p className="mt-2 text-xs font-bold text-white">
                      {activePad.nativeDevice?.battery.available
                        ? activePad.nativeDevice.battery.levelLabel
                        : activePad.nativeDevice?.battery.powerSource === 'wired'
                          ? es
                            ? 'USB Cableado'
                            : 'USB Wired'
                          : es
                            ? 'No disponible'
                            : 'Unavailable'}
                    </p>
                    <p className="mt-1 text-[10px] leading-snug text-[#7E8594]">
                      {activePad.nativeDevice?.battery.note ??
                        (es
                          ? 'Batería no disponible mediante este protocolo.'
                          : 'Battery unavailable via this protocol.')}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4">
                    <span className="font-mono-tabular block text-[10px] font-bold text-[#7E8594]">
                      {es ? 'CONTROLES / ÚLTIMO' : 'CONTROLS / LAST'}
                    </span>
                    <p className="font-mono-tabular mt-2 text-sm font-bold text-[#F5D400]">
                      {testedCount}/{activePad.buttons.length} btn · {activePad.axes.length} ej
                    </p>
                    <p className="mt-1 text-[10px] text-[#7E8594]">
                      {lastSavedForPad
                        ? `${lastSavedForPad.condition.score}/100 · ${new Date(
                            lastSavedForPad.measuredAtIso
                          ).toLocaleTimeString()}`
                        : es
                          ? 'Sin historial previo'
                          : 'No prior report'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Navigation Tabs inside Controller Lab */}
              <div className="mt-5 flex flex-wrap gap-2 border-t border-white/[0.08] pt-4">
                {[
                  {
                    id: 'overview' as LabTabId,
                    label: es ? 'Visualizador y Botones' : 'Visualizer & Buttons',
                    icon: Gamepad2,
                  },
                  {
                    id: 'studio' as LabTabId,
                    label: es ? 'Precision Studio XY' : 'Precision Studio XY',
                    icon: Crosshair,
                  },
                  {
                    id: 'innovation' as LabTabId,
                    label: es ? 'Autopsia & DNA' : 'Autopsy & DNA',
                    icon: HeartPulse,
                  },
                  {
                    id: 'sticks' as LabTabId,
                    label: es ? 'Sticks y Drift' : 'Sticks & Drift',
                    icon: Sliders,
                  },
                  {
                    id: 'telemetry' as LabTabId,
                    label: es ? 'Gatillos, Polling y Vibración' : 'Triggers, Polling & Rumble',
                    icon: Activity,
                  },
                  {
                    id: 'suite' as LabTabId,
                    label: es ? 'Laboratorio de Pruebas' : 'Automated Test Suite',
                    icon: Timer,
                  },
                  {
                    id: 'reports' as LabTabId,
                    label: es
                      ? `Fallas e Informes (${liveFindings.length})`
                      : `Faults & Reports (${liveFindings.length})`,
                    icon: Wrench,
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-all ${
                        active
                          ? 'bg-[#F5D400] text-[#050607]'
                          : 'bg-white/[0.06] text-[#A1A1AA] hover:bg-white/[0.12] hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* TAB 1: AAA 4-ZONE LABORATORY (LEFT DEVICES, CENTER VISUALIZER, RIGHT TELEMETRY, BOTTOM DIAGNOSTICS) */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <section
                  className={`grid gap-5 ${
                    controllerExpanded
                      ? 'grid-cols-1'
                      : 'xl:grid-cols-[290px_1fr_340px]'
                  }`}
                >
                  {/* LEFT SIDEBAR: CONNECTED DEVICES & MULTI-DEVICE SELECTOR */}
                  {!controllerExpanded && (
                    <aside className="evo-panel rounded-[28px] p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-xl font-bold text-white">
                          {es ? 'Dispositivos' : 'Devices'}
                        </h3>
                        <span className="font-mono-tabular rounded-full bg-[#087EFF]/16 px-2.5 py-0.5 text-[10px] font-bold text-[#60B4FF]">
                          {unifiedControllers.length} {es ? 'ACTIVO(S)' : 'ACTIVE'}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {unifiedControllers.map((item, idx) => {
                          const isSelected = item.key === activePad.key;
                          const isUsb =
                            item.nativeDevice?.instanceId.toUpperCase().includes('USB') ||
                            item.nativeDevice?.instanceId.toUpperCase().includes('MI_') ||
                            item.nativeDevice?.battery.powerSource === 'wired';
                          const connBadge =
                            item.source === 'native'
                              ? isUsb
                                ? 'USB'
                                : item.nativeDevice?.protocol ?? 'HID'
                              : 'Gamepad API';

                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => setSelectedKey(item.key)}
                              className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                                isSelected
                                  ? 'border-[#F5D400] bg-[#F5D400]/[0.09] shadow-[0_8px_24px_rgba(245,212,0,0.12)]'
                                  : 'border-white/[0.08] bg-[#0B0D11] hover:border-white/[0.2]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono-tabular text-[10px] font-bold text-[#087EFF]">
                                  #{idx + 1} · {connBadge}
                                </span>
                                {isSelected && (
                                  <span className="h-2 w-2 rounded-full bg-[#F5D400]" />
                                )}
                              </div>
                              <p className="mt-1 truncate text-xs font-bold text-white">
                                {item.nativeDevice?.modelName ?? item.id}
                              </p>
                              <p className="font-mono-tabular mt-1 truncate text-[10px] text-[#7E8594]">
                                {item.nativeDevice
                                  ? `${item.nativeDevice.vendorId ?? 'N/D'}:${item.nativeDevice.productId ?? 'N/D'} · ${item.nativeDevice.protocol}`
                                  : 'Web Gamepad API'}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="rounded-2xl border border-white/[0.06] bg-[#0B0D11] p-3 text-[11px] text-[#9CA3AF] space-y-1">
                        <p className="font-mono-tabular text-[10px] font-bold text-white">
                          {es ? 'SENSORES / INTERFAZ' : 'SENSORS / INTERFACE'}
                        </p>
                        <p>
                          {es ? 'Vibración:' : 'Rumble:'}{' '}
                          {profile.capabilities.rumble
                            ? es
                              ? 'Disponible'
                              : 'Available'
                            : es
                              ? 'No expuesta'
                              : 'Unavailable'}
                        </p>
                        <p>
                          {es ? 'Giroscopio / Touch:' : 'Gyro / Touch:'}{' '}
                          {es ? 'No expuesto en este canal' : 'Not exposed on this channel'}
                        </p>
                      </div>
                    </aside>
                  )}

                  {/* CENTER STAGE: LARGE-SCALE MODEL-SPECIFIC INTERACTIVE RENDERER */}
                  <div className="evo-panel-strong rounded-[28px] p-5 sm:p-6">
                    <ControllerVisualizer
                      modelId={profile.modelId}
                      modelName={profile.modelName}
                      vendorId={profile.vendorId}
                      productId={profile.productId}
                      family={profile.family}
                      buttons={activePad.buttons}
                      axes={activePad.axes}
                      deadzonePct={
                        leftDrift?.recommendedDeadzonePct ??
                        rightDrift?.recommendedDeadzonePct ??
                        8
                      }
                      leftTravel={leftTravel}
                      rightTravel={rightTravel}
                      language={language}
                      expanded={controllerExpanded}
                      onToggleExpand={() => setControllerExpanded((v) => !v)}
                    />
                  </div>

                  {/* RIGHT SIDEBAR: LIVE BUTTONS, TRIGGERS, POLLING & SENSORS */}
                  {!controllerExpanded && (
                    <aside className="evo-panel rounded-[28px] p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-xl font-bold text-white">
                          {es ? 'Telemetría en Vivo' : 'Live Telemetry'}
                        </h3>
                        <span className="font-mono-tabular text-xs text-[#F5D400]">
                          {testedCount}/{activePad.buttons.length}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 max-h-[380px] overflow-y-auto pr-1">
                        {activePad.buttons.map((button, index) => {
                          const entry = buttonDiagnostics?.perButton[index];
                          return (
                            <div
                              key={index}
                              className={`rounded-xl border px-2.5 py-2 transition-colors ${
                                button.pressed
                                  ? 'border-[#F5D400] bg-[#F5D400]/16 text-[#F5D400]'
                                  : entry?.stuck
                                    ? 'border-red-500/50 bg-red-500/10 text-red-300'
                                    : entry && entry.pressCount > 0
                                      ? 'border-[#087EFF]/45 bg-[#087EFF]/10 text-white'
                                      : 'border-white/[0.08] bg-[#0B0D11] text-[#A1A1AA]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                                <span className="truncate">
                                  {buttonLabel(index, profile.family, profile.modelId, language)}
                                </span>
                                <span className="font-mono-tabular text-[9px]">
                                  {Math.round(button.value * 100)}%
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between font-mono-tabular text-[9px] text-[#9CA3AF]">
                                <span>#{entry?.pressCount ?? 0}x</span>
                                <span>
                                  {entry?.lastResponseMs ? `${entry.lastResponseMs}ms` : '—'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </aside>
                  )}
                </section>

                {/* BOTTOM ZONE: QUICK DIAGNOSTICS SUMMARY (DRIFT, DEADZONE, JITTER, SYMMETRY, REPEATABILITY) */}
                <section className="evo-panel rounded-[28px] p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-5">
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
                        DRIFT LS / RS
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {leftDrift ? leftDrift.maxOffset.toFixed(3) : '—'} /{' '}
                        {rightDrift ? rightDrift.maxOffset.toFixed(3) : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
                        DEADZONE SUG.
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-[#F5D400]">
                        {leftDrift ? `${leftDrift.recommendedDeadzonePct}%` : '—'} /{' '}
                        {rightDrift ? `${rightDrift.recommendedDeadzonePct}%` : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
                        MICRO-JITTER
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {leftDrift ? `${leftDrift.jitterStdDev.toFixed(4)} σ` : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
                        ASIMETRÍA X/Y
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-[#087EFF]">
                        {leftTravel ? `${leftTravel.xyAsymmetryPct}%` : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
                        POLLING REAL
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {pollingStats.sampleCount > 0 ? `${pollingStats.effectiveHz} Hz` : sampleRateHz ? `${sampleRateHz} Hz` : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <ConsoleButton
                      variant="primary"
                      size="sm"
                      onClick={() => runDriftTest(1800)}
                      disabled={driftTesting}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      {driftTesting ? (es ? 'Midiendo…' : 'Sampling…') : es ? 'Medir Drift' : 'Measure Drift'}
                    </ConsoleButton>
                    <ConsoleButton
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveTab('studio')}
                    >
                      <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                      Precision Studio
                    </ConsoleButton>
                  </div>
                </section>
              </div>
            )}

            {/* TAB 2: PRECISION CALIBRATION STUDIO */}
            {activeTab === 'studio' && (
              <PrecisionCalibrationStudio
                profile={profile}
                rawAxes={activePad.axes}
                language={language}
              />
            )}

            {/* TAB 3: INNOVATION & AUTOPSY */}
            {activeTab === 'innovation' && (
              <ControllerInnovationPanel
                profile={profile}
                nativeDevice={activePad.nativeDevice}
                source={activePad.source}
                axes={activePad.axes}
                leftDrift={leftDrift}
                rightDrift={rightDrift}
                leftTravel={leftTravel}
                rightTravel={rightTravel}
                leftTrigger={leftTriggerEval}
                rightTrigger={rightTriggerEval}
                buttons={buttonDiagnostics}
                polling={pollingStats}
                intervalsMs={intervalsRef.current}
                connectivity={connectivity}
                report={buildDiagnosticReport({
                  controllerId: activePad.id,
                  profile,
                  sampleRateHz,
                  leftStickDrift: leftDrift,
                  rightStickDrift: rightDrift,
                  leftStickTravel: leftTravel,
                  rightStickTravel: rightTravel,
                  leftTrigger: leftTriggerEval,
                  rightTrigger: rightTriggerEval,
                  buttons: buttonDiagnostics,
                  polling: pollingStats,
                  vibration: {
                    ...hapticStatus,
                    supported: profile.capabilities.rumble,
                    independentMotors: profile.capabilities.independentMotors,
                    note: hapticStatus.note || labels.vibrationUnavailable,
                  },
                  battery: activePad.nativeDevice?.battery ?? null,
                  connectivity,
                  language,
                })}
                history={historyList}
                language={language}
                onRunQuickTest={() => startAutomatedSuite('quick')}
                onCancelQuickTest={cancelAutomatedSuite}
                quickTesting={Boolean(suiteRunning)}
              />
            )}

            {/* TAB 3: ADVANCED STICKS & DRIFT */}
            {activeTab === 'sticks' && (
              <section className="space-y-6">
                <div className="evo-panel rounded-[28px] p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-2xl font-bold text-white">
                      {es ? 'Pruebas Avanzadas de Sticks y Calibración' : 'Advanced Stick Diagnostics & Calibration'}
                    </h3>
                    <p className="text-xs text-[#A1A1AA]">
                      {es
                        ? 'La calibración ajusta la vista previa en EVO sin modificar los controladores de Windows.'
                        : 'Calibration adjusts the EVO software preview without altering Windows drivers.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <ConsoleButton
                      variant={driftTesting ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => runDriftTest(2000)}
                      disabled={driftTesting}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      {driftTesting
                        ? es
                          ? 'Midiendo reposo (2s)…'
                          : 'Sampling idle (2s)…'
                        : es
                          ? 'Medir drift y jitter'
                          : 'Measure drift & jitter'}
                    </ConsoleButton>
                    <ConsoleButton
                      variant={travelRecording ? 'danger' : 'secondary'}
                      size="sm"
                      onClick={toggleTravelTest}
                    >
                      {travelRecording ? (
                        <>
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          {es ? 'Finalizar 360°' : 'Finish 360°'}
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          {es ? 'Medir recorrido 360°' : 'Measure 360° travel'}
                        </>
                      )}
                    </ConsoleButton>
                  </div>
                </div>

                <div className="grid gap-6 xl:grid-cols-2">
                  <StickCloudAndHistogram
                    title="STICK IZQUIERDO (LS)"
                    samples={driftLeftSamplesRef.current}
                    drift={leftDrift}
                    travel={leftTravel}
                    liveX={activePad.axes[0] ?? 0}
                    liveY={activePad.axes[1] ?? 0}
                    calibration={leftCal}
                    language={language}
                  />
                  <StickCloudAndHistogram
                    title="STICK DERECHO (RS)"
                    samples={driftRightSamplesRef.current}
                    drift={rightDrift}
                    travel={rightTravel}
                    liveX={activePad.axes[2] ?? 0}
                    liveY={activePad.axes[3] ?? 0}
                    calibration={rightCal}
                    language={language}
                  />
                </div>
              </section>
            )}

            {/* TAB 3: TRIGGERS, POLLING STABILITY, CONNECTIVITY & VIBRATION */}
            {activeTab === 'telemetry' && (
              <section className="space-y-6">
                <div className="grid gap-6 xl:grid-cols-2">
                  <TriggerLinearityChart
                    leftSamples={ltSamplesRef.current}
                    rightSamples={rtSamplesRef.current}
                    leftEval={leftTriggerEval}
                    rightEval={rightTriggerEval}
                    language={language}
                  />
                  <PollingTimelineChart
                    intervals={intervalsRef.current}
                    polling={pollingStats}
                    language={language}
                  />
                </div>

                <div className="grid gap-6 xl:grid-cols-2">
                  {/* Vibration Lab */}
                  <div className="evo-panel rounded-[28px] p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-2xl font-bold text-white">
                          {es ? 'Diagnóstico de Motores y Vibración' : 'Vibration & Motor Diagnostics'}
                        </h3>
                        <p className="text-xs text-[#A1A1AA]">
                          {profile.capabilities.rumble
                            ? es
                              ? 'Motores independientes disponibles vía XInput.'
                              : 'Independent motors available via XInput.'
                            : labels.vibrationUnavailable}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-xs font-bold text-[#F5D400]">
                        {vibIntensityPct}%
                      </span>
                    </div>

                    <input
                      type="range"
                      min={20}
                      max={100}
                      step={5}
                      value={vibIntensityPct}
                      onChange={(e) => setVibIntensityPct(Number(e.target.value))}
                      aria-label={es ? 'Intensidad de vibración' : 'Vibration intensity'}
                      className="evo-slider w-full"
                    />

                    {profile.capabilities.rumble && (
                      <div className="flex flex-wrap gap-2">
                        <ConsoleButton
                          variant="secondary"
                          size="sm"
                          onClick={() => void runVibrationTest('left')}
                        >
                          {es ? 'Motor Izquierdo (Fuerte)' : 'Left Motor (Strong)'}
                        </ConsoleButton>
                        <ConsoleButton
                          variant="secondary"
                          size="sm"
                          onClick={() => void runVibrationTest('right')}
                        >
                          {es ? 'Motor Derecho (Débil)' : 'Right Motor (Weak)'}
                        </ConsoleButton>
                        <ConsoleButton
                          variant="primary"
                          size="sm"
                          onClick={() => void runVibrationTest('dual')}
                        >
                          <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
                          {es ? 'Prueba Combinada' : 'Combined Test'}
                        </ConsoleButton>
                      </div>
                    )}

                    <p className="rounded-xl bg-[#0B0D11] p-3 text-[11px] text-[#A1A1AA]">
                      {hapticStatus.note ||
                        (es
                          ? 'Advertencia: evita repetir pruebas máximas de forma continua para proteger los motores. EVO registra la aceptación del comando por Windows, no sensores físicos del motor.'
                          : 'Warning: avoid continuous max-intensity tests. EVO records Windows command acceptance, not physical motor sensors.')}
                    </p>
                  </div>

                  {/* Hardware & Connectivity Log */}
                  <div className="evo-panel rounded-[28px] p-6 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-2xl font-bold text-white">
                        {es ? 'Conectividad y Eventos Hardware' : 'Connectivity & Hardware Events'}
                      </h3>
                      <span className="font-mono-tabular text-xs text-[#087EFF]">
                        {connectivity
                          ? `Disc ${connectivity.disconnectCount} · Err ${connectivity.readErrors}`
                          : 'N/D'}
                      </span>
                    </div>
                    {activePad.nativeDevice && (
                      <div className="rounded-xl bg-[#0B0D11] p-3 font-mono-tabular text-[11px] text-[#A1A1AA] space-y-1">
                        <p className="flex items-center gap-1.5 text-white font-semibold">
                          <Usb className="h-3.5 w-3.5 text-[#087EFF]" aria-hidden="true" />
                          {activePad.nativeDevice.instanceId}
                        </p>
                        {activePad.nativeDevice.hidInterfaces.map((h, i) => (
                          <p key={i} className="truncate pl-5 text-[10px]">
                            {h}
                          </p>
                        ))}
                      </div>
                    )}
                    <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs">
                      {connectivity && connectivity.events.length > 0 ? (
                        connectivity.events
                          .slice()
                          .reverse()
                          .map((ev, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between rounded-lg bg-[#0B0D11] px-3 py-1.5"
                            >
                              <span className="text-[#E5E7EB]">{ev.detail}</span>
                              <span className="font-mono-tabular text-[10px] text-[#7E8594]">
                                {new Date(ev.timestampMs).toLocaleTimeString()}
                              </span>
                            </div>
                          ))
                      ) : (
                        <p className="text-xs text-[#7E8594]">
                          {es
                            ? 'Sin desconexiones ni errores HID/XInput registrados.'
                            : 'No disconnects or HID/XInput errors logged.'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* TAB 4: AUTOMATED TEST SUITE */}
            {activeTab === 'suite' && (
              <section className="evo-panel-strong rounded-[28px] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-2xl font-bold text-white">
                      {es ? 'Laboratorio de Pruebas Automáticas y Resistencia' : 'Automated & Endurance Test Suite'}
                    </h3>
                    <p className="text-xs text-[#A1A1AA]">
                      {es
                        ? 'Selecciona la duración y ejecuta pruebas cronometradas con cancelación segura.'
                        : 'Choose duration and run timed diagnostics with safe cancellation.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {[10, 30, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setSuiteDurationSec(sec)}
                        className={`font-mono-tabular rounded-full px-3 py-1.5 text-xs font-bold ${
                          suiteDurationSec === sec
                            ? 'bg-[#087EFF] text-[#050607]'
                            : 'bg-white/[0.08] text-[#A1A1AA]'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <ConsoleButton
                    variant="primary"
                    size="md"
                    disabled={Boolean(suiteRunning)}
                    onClick={() => startAutomatedSuite('quick')}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    {es ? 'Test rápido (5s)' : 'Quick test (5s)'}
                  </ConsoleButton>
                  <ConsoleButton
                    variant="secondary"
                    size="md"
                    disabled={Boolean(suiteRunning)}
                    onClick={() => startAutomatedSuite('full')}
                  >
                    <Timer className="h-4 w-4" aria-hidden="true" />
                    {es ? `Diagnóstico completo (${suiteDurationSec}s)` : `Full suite (${suiteDurationSec}s)`}
                  </ConsoleButton>
                  <ConsoleButton
                    variant="secondary"
                    size="md"
                    disabled={Boolean(suiteRunning)}
                    onClick={() => startAutomatedSuite('stability')}
                  >
                    <Activity className="h-4 w-4" aria-hidden="true" />
                    {es ? `Prueba prolongada (${suiteDurationSec}s)` : `Endurance (${suiteDurationSec}s)`}
                  </ConsoleButton>
                </div>

                {suiteRunning && (
                  <div className="rounded-2xl border border-[#F5D400]/35 bg-[#F5D400]/10 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span>
                        {es ? 'Ejecutando prueba:' : 'Running test:'} {suiteRunning.toUpperCase()} ({suiteProgressPct}%)
                      </span>
                      <ConsoleButton variant="danger" size="sm" onClick={cancelAutomatedSuite}>
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        {es ? 'Cancelar' : 'Cancel'}
                      </ConsoleButton>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full bg-[#F5D400] transition-[width]"
                        style={{ width: `${suiteProgressPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* TAB 5: FAULT CORRELATION, HISTORY & REPORTS */}
            {activeTab === 'reports' && (
              <section className="space-y-6">
                {/* Fault Correlation Findings */}
                <div className="evo-panel rounded-[28px] p-6 space-y-4">
                  <h3 className="font-display text-2xl font-bold text-white">
                    {es ? 'Detección Inteligente de Fallas' : 'Intelligent Fault Correlation'}
                  </h3>
                  {liveFindings.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA]">
                      {es
                        ? 'No se han detectado anomalías correlacionadas con las mediciones actuales.'
                        : 'No correlated anomalies detected from current measurements.'}
                    </p>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {liveFindings.map((f) => (
                        <div
                          key={f.id}
                          className={`rounded-2xl border p-4 space-y-2 ${
                            f.classification === 'confirmed_fault'
                              ? 'border-red-500/45 bg-red-500/10'
                              : 'border-[#F5D400]/40 bg-[#F5D400]/8'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular text-[10px] font-bold uppercase text-white">
                              {f.classification === 'confirmed_fault'
                                ? es
                                  ? 'FALLA CONFIRMADA'
                                  : 'CONFIRMED FAULT'
                                : es
                                  ? 'HIPÓTESIS'
                                  : 'HYPOTHESIS'}{' '}
                              · {es ? 'Confianza' : 'Confidence'}: {f.confidence}
                            </span>
                            <ShieldAlert className="h-4 w-4 text-[#F5D400]" aria-hidden="true" />
                          </div>
                          <p className="text-sm font-bold text-white">{f.symptom}</p>
                          <p className="font-mono-tabular text-[11px] text-[#D4D4D8]">{f.evidence}</p>
                          <p className="text-xs text-[#A1A1AA]">
                            <strong>{es ? 'Prueba:' : 'Test:'}</strong> {f.recommendedTest}
                          </p>
                          <p className="text-xs text-[#60B4FF]">
                            <strong>{es ? 'Solución:' : 'Fix:'}</strong> {f.possibleFix}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Exportable Report & History Comparison */}
                <div className="evo-panel-strong rounded-[28px] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <History className="h-5 w-5 text-[#087EFF]" aria-hidden="true" />
                      <h3 className="font-display text-2xl font-bold text-white">
                        {es ? 'Informes Técnicos e Historial Local' : 'Technical Reports & Local History'}
                      </h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ConsoleButton variant="primary" size="sm" onClick={generateReport}>
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        {es ? 'Guardar informe actual' : 'Save current report'}
                      </ConsoleButton>
                      {activeReport && (
                        <>
                          <ConsoleButton
                            variant="secondary"
                            size="sm"
                            onClick={() => void copyMarkdownReport()}
                          >
                            <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                            Markdown
                          </ConsoleButton>
                          <ConsoleButton
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              downloadFile(
                                `evo-controller-${activeReport.profile.modelId}.md`,
                                formatControllerReportMarkdown(activeReport, language),
                                'text/markdown;charset=utf-8'
                              )
                            }
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            .MD
                          </ConsoleButton>
                          <ConsoleButton
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              downloadFile(
                                `evo-controller-${activeReport.profile.modelId}.json`,
                                JSON.stringify(activeReport, null, 2),
                                'application/json;charset=utf-8'
                              )
                            }
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            JSON
                          </ConsoleButton>
                        </>
                      )}
                    </div>
                  </div>

                  {copyFeedback && (
                    <p role="status" className="text-xs font-semibold text-[#087EFF]">
                      {copyFeedback}
                    </p>
                  )}

                  {activeReport && historyList.length > 1 && (
                    <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          {es ? 'Comparar contra diagnóstico previo:' : 'Compare against prior report:'}
                        </span>
                        <select
                          value={compareReportId}
                          onChange={(e) => setCompareReportId(e.target.value)}
                          className="evo-select h-9 rounded-xl border border-white/[0.1] bg-[#131720] px-3 text-xs text-white"
                        >
                          <option value="">
                            {es ? 'Seleccionar informe anterior…' : 'Select previous report…'}
                          </option>
                          {historyList
                            .filter((h) => h.id !== activeReport.id)
                            .map((h) => (
                              <option key={h.id} value={h.id}>
                                {new Date(h.measuredAtIso).toLocaleString()} · {h.condition.score}/100
                              </option>
                            ))}
                        </select>
                      </div>
                      {comparison && (
                        <div className="flex flex-wrap gap-3 font-mono-tabular text-xs text-[#087EFF]">
                          {comparison.summaryLines.map((line, i) => (
                            <span key={i}>{line}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeReport && (
                    <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4 text-xs text-[#D4D4D8] space-y-1">
                      <p className="font-bold text-white flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                        {activeReport.profile.modelName} · {activeReport.condition.score}/100 (
                        {activeReport.condition.grade})
                      </p>
                      {activeReport.notes.map((n, i) => (
                        <p key={i}>• {n}</p>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}
          </>
        )}

        {/* COMPATIBILITY MATRIX (ALL 8 PROFILES) */}
        <section className="evo-panel rounded-[28px] p-6">
          <div className="mb-4">
            <h3 className="font-display text-2xl font-bold text-white">
              {es ? 'Matriz de Compatibilidad y Protocolos' : 'Compatibility & Protocol Matrix'}
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              {es
                ? 'Distinción progresiva entre XInput, DirectInput y HID sin asumir capacidades no expuestas.'
                : 'Progressive XInput, DirectInput, and HID classification without assuming unexposed features.'}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CONTROLLER_COMPATIBILITY_MATRIX.map((entry) => {
              const isCurrent = profile?.modelId === entry.modelId;
              return (
                <div
                  key={entry.modelId}
                  className={`rounded-2xl border p-4 transition-colors ${
                    isCurrent
                      ? 'border-[#F5D400] bg-[#F5D400]/[0.08]'
                      : 'border-white/[0.07] bg-[#0B0D11]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">{entry.label}</span>
                    {isCurrent && (
                      <span className="font-mono-tabular rounded-full bg-[#F5D400] px-2 py-0.5 text-[10px] font-bold text-[#050607]">
                        ACTIVO
                      </span>
                    )}
                  </div>
                  <p className="font-mono-tabular mt-1 text-[11px] font-semibold text-[#087EFF]">
                    {entry.protocols}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
                    {es ? entry.validationNoteEs : entry.validationNoteEn}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
