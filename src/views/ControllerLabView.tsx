import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { ControllerGuidedQuickTest } from '../components/ControllerGuidedQuickTest';
import { ControllerInnovationPanel } from '../components/ControllerInnovationPanel';
import { ControllerVisualizer } from '../components/ControllerVisualizer';
import { PrecisionCalibrationStudio } from '../components/PrecisionCalibrationStudio';
import { Dictionary } from '../data/i18n';
import { useControllerSessions } from '../hooks/useControllerSessions';
import {
  compareDiagnosticReports,
  CONTROLLER_COMPATIBILITY_MATRIX,
  ControllerDiagnosticReport,
  correlateFaults,
  DiagnosticComponentStatus,
  formatControllerReportMarkdown,
  loadControllerReportHistory,
  loadSavedControllerReports,
  saveControllerReport,
  StickCalibrationProfile,
} from '../services/controllerLab';
import { CapabilityAvailability } from '../services/controllerSessionManager';
import { Language } from '../types/evo';
import { EvoPlatform } from '../types/platform';

interface ControllerLabViewProps {
  language: Language;
  dict: Dictionary;
  platform: EvoPlatform;
  onCalibrationModeChange?: (calibrating: boolean) => void;
  onExitTest?: () => void;
}

type LabSectionId = 'detection' | 'live' | 'diagnostics' | 'calibration' | 'autopsy' | 'history';

function readRawGamepads(): Gamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  return Array.from(navigator.getGamepads()).filter((pad): pad is Gamepad => Boolean(pad));
}

