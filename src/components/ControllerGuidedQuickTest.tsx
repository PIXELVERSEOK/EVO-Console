import { useEffect, useState } from 'react';
import { CheckCircle2, Play, RotateCcw, Square } from 'lucide-react';
import { ConsoleButton } from './ConsolePrimitives';
import {
  ButtonDiagnosticResult,
  StickDriftResult,
  StickTravelResult,
  TriggerReadingResult,
} from '../services/controllerLab';
import { Language } from '../types/evo';

interface ControllerGuidedQuickTestProps {
  language: Language;
  running: boolean;
  onStart: () => void;
  onCancel: () => void;
  onFinishDrift: () => void;
  onStartTravel: () => void;
  onFinishTravel: () => void;
  leftDrift: StickDriftResult | null;
  rightDrift: StickDriftResult | null;
  leftTravel: StickTravelResult | null;
  rightTravel: StickTravelResult | null;
  leftTrigger: TriggerReadingResult | null;
  rightTrigger: TriggerReadingResult | null;
  buttons: ButtonDiagnosticResult | null;
}

const STEPS = [
  {
    id: 'idle',
    durationMs: 2200,
    titleEs: '1. Reposo y Drift',
    titleEn: '1. Idle & Drift',
    descEs: 'Deja ambos sticks sueltos sin tocar ningún botón.',
    descEn: 'Leave both sticks untouched without pressing buttons.',
  },
  {
    id: 'sticks',
    durationMs: 4500,
    titleEs: '2. Movimiento 360° de Sticks',
    titleEn: '2. 360° Stick Sweep',
    descEs: 'Gira ambos sticks al borde completo en círculo.',
    descEn: 'Rotate both sticks around the full outer ring.',
  },
  {
    id: 'triggers_buttons',
    durationMs: 4500,
    titleEs: '3. Gatillos, Cruceta y Botones',
    titleEn: '3. Triggers, D-Pad & Buttons',
    descEs: 'Pulsa L2/R2 a fondo, las 4 direcciones de la cruceta y los botones frontales.',
    descEn: 'Pull L2/R2 fully, press all 4 D-Pad directions and face buttons.',
  },
];

