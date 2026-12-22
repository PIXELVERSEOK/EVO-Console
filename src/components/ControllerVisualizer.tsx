import { memo } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { ControllerFamily, ControllerModelId, StickTravelResult } from '../services/controllerLab';
import {
  ControllerVisualProfile,
  resolveVisualProfile,
  StickSlotSpec,
} from '../services/controllerVisualRegistry';
import { Language } from '../types/evo';

interface ControllerVisualizerProps {
  modelId: ControllerModelId;
  modelName?: string;
  vendorId?: string | null;
  productId?: string | null;
  family: ControllerFamily;
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
  axes: readonly number[];
  deadzonePct?: number;
  leftTravel?: StickTravelResult | null;
  rightTravel?: StickTravelResult | null;
  language: Language;
  expanded?: boolean;
  onToggleExpand?: () => void;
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

const AnalogStickSvg = memo(function AnalogStickSvg({
  spec,
  x,
  y,
  clicked,
  deadzonePct,
  travel,
  accentColor,
}: {
  spec: StickSlotSpec;
  x: number;
  y: number;
  clicked: boolean;
  deadzonePct: number;
  travel?: StickTravelResult | null;
  accentColor: string;
}) {
  const { cx, cy, radius, label } = spec;
  const pos = stickCoordinates(cx, cy, radius * 0.72, x, y);
  const poly = travelPolygonPoints(cx, cy, radius * 0.85, travel);
  const deadzoneR = Math.max(2, (deadzonePct / 100) * radius * 0.85);
  const mag = Math.hypot(x, y);
  const active = mag > 0.08;

  return (
    <g>
      <circle
        cx={cx}
        cy={cy}
        r={radius}
        fill="#07090D"
        stroke={clicked ? '#F5D400' : active ? accentColor : '#2C3342'}
        strokeWidth="2"
      />
      <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} stroke="#1B212C" strokeWidth="1" />
      <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} stroke="#1B212C" strokeWidth="1" />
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
        r="12"
        fill={clicked ? '#F5D400' : '#1E2533'}
        stroke={active ? accentColor : '#647087'}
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
});

