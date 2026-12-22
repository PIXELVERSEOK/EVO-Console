import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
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
  evaluateButtonDiagnostics,
  evaluateStickDrift,
  evaluateStickTravel,
  evaluateTriggerChannel,
  formatControllerReportMarkdown,
  identifyControllerProfile,
  loadSavedControllerReports,
  matchNativeWindowsController,
  saveControllerReport,
  StickDriftResult,
  StickSample,
  StickTravelResult,
} from '../services/controllerLab';
import { Language } from '../types/evo';
import { EvoPlatform, NativeWindowsControllerDevice } from '../types/platform';

interface ControllerLabViewProps {
  language: Language;
  dict: Dictionary;
  platform: EvoPlatform;
}

interface GamepadSnapshot {
  index: number;
  id: string;
  mapping: string;
  connected: boolean;
  timestamp: number;
  buttons: Array<{ pressed: boolean; value: number }>;
  axes: number[];
  hasVibration: boolean;
}

function readRawGamepads(): Gamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  return Array.from(navigator.getGamepads()).filter((pad): pad is Gamepad => Boolean(pad));
}

function snapshotGamepad(pad: Gamepad): GamepadSnapshot {
  return {
    index: pad.index,
    id: pad.id,
    mapping: pad.mapping,
    connected: pad.connected,
    timestamp: pad.timestamp,
    buttons: pad.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
    axes: Array.from(pad.axes),
    hasVibration: Boolean(pad.vibrationActuator),
  };
}

