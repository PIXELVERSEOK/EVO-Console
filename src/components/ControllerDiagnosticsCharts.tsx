import {
  applySoftwareCalibration,
  PollingStabilityResult,
  StickCalibrationProfile,
  StickDriftResult,
  StickSample,
  StickTravelResult,
  TriggerReadingResult,
} from '../services/controllerLab';
import { Language } from '../types/evo';

export function StickCloudAndHistogram({
  title,
  samples,
  drift,
  travel,
  liveX,
  liveY,
  calibration,
  language,
}: {
  title: string;
  samples: readonly StickSample[];
  drift: StickDriftResult | null;
  travel: StickTravelResult | null;
  liveX: number;
  liveY: number;
  calibration: StickCalibrationProfile;
  language: Language;
}) {
  const es = language === 'es';
  const calibrated = applySoftwareCalibration(liveX, liveY, calibration);
  const hist = drift?.deviationHistogram ?? [0, 0, 0, 0, 0];
  const maxHist = Math.max(1, ...hist);
  const bucketLabels = ['<0.02', '0.05', '0.08', '0.15', '>0.15'];

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono-tabular text-xs font-bold text-white">{title}</span>
        <span className="font-mono-tabular text-[10px] text-[#A1A1AA]">
          {drift
            ? `${drift.stabilityPct}% ${es ? 'estabilidad' : 'stability'} · ${drift.jitterStdDev.toFixed(4)} σ`
            : es
              ? 'Sin muestreo en reposo'
              : 'No idle sample'}
        </span>
      </div>

      <div className="grid grid-cols-[110px_1fr] gap-3 items-center">
        {/* Rest Cloud Scatter Plot */}
        <svg viewBox="0 0 100 100" className="h-[104px] w-[104px] rounded-xl bg-[#050607] border border-white/[0.06]">
          <line x1="50" y1="0" x2="50" y2="100" stroke="#1E2430" strokeWidth="1" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="#1E2430" strokeWidth="1" />
          <circle cx="50" cy="50" r="20" fill="none" stroke="#F5D400" strokeOpacity="0.28" strokeDasharray="2 2" />
          {samples.slice(-80).map((s, idx) => (
            <circle
              key={idx}
              cx={50 + Math.max(-1, Math.min(1, s.x)) * 180}
              cy={50 + Math.max(-1, Math.min(1, s.y)) * 180}
              r="1.4"
              fill="#087EFF"
              fillOpacity="0.65"
            />
          ))}
          <circle
            cx={50 + Math.max(-0.25, Math.min(0.25, liveX)) * 180}
            cy={50 + Math.max(-0.25, Math.min(0.25, liveY)) * 180}
            r="3"
            fill="#F5D400"
          />
        </svg>

        {/* Deviation Distribution Histogram */}
        <div className="space-y-2">
          <p className="font-mono-tabular text-[10px] text-[#7E8594]">
            {es ? 'DISTRIBUCIÓN DE DESVIACIÓN' : 'DEVIATION DISTRIBUTION'}
          </p>
          <div className="flex h-16 items-end gap-1.5">
            {hist.map((count, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-11 w-full items-end rounded bg-white/[0.04] p-0.5">
                  <div
                    className={`w-full rounded-sm ${i >= 3 ? 'bg-red-400' : i === 2 ? 'bg-[#F5D400]' : 'bg-[#087EFF]'}`}
                    style={{ height: `${Math.round((count / maxHist) * 100)}%` }}
                  />
                </div>
                <span className="font-mono-tabular text-[8px] text-[#7E8594]">
                  {bucketLabels[i]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Before / After Calibration + Travel Metrics */}
      <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2.5 text-[11px]">
        <div className="rounded-lg bg-[#12161F] px-2.5 py-1.5">
          <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
            {es ? 'CRUDO → CALIBRADO (SW)' : 'RAW -> CALIBRATED (SW)'}
          </span>
          <span className="font-mono-tabular font-semibold text-white">
            ({liveX.toFixed(2)},{liveY.toFixed(2)}) → ({calibrated.x.toFixed(2)},{calibrated.y.toFixed(2)})
          </span>
        </div>
        <div className="rounded-lg bg-[#12161F] px-2.5 py-1.5">
          <span className="font-mono-tabular block text-[9px] text-[#7E8594]">
            {es ? 'ASIMETRÍA / RESOLUCIÓN' : 'ASYMMETRY / STEPS'}
          </span>
          <span className="font-mono-tabular font-semibold text-[#087EFF]">
            {travel
              ? `${travel.xyAsymmetryPct}% · ${travel.effectiveResolutionSteps} pts`
              : es
                ? 'Sin recorrido'
                : 'No travel'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TriggerLinearityChart({
  leftSamples,
  rightSamples,
  leftEval,
  rightEval,
  language,
}: {
  leftSamples: readonly number[];
  rightSamples: readonly number[];
  leftEval: TriggerReadingResult | null;
  rightEval: TriggerReadingResult | null;
  language: Language;
}) {
  const es = language === 'es';
  const buildPolyline = (arr: readonly number[]) => {
    const slice = arr.slice(-80);
    if (slice.length < 2) return '';
    return slice
      .map((v, i) => {
        const x = (i / (slice.length - 1)) * 280;
        const y = 58 - Math.max(0, Math.min(1, v)) * 52;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const lPoly = buildPolyline(leftSamples);
  const rPoly = buildPolyline(rightSamples);

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-mono-tabular text-xs font-bold text-white">
          {es ? 'GRÁFICO ANALÓGICO DE GATILLOS (L2/R2)' : 'ANALOG TRIGGER TRACE (LT/RT)'}
        </span>
        <span className="font-mono-tabular text-[10px] text-[#A1A1AA]">
          {es ? 'L2 Azul · R2 Amarillo' : 'LT Blue · RT Yellow'}
        </span>
      </div>

      <svg viewBox="0 0 280 64" className="h-16 w-full rounded-xl bg-[#050607] border border-white/[0.06]">
        <line x1="0" y1="32" x2="280" y2="32" stroke="#181C24" strokeDasharray="3 3" />
        {lPoly && <polyline fill="none" stroke="#087EFF" strokeWidth="1.8" points={lPoly} />}
        {rPoly && <polyline fill="none" stroke="#F5D400" strokeWidth="1.8" points={rPoly} />}
      </svg>

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-lg bg-[#12161F] px-2.5 py-1.5">
          <span className="font-mono-tabular font-bold text-[#087EFF]">L2 / LT: </span>
          <span className="font-mono-tabular text-white">
            {leftEval
              ? `${leftEval.minSeen}..${leftEval.maxSeen} · ${leftEval.distinctLevels} niv · err ${leftEval.linearityErrorPct}%`
              : '—'}
          </span>
        </div>
        <div className="rounded-lg bg-[#12161F] px-2.5 py-1.5">
          <span className="font-mono-tabular font-bold text-[#F5D400]">R2 / RT: </span>
          <span className="font-mono-tabular text-white">
            {rightEval
              ? `${rightEval.minSeen}..${rightEval.maxSeen} · ${rightEval.distinctLevels} niv · err ${rightEval.linearityErrorPct}%`
              : '—'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function PollingTimelineChart({
  intervals,
  polling,
  language,
}: {
  intervals: readonly number[];
  polling: PollingStabilityResult;
  language: Language;
}) {
  const es = language === 'es';
  const recent = intervals.slice(-90);
  const maxVal = Math.max(20, ...recent);

  const polyline =
    recent.length >= 2
      ? recent
          .map((ms, i) => {
            const x = (i / (recent.length - 1)) * 320;
            const y = 60 - (Math.min(maxVal, ms) / maxVal) * 54;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono-tabular text-xs font-bold text-white">
          {es ? 'ESTABILIDAD TEMPORAL DE REPORTES (MS)' : 'REPORT INTERVAL STABILITY (MS)'}
        </span>
        <span className="font-mono-tabular text-[11px] font-bold text-[#087EFF]">
          {polling.effectiveHz} Hz · jitter {polling.jitterMs} ms
        </span>
      </div>

      <svg viewBox="0 0 320 64" className="h-16 w-full rounded-xl bg-[#050607] border border-white/[0.06]">
        {polyline && <polyline fill="none" stroke="#087EFF" strokeWidth="1.6" points={polyline} />}
      </svg>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 text-[10px]">
        {[
          { k: 'PROM', v: `${polling.meanIntervalMs}ms` },
          { k: 'MED', v: `${polling.medianIntervalMs}ms` },
          { k: 'P95', v: `${polling.p95IntervalMs}ms` },
          { k: 'P99', v: `${polling.p99IntervalMs}ms` },
          { k: 'MIN/MAX', v: `${polling.minIntervalMs}/${polling.maxIntervalMs}` },
          { k: 'PAUSAS/LOST', v: `${polling.pauseCount}/${polling.droppedPackets}` },
        ].map((item) => (
          <div key={item.k} className="rounded-lg bg-[#12161F] px-2 py-1.5">
            <span className="font-mono-tabular block text-[9px] text-[#7E8594]">{item.k}</span>
            <span className="font-mono-tabular font-bold text-white">{item.v}</span>
          </div>
        ))}
      </div>

      <p className="text-[10px] text-[#7E8594]">{polling.measurementNote}</p>
    </div>
  );
}