export function ControllerGuidedQuickTest({
  language,
  running,
  onStart,
  onCancel,
  onFinishDrift,
  onStartTravel,
  onFinishTravel,
  leftDrift,
  rightDrift,
  leftTravel,
  rightTravel,
  leftTrigger,
  rightTrigger,
  buttons,
}: ControllerGuidedQuickTestProps) {
  const es = language === 'es';
  const [stepIndex, setStepIndex] = useState(0);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!running) return;
    setCompleted(false);
    const step = STEPS[stepIndex];
    if (!step) return;

    if (step.id === 'sticks') {
      onStartTravel();
    }

    const timer = window.setTimeout(() => {
      if (step.id === 'idle') {
        onFinishDrift();
      } else if (step.id === 'sticks') {
        onFinishTravel();
      }

      if (stepIndex + 1 >= STEPS.length) {
        setCompleted(true);
        onCancel();
      } else {
        setStepIndex((i) => i + 1);
      }
    }, step.durationMs);

    return () => window.clearTimeout(timer);
  }, [running, stepIndex]);

  const handleStart = () => {
    setStepIndex(0);
    setCompleted(false);
    onStart();
  };

  const testedItems: string[] = [];
  const defectItems: string[] = [];
  const pendingItems: string[] = [];

  if (leftDrift) {
    testedItems.push(`Stick Izquierdo (Drift ${leftDrift.maxOffset})`);
    if (leftDrift.driftDetected) defectItems.push('Drift en Stick Izquierdo');
  } else {
    pendingItems.push('Drift Stick Izquierdo');
  }

  if (rightDrift) {
    testedItems.push(`Stick Derecho (Drift ${rightDrift.maxOffset})`);
    if (rightDrift.driftDetected) defectItems.push('Drift en Stick Derecho');
  } else {
    pendingItems.push('Drift Stick Derecho');
  }

  if (leftTravel && leftTravel.sectorsVisited > 0) {
    testedItems.push(`Recorrido LS (${leftTravel.coveragePct}%)`);
  } else {
    pendingItems.push('Recorrido 360° LS');
  }

  if (rightTravel && rightTravel.sectorsVisited > 0) {
    testedItems.push(`Recorrido RS (${rightTravel.coveragePct}%)`);
  } else {
    pendingItems.push('Recorrido 360° RS');
  }

  if (leftTrigger && leftTrigger.maxSeen > 0.2) {
    testedItems.push(`Gatillo L2/LT (${leftTrigger.minSeen}..${leftTrigger.maxSeen})`);
  } else {
    pendingItems.push('Gatillo L2/LT');
  }

  if (rightTrigger && rightTrigger.maxSeen > 0.2) {
    testedItems.push(`Gatillo R2/RT (${rightTrigger.minSeen}..${rightTrigger.maxSeen})`);
  } else {
    pendingItems.push('Gatillo R2/RT');
  }

  if (buttons && buttons.testedCount > 0) {
    testedItems.push(`Botones (${buttons.testedCount}/${buttons.totalCount})`);
    if (buttons.stuckIndices.length > 0) {
      defectItems.push(`Botones atascados: [${buttons.stuckIndices.join(', ')}]`);
    }
    if (buttons.chatterIndices.length > 0) {
      defectItems.push(`Posible chatter: [${buttons.chatterIndices.join(', ')}]`);
    }
  } else {
    pendingItems.push('Botones y Cruceta');
  }

  const currentStep = STEPS[stepIndex];

  return (
    <div className="evo-panel-strong rounded-[28px] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-2xl font-bold text-white">
            {es ? 'Prueba Rápida Guiada' : 'Guided Quick Test'}
          </h3>
          <p className="text-xs text-[#A1A1AA]">
            {running && currentStep
              ? es
                ? `${currentStep.titleEs}: ${currentStep.descEs}`
                : `${currentStep.titleEn}: ${currentStep.descEn}`
              : es
                ? 'Pulsa Comenzar para validar reposo, sticks 360°, gatillos y botones paso a paso.'
                : 'Press Start to validate idle drift, 360° sticks, triggers, and buttons step by step.'}
          </p>
        </div>
        <div className="flex gap-2">
          {running ? (
            <ConsoleButton variant="danger" size="sm" onClick={onCancel}>
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              {es ? 'Cancelar' : 'Cancel'}
            </ConsoleButton>
          ) : (
            <ConsoleButton variant="primary" size="sm" onClick={handleStart}>
              {completed ? (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {completed
                ? es
                  ? 'Repetir prueba'
                  : 'Run again'
                : es
                  ? 'Comenzar prueba rápida'
                  : 'Start quick test'}
            </ConsoleButton>
          )}
        </div>
      </div>

      {/* Step Progress Indicators */}
      <div className="grid gap-2 sm:grid-cols-3">
        {STEPS.map((st, idx) => {
          const active = running && idx === stepIndex;
          const done = completed || (running && idx < stepIndex);
          return (
            <div
              key={st.id}
              className={`rounded-xl border px-3 py-2 text-xs ${
                active
                  ? 'border-[#F5D400] bg-[#F5D400]/12 text-white'
                  : done
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/[0.08] bg-[#0B0D11] text-[#7E8594]'
              }`}
            >
              <span className="font-mono-tabular font-bold">
                {es ? st.titleEs : st.titleEn}
              </span>
            </div>
          );
        })}
      </div>

      {/* Summary of Tested, Defects, Pending */}
      <div className="grid gap-3 md:grid-cols-3 text-xs">
        <div className="rounded-xl bg-[#0B0D11] p-3 space-y-1">
          <span className="font-mono-tabular flex items-center gap-1.5 text-[10px] font-bold text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {es ? 'PROBADOS' : 'TESTED'} ({testedItems.length})
          </span>
          <p className="text-[11px] text-[#D4D4D8]">
            {testedItems.length > 0 ? testedItems.join(' · ') : '—'}
          </p>
        </div>
        <div className="rounded-xl bg-[#0B0D11] p-3 space-y-1">
          <span className="font-mono-tabular text-[10px] font-bold text-red-400">
            {es ? 'DEFECTOS DETECTADOS' : 'DEFECTS DETECTED'} ({defectItems.length})
          </span>
          <p className="text-[11px] text-[#D4D4D8]">
            {defectItems.length > 0
              ? defectItems.join(' · ')
              : es
                ? 'Ninguno detectado'
                : 'None detected'}
          </p>
        </div>
        <div className="rounded-xl bg-[#0B0D11] p-3 space-y-1">
          <span className="font-mono-tabular text-[10px] font-bold text-[#087EFF]">
            {es ? 'PRUEBAS PENDIENTES' : 'PENDING TESTS'} ({pendingItems.length})
          </span>
          <p className="text-[11px] text-[#D4D4D8]">
            {pendingItems.length > 0 ? pendingItems.join(' · ') : es ? 'Todo probado' : 'All tested'}
          </p>
        </div>
      </div>
    </div>
  );
}
