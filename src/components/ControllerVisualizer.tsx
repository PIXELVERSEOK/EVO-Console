import { ControllerFamily, StickTravelResult } from '../services/controllerLab';
import { Language } from '../types/evo';

interface ControllerVisualizerProps {
  family: ControllerFamily;
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
  axes: readonly number[];
  deadzonePct?: number;
  leftTravel?: StickTravelResult | null;
  rightTravel?: StickTravelResult | null;
  language: Language;
}

function stickCoordinates(
  cx: number,
  cy: number,
  radius: number,
  x: number,
  y: number
): { px: number; py: number } {
  const clampedX = Math.max(-1, Math.min(1, x));
  const clampedY = Math.max(-1, Math.min(1, y));
  return {
    px: cx + clampedX * radius,
    py: cy + clampedY * radius,
  };
}

function travelPolygonPoints(
  cx: number,
  cy: number,
  radius: number,
  travel: StickTravelResult | null | undefined
): string | null {
  if (!travel || travel.sectorsVisited === 0) return null;
  const total = travel.sectorPeaks.length;
  const pts: string[] = [];
  for (let i = 0; i < total; i += 1) {
    const peak = travel.sectorPeaks[i];
    if (peak <= 0.05) continue;
    const angle = ((i + 0.5) / total) * Math.PI * 2;
    const r = Math.min(1.15, peak) * radius;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return pts.length >= 3 ? pts.join(' ') : null;
}

export function ControllerVisualizer({
  family,
  buttons,
  axes,
  deadzonePct = 8,
  leftTravel,
  rightTravel,
  language,
}: ControllerVisualizerProps) {
  const isPressed = (idx: number) => Boolean(buttons[idx]?.pressed);
  const val = (idx: number) => Math.max(0, Math.min(1, buttons[idx]?.value ?? 0));

  const lx = axes[0] ?? 0;
  const ly = axes[1] ?? 0;
  const rx = axes[2] ?? 0;
  const ry = axes[3] ?? 0;

  const ltVal = val(6);
  const rtVal = val(7);

  const isPlayStation = family === 'playstation';
  const isNintendo = family === 'nintendo';

  // Stick centers adapt to Xbox/Switch asymmetric vs PlayStation symmetric layout
  const lsCenter = isPlayStation ? { x: 186, y: 196 } : { x: 142, y: 140 };
  const dpadCenter = isPlayStation ? { x: 142, y: 138 } : { x: 186, y: 196 };
  const rsCenter = isPlayStation ? { x: 274, y: 196 } : { x: 274, y: 196 };
  const faceCenter = { x: 318, y: 138 };

  const stickRadius = 25;
  const lsPos = stickCoordinates(lsCenter.x, lsCenter.y, stickRadius * 0.72, lx, ly);
  const rsPos = stickCoordinates(rsCenter.x, rsCenter.y, stickRadius * 0.72, rx, ry);

  const lsPoly = travelPolygonPoints(lsCenter.x, lsCenter.y, stickRadius * 0.85, leftTravel);
  const rsPoly = travelPolygonPoints(rsCenter.x, rsCenter.y, stickRadius * 0.85, rightTravel);

  const faceLabels = isPlayStation
    ? { bottom: '✕', right: '○', left: '□', top: '△' }
    : isNintendo
      ? { bottom: 'B', right: 'A', left: 'Y', top: 'X' }
      : { bottom: 'A', right: 'B', left: 'X', top: 'Y' };

  const shoulderLabels = isPlayStation
    ? { lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2' }
    : isNintendo
      ? { lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR' }
      : { lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT' };

  const faceButtons = [
    { idx: 0, dx: 0, dy: 22, label: faceLabels.bottom },
    { idx: 1, dx: 22, dy: 0, label: faceLabels.right },
    { idx: 2, dx: -22, dy: 0, label: faceLabels.left },
    { idx: 3, dx: 0, dy: -22, label: faceLabels.top },
  ];

  const deadzoneR = Math.max(2, (deadzonePct / 100) * stickRadius * 0.85);

  return (
    <div className="space-y-4">
      {/* Top Analog Trigger Meters */}
      <div className="grid grid-cols-2 gap-4">
        {[
          { label: shoulderLabels.lt, value: ltVal, pressed: isPressed(6) },
          { label: shoulderLabels.rt, value: rtVal, pressed: isPressed(7) },
        ].map((trig) => (
          <div
            key={trig.label}
            className="rounded-2xl border border-white/[0.08] bg-[#0B0D11] px-4 py-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono-tabular font-bold tracking-wider text-white">
                {trig.label}
              </span>
              <span
                className={`font-mono-tabular text-xs font-semibold ${
                  trig.value > 0.02 || trig.pressed ? 'text-[#F5D400]' : 'text-[#A1A1AA]'
                }`}
              >
                {trig.value.toFixed(3)} ({Math.round(trig.value * 100)}%)
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#087EFF] to-[#F5D400] transition-[width] duration-75"
                style={{ width: `${Math.round(trig.value * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Main Schematic */}
      <div className="evo-telemetry-grid relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#07090C] p-3 sm:p-5">
        <svg
          viewBox="0 0 460 280"
          className="mx-auto block h-auto w-full max-w-[560px] select-none"
          role="img"
          aria-label={
            language === 'es'
              ? 'Representación interactiva en tiempo real del mando conectado'
              : 'Live interactive representation of the connected controller'
          }
        >
          {/* Bumpers LB / RB */}
          <rect
            x="92"
            y="44"
            width="86"
            height="20"
            rx="10"
            fill={isPressed(4) ? '#F5D400' : '#151922'}
            stroke={isPressed(4) ? '#FFE54D' : '#2D3442'}
            strokeWidth="1.5"
          />
          <text
            x="135"
            y="58"
            textAnchor="middle"
            fontSize="10"
            fontWeight="700"
            fontFamily="var(--font-mono)"
            fill={isPressed(4) ? '#050607' : '#A1A1AA'}
          >
            {shoulderLabels.lb}
          </text>

          <rect
            x="282"
            y="44"
            width="86"
            height="20"
            rx="10"
            fill={isPressed(5) ? '#F5D400' : '#151922'}
            stroke={isPressed(5) ? '#FFE54D' : '#2D3442'}
            strokeWidth="1.5"
          />
          <text
            x="325"
            y="58"
            textAnchor="middle"
            fontSize="10"
            fontWeight="700"
            fontFamily="var(--font-mono)"
            fill={isPressed(5) ? '#050607' : '#A1A1AA'}
          >
            {shoulderLabels.rb}
          </text>

          {/* Ergonomic Controller Shell */}
          <path
            d="M116 66 C144 62, 316 62, 344 66 C380 72, 408 118, 418 188 C424 228, 396 254, 368 248 C346 244, 330 216, 310 208 C275 196, 185 196, 150 208 C130 216, 114 244, 92 248 C64 254, 36 228, 42 188 C52 118, 80 72, 116 66 Z"
            fill="#101319"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="2"
          />

          {/* Subtle EVO Center Accent Line */}
          <path
            d="M174 74 H286"
            stroke="#087EFF"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Center System Buttons: View (8), Guide (16), Menu (9) */}
          <circle
            cx="196"
            cy="118"
            r="9"
            fill={isPressed(8) ? '#F5D400' : '#181C24'}
            stroke={isPressed(8) ? '#F5D400' : '#323A48'}
            strokeWidth="1.5"
          />
          <text
            x="196"
            y="137"
            textAnchor="middle"
            fontSize="8"
            fontFamily="var(--font-mono)"
            fill="#7E8594"
          >
            {isPlayStation ? 'SHARE' : 'VIEW'}
          </text>

          <circle
            cx="230"
            cy="114"
            r="13"
            fill={isPressed(16) ? '#F5D400' : '#161B24'}
            stroke={isPressed(16) ? '#FFE54D' : '#087EFF'}
            strokeOpacity={isPressed(16) ? 1 : 0.6}
            strokeWidth="1.8"
          />
          <text
            x="230"
            y="118"
            textAnchor="middle"
            fontSize="8"
            fontWeight="800"
            fontFamily="var(--font-mono)"
            fill={isPressed(16) ? '#050607' : '#FFFFFF'}
          >
            EVO
          </text>

          <circle
            cx="264"
            cy="118"
            r="9"
            fill={isPressed(9) ? '#F5D400' : '#181C24'}
            stroke={isPressed(9) ? '#F5D400' : '#323A48'}
            strokeWidth="1.5"
          />
          <text
            x="264"
            y="137"
            textAnchor="middle"
            fontSize="8"
            fontFamily="var(--font-mono)"
            fill="#7E8594"
          >
            {isPlayStation ? 'OPT' : 'MENU'}
          </text>

          {/* D-PAD (Buttons 12 Up, 13 Down, 14 Left, 15 Right) */}
          <g transform={`translate(${dpadCenter.x}, ${dpadCenter.y})`}>
            <circle cx="0" cy="0" r="27" fill="#0B0D12" stroke="#252B36" strokeWidth="1.5" />
            {/* Up (12) */}
            <rect
              x="-8"
              y="-23"
              width="16"
              height="16"
              rx="3"
              fill={isPressed(12) ? '#F5D400' : '#1B202B'}
            />
            {/* Down (13) */}
            <rect
              x="-8"
              y="7"
              width="16"
              height="16"
              rx="3"
              fill={isPressed(13) ? '#F5D400' : '#1B202B'}
            />
            {/* Left (14) */}
            <rect
              x="-23"
              y="-8"
              width="16"
              height="16"
              rx="3"
              fill={isPressed(14) ? '#F5D400' : '#1B202B'}
            />
            {/* Right (15) */}
            <rect
              x="7"
              y="-8"
              width="16"
              height="16"
              rx="3"
              fill={isPressed(15) ? '#F5D400' : '#1B202B'}
            />
            <circle cx="0" cy="0" r="5" fill="#12161E" />
          </g>

          {/* Face Buttons (0, 1, 2, 3) */}
          <g transform={`translate(${faceCenter.x}, ${faceCenter.y})`}>
            <circle cx="0" cy="0" r="36" fill="#0B0D12" stroke="#222833" strokeWidth="1.2" />
            {faceButtons.map((btn) => {
              const active = isPressed(btn.idx);
              return (
                <g key={btn.idx} transform={`translate(${btn.dx}, ${btn.dy})`}>
                  <circle
                    cx="0"
                    cy="0"
                    r="11.5"
                    fill={active ? '#F5D400' : '#181C25'}
                    stroke={active ? '#FFE54D' : '#353E4F'}
                    strokeWidth="1.5"
                  />
                  <text
                    x="0"
                    y="3.8"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="800"
                    fontFamily="var(--font-mono)"
                    fill={active ? '#050607' : '#E5E7EB'}
                  >
                    {btn.label}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Left Analog Stick (axes 0/1, click button 10) */}
          <g>
            <circle
              cx={lsCenter.x}
              cy={lsCenter.y}
              r={stickRadius}
              fill="#07090D"
              stroke={isPressed(10) ? '#F5D400' : '#2C3342'}
              strokeWidth="1.8"
            />
            <line
              x1={lsCenter.x - stickRadius}
              y1={lsCenter.y}
              x2={lsCenter.x + stickRadius}
              y2={lsCenter.y}
              stroke="#1E2430"
              strokeWidth="1"
            />
            <line
              x1={lsCenter.x}
              y1={lsCenter.y - stickRadius}
              x2={lsCenter.x}
              y2={lsCenter.y + stickRadius}
              stroke="#1E2430"
              strokeWidth="1"
            />
            <circle
              cx={lsCenter.x}
              cy={lsCenter.y}
              r={deadzoneR}
              fill="none"
              stroke="#F5D400"
              strokeOpacity="0.35"
              strokeDasharray="2 2"
            />
            {lsPoly && (
              <polygon
                points={lsPoly}
                fill="rgba(8, 126, 255, 0.16)"
                stroke="#087EFF"
                strokeWidth="1.2"
              />
            )}
            <circle
              cx={lsPos.px}
              cy={lsPos.py}
              r="11"
              fill={isPressed(10) ? '#F5D400' : '#1E2533'}
              stroke={Math.hypot(lx, ly) > 0.1 ? '#087EFF' : '#5B657A'}
              strokeWidth="2"
            />
            <circle
              cx={lsPos.px}
              cy={lsPos.py}
              r="3"
              fill={isPressed(10) ? '#050607' : '#F5D400'}
            />
          </g>

          {/* Right Analog Stick (axes 2/3, click button 11) */}
          <g>
            <circle
              cx={rsCenter.x}
              cy={rsCenter.y}
              r={stickRadius}
              fill="#07090D"
              stroke={isPressed(11) ? '#F5D400' : '#2C3342'}
              strokeWidth="1.8"
            />
            <line
              x1={rsCenter.x - stickRadius}
              y1={rsCenter.y}
              x2={rsCenter.x + stickRadius}
              y2={rsCenter.y}
              stroke="#1E2430"
              strokeWidth="1"
            />
            <line
              x1={rsCenter.x}
              y1={rsCenter.y - stickRadius}
              x2={rsCenter.x}
              y2={rsCenter.y + stickRadius}
              stroke="#1E2430"
              strokeWidth="1"
            />
            <circle
              cx={rsCenter.x}
              cy={rsCenter.y}
              r={deadzoneR}
              fill="none"
              stroke="#F5D400"
              strokeOpacity="0.35"
              strokeDasharray="2 2"
            />
            {rsPoly && (
              <polygon
                points={rsPoly}
                fill="rgba(8, 126, 255, 0.16)"
                stroke="#087EFF"
                strokeWidth="1.2"
              />
            )}
            <circle
              cx={rsPos.px}
              cy={rsPos.py}
              r="11"
              fill={isPressed(11) ? '#F5D400' : '#1E2533'}
              stroke={Math.hypot(rx, ry) > 0.1 ? '#087EFF' : '#5B657A'}
              strokeWidth="2"
            />
            <circle
              cx={rsPos.px}
              cy={rsPos.py}
              r="3"
              fill={isPressed(11) ? '#050607' : '#F5D400'}
            />
          </g>
        </svg>

        {/* Live Numeric Coordinates Footer */}
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-4">
          <div className="rounded-xl bg-[#0B0D11] px-3 py-2">
            <span className="font-mono-tabular block text-[10px] font-bold text-[#7E8594]">
              LS X / Y
            </span>
            <span className="font-mono-tabular text-xs font-semibold text-white">
              {lx >= 0 ? `+${lx.toFixed(3)}` : lx.toFixed(3)} ·{' '}
              {ly >= 0 ? `+${ly.toFixed(3)}` : ly.toFixed(3)}
            </span>
          </div>
          <div className="rounded-xl bg-[#0B0D11] px-3 py-2">
            <span className="font-mono-tabular block text-[10px] font-bold text-[#7E8594]">
              RS X / Y
            </span>
            <span className="font-mono-tabular text-xs font-semibold text-white">
              {rx >= 0 ? `+${rx.toFixed(3)}` : rx.toFixed(3)} ·{' '}
              {ry >= 0 ? `+${ry.toFixed(3)}` : ry.toFixed(3)}
            </span>
          </div>
          <div className="rounded-xl bg-[#0B0D11] px-3 py-2">
            <span className="font-mono-tabular block text-[10px] font-bold text-[#7E8594]">
              LS MAG
            </span>
            <span className="font-mono-tabular text-xs font-semibold text-[#087EFF]">
              {Math.hypot(lx, ly).toFixed(3)}
            </span>
          </div>
          <div className="rounded-xl bg-[#0B0D11] px-3 py-2">
            <span className="font-mono-tabular block text-[10px] font-bold text-[#7E8594]">
              RS MAG
            </span>
            <span className="font-mono-tabular text-xs font-semibold text-[#087EFF]">
              {Math.hypot(rx, ry).toFixed(3)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
