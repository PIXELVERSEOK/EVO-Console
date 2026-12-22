import { Dictionary } from '../data/i18n';
import { ConnectedGamepadInfo } from '../types/evo';
import { ConsoleKbd } from './ConsolePrimitives';

interface ControlHintsProps {
  dict: Dictionary;
  controllerLayout: 'xbox' | 'playstation';
  lastInputMode: 'keyboard' | 'gamepad';
  quickMenuKey: string;
  gamepads: ConnectedGamepadInfo[];
}

export function ControlHints({
  dict,
  controllerLayout,
  lastInputMode,
  quickMenuKey,
  gamepads,
}: ControlHintsProps) {
  const isPad = lastInputMode === 'gamepad' && gamepads.length > 0;
  const confirmKey = isPad ? (controllerLayout === 'playstation' ? '✕' : 'A') : 'Enter';
  const backKey = isPad ? (controllerLayout === 'playstation' ? '◯' : 'B') : 'Esc';
  const favKey = isPad ? (controllerLayout === 'playstation' ? '□' : 'X') : 'X';
  const quickKey = isPad
    ? controllerLayout === 'playstation'
      ? '△'
      : 'Y'
    : quickMenuKey === 'Backquote'
    ? '`'
    : quickMenuKey.toUpperCase();
  const switchKey = isPad ? (controllerLayout === 'playstation' ? 'L1/R1' : 'LB/RB') : 'Q/E';
  const navKey = isPad ? 'D-Pad' : '↑↓←→';

  return (
    <footer className="hidden w-full px-6 pt-4 pb-6 sm:block lg:px-8 2xl:px-12">
      <div className="mx-auto flex h-12 max-w-[2080px] items-center justify-between gap-4 rounded-full bg-white/[0.04] px-5 text-xs text-[#A1A1AA] ring-1 ring-inset ring-white/[0.07]">
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-mono-tabular text-[11px] font-bold tracking-[0.14em] text-[#FFFFFF] whitespace-nowrap">
            EVO KINETIC
          </span>
          <span aria-hidden="true" className="text-white/25">
            ·
          </span>
          <span className="truncate">
            {isPad
              ? `${dict.controls.gamepadConnected} · ${gamepads[0].detectedType.toUpperCase()}`
              : dict.controls.keyboard}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-4 lg:gap-5">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <ConsoleKbd>{navKey}</ConsoleKbd>
            <span>{dict.controls.navigate}</span>
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <ConsoleKbd tone="yellow">{confirmKey}</ConsoleKbd>
            <span className="text-[#FFFFFF]">{dict.controls.select}</span>
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <ConsoleKbd>{backKey}</ConsoleKbd>
            <span>{dict.controls.back}</span>
          </span>
          <span className="hidden items-center gap-1.5 whitespace-nowrap xl:flex">
            <ConsoleKbd>{favKey}</ConsoleKbd>
            <span>{dict.controls.favorite}</span>
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <ConsoleKbd tone="blue">{quickKey}</ConsoleKbd>
            <span>{dict.controls.quickMenu}</span>
          </span>
          <span className="hidden items-center gap-1.5 whitespace-nowrap lg:flex">
            <ConsoleKbd>{switchKey}</ConsoleKbd>
            <span>{dict.controls.switchTab}</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
