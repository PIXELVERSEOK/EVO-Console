import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileText,
  Gamepad2,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Square,
  Usb,
  Vibrate,
} from 'lucide-react';
import { ConsoleButton, ConsolePageHeader } from '../components/ConsolePrimitives';
import { ControllerVisualizer } from '../components/ControllerVisualizer';
import { Dictionary } from '../data/i18n';
import {
  buildDiagnosticReport,
  CONTROLLER_COMPATIBILITY_MATRIX,
  ControllerDiagnosticReport,
  ControllerFamily,
  ControllerModelId,
  ControllerProfile,
  evaluateButtonDiagnostics,
  evaluateStickDrift,
  evaluateStickTravel,
  evaluateTriggerChannel,
  formatControllerReportMarkdown,
  identifyControllerProfile,
  InputProtocol,
  loadSavedControllerReports,
  saveControllerReport,
  StickDriftResult,
  StickSample,
  StickTravelResult,
} from '../services/controllerLab';
import { Language } from '../types/evo';
import {
  EvoPlatform,
  NativeControllerScanResult,
  NativeControllerState,
  NativeWindowsControllerDevice,
} from '../types/platform';

interface ControllerLabViewProps {
  language: Language;
  dict: Dictionary;
  platform: EvoPlatform;
}

interface UnifiedGamepadSnapshot {
  key: string;
  source: 'native' | 'browser';
  browserIndex: number | null;
  id: string;
  mapping: string;
  connected: boolean;
  timestamp: number;
  buttons: Array<{ pressed: boolean; value: number }>;
  axes: number[];
  hasVibration: boolean;
  nativeDevice?: NativeWindowsControllerDevice;
}

function readRawGamepads(): Gamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  return Array.from(navigator.getGamepads()).filter((pad): pad is Gamepad => Boolean(pad));
}