function buttonLabel(index: number, family: string, language: Language): string {
  const es = language === 'es';
  if (family === 'playstation') {
    const ps = es
      ? ['Cruz ✕', 'Círculo ○', 'Cuadrado □', 'Triángulo △', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS']
      : ['Cross ✕', 'Circle ○', 'Square □', 'Triangle △', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'];
    return ps[index] ?? `B${index}`;
  }
  if (family === 'nintendo') {
    const nin = es
      ? ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', 'LS', 'RS', '↑', '↓', '←', '→', 'Home']
      : ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'];
    return nin[index] ?? `B${index}`;
  }
  const xbox = es
    ? ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Ver', 'Menú', 'LS', 'RS', '↑', '↓', '←', '→', 'Guía']
    : ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Guide'];
  return xbox[index] ?? `B${index}`;
}

export function ControllerLabView({ language, dict, platform }: ControllerLabViewProps) {
  const es = language === 'es';
  const labels = dict.controllerLab;

  const [snapshots, setSnapshots] = useState<GamepadSnapshot[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [sampleRateHz, setSampleRateHz] = useState<number | null>(null);
  const [nativeDevices, setNativeDevices] = useState<NativeWindowsControllerDevice[]>([]);
  const [nativeLoading, setNativeLoading] = useState(false);

  // Interactive session tracking refs (kept outside React state to avoid GC churn at 60-120Hz)
  const pressedHistoryRef = useRef<Set<number>>(new Set());
  const prevPressedRef = useRef<boolean[]>([]);
  const lastReleaseTimeRef = useRef<Record<number, number>>({});
  const chatterCountsRef = useRef<Record<number, number>>({});
  const restingValuesRef = useRef<number[]>([]);
  const ltSamplesRef = useRef<number[]>([]);
  const rtSamplesRef = useRef<number[]>([]);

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
  driftTestingRef.current = driftTesting;
  travelRecordingRef.current = travelRecording;

  const refreshNativeDevices = useCallback(async () => {
    if (!platform.getNativeControllers) return;
    setNativeLoading(true);
    try {
      const devices = await platform.getNativeControllers();
      setNativeDevices(devices);
    } catch {
      setNativeDevices([]);
    } finally {
      setNativeLoading(false);
    }
  }, [platform]);

  useEffect(() => {
    void refreshNativeDevices();
  }, [refreshNativeDevices]);

  const resetControllerSession = useCallback((initialButtons: Array<{ pressed: boolean; value: number }>) => {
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
  }, []);

  // Poll Gamepad API via requestAnimationFrame only when at least one controller is present
  useEffect(() => {
    let rafId = 0;
    let lastFrameTs = 0;
    let frameCount = 0;
    let hzWindowStart = performance.now();
    let mounted = true;

    const tick = (now: number) => {
      if (!mounted) return;
      const pads = readRawGamepads();
      if (pads.length === 0) {
        setSnapshots([]);
        setSampleRateHz(null);
        rafId = 0;
        return;
      }

      const nextSnapshots = pads.map(snapshotGamepad);
      setSnapshots(nextSnapshots);

      const target =
        nextSnapshots.find((p) => p.index === activeIndex) ?? nextSnapshots[0];

      if (target) {
        // Button press / chatter / resting tracking
        target.buttons.forEach((btn, idx) => {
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
        setTestedCount(pressedHistoryRef.current.size);

        if (target.buttons[6]) {
          ltSamplesRef.current.push(target.buttons[6].value);
          if (ltSamplesRef.current.length > 600) ltSamplesRef.current.shift();
        }
        if (target.buttons[7]) {
          rtSamplesRef.current.push(target.buttons[7].value);
          if (rtSamplesRef.current.length > 600) rtSamplesRef.current.shift();
        }

        const lx = target.axes[0] ?? 0;
        const ly = target.axes[1] ?? 0;
        const rx = target.axes[2] ?? 0;
        const ry = target.axes[3] ?? 0;

        if (driftTestingRef.current) {
          driftLeftSamplesRef.current.push({ x: lx, y: ly });
          driftRightSamplesRef.current.push({ x: rx, y: ry });
        }

        if (travelRecordingRef.current) {
          travelLeftSamplesRef.current.push({ x: lx, y: ly });
          travelRightSamplesRef.current.push({ x: rx, y: ry });
          if (frameCount % 4 === 0) {
            setLeftTravel(evaluateStickTravel(travelLeftSamplesRef.current));
            setRightTravel(evaluateStickTravel(travelRightSamplesRef.current));
          }
        }
      }

      frameCount += 1;
      if (now - hzWindowStart >= 500 && lastFrameTs > 0) {
        const hz = Math.round((frameCount * 1000) / (now - hzWindowStart));
        setSampleRateHz(hz);
        frameCount = 0;
        hzWindowStart = now;
      }
      lastFrameTs = now;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleConnectionChange = () => {
      const pads = readRawGamepads();
      if (pads.length === 0) {
        setSnapshots([]);
        setSampleRateHz(null);
        return;
      }
      setActiveIndex((current) =>
        pads.some((p) => p.index === current) ? current : pads[0].index
      );
      if (!rafId) {
        frameCount = 0;
        hzWindowStart = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
      void refreshNativeDevices();
    };

    window.addEventListener('gamepadconnected', handleConnectionChange);
    window.addEventListener('gamepaddisconnected', handleConnectionChange);
    handleConnectionChange();

    // Gentle fallback check every 600ms in case a browser exposes a gamepad without firing event
    const fallbackTimer = window.setInterval(() => {
      if (!rafId && readRawGamepads().length > 0) {
        handleConnectionChange();
      }
    }, 600);

    return () => {
      mounted = false;
      window.clearInterval(fallbackTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', handleConnectionChange);
      window.removeEventListener('gamepaddisconnected', handleConnectionChange);
    };
  }, [activeIndex, refreshNativeDevices]);

  const activePad =
    snapshots.find((pad) => pad.index === activeIndex) ?? snapshots[0] ?? null;

  useEffect(() => {
    if (!activePad) return;
    resetControllerSession(activePad.buttons);
  }, [activePad?.id, activePad?.index, resetControllerSession]);

  const nativeMatch = useMemo(
    () => (activePad ? matchNativeWindowsController(activePad.id, nativeDevices) : null),
    [activePad, nativeDevices]
  );

  const profile = useMemo(() => {
    if (!activePad) return null;
    return identifyControllerProfile({
      id: activePad.id,
      mapping: activePad.mapping,
      buttonsCount: activePad.buttons.length,
      axesCount: activePad.axes.length,
      hasVibrationActuator: activePad.hasVibration,
      nativeMatch,
    });
  }, [activePad, nativeMatch]);

  const lastSavedForPad = activePad ? savedReports[activePad.id] ?? null : null;

  const leftTriggerEval = useMemo(
    () =>
      ltSamplesRef.current.length > 0
        ? evaluateTriggerChannel(ltSamplesRef.current)
        : null,
    [snapshots]
  );
  const rightTriggerEval = useMemo(
    () =>
      rtSamplesRef.current.length > 0
        ? evaluateTriggerChannel(rtSamplesRef.current)
        : null,
    [snapshots]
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
    const rawPad = readRawGamepads().find((p) => p.index === activePad?.index);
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
        strongMagnitude: mode === 'weak' ? 0 : 0.75,
        weakMagnitude: mode === 'strong' ? 0 : 0.65,
      });
      setHapticStatus({
        tested: true,
        passed: true,
        message:
          es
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
          kicker="EVO CONTROLLER LAB / HARDWARE DIAGNOSTICS"
          title={labels.title}
          subtitle={
            es
              ? 'Prueba interactiva en tiempo real, identificación de protocolo (XInput / DirectInput / HID), medición de drift, deadzone, recorrido e informe técnico.'
              : 'Real-time interactive tester, protocol detection (XInput / DirectInput / HID), drift, deadzone, travel diagnostics, and technical reporting.'
          }
          actions={
            activePad && (
              <div className="flex flex-wrap items-center gap-2">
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
                  {es ? 'Reiniciar sesión' : 'Reset session'}
                </ConsoleButton>
                <ConsoleButton variant="primary" size="sm" onClick={generateReport}>
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  {es ? 'Generar informe' : 'Generate report'}
                </ConsoleButton>
              </div>
            )
          }
        />

        {/* EMPTY STATE WHEN NO GAMEPAD IS ACTIVE */}
        {!activePad || !profile ? (
          <div className="space-y-6">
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
                  {es ? 'Conecta un mando para iniciar' : 'Connect a controller to begin'}
                </h2>
                <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                  {es
                    ? 'Conecta tu mando por USB-C / USB o Bluetooth en Windows 11 y pulsa cualquier botón para que Gamepad API active la lectura en vivo.'
                    : 'Connect your controller via USB or Bluetooth on Windows 11 and press any button so Gamepad API activates live input.'}
                </p>

                <div className="mt-8 grid gap-3 text-left sm:grid-cols-3">
                  {[
                    {
                      step: '01',
                      title: es ? 'Conexión física o BT' : 'USB or Bluetooth',
                      desc: es
                        ? 'Soporta Xbox 360/One/Series, DualShock 3/4, DualSense, Switch Pro y USB HID.'
                        : 'Supports Xbox 360/One/Series, DualShock 3/4, DualSense, Switch Pro, and USB HID.',
                    },
                    {
                      step: '02',
                      title: es ? 'Pulsa cualquier botón' : 'Press any button',
                      desc: es
                        ? 'El sistema despierta el descriptor de entrada al detectar la primera pulsación.'
                        : 'The browser/WebView wakes the input descriptor on the first button press.',
                    },
                    {
                      step: '03',
                      title: es ? 'Diagnostica y exporta' : 'Diagnose & export',
                      desc: es
                        ? 'Mide drift, deadzone, recorrido de sticks, gatillos, botones y vibración.'
                        : 'Measure drift, deadzone, stick travel, triggers, buttons, and rumble.',
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="rounded-2xl border border-white/[0.08] bg-[#0B0D11]/90 p-4"
                    >
                      <span className="font-mono-tabular text-[11px] font-bold text-[#F5D400]">
                        PASO {item.step}
                      </span>
                      <p className="mt-1 text-sm font-bold text-white">{item.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">{item.desc}</p>
                    </div>
                  ))}
                </div>

                {platform.getNativeControllers && (
                  <div className="mt-6 flex justify-center">
                    <ConsoleButton
                      variant="secondary"
                      size="sm"
                      onClick={() => void refreshNativeDevices()}
                      disabled={nativeLoading}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${nativeLoading ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      {es
                        ? 'Escanear dispositivos Windows PnP'
                        : 'Scan Windows PnP devices'}
                    </ConsoleButton>
                  </div>
                )}
              </div>
            </section>

            {nativeDevices.length > 0 && (
              <section className="evo-panel rounded-3xl p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-display text-2xl font-bold text-white">
                    {es
                      ? 'Dispositivos detectados en Windows (esperando activación)'
                      : 'Windows devices detected (awaiting button press)'}
                  </h3>
                  <span className="font-mono-tabular text-xs text-[#087EFF]">
                    {nativeDevices.length} PnP
                  </span>
                </div>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {nativeDevices.map((dev) => (
                    <div
                      key={dev.instanceId}
                      className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-white">{dev.name}</span>
                        <span className="font-mono-tabular rounded-full bg-[#087EFF]/16 px-2.5 py-0.5 text-[10px] font-bold text-[#60B4FF]">
                          {dev.protocol}
                        </span>
                      </div>
                      <p className="font-mono-tabular mt-1.5 text-[11px] text-[#A1A1AA]">
                        VID: {dev.vendorId ?? 'N/D'} · PID: {dev.productId ?? 'N/D'} ·{' '}
                        {dev.manufacturer ?? 'Windows PnP'}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <>
            {/* MAIN TELEMETRY + INTERACTIVE VISUALIZER */}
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
                      </div>
                      <h2 className="font-display mt-3 text-3xl leading-none font-extrabold tracking-wide text-white">
                        {profile.modelName}
                      </h2>
                      <p className="mt-1.5 text-xs text-[#A1A1AA]">{profile.manufacturer}</p>
                    </div>
                    <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#F5D400] text-[#050607]">
                      <Gamepad2 className="h-6 w-6" aria-hidden="true" />
                    </div>
                  </div>

                  {snapshots.length > 1 && (
                    <label className="mt-5 block space-y-1.5 text-xs">
                      <span className="font-mono-tabular font-bold text-[#A1A1AA] uppercase">
                        {es ? 'Mando seleccionado' : 'Selected controller'} ({snapshots.length})
                      </span>
                      <select
                        value={activePad.index}
                        onChange={(e) => setActiveIndex(Number(e.target.value))}
                        className="evo-select h-11 w-full rounded-xl border border-white/[0.1] bg-[#0B0D11] px-3.5 text-sm text-white"
                      >
                        {snapshots.map((item) => (
                          <option key={item.index} value={item.index}>
                            #{item.index + 1} · {item.id}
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
                        {es ? 'MAPEO / EJES' : 'MAPPING / AXES'}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {profile.capabilities.standardMapping ? 'standard' : 'raw'} ·{' '}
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

                  {/* Protocol source honesty note */}
                  <p className="mt-4 flex items-start gap-2 rounded-xl border border-white/[0.06] bg-[#0B0D11] p-3 text-[11px] leading-relaxed text-[#A1A1AA]">
                    <Usb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#087EFF]" aria-hidden="true" />
                    <span>
                      {profile.protocolSource === 'windows-native'
                        ? es
                          ? `Protocolo ${profile.protocol} verificado mediante dispositivo PnP de Windows.`
                          : `Protocol ${profile.protocol} verified via Windows PnP device.`
                        : es
                          ? `Protocolo ${profile.protocol} inferido del descriptor Gamepad API. ${labels.browserNote}`
                          : `Protocol ${profile.protocol} inferred from Gamepad API descriptor. ${labels.browserNote}`}
                    </span>
                  </p>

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

              {/* Right Column: Live Visual Schematic + Buttons Grid */}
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
                              {buttonLabel(index, profile.family, language)}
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
