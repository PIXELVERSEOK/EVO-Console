import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Crosshair,
  Download,
  Flame,
  Layers,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { ConsoleButton } from './ConsolePrimitives';
import { ControllerProfile, StickSample } from '../services/controllerLab';
import {
  buildDeviceIdentityKey,
  CalibrationFilterState,
  CalibrationPresetId,
  ControllerCalibrationProfile,
  createDefaultStickConfig,
  createInitialFilterState,
  DeadzoneMode,
  deleteCalibrationProfile,
  evaluateGuided360Analysis,
  evaluateResponseCurve,
  GUIDED_360_STAGES,
  Guided360Analysis,
  loadCalibrationProfiles,
  parseImportedCalibrationProfile,
  ResponseCurveType,
  runCalibrationPipeline,
  saveCalibrationProfile,
  StickCalibrationConfig,
  StickSide,
} from '../services/precisionCalibration';
import { Language } from '../types/evo';

interface PrecisionCalibrationStudioProps {
  profile: ControllerProfile;
  rawAxes: readonly number[];
  language: Language;
}

const HEATMAP_BINS = 12;

export function PrecisionCalibrationStudio({
  profile,
  rawAxes,
  language,
}: PrecisionCalibrationStudioProps) {
  const es = language === 'es';
  const deviceKey = useMemo(
    () =>
      buildDeviceIdentityKey({
        vendorId: profile.vendorId,
        productId: profile.productId,
        modelId: profile.modelId,
      }),
    [profile.vendorId, profile.productId, profile.modelId]
  );

  const [selectedStick, setSelectedStick] = useState<StickSide>('left');
  const [leftConfig, setLeftConfig] = useState<StickCalibrationConfig>(() =>
    createDefaultStickConfig('original')
  );
  const [rightConfig, setRightConfig] = useState<StickCalibrationConfig>(() =>
    createDefaultStickConfig('original')
  );
  const [activePreset, setActivePreset] = useState<CalibrationPresetId>('original');

  const [savedProfiles, setSavedProfiles] = useState<ControllerCalibrationProfile[]>(() =>
    loadCalibrationProfiles(deviceKey)
  );
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [profileName, setProfileName] = useState<string>('Custom Studio');
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  // Visualization toggles
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showBeforeAfterTrail, setShowBeforeAfterTrail] = useState(true);

  // Filter states (kept in refs to prevent double-filtering and avoid React state loops)
  const leftFilterRef = useRef<CalibrationFilterState>(createInitialFilterState());
  const rightFilterRef = useRef<CalibrationFilterState>(createInitialFilterState());

  // Sample buffers for XY analyzer
  const rawTrailRef = useRef<StickSample[]>([]);
  const calTrailRef = useRef<StickSample[]>([]);
  const heatmapRef = useRef<number[]>(Array(HEATMAP_BINS * HEATMAP_BINS).fill(0));
  const lastSampledStickRef = useRef<StickSide>('left');

  // Guided 360 test state
  const [guidedRunning, setGuidedRunning] = useState(false);
  const [guidedStageIdx, setGuidedStageIdx] = useState(0);
  const guidedSamplesRef = useRef<StickSample[]>([]);
  const [guidedAnalysis, setGuidedAnalysis] = useState<Guided360Analysis | null>(null);
  const guidedRunningRef = useRef(false);
  guidedRunningRef.current = guidedRunning;

  useEffect(() => {
    setSavedProfiles(loadCalibrationProfiles(deviceKey));
    setActiveProfileId('');
  }, [deviceKey]);

  const rawX = rawAxes[selectedStick === 'left' ? 0 : 2] ?? 0;
  const rawY = rawAxes[selectedStick === 'left' ? 1 : 3] ?? 0;

  const activeConfig = selectedStick === 'left' ? leftConfig : rightConfig;
  const setActiveConfig = selectedStick === 'left' ? setLeftConfig : setRightConfig;

  const pipelineOut = useMemo(() => {
    const ref = selectedStick === 'left' ? leftFilterRef : rightFilterRef;
    const out = runCalibrationPipeline(rawX, rawY, activeConfig, ref.current);
    ref.current = out.nextState;
    return out;
  }, [rawX, rawY, activeConfig, selectedStick]);

  // Append live trails & heatmap
  useEffect(() => {
    if (lastSampledStickRef.current !== selectedStick) {
      rawTrailRef.current = [];
      calTrailRef.current = [];
      heatmapRef.current = Array(HEATMAP_BINS * HEATMAP_BINS).fill(0);
      lastSampledStickRef.current = selectedStick;
    }

    rawTrailRef.current.push({ x: pipelineOut.rawX, y: pipelineOut.rawY });
    if (rawTrailRef.current.length > 160) rawTrailRef.current.shift();

    calTrailRef.current.push({ x: pipelineOut.x, y: pipelineOut.y });
    if (calTrailRef.current.length > 160) calTrailRef.current.shift();

    const bx = Math.min(
      HEATMAP_BINS - 1,
      Math.max(0, Math.floor(((pipelineOut.rawX + 1) / 2) * HEATMAP_BINS))
    );
    const by = Math.min(
      HEATMAP_BINS - 1,
      Math.max(0, Math.floor(((pipelineOut.rawY + 1) / 2) * HEATMAP_BINS))
    );
    heatmapRef.current[by * HEATMAP_BINS + bx] += 1;

    if (guidedRunningRef.current) {
      guidedSamplesRef.current.push({ x: pipelineOut.rawX, y: pipelineOut.rawY });
    }
  }, [pipelineOut, selectedStick]);

  // Guided 360 stage progression timer
  useEffect(() => {
    if (!guidedRunning) return;
    const currentStage = GUIDED_360_STAGES[guidedStageIdx];
    if (!currentStage) {
      setGuidedRunning(false);
      setGuidedAnalysis(evaluateGuided360Analysis(guidedSamplesRef.current, profile.protocol));
      return;
    }
    const t = window.setTimeout(() => {
      if (guidedStageIdx + 1 >= GUIDED_360_STAGES.length) {
        setGuidedRunning(false);
        setGuidedAnalysis(evaluateGuided360Analysis(guidedSamplesRef.current, profile.protocol));
      } else {
        setGuidedStageIdx((prev) => prev + 1);
      }
    }, currentStage.durationMs);
    return () => window.clearTimeout(t);
  }, [guidedRunning, guidedStageIdx, profile.protocol]);

  const startGuided360 = () => {
    guidedSamplesRef.current = [];
    setGuidedAnalysis(null);
    setGuidedStageIdx(0);
    setGuidedRunning(true);
  };

  const stopGuided360 = () => {
    setGuidedRunning(false);
    setGuidedAnalysis(evaluateGuided360Analysis(guidedSamplesRef.current, profile.protocol));
  };

  const applyPreset = (preset: CalibrationPresetId) => {
    setActivePreset(preset);
    const cfg = createDefaultStickConfig(preset);
    setLeftConfig(cfg);
    setRightConfig(cfg);
    leftFilterRef.current = createInitialFilterState();
    rightFilterRef.current = createInitialFilterState();
  };

  const captureMeasuredCenter = () => {
    const recent = rawTrailRef.current.slice(-24);
    const cx =
      recent.length > 0
        ? recent.reduce((acc, p) => acc + p.x, 0) / recent.length
        : pipelineOut.rawX;
    const cy =
      recent.length > 0
        ? recent.reduce((acc, p) => acc + p.y, 0) / recent.length
        : pipelineOut.rawY;
    setActiveConfig((prev) => ({
      ...prev,
      enabled: true,
      centerX: Number(Math.max(-0.35, Math.min(0.35, cx)).toFixed(4)),
      centerY: Number(Math.max(-0.35, Math.min(0.35, cy)).toFixed(4)),
    }));
    setActivePreset('custom');
  };

  const handleSaveProfile = () => {
    const now = new Date().toISOString();
    const nextProfile: ControllerCalibrationProfile = {
      id: activeProfileId || `${deviceKey}-${Date.now()}`,
      name: profileName.trim() || 'Custom Studio',
      presetId: 'custom',
      deviceIdentityKey: deviceKey,
      vendorId: profile.vendorId,
      productId: profile.productId,
      modelName: profile.modelName,
      createdAtIso: now,
      updatedAtIso: now,
      left: leftConfig,
      right: rightConfig,
    };
    const updated = saveCalibrationProfile(nextProfile);
    setSavedProfiles(updated);
    setActiveProfileId(nextProfile.id);
    setProfileFeedback(es ? 'Perfil guardado para este mando.' : 'Profile saved for this controller.');
    window.setTimeout(() => setProfileFeedback(null), 2400);
  };

  const handleDuplicateProfile = () => {
    const now = new Date().toISOString();
    const dup: ControllerCalibrationProfile = {
      id: `${deviceKey}-${Date.now()}`,
      name: `${profileName.trim() || 'Profile'} (Copia)`,
      presetId: 'custom',
      deviceIdentityKey: deviceKey,
      vendorId: profile.vendorId,
      productId: profile.productId,
      modelName: profile.modelName,
      createdAtIso: now,
      updatedAtIso: now,
      left: leftConfig,
      right: rightConfig,
    };
    const updated = saveCalibrationProfile(dup);
    setSavedProfiles(updated);
    setActiveProfileId(dup.id);
    setProfileName(dup.name);
  };

  const handleLoadSavedProfile = (id: string) => {
    setActiveProfileId(id);
    const found = savedProfiles.find((p) => p.id === id);
    if (!found) return;
    setProfileName(found.name);
    setLeftConfig(found.left);
    setRightConfig(found.right);
    setActivePreset('custom');
  };

  const handleDeleteProfile = () => {
    if (!activeProfileId) return;
    const updated = deleteCalibrationProfile(activeProfileId, deviceKey);
    setSavedProfiles(updated);
    setActiveProfileId('');
  };

  const handleExportProfile = () => {
    const payload: ControllerCalibrationProfile = {
      id: activeProfileId || `${deviceKey}-${Date.now()}`,
      name: profileName.trim() || 'EVO Calibration',
      presetId: activePreset,
      deviceIdentityKey: deviceKey,
      vendorId: profile.vendorId,
      productId: profile.productId,
      modelName: profile.modelName,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
      left: leftConfig,
      right: rightConfig,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `evo-calibration-${profile.modelId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportProfile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedCalibrationProfile(
        text,
        deviceKey,
        profile.vendorId,
        profile.productId,
        profile.modelName
      );
      const updated = saveCalibrationProfile(imported);
      setSavedProfiles(updated);
      setActiveProfileId(imported.id);
      setProfileName(imported.name);
      setLeftConfig(imported.left);
      setRightConfig(imported.right);
      setActivePreset('custom');
      setProfileFeedback(es ? 'Perfil importado correctamente.' : 'Profile imported successfully.');
    } catch (err) {
      setProfileFeedback(err instanceof Error ? err.message : String(err));
    }
    window.setTimeout(() => setProfileFeedback(null), 3200);
  };

  // Build SVG helpers for Cartesian XY plane (center 160,160; radius 128)
  const C = 160;
  const R = 128;
  const toSvg = (x: number, y: number) => ({
    sx: C + x * R,
    sy: C + y * R,
  });

  const rawPos = toSvg(pipelineOut.rawX, pipelineOut.rawY);
  const calPos = toSvg(pipelineOut.x, pipelineOut.y);
  const realCenterPos = toSvg(activeConfig.centerX, activeConfig.centerY);

  const rawTrailPts = rawTrailRef.current
    .map((p) => {
      const { sx, sy } = toSvg(p.x, p.y);
      return `${sx.toFixed(1)},${sy.toFixed(1)}`;
    })
    .join(' ');
  const calTrailPts = calTrailRef.current
    .map((p) => {
      const { sx, sy } = toSvg(p.x, p.y);
      return `${sx.toFixed(1)},${sy.toFixed(1)}`;
    })
    .join(' ');

  const maxHeat = Math.max(1, ...heatmapRef.current);

  // Response Curve SVG preview points (0..1 -> 0..1)
  const curveSvgPts = Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    const y = evaluateResponseCurve(
      t,
      activeConfig.curveType,
      activeConfig.curveExponent,
      activeConfig.customCurvePoints
    );
    return `${(10 + t * 100).toFixed(1)},${(100 - y * 90).toFixed(1)}`;
  }).join(' ');

  const currentGuidedStage = GUIDED_360_STAGES[guidedStageIdx];

  return (
    <div className="space-y-6">
      {/* Studio Top Bar: Stick Selector, Presets, Enable Toggle */}
      <div className="evo-panel-strong rounded-[28px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['left', 'right'] as StickSide[]).map((side) => {
              const active = selectedStick === side;
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => setSelectedStick(side)}
                  className={`rounded-full px-4 py-2 text-xs font-bold transition-all ${
                    active
                      ? 'bg-[#F5D400] text-[#050607]'
                      : 'bg-white/[0.06] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {side === 'left'
                    ? es
                      ? 'Stick Izquierdo (LS)'
                      : 'Left Stick (LS)'
                    : es
                      ? 'Stick Derecho (RS)'
                      : 'Right Stick (RS)'}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setActiveConfig((prev) => ({ ...prev, enabled: !prev.enabled }));
                setActivePreset('custom');
              }}
              className={`rounded-full px-4 py-2 text-xs font-bold ring-1 ring-inset transition-all ${
                activeConfig.enabled
                  ? 'bg-[#087EFF]/20 text-[#60B4FF] ring-[#087EFF]/45'
                  : 'bg-white/[0.04] text-[#9CA3AF] ring-white/[0.12]'
              }`}
            >
              {activeConfig.enabled
                ? es
                  ? 'Calibración ACTIVA (EVO)'
                  : 'Calibration ON (EVO)'
                : es
                  ? 'Calibración DESACTIVADA (Original)'
                  : 'Calibration OFF (Raw)'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['original', 'precision', 'competitive', 'smooth', 'custom'] as CalibrationPresetId[]).map(
              (preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`font-mono-tabular rounded-full px-3 py-1.5 text-[11px] font-bold uppercase transition-colors ${
                    activePreset === preset
                      ? 'bg-[#087EFF] text-[#050607]'
                      : 'bg-white/[0.05] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              )
            )}
          </div>
        </div>

        <p className="text-[11px] text-[#9CA3AF]">
          {es
            ? `Identidad vinculada: ${deviceKey} · La salida calibrada aplica exclusivamente dentro de los módulos EVO y no modifica Windows ni juegos externos.`
            : `Bound identity: ${deviceKey} · Calibrated output applies strictly inside EVO modules and never alters Windows or external games.`}
        </p>
      </div>

      {/* Main Studio Grid: Cartesian XY Analyzer + Controls */}
      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        {/* LEFT: HIGH-PRECISION XY CARTESIAN ANALYZER + GUIDED 360 */}
        <div className="space-y-5">
          <div className="evo-panel-strong rounded-[28px] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-2xl font-bold text-white">
                  {es ? 'Analizador Cartesiano XY' : 'Cartesian XY Analyzer'}
                </h3>
                <p className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                  {es ? 'Azul: Señal original · Amarillo: Señal calibrada' : 'Blue: Raw · Yellow: Calibrated'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowHeatmap((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[10px] font-bold ${
                    showHeatmap ? 'bg-[#087EFF]/20 text-[#60B4FF]' : 'bg-white/[0.06] text-[#9CA3AF]'
                  }`}
                >
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  Heatmap
                </button>
                <button
                  type="button"
                  onClick={() => setShowBeforeAfterTrail((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[10px] font-bold ${
                    showBeforeAfterTrail
                      ? 'bg-[#F5D400]/20 text-[#F5D400]'
                      : 'bg-white/[0.06] text-[#9CA3AF]'
                  }`}
                >
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  Before/After
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rawTrailRef.current = [];
                    calTrailRef.current = [];
                    heatmapRef.current = Array(HEATMAP_BINS * HEATMAP_BINS).fill(0);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-3 py-1 text-[10px] font-bold text-[#A1A1AA] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  {es ? 'Limpiar' : 'Clear'}
                </button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-[320px_1fr] items-center">
              {/* Interactive Cartesian SVG */}
              <svg
                viewBox="0 0 320 320"
                className="mx-auto w-full max-w-[320px] rounded-2xl border border-white/[0.08] bg-[#050607]"
              >
                {/* Heatmap grid */}
                {showHeatmap &&
                  heatmapRef.current.map((cnt, idx) => {
                    if (cnt === 0) return null;
                    const bx = idx % HEATMAP_BINS;
                    const by = Math.floor(idx / HEATMAP_BINS);
                    const cell = (R * 2) / HEATMAP_BINS;
                    const alpha = Math.min(0.55, 0.08 + (cnt / maxHeat) * 0.47);
                    return (
                      <rect
                        key={idx}
                        x={C - R + bx * cell}
                        y={C - R + by * cell}
                        width={cell}
                        height={cell}
                        fill="#087EFF"
                        fillOpacity={alpha}
                      />
                    );
                  })}

                {/* Outer Square & Circle Bounds */}
                <rect
                  x={C - R}
                  y={C - R}
                  width={R * 2}
                  height={R * 2}
                  fill="none"
                  stroke="#1E2430"
                  strokeWidth="1"
                />
                <circle cx={C} cy={C} r={R} fill="none" stroke="#2D3545" strokeWidth="1.4" />
                <circle
                  cx={C}
                  cy={C}
                  r={R * 0.5}
                  fill="none"
                  stroke="#1A202B"
                  strokeDasharray="3 3"
                />
                <line x1={C - R} y1={C} x2={C + R} y2={C} stroke="#202736" strokeWidth="1" />
                <line x1={C} y1={C - R} x2={C} y2={C + R} stroke="#202736" strokeWidth="1" />

                {/* Deadzone Boundary */}
                {activeConfig.enabled && activeConfig.deadzoneMode === 'axial' ? (
                  <>
                    <rect
                      x={C - (activeConfig.axialDeadzoneXPct / 100) * R}
                      y={C - R}
                      width={(activeConfig.axialDeadzoneXPct / 100) * R * 2}
                      height={R * 2}
                      fill="rgba(245, 212, 0, 0.06)"
                      stroke="#F5D400"
                      strokeOpacity="0.45"
                      strokeDasharray="2 2"
                    />
                    <rect
                      x={C - R}
                      y={C - (activeConfig.axialDeadzoneYPct / 100) * R}
                      width={R * 2}
                      height={(activeConfig.axialDeadzoneYPct / 100) * R * 2}
                      fill="rgba(245, 212, 0, 0.06)"
                      stroke="#F5D400"
                      strokeOpacity="0.45"
                      strokeDasharray="2 2"
                    />
                  </>
                ) : (
                  <circle
                    cx={realCenterPos.sx}
                    cy={realCenterPos.sy}
                    r={
                      ((activeConfig.deadzoneMode === 'custom'
                        ? activeConfig.customDeadzoneInnerPct
                        : activeConfig.deadzonePct) /
                        100) *
                      R
                    }
                    fill="rgba(245, 212, 0, 0.08)"
                    stroke="#F5D400"
                    strokeOpacity="0.6"
                    strokeDasharray="3 2"
                  />
                )}

                {/* Guided 360 Sector Overlay */}
                {guidedAnalysis &&
                  guidedAnalysis.sectorPeaks.map((peak, i) => {
                    const a0 = (i / 36) * Math.PI * 2;
                    const a1 = ((i + 1) / 36) * Math.PI * 2;
                    const rPx = Math.min(1, peak) * R;
                    const x1 = C + Math.cos(a0) * rPx;
                    const y1 = C + Math.sin(a0) * rPx;
                    const x2 = C + Math.cos(a1) * rPx;
                    const y2 = C + Math.sin(a1) * rPx;
                    const low = peak < 0.55;
                    return (
                      <line
                        key={i}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={low ? '#EF4444' : '#10B981'}
                        strokeWidth="2.5"
                      />
                    );
                  })}

                {/* Raw & Calibrated Trails */}
                {showBeforeAfterTrail && rawTrailPts && (
                  <polyline
                    fill="none"
                    stroke="#087EFF"
                    strokeOpacity="0.5"
                    strokeWidth="1.4"
                    points={rawTrailPts}
                  />
                )}
                {showBeforeAfterTrail && activeConfig.enabled && calTrailPts && (
                  <polyline
                    fill="none"
                    stroke="#F5D400"
                    strokeOpacity="0.75"
                    strokeWidth="1.5"
                    points={calTrailPts}
                  />
                )}

                {/* Real Measured Center Crosshair */}
                <circle cx={realCenterPos.sx} cy={realCenterPos.sy} r="3" fill="#087EFF" />

                {/* Instantaneous Raw Dot & Calibrated Dot */}
                <circle
                  cx={rawPos.sx}
                  cy={rawPos.sy}
                  r="5.5"
                  fill="#087EFF"
                  stroke="#050607"
                  strokeWidth="1.5"
                />
                <circle
                  cx={calPos.sx}
                  cy={calPos.sy}
                  r="6"
                  fill="#F5D400"
                  fillOpacity={activeConfig.enabled ? 1 : 0.35}
                  stroke="#050607"
                  strokeWidth="1.5"
                />
              </svg>

              {/* Before / After Live Coordinates & Response Curve */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-[#0B0D11] p-3">
                    <span className="font-mono-tabular block text-[9px] text-[#087EFF]">
                      {es ? 'SEÑAL ORIGINAL (RAW)' : 'RAW INPUT'}
                    </span>
                    <span className="font-mono-tabular font-bold text-white">
                      {pipelineOut.rawX.toFixed(4)} / {pipelineOut.rawY.toFixed(4)}
                    </span>
                    <span className="font-mono-tabular block text-[10px] text-[#7E8594]">
                      |r| {pipelineOut.rawMagnitude.toFixed(4)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#0B0D11] p-3">
                    <span className="font-mono-tabular block text-[9px] text-[#F5D400]">
                      {es ? 'SEÑAL CALIBRADA' : 'CALIBRATED'}
                    </span>
                    <span className="font-mono-tabular font-bold text-white">
                      {pipelineOut.x.toFixed(4)} / {pipelineOut.y.toFixed(4)}
                    </span>
                    <span className="font-mono-tabular block text-[10px] text-[#7E8594]">
                      Δ ({pipelineOut.deltaX >= 0 ? '+' : ''}
                      {pipelineOut.deltaX.toFixed(3)}, {pipelineOut.deltaY >= 0 ? '+' : ''}
                      {pipelineOut.deltaY.toFixed(3)})
                    </span>
                  </div>
                </div>

                {/* Response Curve SVG */}
                <div className="rounded-xl border border-white/[0.06] bg-[#0B0D11] p-3">
                  <div className="mb-1.5 flex items-center justify-between text-[10px]">
                    <span className="font-mono-tabular font-bold text-[#A1A1AA]">
                      {es ? 'CURVA DE RESPUESTA' : 'RESPONSE CURVE'} ({activeConfig.curveType})
                    </span>
                    <span className="font-mono-tabular text-[#087EFF]">
                      exp {activeConfig.curveExponent.toFixed(2)}
                    </span>
                  </div>
                  <svg viewBox="0 0 120 110" className="h-24 w-full rounded bg-[#050607]">
                    <line
                      x1="10"
                      y1="100"
                      x2="110"
                      y2="10"
                      stroke="#252A30"
                      strokeDasharray="2 2"
                    />
                    <polyline fill="none" stroke="#F5D400" strokeWidth="2" points={curveSvgPts} />
                  </svg>
                </div>

                <ConsoleButton variant="secondary" size="sm" onClick={captureMeasuredCenter}>
                  <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                  {es ? 'Fijar centro actual medido' : 'Capture measured center'}
                </ConsoleButton>
              </div>
            </div>
          </div>

          {/* GUIDED 360° TRAVEL TEST */}
          <div className="evo-panel rounded-[28px] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-2xl font-bold text-white">
                  {es ? 'Test Guiado de Recorrido 360° (7 Pasos)' : 'Guided 360° Travel Test (7 Steps)'}
                </h3>
                <p className="text-xs text-[#A1A1AA]">
                  {guidedRunning && currentGuidedStage
                    ? es
                      ? `${currentGuidedStage.titleEs}: ${currentGuidedStage.instructionEs}`
                      : `${currentGuidedStage.titleEn}: ${currentGuidedStage.instructionEn}`
                    : es
                      ? 'Evalúa cobertura angular, cuadrantes, saltos, repetibilidad y zonas deficientes.'
                      : 'Evaluates angular coverage, quadrants, jumps, repeatability, and deficient zones.'}
                </p>
              </div>
              {guidedRunning ? (
                <ConsoleButton variant="danger" size="sm" onClick={stopGuided360}>
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  {es ? 'Detener' : 'Stop'}
                </ConsoleButton>
              ) : (
                <ConsoleButton variant="primary" size="sm" onClick={startGuided360}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {es ? 'Iniciar test 360°' : 'Start 360° test'}
                </ConsoleButton>
              )}
            </div>

            {guidedAnalysis && (
              <div className="space-y-3 border-t border-white/[0.08] pt-3">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 text-[10px]">
                  {[
                    { k: 'COBERTURA', v: `${guidedAnalysis.angularCoveragePct}%` },
                    { k: 'ALCANCE MIN/MAX', v: `${guidedAnalysis.minOuterReach}/${guidedAnalysis.maxReach}` },
                    { k: 'CIRCULARIDAD ERR', v: `${guidedAnalysis.circularityErrorPct}%` },
                    { k: 'ASIMETRÍA X/Y', v: `${guidedAnalysis.xyAsymmetryPct}%` },
                    { k: 'REPETIBILIDAD', v: `${guidedAnalysis.repeatabilityPct}%` },
                    { k: 'RESOLUCIÓN', v: `${guidedAnalysis.effectiveResolutionSteps} pts` },
                  ].map((m) => (
                    <div key={m.k} className="rounded-xl bg-[#0B0D11] p-2.5">
                      <span className="font-mono-tabular block text-[9px] text-[#7E8594]">{m.k}</span>
                      <span className="font-mono-tabular font-bold text-white">{m.v}</span>
                    </div>
                  ))}
                </div>
                {guidedAnalysis.deficientZones.length > 0 && (
                  <p className="font-mono-tabular text-xs text-[#F5D400]">
                    {guidedAnalysis.deficientZones.join(' · ')}
                  </p>
                )}
                <p className="text-[11px] text-[#9CA3AF]">{guidedAnalysis.protocolNote}</p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: CALIBRATION PARAMETERS + PROFILE MANAGER */}
        <div className="space-y-5">
          <div className="evo-panel rounded-[28px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <Sliders className="h-5 w-5 text-[#F5D400]" aria-hidden="true" />
                {es ? 'Parámetros de Calibración' : 'Calibration Parameters'} (
                {selectedStick === 'left' ? 'LS' : 'RS'})
              </h3>
              <span className="font-mono-tabular text-[10px] text-[#087EFF]">
                RAW → CENTER → NORM → ASYM → DZ → CURVE → FILTER → CLAMP
              </span>
            </div>

            {/* Deadzone Mode & Curve Type */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono-tabular text-[10px] text-[#A1A1AA]">
                  {es ? 'MODO DEADZONE' : 'DEADZONE MODE'}
                </span>
                <select
                  value={activeConfig.deadzoneMode}
                  onChange={(e) =>
                    setActiveConfig((p) => ({
                      ...p,
                      enabled: true,
                      deadzoneMode: e.target.value as DeadzoneMode,
                    }))
                  }
                  className="evo-select h-10 w-full rounded-xl border border-white/[0.1] bg-[#0B0D11] px-3 text-white"
                >
                  <option value="circular">{es ? 'Circular' : 'Circular'}</option>
                  <option value="axial">{es ? 'Axial (X/Y)' : 'Axial (X/Y)'}</option>
                  <option value="custom">{es ? 'Personalizada (Inner/Outer)' : 'Custom'}</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-mono-tabular text-[10px] text-[#A1A1AA]">
                  {es ? 'CURVA DE RESPUESTA' : 'RESPONSE CURVE'}
                </span>
                <select
                  value={activeConfig.curveType}
                  onChange={(e) =>
                    setActiveConfig((p) => ({
                      ...p,
                      enabled: true,
                      curveType: e.target.value as ResponseCurveType,
                    }))
                  }
                  className="evo-select h-10 w-full rounded-xl border border-white/[0.1] bg-[#0B0D11] px-3 text-white"
                >
                  <option value="linear">{es ? 'Lineal' : 'Linear'}</option>
                  <option value="exponential">{es ? 'Exponencial' : 'Exponential'}</option>
                  <option value="progressive">{es ? 'Progresiva (S-Blend)' : 'Progressive'}</option>
                  <option value="custom">{es ? 'Personalizada' : 'Custom'}</option>
                </select>
              </label>
            </div>

            {/* Sliders */}
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              {[
                {
                  label:
                    activeConfig.deadzoneMode === 'axial'
                      ? 'Deadzone Axial X (%)'
                      : activeConfig.deadzoneMode === 'custom'
                        ? 'Deadzone Interna (%)'
                        : 'Deadzone Circular (%)',
                  val:
                    activeConfig.deadzoneMode === 'axial'
                      ? activeConfig.axialDeadzoneXPct
                      : activeConfig.deadzoneMode === 'custom'
                        ? activeConfig.customDeadzoneInnerPct
                        : activeConfig.deadzonePct,
                  min: 0,
                  max: 35,
                  step: 1,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({
                      ...p,
                      enabled: true,
                      deadzonePct: p.deadzoneMode === 'circular' ? v : p.deadzonePct,
                      axialDeadzoneXPct: p.deadzoneMode === 'axial' ? v : p.axialDeadzoneXPct,
                      customDeadzoneInnerPct:
                        p.deadzoneMode === 'custom' ? v : p.customDeadzoneInnerPct,
                    })),
                },
                {
                  label:
                    activeConfig.deadzoneMode === 'axial'
                      ? 'Deadzone Axial Y (%)'
                      : 'Anti-Deadzone (%)',
                  val:
                    activeConfig.deadzoneMode === 'axial'
                      ? activeConfig.axialDeadzoneYPct
                      : activeConfig.antiDeadzonePct,
                  min: 0,
                  max: 25,
                  step: 1,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({
                      ...p,
                      enabled: true,
                      axialDeadzoneYPct: p.deadzoneMode === 'axial' ? v : p.axialDeadzoneYPct,
                      antiDeadzonePct: p.deadzoneMode !== 'axial' ? v : p.antiDeadzonePct,
                    })),
                },
                {
                  label: es ? 'Sensibilidad X' : 'Sensitivity X',
                  val: activeConfig.sensitivityX,
                  min: 0.5,
                  max: 2.0,
                  step: 0.05,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, sensitivityX: v })),
                },
                {
                  label: es ? 'Sensibilidad Y' : 'Sensitivity Y',
                  val: activeConfig.sensitivityY,
                  min: 0.5,
                  max: 2.0,
                  step: 0.05,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, sensitivityY: v })),
                },
                {
                  label: es ? 'Compensación Asimetría X' : 'Asymmetry Gain X',
                  val: activeConfig.asymmetryGainX,
                  min: 0.75,
                  max: 1.35,
                  step: 0.02,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, asymmetryGainX: v })),
                },
                {
                  label: es ? 'Compensación Asimetría Y' : 'Asymmetry Gain Y',
                  val: activeConfig.asymmetryGainY,
                  min: 0.75,
                  max: 1.35,
                  step: 0.02,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, asymmetryGainY: v })),
                },
                {
                  label: es ? 'Exponente Curva' : 'Curve Exponent',
                  val: activeConfig.curveExponent,
                  min: 1.0,
                  max: 3.0,
                  step: 0.05,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, curveExponent: v })),
                },
                {
                  label: es ? 'Límite Exterior (%)' : 'Outer Limit (%)',
                  val: activeConfig.outerLimitPct,
                  min: 60,
                  max: 115,
                  step: 1,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, outerLimitPct: v })),
                },
                {
                  label: es ? 'Filtro Jitter' : 'Jitter Filter',
                  val: activeConfig.jitterFilterStrength,
                  min: 0,
                  max: 1,
                  step: 0.05,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, jitterFilterStrength: v })),
                },
                {
                  label: es ? 'Suavizado EMA' : 'Smoothing EMA',
                  val: activeConfig.smoothingAlpha,
                  min: 0,
                  max: 0.8,
                  step: 0.05,
                  onChange: (v: number) =>
                    setActiveConfig((p) => ({ ...p, enabled: true, smoothingAlpha: v })),
                },
              ].map((ctrl) => (
                <div key={ctrl.label} className="rounded-xl bg-[#0B0D11] p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#D4D4D8]">{ctrl.label}</span>
                    <span className="font-mono-tabular font-bold text-[#F5D400]">{ctrl.val}</span>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={ctrl.val}
                    onChange={(e) => {
                      ctrl.onChange(Number(e.target.value));
                      setActivePreset('custom');
                    }}
                    className="evo-slider w-full"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setActiveConfig((p) => ({ ...p, enabled: true, invertX: !p.invertX }))
                }
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  activeConfig.invertX
                    ? 'bg-[#F5D400] text-[#050607]'
                    : 'bg-white/[0.06] text-[#A1A1AA]'
                }`}
              >
                {es ? 'Invertir Eje X' : 'Invert X'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveConfig((p) => ({ ...p, enabled: true, invertY: !p.invertY }))
                }
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  activeConfig.invertY
                    ? 'bg-[#F5D400] text-[#050607]'
                    : 'bg-white/[0.06] text-[#A1A1AA]'
                }`}
              >
                {es ? 'Invertir Eje Y' : 'Invert Y'}
              </button>
            </div>
          </div>

          {/* Profile Manager */}
          <div className="evo-panel rounded-[28px] p-5 space-y-3">
            <h3 className="font-display text-xl font-bold text-white">
              {es ? 'Perfiles de Calibración del Dispositivo' : 'Device Calibration Profiles'}
            </h3>

            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder={es ? 'Nombre del perfil' : 'Profile name'}
                className="h-10 rounded-xl border border-white/[0.1] bg-[#0B0D11] px-3 text-xs text-white"
              />
              <select
                value={activeProfileId}
                onChange={(e) => handleLoadSavedProfile(e.target.value)}
                className="evo-select h-10 rounded-xl border border-white/[0.1] bg-[#0B0D11] px-3 text-xs text-white"
              >
                <option value="">
                  {es ? 'Cargar perfil guardado…' : 'Load saved profile…'} ({savedProfiles.length})
                </option>
                {savedProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <ConsoleButton variant="primary" size="sm" onClick={handleSaveProfile}>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {es ? 'Guardar' : 'Save'}
              </ConsoleButton>
              <ConsoleButton variant="secondary" size="sm" onClick={handleDuplicateProfile}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {es ? 'Duplicar' : 'Duplicate'}
              </ConsoleButton>
              <ConsoleButton
                variant="secondary"
                size="sm"
                onClick={() => applyPreset('original')}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Original
              </ConsoleButton>
              {activeProfileId && (
                <ConsoleButton variant="danger" size="sm" onClick={handleDeleteProfile}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </ConsoleButton>
              )}
              <ConsoleButton variant="secondary" size="sm" onClick={handleExportProfile}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export
              </ConsoleButton>
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.075] px-4 text-xs font-semibold text-white ring-1 ring-inset ring-white/[0.12] hover:bg-[#FFE54D]/[0.14]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Import
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => void handleImportProfile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            {profileFeedback && (
              <p role="status" className="text-xs font-semibold text-[#087EFF]">
                {profileFeedback}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