export const ControllerVisualizer = memo(function ControllerVisualizer({
  modelId,
  modelName,
  vendorId,
  productId,
  buttons,
  axes,
  deadzonePct = 8,
  leftTravel,
  rightTravel,
  language,
  expanded = false,
  onToggleExpand,
}: ControllerVisualizerProps) {
  const es = language === 'es';
  const visual: ControllerVisualProfile = resolveVisualProfile({
    modelId,
    modelName,
    vendorId,
    productId,
  });

  const isPressed = (idx: number) => Boolean(buttons[idx]?.pressed);
  const val = (idx: number) => Math.max(0, Math.min(1, buttons[idx]?.value ?? 0));

  const lx = axes[0] ?? 0;
  const ly = axes[1] ?? 0;
  const rx = axes[2] ?? 0;
  const ry = axes[3] ?? 0;

  const ltSpec = visual.shoulders.leftTrigger;
  const rtSpec = visual.shoulders.rightTrigger;
  const ltVal = ltSpec ? val(ltSpec.index) : 0;
  const rtVal = rtSpec ? val(rtSpec.index) : 0;

  const activeButtonsCount = buttons.filter((b) => b.pressed).length;
  const hasActivity = activeButtonsCount > 0 || Math.hypot(lx, ly) > 0.08 || Math.hypot(rx, ry) > 0.08;

  return (
    <div className="space-y-4">
      {/* Top Triggers Bar */}
      {(ltSpec || rtSpec) && (
        <div className="grid grid-cols-2 gap-3">
          {[
            ltSpec ? { label: ltSpec.label, value: ltVal, pressed: isPressed(ltSpec.index), analog: ltSpec.analog } : null,
            rtSpec ? { label: rtSpec.label, value: rtVal, pressed: isPressed(rtSpec.index), analog: rtSpec.analog } : null,
          ]
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
            .map((trig) => (
              <div
                key={trig.label}
                className="rounded-2xl border border-white/[0.08] bg-[#090B0F] px-4 py-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-tabular font-bold tracking-wider text-white">
                    {trig.label}{' '}
                    <span className="text-[9px] font-normal text-[#7E8594]">
                      {trig.analog ? 'ANALOG' : 'DIGITAL'}
                    </span>
                  </span>
                  <span
                    className={`font-mono-tabular text-xs font-semibold ${
                      trig.value > 0.02 || trig.pressed ? 'text-[#F5D400]' : 'text-[#A1A1AA]'
                    }`}
                  >
                    {trig.value.toFixed(3)} ({Math.round(trig.value * 100)}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#087EFF] to-[#F5D400] transition-[width] duration-75"
                    style={{ width: `${Math.round(trig.value * 100)}%` }}
                  />
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Main Model-Specific SVG Stage */}
      <div className="evo-telemetry-grid relative overflow-hidden rounded-3xl border border-white/[0.09] bg-[#06080B] p-4 sm:p-5">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full transition-colors ${
                hasActivity ? 'bg-[#F5D400] shadow-[0_0_8px_#F5D400]' : 'bg-[#087EFF]/60'
              }`}
            />
            <span className="font-mono-tabular text-[11px] font-bold tracking-[0.14em] text-white uppercase">
              {visual.displayName}
            </span>
            <span className="font-mono-tabular hidden text-[10px] text-[#7E8594] sm:inline">
              · {visual.materials.finishLabel}
            </span>
          </div>
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              title={expanded ? (es ? 'Contraer vista' : 'Collapse') : (es ? 'Expandir mando' : 'Expand')}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold text-[#A1A1AA] hover:bg-white/[0.12] hover:text-white"
            >
              {expanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              {expanded ? (es ? 'Normal' : 'Normal') : (es ? 'Expandir' : 'Expand')}
            </button>
          )}
        </div>

        <svg
          viewBox={visual.viewBox}
          className={`mx-auto block h-auto w-full select-none transition-all ${
            expanded ? 'max-w-[780px]' : 'max-w-[560px]'
          }`}
          role="img"
          aria-label={visual.displayName}
        >
          {/* Analog Trigger Gauges above shoulders */}
          {ltSpec && (
            <g>
              <rect x="96" y="20" width="76" height="9" rx="4.5" fill="#0F131A" stroke="#232936" />
              <rect
                x="96"
                y="20"
                width={Math.max(0, ltVal * 76)}
                height="9"
                rx="4.5"
                fill="#F5D400"
              />
            </g>
          )}
          {rtSpec && (
            <g>
              <rect x="288" y="20" width="76" height="9" rx="4.5" fill="#0F131A" stroke="#232936" />
              <rect
                x="288"
                y="20"
                width={Math.max(0, rtVal * 76)}
                height="9"
                rx="4.5"
                fill="#F5D400"
              />
            </g>
          )}

          {/* Bumpers (L1/R1, LB/RB, L/R, SL/SR) */}
          {[visual.shoulders.leftBumper, visual.shoulders.rightBumper].map((bmp) => {
            const active = isPressed(bmp.index);
            return (
              <g key={bmp.label}>
                <rect
                  x={bmp.x}
                  y={bmp.y}
                  width={bmp.w}
                  height={bmp.h}
                  rx="8"
                  fill={active ? '#F5D400' : '#151922'}
                  stroke={active ? '#FFE54D' : '#2D3442'}
                  strokeWidth="1.5"
                />
                <text
                  x={bmp.x + bmp.w / 2}
                  y={bmp.y + bmp.h / 2 + 3.5}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                  fill={active ? '#050607' : '#A1A1AA'}
                >
                  {bmp.label}
                </text>
              </g>
            );
          })}

          {/* Primary Shell */}
          <path
            d={visual.shellPath}
            fill={visual.materials.shellFill}
            stroke={visual.materials.shellStroke}
            strokeWidth="2"
          />

          {/* Dual-Tone Grips (e.g. DualSense / Edge) */}
          {visual.gripAccentPaths.map((d, i) => (
            <path key={i} d={d} fill={visual.materials.gripFill} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          ))}

          {/* Model Detail Lines */}
          {visual.detailLines.map((d, i) => (
            <path key={i} d={d} stroke="rgba(255,255,255,0.12)" strokeWidth="1.4" fill="none" />
          ))}

          {/* DualShock 3 / Switch Pro 4-LED Indicator */}
          {visual.features.fourLedBar && (
            <g>
              <rect x="202" y="72" width="56" height="8" rx="4" fill="#07090D" />
              <circle cx="212" cy="76" r="2.2" fill={visual.materials.accentColor} />
              <circle cx="224" cy="76" r="2.2" fill="#27272A" />
              <circle cx="236" cy="76" r="2.2" fill="#27272A" />
              <circle cx="248" cy="76" r="2.2" fill="#27272A" />
            </g>
          )}

          {/* DualSense Edge Fn Paddles */}
          {visual.features.fnPaddles && (
            <g>
              <rect x="172" y="218" width="26" height="7" rx="3" fill="#272C36" />
              <rect x="262" y="218" width="26" height="7" rx="3" fill="#272C36" />
            </g>
          )}

          {/* System / Center / Touchpad Buttons */}
          {visual.systemButtons.map((sb) => {
            const active = isPressed(sb.index);
            if (sb.shape === 'rect') {
              const w = sb.w ?? 20;
              const h = sb.h ?? 10;
              return (
                <g key={sb.index}>
                  <rect
                    x={sb.x - w / 2}
                    y={sb.y - h / 2}
                    width={w}
                    height={h}
                    rx={sb.label === 'TOUCHPAD' ? 8 : 3}
                    fill={active ? 'rgba(245, 212, 0, 0.28)' : '#0B0E14'}
                    stroke={active ? '#F5D400' : sb.ringColor}
                    strokeWidth={active ? '2' : '1.4'}
                  />
                  {sb.label === 'TOUCHPAD' && visual.features.lightbar && (
                    <line
                      x1={sb.x - w / 2 + 10}
                      y1={sb.y - h / 2 + 4}
                      x2={sb.x + w / 2 - 10}
                      y2={sb.y - h / 2 + 4}
                      stroke={visual.materials.accentColor}
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  )}
                  {sb.label !== 'TOUCHPAD' && (
                    <text
                      x={sb.x}
                      y={sb.y + h / 2 + 11}
                      textAnchor="middle"
                      fontSize="7"
                      fontFamily="var(--font-mono)"
                      fill="#8E96A6"
                    >
                      {sb.label}
                    </text>
                  )}
                </g>
              );
            }
            if (sb.shape === 'pill') {
              const w = sb.w ?? 12;
              const h = sb.h ?? 18;
              return (
                <g key={sb.index}>
                  <rect
                    x={sb.x - w / 2}
                    y={sb.y - h / 2}
                    width={w}
                    height={h}
                    rx={Math.min(w, h) / 2}
                    fill={active ? '#F5D400' : '#1A202B'}
                    stroke={active ? '#FFE54D' : sb.ringColor}
                    strokeWidth="1.4"
                  />
                  <text
                    x={sb.x}
                    y={sb.y + h / 2 + 10}
                    textAnchor="middle"
                    fontSize="6.8"
                    fontFamily="var(--font-mono)"
                    fill="#8E96A6"
                  >
                    {sb.label}
                  </text>
                </g>
              );
            }
            const r = sb.r ?? 11;
            return (
              <g key={sb.index}>
                <circle
                  cx={sb.x}
                  cy={sb.y}
                  r={r}
                  fill={active ? '#F5D400' : '#161B24'}
                  stroke={active ? '#FFE54D' : sb.ringColor}
                  strokeWidth={visual.features.guideRing ? '2.2' : '1.6'}
                />
                <text
                  x={sb.x}
                  y={sb.y + 3}
                  textAnchor="middle"
                  fontSize="7.5"
                  fontWeight="800"
                  fontFamily="var(--font-mono)"
                  fill={active ? '#050607' : '#FFFFFF'}
                >
                  {sb.label}
                </text>
              </g>
            );
          })}

          {/* D-Pad */}
          {visual.dpad && (
            <g transform={`translate(${visual.dpad.cx}, ${visual.dpad.cy})`}>
              <circle
                cx="0"
                cy="0"
                r="28"
                fill={visual.dpad.style === 'disc-hybrid' ? '#12161F' : '#0B0D12'}
                stroke="#252B36"
                strokeWidth="1.5"
              />
              {visual.dpad.style === 'buttons-4' ? (
                <>
                  <circle cx="0" cy="-14" r="6.5" fill={isPressed(12) ? '#F5D400' : '#1E2533'} />
                  <circle cx="0" cy="14" r="6.5" fill={isPressed(13) ? '#F5D400' : '#1E2533'} />
                  <circle cx="-14" cy="0" r="6.5" fill={isPressed(14) ? '#F5D400' : '#1E2533'} />
                  <circle cx="14" cy="0" r="6.5" fill={isPressed(15) ? '#F5D400' : '#1E2533'} />
                </>
              ) : (
                <>
                  <rect x="-8" y="-24" width="16" height="16" rx="3" fill={isPressed(12) ? '#F5D400' : '#1B202B'} />
                  <rect x="-8" y="8" width="16" height="16" rx="3" fill={isPressed(13) ? '#F5D400' : '#1B202B'} />
                  <rect x="-24" y="-8" width="16" height="16" rx="3" fill={isPressed(14) ? '#F5D400' : '#1B202B'} />
                  <rect x="8" y="-8" width="16" height="16" rx="3" fill={isPressed(15) ? '#F5D400' : '#1B202B'} />
                  <circle cx="0" cy="0" r="5" fill="#12161E" />
                </>
              )}
            </g>
          )}

          {/* Face Buttons */}
          {visual.faceButtons.map((btn) => {
            const active = isPressed(btn.index);
            const r = btn.r ?? 11;
            return (
              <g key={btn.index} transform={`translate(${btn.x}, ${btn.y})`}>
                <circle
                  cx="0"
                  cy="0"
                  r={r}
                  fill={active ? '#F5D400' : '#181C25'}
                  stroke={active ? '#FFE54D' : btn.ringColor}
                  strokeOpacity={active ? 1 : 0.8}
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

          {/* Analog Sticks */}
          {visual.sticks.map((stick) => (
            <AnalogStickSvg
              key={stick.id}
              spec={stick}
              x={axes[stick.axisXIndex] ?? 0}
              y={axes[stick.axisYIndex] ?? 0}
              clicked={isPressed(stick.clickButtonIndex)}
              deadzonePct={deadzonePct}
              travel={stick.id === 'left' ? leftTravel : rightTravel}
              accentColor={visual.materials.accentColor}
            />
          ))}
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
});
