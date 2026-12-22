import {
  ControllerFamily,
  ControllerModelId,
  StickTravelResult,
} from '../services/controllerLab';
import { Language } from '../types/evo';

interface ControllerVisualizerProps {
  modelId: ControllerModelId;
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

function AnalogStickSvg({
  cx,
  cy,
  label,
  x,
  y,
  clicked,
  deadzonePct,
  travel,
}: {
  cx: number;
  cy: number;
  label: string;
  x: number;
  y: number;
  clicked: boolean;
  deadzonePct: number;
  travel?: StickTravelResult | null;
}) {
  const radius = 26;
  const pos = stickCoordinates(cx, cy, radius * 0.72, x, y);
  const poly = travelPolygonPoints(cx, cy, radius * 0.85, travel);
  const deadzoneR = Math.max(2, (deadzonePct / 100) * radius * 0.85);
  const active = Math.hypot(x, y) > 0.08;

  return (
    <g>
      <circle
        cx={cx}
        cy={cy}
        r={radius}
        fill="#07090D"
        stroke={clicked ? '#F5D400' : active ? '#087EFF' : '#2C3342'}
        strokeWidth="2"
      />
      <line
        x1={cx - radius}
        y1={cy}
        x2={cx + radius}
        y2={cy}
        stroke="#1E2430"
        strokeWidth="1"
      />
      <line
        x1={cx}
        y1={cy - radius}
        x2={cx}
        y2={cy + radius}
        stroke="#1E2430"
        strokeWidth="1"
      />
      <circle
        cx={cx}
        cy={cy}
        r={deadzoneR}
        fill="none"
        stroke="#F5D400"
        strokeOpacity="0.38"
        strokeDasharray="2 2"
      />
      {poly && (
        <polygon
          points={poly}
          fill="rgba(8, 126, 255, 0.16)"
          stroke="#087EFF"
          strokeWidth="1.2"
        />
      )}
      <circle
        cx={pos.px}
        cy={pos.py}
        r="11.5"
        fill={clicked ? '#F5D400' : '#1E2533'}
        stroke={active ? '#087EFF' : '#647087'}
        strokeWidth="2"
      />
      <text
        x={pos.px}
        y={pos.py + 3}
        textAnchor="middle"
        fontSize="7.5"
        fontWeight="800"
        fontFamily="var(--font-mono)"
        fill={clicked ? '#050607' : '#F5D400'}
      >
        {label}
      </text>
    </g>
  );
}

export function ControllerVisualizer({
  modelId,
  family,
  buttons,
  axes,
  deadzonePct = 8,
  leftTravel,
  rightTravel,
  language,
}: ControllerVisualizerProps) {
  const es = language === 'es';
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
  const isDs3 = modelId === 'ps3';
  const isDs4 = modelId === 'ps4';
  const isDualSense = modelId === 'ps5';

  const shoulderLabels = isPlayStation
    ? { lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2' }
    : isNintendo
      ? { lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR' }
      : { lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT' };

  const shellPath = isDs3
    ? 'M118 68 C154 65, 306 65, 342 68 C374 74, 398 118, 408 192 C414 234, 386 258, 360 250 C340 244, 326 206, 306 196 C272 186, 188 186, 154 196 C134 206, 120 244, 100 250 C74 258, 46 234, 52 192 C62 118, 86 74, 118 68 Z'
    : isDualSense
      ? 'M110 62 C148 56, 312 56, 350 62 C388 70, 416 122, 424 198 C428 238, 400 260, 372 252 C348 245, 334 210, 312 202 C276 192, 184 192, 148 202 C126 210, 112 245, 88 252 C60 260, 32 238, 36 198 C44 122, 72 70, 110 62 Z'
      : 'M116 66 C144 62, 316 62, 344 66 C380 72, 408 118, 418 188 C424 228, 396 254, 368 248 C346 244, 330 216, 310 208 C275 196, 185 196, 150 208 C130 216, 114 244, 92 248 C64 254, 36 228, 42 188 C52 118, 80 72, 116 66 Z';

  const lsCenter = isPlayStation ? { x: 184, y: 192 } : { x: 136, y: 136 };
  const dpadCenter = isPlayStation ? { x: 134, y: 136 } : { x: 184, y: 192 };
  const rsCenter = { x: 276, y: 192 };
  const faceCenter = { x: 326, y: 136 };

  const faceButtons = isPlayStation
    ? [
        { idx: 0, dx: 0, dy: 23, label: '✕', ring: '#38BDF8' },
        { idx: 1, dx: 23, dy: 0, label: '○', ring: '#F87171' },
        { idx: 2, dx: -23, dy: 0, label: '□', ring: '#F472B6' },
        { idx: 3, dx: 0, dy: -23, label: '△', ring: '#34D399' },
      ]
    : isNintendo
      ? [
          { idx: 0, dx: 0, dy: 23, label: 'B', ring: '#52525B' },
          { idx: 1, dx: 23, dy: 0, label: 'A', ring: '#52525B' },
          { idx: 2, dx: -23, dy: 0, label: 'Y', ring: '#52525B' },
          { idx: 3, dx: 0, dy: -23, label: 'X', ring: '#52525B' },
        ]
      : [
          { idx: 0, dx: 0, dy: 23, label: 'A', ring: '#34D399' },
          { idx: 1, dx: 23, dy: 0, label: 'B', ring: '#F87171' },
          { idx: 2, dx: -23, dy: 0, label: 'X', ring: '#38BDF8' },
          { idx: 3, dx: 0, dy: -23, label: 'Y', ring: '#FACC15' },
        ];

  const modelBadge =
    modelId === 'ps3'
      ? 'SONY DUALSHOCK 3 · SIXAXIS'
      : modelId === 'ps4'
        ? 'SONY DUALSHOCK 4'
        : modelId === 'ps5'
          ? 'SONY DUALSENSE'
          : modelId === 'switch-pro'
            ? 'NINTENDO SWITCH PRO'
            : modelId === 'xbox-360'
              ? 'XBOX 360'
              : modelId === 'xbox-series'
                ? 'XBOX SERIES X|S'
                : modelId === 'xbox-one'
                  ? 'XBOX ONE'
                  : 'USB HID GENERIC';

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

      {/* Main Model-Specific Schematic */}
      <div className="evo-telemetry-grid relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#07090C] p-3 sm:p-5">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="font-mono-tabular text-[10px] font-bold tracking-[0.16em] text-[#087EFF]">
            {modelBadge}
          </span>
          <span className="font-mono-tabular text-[10px] text-[#7E8594]">
            {es ? 'ESQUEMA EN VIVO' : 'LIVE SCHEMATIC'}
          </span>
        </div>

        <svg
          viewBox="0 0 460 280"
          className="mx-auto block h-auto w-full max-w-[560px] select-none"
          role="img"
          aria-label={
            es
              ? `Representación interactiva de ${modelBadge}`
              : `Interactive schematic for ${modelBadge}`
          }
        >
          {/* Bumpers L1/R1 or LB/RB */}
          <rect
            x="92"
            y="42"
            width="86"
            height="20"
            rx="10"
            fill={isPressed(4) ? '#F5D400' : '#151922'}
            stroke={isPressed(4) ? '#FFE54D' : '#2D3442'}
            strokeWidth="1.5"
          />
          <text
            x="135"
            y="56"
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
            y="42"
            width="86"
            height="20"
            rx="10"
            fill={isPressed(5) ? '#F5D400' : '#151922'}
            stroke={isPressed(5) ? '#FFE54D' : '#2D3442'}
            strokeWidth="1.5"
          />
          <text
            x="325"
            y="56"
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
            d={shellPath}
            fill={isDualSense ? '#161A22' : '#101319'}
            stroke={isDualSense ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.16)'}
            strokeWidth="2"
          />

          {/* DualShock 3 specific top 4-LED indicator bar */}
          {isDs3 && (
            <g>
              <rect x="202" y="72" width="56" height="8" rx="4" fill="#07090D" />
              <circle cx="212" cy="76" r="2.2" fill="#EF4444" />
              <circle cx="224" cy="76" r="2.2" fill="#27272A" />
              <circle cx="236" cy="76" r="2.2" fill="#27272A" />
              <circle cx="248" cy="76" r="2.2" fill="#27272A" />
            </g>
          )}

          {/* DualShock 4 / DualSense Touchpad + Lightbar */}
          {(isDs4 || isDualSense) && (
            <g>
              <rect
                x="184"
                y="74"
                width="92"
                height="44"
                rx="8"
                fill={isPressed(17) ? 'rgba(245, 212, 0, 0.22)' : '#0A0D12'}
                stroke={isPressed(17) ? '#F5D400' : '#087EFF'}
                strokeOpacity={isPressed(17) ? 1 : 0.65}
                strokeWidth={isPressed(17) ? '2' : '1.5'}
              />
              <line
                x1="196"
                y1="78"
                x2="264"
                y2="78"
                stroke="#087EFF"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {isDualSense && (
                <rect
                  x="220"
                  y="156"
                  width="20"
                  height="6"
                  rx="3"
                  fill={isPressed(18) ? '#F5D400' : '#252B36'}
                />
              )}
            </g>
          )}

          {/* Center System Buttons: Select/Share/View (8), PS/Xbox/Home (16), Start/Options/Menu (9) */}
          <rect
            x={isDs3 ? 186 : 164}
            y={isDs3 ? 124 : isDs4 || isDualSense ? 92 : 114}
            width="20"
            height="10"
            rx="4"
            fill={isPressed(8) ? '#F5D400' : '#1A202B'}
            stroke={isPressed(8) ? '#F5D400' : '#3A4354'}
            strokeWidth="1.4"
          />
          <text
            x={isDs3 ? 196 : 174}
            y={isDs3 ? 144 : isDs4 || isDualSense ? 112 : 134}
            textAnchor="middle"
            fontSize="7.5"
            fontFamily="var(--font-mono)"
            fill="#8E96A6"
          >
            {isDs3 ? 'SELECT' : isDualSense ? 'CREATE' : isPlayStation ? 'SHARE' : isNintendo ? '-' : 'VIEW'}
          </text>

          <circle
            cx="230"
            cy={isDs3 ? 144 : isDs4 || isDualSense ? 136 : 108}
            r="12.5"
            fill={isPressed(16) ? '#F5D400' : '#161B24'}
            stroke={isPressed(16) ? '#FFE54D' : '#087EFF'}
            strokeOpacity={isPressed(16) ? 1 : 0.7}
            strokeWidth="1.8"
          />
          <text
            x="230"
            y={isDs3 ? 147 : isDs4 || isDualSense ? 139 : 111}
            textAnchor="middle"
            fontSize="8"
            fontWeight="800"
            fontFamily="var(--font-mono)"
            fill={isPressed(16) ? '#050607' : '#FFFFFF'}
          >
            {isPlayStation ? 'PS' : isNintendo ? 'H' : 'X'}
          </text>

          <rect
            x={isDs3 ? 254 : 276}
            y={isDs3 ? 124 : isDs4 || isDualSense ? 92 : 114}
            width="20"
            height="10"
            rx="4"
            fill={isPressed(9) ? '#F5D400' : '#1A202B'}
            stroke={isPressed(9) ? '#F5D400' : '#3A4354'}
            strokeWidth="1.4"
          />
          <text
            x={isDs3 ? 264 : 286}
            y={isDs3 ? 144 : isDs4 || isDualSense ? 112 : 134}
            textAnchor="middle"
            fontSize="7.5"
            fontFamily="var(--font-mono)"
            fill="#8E96A6"
          >
            {isDs3 ? 'START' : isPlayStation ? 'OPT' : isNintendo ? '+' : 'MENU'}
          </text>

          {/* D-PAD (Buttons 12 Up, 13 Down, 14 Left, 15 Right) */}
          <g transform={`translate(${dpadCenter.x}, ${dpadCenter.y})`}>
            <circle cx="0" cy="0" r="28" fill="#0B0D12" stroke="#252B36" strokeWidth="1.5" />
            <rect
              x="-8"
              y="-24"
              width="16"
              height="16"
              rx="3"
              fill={isPressed(12) ? '#F5D400' : '#1B202B'}
            />
            <rect
              x="-8"
              y="8"
              width="16"
              height="16"
              rx="3"
              fill={isPressed(13) ? '#F5D400' : '#1B202B'}
            />
            <rect
              x="-24"
              y="-8"
              width="16"
              height="16"
              rx="3"
              fill={isPressed(14) ? '#F5D400' : '#1B202B'}
            />
            <rect
              x="8"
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
            <circle cx="0" cy="0" r="37" fill="#0B0D12" stroke="#222833" strokeWidth="1.2" />
            {faceButtons.map((btn) => {
              const active = isPressed(btn.idx);
              return (
                <g key={btn.idx} transform={`translate(${btn.dx}, ${btn.dy})`}>
                  <circle
                    cx="0"
                    cy="0"
                    r="11.5"
                    fill={active ? '#F5D400' : '#181C25'}
                    stroke={active ? '#FFE54D' : btn.ring}
                    strokeOpacity={active ? 1 : 0.75}
                    strokeWidth="1.6"
                  />
                  <text
                    x="0"
                    y="3.8"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="800"
                    fontFamily="var(--font-mono)"
                    fill={active ? '#050607' : '#F4F4F6'}
                  >
                    {btn.label}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Left Analog Stick (axes 0/1, click button 10) */}
          <AnalogStickSvg
            cx={lsCenter.x}
            cy={lsCenter.y}
            label="L3"
            x={lx}
            y={ly}
            clicked={isPressed(10)}
            deadzonePct={deadzonePct}
            travel={leftTravel}
          />

          {/* Right Analog Stick (axes 2/3, click button 11) */}
          <AnalogStickSvg
            cx={rsCenter.x}
            cy={rsCenter.y}
            label="R3"
            x={rx}
            y={ry}
            clicked={isPressed(11)}
            deadzonePct={deadzonePct}
            travel={rightTravel}
          />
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