function buttonLabel(index: number, family: string, modelId: string, language: Language): string {
  const es = language === 'es';
  if (family === 'playstation') {
    const selectLabel = modelId === 'ps3' ? 'SELECT' : 'Share';
    const startLabel = modelId === 'ps3' ? 'START' : 'Options';
    const ps = es
      ? ['Cruz ✕', 'Círculo ○', 'Cuadrado □', 'Triángulo △', 'L1', 'R1', 'L2', 'R2', selectLabel, startLabel, 'L3', 'R3', '↑', '↓', '←', '→', 'PS']
      : ['Cross ✕', 'Circle ○', 'Square □', 'Triangle △', 'L1', 'R1', 'L2', 'R2', selectLabel, startLabel, 'L3', 'R3', '↑', '↓', '←', '→', 'PS'];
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

export function ControllerLabView({ language, dict, platform }: ControllerLabViewProps) {
  const es = language === 'es';
  const labels = dict.controllerLab;
  const runningInTauri = isTauri();

  const [browserSnapshots, setBrowserSnapshots] = useState<UnifiedGamepadSnapshot[]>([]);
  const [nativeDevices, setNativeDevices] = useState<NativeWindowsControllerDevice[]>([]);
  const [nativeStates, setNativeStates] = useState<Record<string, NativeControllerState>>({});
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [selectedKey, setSelectedKey] = useState<string>('');
  const [sampleRateHz, setSampleRateHz] = useState<number | null>(null);

  // Interactive session tracking refs (avoid GC churn at 60-120Hz)
  const pressedHistoryRef = useRef<Set<number>>(new Set());
  const prevPressedRef = useRef<boolean[]>([]);
  const lastReleaseTimeRef = useRef<Record<number, number>>({});
  const chatterCountsRef = useRef<Record<number, number>>({});
  const restingValuesRef = useRef<number[]>([]);
  const ltSamplesRef = useRef<number[]>([]);
  const rtSamplesRef = useRef<number[]>([]);

  // Native Hz tracker
  const nativeFramesRef = useRef({ count: 0, windowStart: performance.now() });

  // Drift & Travel state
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

  const [testedCount, setTestedCount] = useState(0);
  const [hapticStatus, setHapticStatus] = useState<{
    tested: boolean;
    passed: boolean | null;
    message: string | null;
  }>({ tested: false, passed: null, message: null });

  const [savedReports, setSavedReports] = useState<Record<string, ControllerDiagnosticReport>>(
    () => loadSavedControllerReports()
  );
  const [activeReport, setActiveReport] = useState<ControllerDiagnosticReport | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const driftTestingRef = useRef(false);
  const travelRecordingRef = useRef(false);
  const activeKeyRef = useRef('');
  driftTestingRef.current = driftTesting;
  travelRecordingRef.current = travelRecording;

  const handleScanDevices = useCallback(async () => {
    setScanning(true);
    setScanFeedback(null);
    try {
      if (platform.scanNativeControllers) {
        const res = await platform.scanNativeControllers();
        setNativeDevices(res.devices);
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

  // Browser Gamepad API fallback (used when not in Tauri or when no native readable device is active)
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

  // Merge native devices + browser gamepads WITHOUT duplicating physical devices
  const unifiedControllers = useMemo<UnifiedGamepadSnapshot[]>(() => {
    const readableNative: UnifiedGamepadSnapshot[] = nativeDevices
      .filter((dev) => dev.readable)
      .map((dev) => {
        const st = nativeStates[dev.id];
        return {
          key: `native-${dev.id}`,
          source: 'native',
          browserIndex: null,
          id: `${dev.modelName} (${dev.vendorId ?? 'HID'}:${dev.productId ?? '0000'})`,
          mapping: 'standard',
          connected: st ? st.connected : true,
          timestamp: st ? st.timestampMs : 0,
          buttons: st
            ? st.buttons
            : Array.from({ length: Math.max(17, dev.buttonCount) }, () => ({
                pressed: false,
                value: 0,
              })),
          axes: st ? st.axes : [0, 0, 0, 0],
          hasVibration: dev.supportsRumble,
          nativeDevice: dev,
        };
      });

    if (readableNative.length > 0) {
      return readableNative;
    }
    return browserSnapshots;
  }, [nativeDevices, nativeStates, browserSnapshots]);

  const degradedNativeDevices = useMemo(
    () => nativeDevices.filter((d) => !d.readable),
    [nativeDevices]
  );

  const activePad = useMemo(() => {
    if (unifiedControllers.length === 0) return null;
    return (
      unifiedControllers.find((c) => c.key === selectedKey) ?? unifiedControllers[0]
    );
  }, [unifiedControllers, selectedKey]);

  activeKeyRef.current = activePad?.key ?? '';

  const resetControllerSession = useCallback(
    (initialButtons: Array<{ pressed: boolean; value: number }>) => {
      pressedHistoryRef.current = new Set();
      prevPressedRef.current = initialButtons.map((b) => b.pressed);
      lastReleaseTimeRef.current = {};
      chatterCountsRef.current = {};
      restingValuesRef.current = initialButtons.map((b) => b.value);
      ltSamplesRef.current = [];
      rtSamplesRef.current = [];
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
      setHapticStatus({ tested: false, passed: null, message: null });
    },
    []
  );

  useEffect(() => {
    if (!activePad) return;
    resetControllerSession(activePad.buttons);
  }, [activePad?.key, resetControllerSession]);

  // Process live input frames (button history, chatter, triggers, drift, travel)
  useEffect(() => {
    if (!activePad) return;
    const now = performance.now();

    activePad.buttons.forEach((btn, idx) => {
      const prev = prevPressedRef.current[idx] ?? false;
      if (btn.pressed) {
        pressedHistoryRef.current.add(idx);
        if (!prev) {
          const lastRelease = lastReleaseTimeRef.current[idx] ?? 0;
          if (lastRelease > 0 && now - lastRelease < 18) {
            chatterCountsRef.current[idx] = (chatterCountsRef.current[idx] ?? 0) + 1;
          }
        }
      } else if (prev) {
        lastReleaseTimeRef.current[idx] = now;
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
      driftLeftSamplesRef.current.push({ x: lx, y: ly });
      driftRightSamplesRef.current.push({ x: rx, y: ry });
    }

    if (travelRecordingRef.current) {
      travelLeftSamplesRef.current.push({ x: lx, y: ly });
      travelRightSamplesRef.current.push({ x: rx, y: ry });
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

  const lastSavedForPad = activePad ? savedReports[activePad.id] ?? null : null;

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
      totalCount: activePad.buttons.length,
    });
  }, [activePad, testedCount]);

  const runDriftTest = () => {
    if (!activePad || driftTesting) return;
    driftLeftSamplesRef.current = [];
    driftRightSamplesRef.current = [];
    setDriftTesting(true);
    window.setTimeout(() => {
      setDriftTesting(false);
      setLeftDrift(evaluateStickDrift(driftLeftSamplesRef.current));
      setRightDrift(evaluateStickDrift(driftRightSamplesRef.current));
    }, 1800);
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

  const runVibrationTest = async (mode: 'dual' | 'strong' | 'weak') => {
    if (!activePad) return;
    const strong = mode === 'weak' ? 0 : 0.78;
    const weak = mode === 'strong' ? 0 : 0.65;

    if (activePad.nativeDevice && platform.vibrateNativeController) {
      try {
        await platform.vibrateNativeController(activePad.nativeDevice.id, strong, weak, 260);
        setHapticStatus({
          tested: true,
          passed: true,
          message: es
            ? `Vibración nativa XInput (${mode}) ejecutada.`
            : `Native XInput vibration (${mode}) executed.`,
        });
      } catch (err) {
        setHapticStatus({
          tested: true,
          passed: false,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    const rawPad =
      activePad.browserIndex !== null
        ? readRawGamepads().find((p) => p.index === activePad.browserIndex)
        : undefined;
    const actuator = rawPad?.vibrationActuator;
    if (!actuator) {
      setHapticStatus({
        tested: true,
        passed: false,
        message: labels.vibrationUnavailable,
      });
      return;
    }
    try {
      await actuator.playEffect('dual-rumble', {
        duration: 240,
        strongMagnitude: strong,
        weakMagnitude: weak,
      });
      setHapticStatus({
        tested: true,
        passed: true,
        message: es
          ? `Pulso (${mode}) ejecutado correctamente.`
          : `Haptic pulse (${mode}) executed successfully.`,
      });
    } catch {
      setHapticStatus({
        tested: true,
        passed: false,
        message: es
          ? 'El controlador o navegador rechazó la prueba de vibración.'
          : 'Controller or browser rejected the vibration effect.',
      });
    }
  };

  const generateReport = () => {
    if (!activePad || !profile) return;
    const report = buildDiagnosticReport({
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
      vibration: {
        supported: profile.capabilities.rumble,
        tested: hapticStatus.tested,
        passed: hapticStatus.passed,
        note:
          hapticStatus.message ??
          (profile.capabilities.rumble
            ? es
              ? 'Soportada (sin probar)'
              : 'Supported (not tested)'
            : labels.vibrationUnavailable),
      },
      language,
    });
    setActiveReport(report);
    setSavedReports(saveControllerReport(report));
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

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-14 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker="EVO CONTROLLER LAB / NATIVE HID & XINPUT"
          title={labels.title}
          subtitle={
            es
              ? 'Detección nativa en Windows (SetupAPI, HID, XInput, DsHidMini), identificación por VID/PID y visualización en tiempo real específica por modelo.'
              : 'Native Windows detection (SetupAPI, HID, XInput, DsHidMini), VID/PID identification, and model-specific live visualization.'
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
            </div>
          }
        />

        {scanFeedback && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#087EFF]/35 bg-[#087EFF]/10 px-4 py-3 text-xs font-semibold text-[#93C5FD]"
          >
            <span>{scanFeedback}</span>
          </div>
        )}

        {/* DEGRADED DEVICES WARNING (e.g. DsHidMini in unreadable mode) */}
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

        {/* EMPTY STATE WHEN NO READABLE CONTROLLER IS ACTIVE */}
        {!activePad || !profile ? (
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
            {/* MAIN TELEMETRY + MODEL-SPECIFIC INTERACTIVE VISUALIZER */}
            <section className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
              {/* Left Column: Device Overview, Protocol & Diagnostics */}
              <div className="space-y-5">
                <div className="evo-panel-strong rounded-[28px] p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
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
                      <h2 className="font-display mt-3 text-3xl leading-none font-extrabold tracking-wide text-white">
                        {profile.modelName}
                      </h2>
                      <p className="mt-1.5 text-xs text-[#A1A1AA]">
                        {profile.manufacturer}
                        {activePad.nativeDevice?.product
                          ? ` · ${activePad.nativeDevice.product}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#F5D400] text-[#050607]">
                      <Gamepad2 className="h-6 w-6" aria-hidden="true" />
                    </div>
                  </div>

                  {unifiedControllers.length > 1 && (
                    <label className="mt-5 block space-y-1.5 text-xs">
                      <span className="font-mono-tabular font-bold text-[#A1A1AA] uppercase">
                        {es ? 'Mando seleccionado' : 'Selected controller'} ({unifiedControllers.length})
                      </span>
                      <select
                        value={activePad.key}
                        onChange={(e) => setSelectedKey(e.target.value)}
                        className="evo-select h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B0D11] px-3.5 text-sm text-white"
                      >
                        {unifiedControllers.map((item, i) => (
                          <option key={item.key} value={item.key}>
                            #{i + 1} · {item.id}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {/* Hardware Metadata Grid */}
                  <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div className="rounded-xl border border-white/[0.06] bg-[#0B0D11] p-3">
                      <span className="font-mono-tabular block text-[10px] text-[#7E8594]">
                        VID / PID
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {profile.vendorId ?? 'N/D'} / {profile.productId ?? 'N/D'}
                      </span>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-[#0B0D11] p-3">
                      <span className="font-mono-tabular block text-[10px] text-[#7E8594]">
                        {es ? 'FUENTE / EJES' : 'SOURCE / AXES'}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {activePad.source === 'native' ? 'Windows Native' : 'Gamepad API'} ·{' '}
                        {activePad.axes.length}
                      </span>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-[#0B0D11] p-3">
                      <span className="font-mono-tabular block text-[10px] text-[#7E8594]">
                        {es ? 'BOTONES PROBADOS' : 'BUTTONS TESTED'}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-[#F5D400]">
                        {testedCount} / {activePad.buttons.length}
                      </span>
                    </div>
                  </div>

                  {activePad.nativeDevice && (
                    <div className="mt-4 space-y-1.5 rounded-xl border border-white/[0.06] bg-[#0B0D11] p-3 text-[11px] text-[#A1A1AA]">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <Usb className="h-3.5 w-3.5 text-[#087EFF]" aria-hidden="true" />
                        <span>{activePad.nativeDevice.instanceId}</span>
                      </div>
                      {activePad.nativeDevice.hidInterfaces.map((iface, i) => (
                        <p key={i} className="font-mono-tabular truncate pl-5 text-[10px]">
                          {iface}
                        </p>
                      ))}
                      {activePad.nativeDevice.serialNumber && (
                        <p className="font-mono-tabular pl-5 text-[10px]">
                          Serial: {activePad.nativeDevice.serialNumber}
                        </p>
                      )}
                    </div>
                  )}

                  {lastSavedForPad && (
                    <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0B0D11] px-3.5 py-2.5 text-xs">
                      <span className="text-[#A1A1AA]">
                        {es ? 'Último diagnóstico:' : 'Last diagnostic:'}{' '}
                        <strong className="text-white">
                          {new Date(lastSavedForPad.measuredAtIso).toLocaleString()}
                        </strong>
                      </span>
                      <span className="font-mono-tabular font-bold text-[#087EFF]">
                        {lastSavedForPad.overallStatus.toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>

                {/* Guided Diagnostics Controls */}
                <div className="evo-panel rounded-[28px] p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-2xl font-bold text-white">
                      {es ? 'Pruebas de Diagnóstico' : 'Diagnostic Suite'}
                    </h3>
                    <span className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                      {es ? 'MEDICIÓN REAL' : 'REAL HARDWARE'}
                    </span>
                  </div>

                  {/* 1. Drift & Centering */}
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0B0D11] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-white">
                          {es ? '1. Drift, deadzone y centrado' : '1. Drift, deadzone & center'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#A1A1AA]">
                          {es
                            ? 'Deja ambos sticks sin tocar durante 1.8 s.'
                            : 'Leave both sticks untouched for 1.8 s.'}
                        </p>
                      </div>
                      <ConsoleButton
                        variant={driftTesting ? 'secondary' : 'primary'}
                        size="sm"
                        onClick={runDriftTest}
                        disabled={driftTesting}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        {driftTesting
                          ? es
                            ? 'Midiendo…'
                            : 'Sampling…'
                          : es
                            ? 'Medir drift'
                            : 'Measure drift'}
                      </ConsoleButton>
                    </div>

                    {(leftDrift || rightDrift) && (
                      <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/[0.06] pt-3">
                        {[
                          { label: 'LS', res: leftDrift },
                          { label: 'RS', res: rightDrift },
                        ].map(({ label, res }) =>
                          res ? (
                            <div key={label} className="rounded-xl bg-[#131720] p-2.5 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="font-mono-tabular font-bold text-white">
                                  {label}
                                </span>
                                <span
                                  className={`font-mono-tabular text-[10px] font-bold ${
                                    res.driftDetected
                                      ? 'text-red-400'
                                      : res.centerQuality === 'minor_offset'
                                        ? 'text-[#F5D400]'
                                        : 'text-emerald-400'
                                  }`}
                                >
                                  {res.driftDetected
                                    ? 'DRIFT'
                                    : res.centerQuality === 'minor_offset'
                                      ? 'OFFSET'
                                      : 'OK'}
                                </span>
                              </div>
                              <p className="font-mono-tabular mt-1 text-[11px] text-[#A1A1AA]">
                                max {res.maxOffset.toFixed(3)} · DZ {res.recommendedDeadzonePct}%
                              </p>
                            </div>
                          ) : null
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2. Stick Travel & Circularity */}
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0B0D11] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-white">
                          {es ? '2. Recorrido y circularidad' : '2. Stick travel & circularity'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#A1A1AA]">
                          {es
                            ? 'Gira ambos sticks al borde completo 360°.'
                            : 'Rotate both sticks around the full outer gate.'}
                        </p>
                      </div>
                      <ConsoleButton
                        variant={travelRecording ? 'danger' : 'secondary'}
                        size="sm"
                        onClick={toggleTravelTest}
                      >
                        {travelRecording ? (
                          <>
                            <Square className="h-3.5 w-3.5" aria-hidden="true" />
                            {es ? 'Finalizar' : 'Finish'}
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            {es ? 'Iniciar recorrido' : 'Start travel'}
                          </>
                        )}
                      </ConsoleButton>
                    </div>

                    {(leftTravel || rightTravel) && (
                      <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/[0.06] pt-3">
                        {[
                          { label: 'LS', res: leftTravel },
                          { label: 'RS', res: rightTravel },
                        ].map(({ label, res }) =>
                          res ? (
                            <div key={label} className="rounded-xl bg-[#131720] p-2.5 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="font-mono-tabular font-bold text-white">
                                  {label}
                                </span>
                                <span className="font-mono-tabular text-[11px] font-bold text-[#087EFF]">
                                  {res.coveragePct}%
                                </span>
                              </div>
                              <p className="font-mono-tabular mt-1 text-[11px] text-[#A1A1AA]">
                                reach {res.maxReach} · err {res.circularityErrorPct}%
                              </p>
                            </div>
                          ) : null
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3. Vibration & Trigger Diagnostics */}
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0B0D11] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">
                          {es ? '3. Vibración y gatillos' : '3. Vibration & triggers'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#A1A1AA]">
                          {profile.capabilities.rumble
                            ? labels.vibrationAvailable
                            : labels.vibrationUnavailable}
                        </p>
                      </div>
                      {profile.capabilities.rumble && (
                        <div className="flex flex-wrap gap-1.5">
                          <ConsoleButton
                            variant="secondary"
                            size="sm"
                            onClick={() => void runVibrationTest('strong')}
                          >
                            {es ? 'Fuerte' : 'Strong'}
                          </ConsoleButton>
                          <ConsoleButton
                            variant="secondary"
                            size="sm"
                            onClick={() => void runVibrationTest('weak')}
                          >
                            {es ? 'Débil' : 'Weak'}
                          </ConsoleButton>
                          <ConsoleButton
                            variant="primary"
                            size="sm"
                            onClick={() => void runVibrationTest('dual')}
                          >
                            <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
                            Dual
                          </ConsoleButton>
                        </div>
                      )}
                    </div>
                    {hapticStatus.message && (
                      <p role="status" className="text-xs font-semibold text-[#087EFF]">
                        {hapticStatus.message}
                      </p>
                    )}

                    {(leftTriggerEval || rightTriggerEval) && (
                      <div className="grid grid-cols-2 gap-2.5 border-t border-white/[0.06] pt-3 text-xs">
                        <div className="rounded-xl bg-[#131720] p-2.5">
                          <span className="font-mono-tabular font-bold text-white">LT / L2</span>
                          <p className="font-mono-tabular mt-0.5 text-[11px] text-[#A1A1AA]">
                            {leftTriggerEval?.isAnalog ? 'Analog' : 'Digital'} ·{' '}
                            {leftTriggerEval?.minSeen}..{leftTriggerEval?.maxSeen}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#131720] p-2.5">
                          <span className="font-mono-tabular font-bold text-white">RT / R2</span>
                          <p className="font-mono-tabular mt-0.5 text-[11px] text-[#A1A1AA]">
                            {rightTriggerEval?.isAnalog ? 'Analog' : 'Digital'} ·{' '}
                            {rightTriggerEval?.minSeen}..{rightTriggerEval?.maxSeen}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Model-Specific Live Visual Schematic + Buttons Grid */}
              <div className="space-y-5">
                <section className="evo-panel-strong rounded-[28px] p-6">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-2xl font-bold text-white">
                        {es ? 'Esquema Interactivo en Tiempo Real' : 'Live Interactive Visualizer'}
                      </h3>
                      <p className="text-xs text-[#A1A1AA]">
                        {es
                          ? 'Pulsa botones, mueve sticks y gatillos para verificar cada canal físico.'
                          : 'Press buttons and move sticks/triggers to verify each physical channel.'}
                      </p>
                    </div>
                  </div>

                  <ControllerVisualizer
                    modelId={profile.modelId}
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
                  />
                </section>

                {/* Individual Buttons + Fault Detection */}
                <section className="evo-panel rounded-[28px] p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-2xl font-bold text-white">
                      {labels.buttons}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {buttonDiagnostics && buttonDiagnostics.stuckIndices.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-500/16 px-2.5 py-0.5 font-semibold text-red-300">
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          {es ? 'Botón atascado' : 'Stuck button'}:{' '}
                          {buttonDiagnostics.stuckIndices.join(', ')}
                        </span>
                      )}
                      {buttonDiagnostics && buttonDiagnostics.chatterIndices.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F5D400]/16 px-2.5 py-0.5 font-semibold text-[#F5D400]">
                          {es ? 'Rebote rápido' : 'Chatter'}:{' '}
                          {buttonDiagnostics.chatterIndices.join(', ')}
                        </span>
                      )}
                      <span className="font-mono-tabular text-[#A1A1AA]">
                        {activePad.buttons.filter((b) => b.pressed).length} active ·{' '}
                        {testedCount}/{activePad.buttons.length} {es ? 'probados' : 'tested'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {activePad.buttons.map((button, index) => {
                      const wasTested = pressedHistoryRef.current.has(index);
                      const isStuck = buttonDiagnostics?.stuckIndices.includes(index);
                      return (
                        <div
                          key={index}
                          className={`rounded-xl border px-3 py-2.5 transition-colors ${
                            button.pressed
                              ? 'border-[#F5D400] bg-[#F5D400]/14 text-[#F5D400]'
                              : isStuck
                                ? 'border-red-500/50 bg-red-500/10 text-red-300'
                                : wasTested
                                  ? 'border-[#087EFF]/45 bg-[#087EFF]/10 text-white'
                                  : 'border-white/[0.08] bg-[#0B0D11] text-[#A1A1AA]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                            <span className="truncate">
                              {buttonLabel(index, profile.family, profile.modelId, language)}
                            </span>
                            <span className="font-mono-tabular text-[10px]">
                              {Math.round(button.value * 100)}%
                            </span>
                          </div>
                          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-current"
                              style={{
                                width: `${Math.min(100, Math.max(0, button.value * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </section>

            {/* GENERATED REPORT PANEL */}
            {activeReport && (
              <section className="evo-panel-strong rounded-[28px] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                  <div className="flex items-center gap-3">
                    <CheckCircle2
                      className={`h-6 w-6 ${
                        activeReport.overallStatus === 'healthy'
                          ? 'text-emerald-400'
                          : activeReport.overallStatus === 'issue_detected'
                            ? 'text-red-400'
                            : 'text-[#F5D400]'
                      }`}
                      aria-hidden="true"
                    />
                    <div>
                      <h3 className="font-display text-2xl font-bold text-white">
                        {es ? 'Informe Técnico de Diagnóstico' : 'Diagnostic Technical Report'}
                      </h3>
                      <p className="font-mono-tabular text-xs text-[#A1A1AA]">
                        {activeReport.profile.modelName} · {activeReport.measuredAtIso}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ConsoleButton variant="secondary" size="sm" onClick={() => void copyMarkdownReport()}>
                      <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                      {es ? 'Copiar Markdown' : 'Copy Markdown'}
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
                      variant="primary"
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
                  </div>
                </div>

                {copyFeedback && (
                  <p role="status" className="mt-3 text-xs font-semibold text-[#087EFF]">
                    {copyFeedback}
                  </p>
                )}

                {activeReport.notes.length > 0 && (
                  <ul className="mt-4 space-y-1.5 text-xs text-[#D4D4D8]">
                    {activeReport.notes.map((note, idx) => (
                      <li key={idx}>• {note}</li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}

        {/* COMPATIBILITY MATRIX (ALL 8 PROFILES) */}
        <section className="evo-panel rounded-[28px] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-2xl font-bold text-white">
                {es ? 'Matriz de Compatibilidad y Protocolos' : 'Compatibility & Protocol Matrix'}
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                {es
                  ? 'Distinción progresiva entre XInput, DirectInput y HID sin asumir capacidades no expuestas.'
                  : 'Progressive XInput, DirectInput, and HID classification without assuming unexposed features.'}
              </p>
            </div>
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