function buttonLabel(index: number, family: string, modelId: string, language: Language): string {
  const es = language === 'es';
  if (family === 'playstation') {
    const selectLabel = modelId === 'ps3' ? 'SELECT' : modelId === 'ps5' || modelId === 'ps5-edge' ? 'Create' : 'Share';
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
      return { label: es ? 'Correcto' : 'Healthy', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/30' };
    case 'warning':
      return { label: es ? 'Advertencia' : 'Warning', cls: 'bg-[#F5D400]/15 text-[#F5D400] ring-[#F5D400]/35' };
    case 'fault':
      return { label: es ? 'Falla' : 'Fault', cls: 'bg-red-500/18 text-red-300 ring-red-400/35' };
    case 'unsupported':
      return { label: es ? 'No compatible' : 'Unsupported', cls: 'bg-white/[0.06] text-[#9CA3AF] ring-white/[0.12]' };
    case 'unavailable':
      return { label: es ? 'Dato no disponible' : 'Unavailable', cls: 'bg-white/[0.06] text-[#9CA3AF] ring-white/[0.12]' };
    default:
      return { label: es ? 'No comprobado' : 'Untested', cls: 'bg-[#087EFF]/14 text-[#60B4FF] ring-[#087EFF]/30' };
  }
}

function capabilityMeta(cap: CapabilityAvailability, es: boolean) {
  switch (cap) {
    case 'available':
      return { label: es ? 'Disponible' : 'Available', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/30' };
    case 'fault_detected':
      return { label: es ? 'Fallo detectado' : 'Fault detected', cls: 'bg-red-500/18 text-red-300 ring-red-400/35' };
    case 'not_exposed_by_protocol':
      return { label: es ? 'No expuesto por protocolo' : 'Not exposed by protocol', cls: 'bg-[#F5D400]/12 text-[#F5D400] ring-[#F5D400]/30' };
    case 'untested':
      return { label: es ? 'No comprobado' : 'Untested', cls: 'bg-[#087EFF]/14 text-[#60B4FF] ring-[#087EFF]/30' };
    default:
      return { label: es ? 'No compatible' : 'Unsupported', cls: 'bg-white/[0.06] text-[#9CA3AF] ring-white/[0.12]' };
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

  const {
    manager,
    unifiedControllers,
    degradedNativeDevices,
    connectivity,
    activePad,
    activeProfile,
    activeSession,
    setSelectedKey,
    scanning,
    scanFeedback,
    scanDevices,
    frequencyMetrics,
  } = useControllerSessions(platform);

  const [activeSection, setActiveSection] = useState<LabSectionId>('live');
  const [controllerExpanded, setControllerExpanded] = useState(false);

  const [suiteDurationSec, setSuiteDurationSec] = useState<number>(10);
  const [suiteProgressPct, setSuiteProgressPct] = useState<number>(0);
  const suiteTimerRef = useRef<number | null>(null);
  const driftTimerRef = useRef<number | null>(null);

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

  const [vibIntensityPct, setVibIntensityPct] = useState<number>(75);
  const [savedReports, setSavedReports] = useState<Record<string, ControllerDiagnosticReport>>(
    () => loadSavedControllerReports()
  );
  const [activeReport, setActiveReport] = useState<ControllerDiagnosticReport | null>(null);
  const [compareReportId, setCompareReportId] = useState<string>('');
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [, forceSessionTick] = useState(0);

  // Sync InputFocusMode calibration flag
  const activeTestKind = activeSession?.activeTestKind ?? 'none';
  useEffect(() => {
    const isCalibrating = activeSection === 'calibration' || activeTestKind !== 'none';
    onCalibrationModeChange?.(isCalibrating);
    return () => {
      onCalibrationModeChange?.(false);
    };
  }, [activeSection, activeTestKind, onCalibrationModeChange]);

  // Clean up any active timers when switching device or unmounting
  const clearTimers = useCallback(() => {
    if (suiteTimerRef.current !== null) {
      window.clearInterval(suiteTimerRef.current);
      suiteTimerRef.current = null;
    }
    if (driftTimerRef.current !== null) {
      window.clearTimeout(driftTimerRef.current);
      driftTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const handleSelectDevice = useCallback(
    (key: string) => {
      clearTimers();
      setSuiteProgressPct(0);
      setSelectedKey(key);
    },
    [clearTimers, setSelectedKey]
  );

  // Diagnostics snapshot computed from the isolated session for the active controller
  const snapshot = useMemo(() => {
    if (!activePad || !activeProfile || !activeSession) return null;
    return manager.getDiagnosticsSnapshot(
      activeSession.associationKey,
      activePad,
      activeProfile,
      connectivity,
      frequencyMetrics.nativeEngineHz,
      language
    );
  }, [activePad, activeProfile, activeSession, connectivity, frequencyMetrics.nativeEngineHz, language, manager]);

  const liveFindings = useMemo(() => {
    if (!activePad || !activeProfile || !activeSession || !snapshot) return [];
    return correlateFaults({
      leftStickDrift: activeSession.leftDrift,
      rightStickDrift: activeSession.rightDrift,
      leftStickTravel: activeSession.leftTravel,
      rightStickTravel: activeSession.rightTravel,
      leftTrigger: snapshot.leftTrigger,
      rightTrigger: snapshot.rightTrigger,
      buttons: snapshot.buttons,
      polling: snapshot.polling,
      connectivity,
      language,
    });
  }, [activePad, activeProfile, activeSession, snapshot, connectivity, language]);

  const historyList = useMemo(() => {
    if (!activePad) return [];
    return loadControllerReportHistory(activePad.id);
  }, [activePad, savedReports]);

  const lastSavedForPad = historyList[0] ?? null;

  const runDriftTest = useCallback(
    (durationMs = 2000) => {
      if (!activeSession) return;
      clearTimers();
      manager.startTest(activeSession.associationKey, 'drift');
      forceSessionTick((n) => n + 1);

      driftTimerRef.current = window.setTimeout(() => {
        const res = manager.finishDriftTest(activeSession.associationKey);
        if (res.left && res.right) {
          setLeftCal((prev) => ({
            ...prev,
            centerX: res.left!.lastX,
            centerY: res.left!.lastY,
            deadzonePct: res.left!.recommendedDeadzonePct,
          }));
          setRightCal((prev) => ({
            ...prev,
            centerX: res.right!.lastX,
            centerY: res.right!.lastY,
            deadzonePct: res.right!.recommendedDeadzonePct,
          }));
        }
        driftTimerRef.current = null;
        forceSessionTick((n) => n + 1);
      }, durationMs);
    },
    [activeSession, clearTimers, manager]
  );

  const toggleTravelTest = useCallback(() => {
    if (!activeSession) return;
    if (activeSession.activeTestKind === 'travel') {
      manager.finishTravelTest(activeSession.associationKey);
    } else {
      clearTimers();
      manager.startTest(activeSession.associationKey, 'travel');
    }
    forceSessionTick((n) => n + 1);
  }, [activeSession, clearTimers, manager]);

  const startGuidedQuickTest = useCallback(() => {
    if (!activeSession) return;
    clearTimers();
    manager.startTest(activeSession.associationKey, 'quick');
    forceSessionTick((n) => n + 1);
  }, [activeSession, clearTimers, manager]);

  const cancelActiveTest = useCallback(() => {
    if (!activeSession) return;
    clearTimers();
    manager.cancelActiveTest(activeSession.associationKey);
    setSuiteProgressPct(0);
    forceSessionTick((n) => n + 1);
  }, [activeSession, clearTimers, manager]);

  const finishGuidedDrift = useCallback(() => {
    if (!activeSession) return;
    manager.finishDriftTest(activeSession.associationKey);
    forceSessionTick((n) => n + 1);
  }, [activeSession, manager]);

  const startGuidedTravel = useCallback(() => {
    if (!activeSession) return;
    manager.startTest(activeSession.associationKey, 'travel');
    forceSessionTick((n) => n + 1);
  }, [activeSession, manager]);

  const finishGuidedTravel = useCallback(() => {
    if (!activeSession) return;
    manager.finishTravelTest(activeSession.associationKey);
    forceSessionTick((n) => n + 1);
  }, [activeSession, manager]);

  const startAutomatedSuite = useCallback(
    (mode: 'quick' | 'suite') => {
      if (!activeSession || activeSession.activeTestKind !== 'none') return;
      clearTimers();
      const totalSec = mode === 'quick' ? 5 : suiteDurationSec;
      const key = activeSession.associationKey;
      manager.startTest(key, mode);
      setSuiteProgressPct(0);
      forceSessionTick((n) => n + 1);

      const startedAt = Date.now();
      suiteTimerRef.current = window.setInterval(() => {
        const current = manager.getSession(key);
        if (!current || current.activeTestKind !== mode) {
          clearTimers();
          setSuiteProgressPct(0);
          return;
        }
        const elapsedSec = (Date.now() - startedAt) / 1000;
        setSuiteProgressPct(Math.min(100, Math.round((elapsedSec / totalSec) * 100)));
        if (elapsedSec >= totalSec) {
          clearTimers();
          manager.finishDriftTest(key);
          setSuiteProgressPct(100);
          forceSessionTick((n) => n + 1);
        }
      }, 120);
    },
    [activeSession, clearTimers, manager, suiteDurationSec]
  );

  const runVibrationTest = async (mode: 'dual' | 'left' | 'right') => {
    if (!activePad || !activeProfile || !activeSession) return;
    const scale = Math.max(0.1, Math.min(1, vibIntensityPct / 100));
    const strong = mode === 'right' ? 0 : scale;
    const weak = mode === 'left' ? 0 : scale;

    if (activePad.nativeDevice && platform.vibrateNativeController) {
      try {
        const res = await platform.vibrateNativeController(activePad.nativeDevice.id, strong, weak, 280);
        activeSession.vibration = {
          supported: activeProfile.capabilities.rumble,
          independentMotors: activeProfile.capabilities.independentMotors,
          tested: true,
          passed: res.sent,
          commandLatencyMs: res.commandLatencyMs,
          leftMotorTested: activeSession.vibration.leftMotorTested || mode !== 'right',
          rightMotorTested: activeSession.vibration.rightMotorTested || mode !== 'left',
          note: `${res.note} (${res.commandLatencyMs} ms)`,
        };
      } catch (err) {
        activeSession.vibration = {
          ...activeSession.vibration,
          supported: activeProfile.capabilities.rumble,
          independentMotors: activeProfile.capabilities.independentMotors,
          tested: true,
          passed: false,
          note: err instanceof Error ? err.message : String(err),
        };
      }
      forceSessionTick((n) => n + 1);
      return;
    }

    const rawPad =
      activePad.browserIndex !== null
        ? readRawGamepads().find((p) => p.index === activePad.browserIndex)
        : undefined;
    const actuator = rawPad?.vibrationActuator;
    if (!actuator) {
      activeSession.vibration = {
        ...activeSession.vibration,
        supported: false,
        tested: true,
        passed: false,
        note: labels.vibrationUnavailable,
      };
      forceSessionTick((n) => n + 1);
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
      activeSession.vibration = {
        supported: true,
        independentMotors: false,
        tested: true,
        passed: true,
        commandLatencyMs: lat,
        leftMotorTested: activeSession.vibration.leftMotorTested || mode !== 'right',
        rightMotorTested: activeSession.vibration.rightMotorTested || mode !== 'left',
        note: es
          ? `Comando aceptado por Gamepad API (${lat} ms). Verifica vibración física.`
          : `Command accepted by Gamepad API (${lat} ms). Verify physical motor.`,
      };
    } catch {
      activeSession.vibration = {
        ...activeSession.vibration,
        supported: true,
        tested: true,
        passed: false,
        note: es ? 'El controlador rechazó la prueba de vibración.' : 'Controller rejected the vibration effect.',
      };
    }
    forceSessionTick((n) => n + 1);
  };

  const generateReport = () => {
    if (!snapshot) return;
    setActiveReport(snapshot.report);
    setSavedReports(saveControllerReport(snapshot.report));
    setActiveSection('history');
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

  const sections: { id: LabSectionId; label: string; icon: typeof Gamepad2 }[] = [
    { id: 'detection', label: es ? '1. Detección' : '1. Detection', icon: Radio },
    { id: 'live', label: es ? '2. Test en vivo' : '2. Live Test', icon: Gamepad2 },
    { id: 'diagnostics', label: es ? '3. Diagnóstico' : '3. Diagnostics', icon: Activity },
    { id: 'calibration', label: es ? '4. Calibración' : '4. Calibration', icon: Crosshair },
    { id: 'autopsy', label: es ? '5. Autopsia pro' : '5. Pro Autopsy', icon: HeartPulse },
    {
      id: 'history',
      label: es ? `6. Historial (${liveFindings.length})` : `6. History (${liveFindings.length})`,
      icon: History,
    },
  ];

  const liveCondition = snapshot?.report.condition ?? null;
  const testedButtonsCount = activeSession?.pressedHistory.size ?? 0;

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-6 px-4 pt-6 pb-14 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker="EVO CONTROLLER LAB / HARDWARE DIAGNOSTICS"
          title={labels.title}
          subtitle={labels.subtitle}
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <ConsoleButton
                variant="secondary"
                size="sm"
                onClick={() => void scanDevices(es)}
                disabled={scanning}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} aria-hidden="true" />
                {scanning
                  ? es
                    ? 'Escaneando…'
                    : 'Scanning…'
                  : es
                    ? 'Escanear dispositivos'
                    : 'Scan devices'}
              </ConsoleButton>
              {activePad && activeSession && (
                <>
                  <span
                    title={frequencyMetrics.note}
                    className="font-mono-tabular inline-flex items-center gap-2 rounded-full bg-[#087EFF]/16 px-3.5 py-2 text-xs font-bold text-[#60B4FF] ring-1 ring-inset ring-[#087EFF]/35"
                  >
                    <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                    {frequencyMetrics.nativeEngineHz
                      ? `NAT ${frequencyMetrics.nativeEngineHz} Hz`
                      : `UI ${frequencyMetrics.uiRenderHz ?? '—'} Hz`}
                  </span>
                  <ConsoleButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      clearTimers();
                      if (activeProfile) manager.resetSession(activePad, activeProfile);
                      forceSessionTick((n) => n + 1);
                    }}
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

        {/* EXCLUSIVE INPUT CAPTURE BANNER */}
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

        {!activePad || !activeProfile || !activeSession || !snapshot || !liveCondition ? (
          <section className="evo-panel-strong relative overflow-hidden rounded-[32px] p-8 sm:p-12">
            <div aria-hidden="true" className="evo-telemetry-grid pointer-events-none absolute inset-0 opacity-50" />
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
                  onClick={() => void scanDevices(es)}
                  disabled={scanning}
                >
                  <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {es ? 'Escanear dispositivos' : 'Scan devices'}
                </ConsoleButton>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* DIAGNOSTIC CENTER SUMMARY BAR + 6-SECTION NAVIGATION */}
            <section className="evo-panel-strong rounded-[28px] p-5 sm:p-6">
              <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
                <div className="flex flex-col justify-between gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular inline-flex items-center gap-1.5 rounded-full bg-[#087EFF]/16 px-3 py-1 text-[10px] font-bold tracking-[0.14em] text-[#60B4FF] uppercase">
                          {activeProfile.protocol}
                        </span>
                        <span className="font-mono-tabular rounded-full bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold text-[#D4D4D8]">
                          {activeProfile.vendorId && activeProfile.productId
                            ? `VID:${activeProfile.vendorId} PID:${activeProfile.productId}`
                            : activePad.source === 'native'
                              ? 'Windows Native'
                              : 'Web Gamepad API'}
                        </span>
                        {activeSession.activeTestKind !== 'none' && (
                          <span className="font-mono-tabular rounded-full bg-[#F5D400]/18 px-2.5 py-1 text-[10px] font-bold text-[#F5D400]">
                            {es ? 'SESIÓN AISLADA ACTIVA' : 'ISOLATED TEST ACTIVE'}
                          </span>
                        )}
                      </div>
                      <h2 className="font-display mt-2 text-3xl font-extrabold text-white">
                        {activeProfile.modelName}
                      </h2>
                      <p className="text-xs text-[#9CA3AF]">
                        {activeProfile.manufacturer} · {activePad.id}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.1] bg-[#0B0D11] px-4 py-3 text-right">
                      <span className="font-mono-tabular block text-[10px] tracking-[0.16em] text-[#7E8594]">
                        {es ? 'CONDICIÓN GENERAL' : 'CONDITION SCORE'}
                      </span>
                      <div className="flex items-baseline justify-end gap-2">
                        <span className="font-display text-3xl font-extrabold text-[#F5D400]">
                          {liveCondition.score}
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[#A1A1AA]">/ 100</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {[
                      { name: 'LS', status: liveCondition.componentStatuses.leftStick },
                      { name: 'RS', status: liveCondition.componentStatuses.rightStick },
                      { name: es ? 'Botones' : 'Buttons', status: liveCondition.componentStatuses.buttons },
                      { name: 'L2 / R2', status: liveCondition.componentStatuses.leftTrigger },
                      { name: es ? 'Vibración' : 'Rumble', status: liveCondition.componentStatuses.vibration },
                      { name: es ? 'Polling' : 'Polling', status: liveCondition.componentStatuses.polling },
                    ].map((c) => {
                      const meta = statusBadgeMeta(c.status, es);
                      return (
                        <div key={c.name} className="rounded-xl border border-white/[0.07] bg-[#0B0D11] px-3 py-2">
                          <span className="font-mono-tabular block text-[10px] text-[#7E8594]">{c.name}</span>
                          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Battery, Alerts & Frequency Separation */}
                <div className="grid gap-3 sm:grid-cols-2">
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
                        (es ? 'Batería no disponible mediante este protocolo.' : 'Battery unavailable via this protocol.')}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4">
                    <span className="font-mono-tabular block text-[10px] font-bold text-[#7E8594]">
                      {es ? 'FRECUENCIA Y CONTROLES' : 'RATE & CONTROLS'}
                    </span>
                    <p className="font-mono-tabular mt-2 text-xs font-bold text-[#F5D400]">
                      {testedButtonsCount}/{activePad.buttons.length} btn · {activePad.axes.length} ej
                    </p>
                    <p className="font-mono-tabular mt-1 text-[10px] text-[#60B4FF]">
                      {es ? 'Motor nativo:' : 'Native engine:'}{' '}
                      {frequencyMetrics.nativeEngineHz ? `${frequencyMetrics.nativeEngineHz} Hz` : 'N/D'} ·{' '}
                      {es ? 'Render UI:' : 'UI render:'}{' '}
                      {frequencyMetrics.uiRenderHz ? `${frequencyMetrics.uiRenderHz} Hz` : 'N/D'}
                    </p>
                    <p className="mt-1 text-[10px] text-[#7E8594]">
                      {lastSavedForPad
                        ? `${lastSavedForPad.condition.score}/100 · ${new Date(lastSavedForPad.measuredAtIso).toLocaleTimeString()}`
                        : es
                          ? 'Sin historial previo'
                          : 'No prior report'}
                    </p>
                  </div>
                </div>
              </div>

              {/* 6-SECTION NAVIGATION */}
              <div className="mt-5 flex flex-wrap gap-2 border-t border-white/[0.08] pt-4">
                {sections.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeSection === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveSection(tab.id)}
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

            {/* SECTION 1: DETECCIÓN + CAPACIDADES REALES + PRUEBA RÁPIDA GUIADA */}
            {activeSection === 'detection' && (
              <div className="space-y-6">
                <ControllerGuidedQuickTest
                  language={language}
                  running={activeSession.activeTestKind === 'quick' || activeSession.activeTestKind === 'travel'}
                  onStart={startGuidedQuickTest}
                  onCancel={cancelActiveTest}
                  onFinishDrift={finishGuidedDrift}
                  onStartTravel={startGuidedTravel}
                  onFinishTravel={finishGuidedTravel}
                  leftDrift={activeSession.leftDrift}
                  rightDrift={activeSession.rightDrift}
                  leftTravel={activeSession.leftTravel}
                  rightTravel={activeSession.rightTravel}
                  leftTrigger={snapshot.leftTrigger}
                  rightTrigger={snapshot.rightTrigger}
                  buttons={snapshot.buttons}
                />

                <div className="grid gap-6 xl:grid-cols-2">
                  {/* Connected devices */}
                  <section className="evo-panel rounded-[28px] p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-2xl font-bold text-white">
                        {es ? 'Dispositivos Detectados' : 'Detected Devices'}
                      </h3>
                      <span className="font-mono-tabular rounded-full bg-[#087EFF]/16 px-3 py-1 text-[10px] font-bold text-[#60B4FF]">
                        {unifiedControllers.length} {es ? 'ACTIVO(S)' : 'ACTIVE'}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {unifiedControllers.map((item) => {
                        const isSelected = item.key === activePad.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => handleSelectDevice(item.key)}
                            className={`w-full rounded-2xl border p-4 text-left transition-all ${
                              isSelected
                                ? 'border-[#F5D400] bg-[#F5D400]/[0.09]'
                                : 'border-white/[0.08] bg-[#0B0D11] hover:border-white/[0.18]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-white">
                                {item.nativeDevice?.modelName ?? item.id}
                              </span>
                              <span className="font-mono-tabular rounded-full bg-[#087EFF]/16 px-2.5 py-0.5 text-[10px] font-bold text-[#60B4FF]">
                                {item.source === 'native' ? item.nativeDevice?.protocol ?? 'HID' : 'Gamepad API'}
                              </span>
                            </div>
                            <p className="font-mono-tabular mt-1 truncate text-[10px] text-[#9CA3AF]">
                              {item.nativeDevice
                                ? `VID:${item.nativeDevice.vendorId} PID:${item.nativeDevice.productId} · ${item.nativeDevice.instanceId}`
                                : item.id}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Per-model real capabilities matrix */}
                  <section className="evo-panel rounded-[28px] p-6 space-y-4">
                    <div>
                      <h3 className="font-display text-2xl font-bold text-white">
                        {es ? 'Capacidades Reales por Modelo' : 'Per-Model Real Capabilities'}
                      </h3>
                      <p className="text-xs text-[#A1A1AA]">
                        {es
                          ? 'Clasificación estricta según protocolo y hardware detectado.'
                          : 'Strict classification based on detected protocol and hardware.'}
                      </p>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {(
                        [
                          [es ? 'Sticks analógicos' : 'Analog sticks', snapshot.capabilities.analogSticks],
                          [es ? 'Gatillos analógicos' : 'Analog triggers', snapshot.capabilities.analogTriggers],
                          [es ? 'Cruceta (D-Pad)' : 'D-Pad', snapshot.capabilities.dpad],
                          [es ? 'Botones frontales' : 'Face buttons', snapshot.capabilities.faceButtons],
                          [es ? 'Vibración' : 'Rumble', snapshot.capabilities.rumble],
                          [es ? 'Motores independientes' : 'Independent motors', snapshot.capabilities.independentMotors],
                          [es ? 'Clic Touchpad' : 'Touchpad click', snapshot.capabilities.touchpadClick],
                          [es ? 'Coordenadas Touchpad' : 'Touchpad XY', snapshot.capabilities.touchpadCoordinates],
                          [es ? 'Giroscopio / Acelerómetro' : 'Gyro / Accelerometer', snapshot.capabilities.gyroAccel],
                          [es ? 'Batería' : 'Battery', snapshot.capabilities.battery],
                        ] as [string, CapabilityAvailability][]
                      ).map(([label, cap]) => {
                        const meta = capabilityMeta(cap, es);
                        return (
                          <div key={label} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0B0D11] px-3 py-2">
                            <span className="text-xs font-semibold text-white">{label}</span>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${meta.cls}`}>
                              {meta.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>
              </div>
            )}

            {/* SECTION 2: TEST EN VIVO (4-ZONE AAA LABORATORY) */}
            {activeSection === 'live' && (
              <div className="space-y-6">
                <section className={`grid gap-5 ${controllerExpanded ? 'grid-cols-1' : 'xl:grid-cols-[290px_1fr_340px]'}`}>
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
                              onClick={() => handleSelectDevice(item.key)}
                              className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                                isSelected
                                  ? 'border-[#F5D400] bg-[#F5D400]/[0.09] shadow-[0_0_24px_-12px_rgba(245,212,0,0.45)]'
                                  : 'border-white/[0.08] bg-[#0B0D11] hover:border-white/[0.18]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-white truncate">
                                  {idx + 1}. {item.nativeDevice?.modelName ?? item.id}
                                </span>
                                <span
                                  className={`font-mono-tabular shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                                    isSelected
                                      ? 'bg-[#F5D400] text-[#050607]'
                                      : 'bg-[#087EFF]/16 text-[#60B4FF]'
                                  }`}
                                >
                                  {connBadge}
                                </span>
                              </div>
                              <p className="font-mono-tabular mt-1.5 truncate text-[10px] text-[#7E8594]">
                                {item.nativeDevice
                                  ? `VID:${item.nativeDevice.vendorId} PID:${item.nativeDevice.productId}`
                                  : item.id}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-3.5 space-y-2 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-[#7E8594]">{es ? 'Modelo' : 'Model'}</span>
                          <span className="font-bold text-white">{activeProfile.modelName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#7E8594]">{es ? 'Protocolo' : 'Protocol'}</span>
                          <span className="font-mono-tabular font-bold text-[#087EFF]">{activeProfile.protocol}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#7E8594]">{es ? 'Motor nativo' : 'Native engine'}</span>
                          <span className="font-mono-tabular text-white">
                            {frequencyMetrics.nativeEngineHz ? `${frequencyMetrics.nativeEngineHz} Hz` : 'N/D'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#7E8594]">{es ? 'Render UI' : 'UI render'}</span>
                          <span className="font-mono-tabular text-white">
                            {frequencyMetrics.uiRenderHz ? `${frequencyMetrics.uiRenderHz} Hz` : 'N/D'}
                          </span>
                        </div>
                      </div>
                    </aside>
                  )}

                  <div className="min-w-0">
                    <ControllerVisualizer
                      modelId={activeProfile.modelId}
                      modelName={activeProfile.modelName}
                      vendorId={activeProfile.vendorId}
                      productId={activeProfile.productId}
                      family={activeProfile.family}
                      buttons={activePad.buttons}
                      axes={activePad.axes}
                      deadzonePct={leftCal.deadzonePct}
                      leftTravel={activeSession.leftTravel}
                      rightTravel={activeSession.rightTravel}
                      language={language}
                      expanded={controllerExpanded}
                      onToggleExpand={() => setControllerExpanded((v) => !v)}
                    />
                  </div>

                  {!controllerExpanded && (
                    <aside className="evo-panel rounded-[28px] p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-xl font-bold text-white">
                          {es ? 'Telemetría en Vivo' : 'Live Telemetry'}
                        </h3>
                        <span className="font-mono-tabular text-[11px] font-bold text-[#F5D400]">
                          {testedButtonsCount}/{activePad.buttons.length}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-xl border border-white/[0.08] bg-[#0B0D11] p-3">
                          <span className="font-mono-tabular block text-[9px] text-[#7E8594]">LS (X / Y)</span>
                          <span className="font-mono-tabular mt-1 block text-xs font-bold text-white">
                            {(activePad.axes[0] ?? 0).toFixed(3)} / {(activePad.axes[1] ?? 0).toFixed(3)}
                          </span>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-[#0B0D11] p-3">
                          <span className="font-mono-tabular block text-[9px] text-[#7E8594]">RS (X / Y)</span>
                          <span className="font-mono-tabular mt-1 block text-xs font-bold text-white">
                            {(activePad.axes[2] ?? 0).toFixed(3)} / {(activePad.axes[3] ?? 0).toFixed(3)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {[
                          { label: activeProfile.family === 'nintendo' ? 'ZL' : 'L2 / LT', val: activePad.buttons[6]?.value ?? 0 },
                          { label: activeProfile.family === 'nintendo' ? 'ZR' : 'R2 / RT', val: activePad.buttons[7]?.value ?? 0 },
                        ].map((tr) => (
                          <div key={tr.label} className="rounded-xl border border-white/[0.08] bg-[#0B0D11] px-3 py-2">
                            <div className="flex justify-between font-mono-tabular text-[10px]">
                              <span className="text-[#9CA3AF]">{tr.label}</span>
                              <span className="font-bold text-[#F5D400]">{Math.round(tr.val * 100)}%</span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                              <div className="h-full bg-[#F5D400] transition-[width] duration-75" style={{ width: `${Math.round(tr.val * 100)}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="grid max-h-[290px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                        {activePad.buttons.map((button, index) => {
                          const entry = snapshot.buttons.perButton[index];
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
                                <span className="truncate">{buttonLabel(index, activeProfile.family, activeProfile.modelId, language)}</span>
                                <span className="font-mono-tabular text-[9px]">{Math.round(button.value * 100)}%</span>
                              </div>
                              <div className="mt-1 flex items-center justify-between font-mono-tabular text-[9px] text-[#9CA3AF]">
                                <span>#{entry?.pressCount ?? 0}x</span>
                                <span>{entry?.lastResponseMs ? `${entry.lastResponseMs}ms` : '—'}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </aside>
                  )}
                </section>

                {/* BOTTOM ZONE: QUICK DIAGNOSTICS SUMMARY */}
                <section className="evo-panel rounded-[28px] p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-5">
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">DRIFT LS / RS</span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {activeSession.leftDrift ? activeSession.leftDrift.maxOffset.toFixed(3) : '—'} /{' '}
                        {activeSession.rightDrift ? activeSession.rightDrift.maxOffset.toFixed(3) : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">DEADZONE SUG.</span>
                      <span className="font-mono-tabular text-xs font-bold text-[#F5D400]">
                        {activeSession.leftDrift ? `${activeSession.leftDrift.recommendedDeadzonePct}%` : '—'} /{' '}
                        {activeSession.rightDrift ? `${activeSession.rightDrift.recommendedDeadzonePct}%` : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">MICRO-JITTER</span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {activeSession.leftDrift ? `${activeSession.leftDrift.jitterStdDev.toFixed(4)} σ` : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">ASIMETRÍA X/Y</span>
                      <span className="font-mono-tabular text-xs font-bold text-[#087EFF]">
                        {activeSession.leftTravel ? `${activeSession.leftTravel.xyAsymmetryPct}%` : '—'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0B0D11] px-3 py-2.5" title={frequencyMetrics.note}>
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
                        {frequencyMetrics.nativeEngineHz ? 'MOTOR NATIVO' : 'RENDER UI'}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-white">
                        {frequencyMetrics.nativeEngineHz
                          ? `${frequencyMetrics.nativeEngineHz} Hz`
                          : frequencyMetrics.uiRenderHz
                            ? `${frequencyMetrics.uiRenderHz} Hz`
                            : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <ConsoleButton
                      variant="primary"
                      size="sm"
                      onClick={() => runDriftTest(1800)}
                      disabled={activeSession.activeTestKind === 'drift'}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      {activeSession.activeTestKind === 'drift'
                        ? es
                          ? 'Midiendo…'
                          : 'Sampling…'
                        : es
                          ? 'Medir Drift'
                          : 'Measure Drift'}
                    </ConsoleButton>
                    <ConsoleButton variant="secondary" size="sm" onClick={() => setActiveSection('calibration')}>
                      <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                      Precision Studio
                    </ConsoleButton>
                  </div>
                </section>
              </div>
            )}

            {/* SECTION 3: DIAGNÓSTICO (STICKS, GATILLOS, POLLING, VIBRACIÓN, SUITE) */}
            {activeSection === 'diagnostics' && (
              <section className="space-y-6">
                <div className="evo-panel rounded-[28px] p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-2xl font-bold text-white">
                      {es ? 'Diagnóstico de Sticks, Gatillos y Estabilidad' : 'Stick, Trigger & Stability Diagnostics'}
                    </h3>
                    <p className="text-xs text-[#A1A1AA]">{frequencyMetrics.note}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <ConsoleButton
                      variant={activeSession.activeTestKind === 'drift' ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => runDriftTest(2000)}
                      disabled={activeSession.activeTestKind === 'drift'}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      {activeSession.activeTestKind === 'drift'
                        ? es
                          ? 'Midiendo reposo (2s)…'
                          : 'Sampling idle (2s)…'
                        : es
                          ? 'Medir drift y jitter'
                          : 'Measure drift & jitter'}
                    </ConsoleButton>
                    <ConsoleButton
                      variant={activeSession.activeTestKind === 'travel' ? 'danger' : 'secondary'}
                      size="sm"
                      onClick={toggleTravelTest}
                    >
                      {activeSession.activeTestKind === 'travel' ? (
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
                    samples={activeSession.driftLeftSamples}
                    drift={activeSession.leftDrift}
                    travel={activeSession.leftTravel}
                    liveX={activePad.axes[0] ?? 0}
                    liveY={activePad.axes[1] ?? 0}
                    calibration={leftCal}
                    language={language}
                  />
                  <StickCloudAndHistogram
                    title="STICK DERECHO (RS)"
                    samples={activeSession.driftRightSamples}
                    drift={activeSession.rightDrift}
                    travel={activeSession.rightTravel}
                    liveX={activePad.axes[2] ?? 0}
                    liveY={activePad.axes[3] ?? 0}
                    calibration={rightCal}
                    language={language}
                  />
                </div>

                <div className="grid gap-6 xl:grid-cols-2">
                  <TriggerLinearityChart
                    leftSamples={activeSession.ltSamples}
                    rightSamples={activeSession.rtSamples}
                    leftEval={snapshot.leftTrigger}
                    rightEval={snapshot.rightTrigger}
                    language={language}
                  />
                  <PollingTimelineChart
                    intervals={activeSession.intervalsMs}
                    polling={snapshot.polling}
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
                          {activeProfile.capabilities.rumble
                            ? es
                              ? 'Motores disponibles vía protocolo activo.'
                              : 'Motors available via active protocol.'
                            : labels.vibrationUnavailable}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-xs font-bold text-[#F5D400]">{vibIntensityPct}%</span>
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

                    {activeProfile.capabilities.rumble && (
                      <div className="flex flex-wrap gap-2">
                        <ConsoleButton variant="secondary" size="sm" onClick={() => void runVibrationTest('left')}>
                          {es ? 'Motor Izquierdo (Fuerte)' : 'Left Motor (Strong)'}
                        </ConsoleButton>
                        <ConsoleButton variant="secondary" size="sm" onClick={() => void runVibrationTest('right')}>
                          {es ? 'Motor Derecho (Débil)' : 'Right Motor (Weak)'}
                        </ConsoleButton>
                        <ConsoleButton variant="primary" size="sm" onClick={() => void runVibrationTest('dual')}>
                          <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
                          {es ? 'Prueba Combinada' : 'Combined Test'}
                        </ConsoleButton>
                      </div>
                    )}

                    <p className="rounded-xl bg-[#0B0D11] p-3 text-[11px] text-[#A1A1AA]">
                      {activeSession.vibration.note ||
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
                        {connectivity ? `Disc ${connectivity.disconnectCount} · Err ${connectivity.readErrors}` : 'N/D'}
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
                            <div key={idx} className="flex items-center justify-between rounded-lg bg-[#0B0D11] px-3 py-1.5">
                              <span className="text-[#E5E7EB]">{ev.detail}</span>
                              <span className="font-mono-tabular text-[10px] text-[#7E8594]">
                                {new Date(ev.timestampMs).toLocaleTimeString()}
                              </span>
                            </div>
                          ))
                      ) : (
                        <p className="text-xs text-[#7E8594]">
                          {es ? 'Sin desconexiones ni errores HID/XInput registrados.' : 'No disconnects or HID/XInput errors logged.'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Automated Endurance Suite */}
                <div className="evo-panel-strong rounded-[28px] p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-display text-2xl font-bold text-white">
                        {es ? 'Pruebas Automáticas y Resistencia' : 'Automated & Endurance Suite'}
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
                            suiteDurationSec === sec ? 'bg-[#087EFF] text-[#050607]' : 'bg-white/[0.08] text-[#A1A1AA]'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <ConsoleButton
                      variant="primary"
                      size="md"
                      disabled={activeSession.activeTestKind !== 'none'}
                      onClick={() => startAutomatedSuite('quick')}
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      {es ? 'Test rápido (5s)' : 'Quick test (5s)'}
                    </ConsoleButton>
                    <ConsoleButton
                      variant="secondary"
                      size="md"
                      disabled={activeSession.activeTestKind !== 'none'}
                      onClick={() => startAutomatedSuite('suite')}
                    >
                      <Timer className="h-4 w-4" aria-hidden="true" />
                      {es ? `Diagnóstico completo (${suiteDurationSec}s)` : `Full suite (${suiteDurationSec}s)`}
                    </ConsoleButton>
                  </div>

                  {(activeSession.activeTestKind === 'quick' || activeSession.activeTestKind === 'suite') && (
                    <div className="rounded-2xl border border-[#F5D400]/35 bg-[#F5D400]/10 p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-white">
                        <span>
                          {es ? 'Ejecutando prueba:' : 'Running test:'} {activeSession.activeTestKind.toUpperCase()} ({suiteProgressPct}%)
                        </span>
                        <ConsoleButton variant="danger" size="sm" onClick={cancelActiveTest}>
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          {es ? 'Cancelar' : 'Cancel'}
                        </ConsoleButton>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-[#F5D400] transition-[width]" style={{ width: `${suiteProgressPct}%` }} />
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* SECTION 4: CALIBRACIÓN (PRECISION CALIBRATION STUDIO) */}
            {activeSection === 'calibration' && (
              <PrecisionCalibrationStudio
                profile={activeProfile}
                rawAxes={activePad.axes}
                language={language}
              />
            )}

            {/* SECTION 5: AUTOPSIA PROFESIONAL */}
            {activeSection === 'autopsy' && (
              <ControllerInnovationPanel
                profile={activeProfile}
                nativeDevice={activePad.nativeDevice}
                source={activePad.source}
                axes={activePad.axes}
                leftDrift={activeSession.leftDrift}
                rightDrift={activeSession.rightDrift}
                leftTravel={activeSession.leftTravel}
                rightTravel={activeSession.rightTravel}
                leftTrigger={snapshot.leftTrigger}
                rightTrigger={snapshot.rightTrigger}
                buttons={snapshot.buttons}
                polling={snapshot.polling}
                intervalsMs={activeSession.intervalsMs}
                connectivity={connectivity}
                report={snapshot.report}
                history={historyList}
                language={language}
                onRunQuickTest={() => startAutomatedSuite('quick')}
                onCancelQuickTest={cancelActiveTest}
                quickTesting={activeSession.activeTestKind !== 'none'}
              />
            )}

            {/* SECTION 6: HISTORIAL E INFORMES */}
            {activeSection === 'history' && (
              <section className="space-y-6">
                <div className="evo-panel rounded-[28px] p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <Wrench className="h-5 w-5 text-[#F5D400]" aria-hidden="true" />
                    <h3 className="font-display text-2xl font-bold text-white">
                      {es ? 'Detección Inteligente de Fallas' : 'Intelligent Fault Correlation'}
                    </h3>
                  </div>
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
                          <ConsoleButton variant="secondary" size="sm" onClick={() => void copyMarkdownReport()}>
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
                          <option value="">{es ? 'Seleccionar informe anterior…' : 'Select previous report…'}</option>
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
                        {activeReport.profile.modelName} · {activeReport.condition.score}/100 ({activeReport.condition.grade})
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
              const isCurrent = activeProfile?.modelId === entry.modelId;
              return (
                <div
                  key={entry.modelId}
                  className={`rounded-2xl border p-4 transition-colors ${
                    isCurrent ? 'border-[#F5D400] bg-[#F5D400]/[0.08]' : 'border-white/[0.07] bg-[#0B0D11]'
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
                  <p className="font-mono-tabular mt-1 text-[11px] font-semibold text-[#087EFF]">{entry.protocols}</p>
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
