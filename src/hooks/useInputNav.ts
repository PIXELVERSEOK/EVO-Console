import { useEffect, useRef, useState } from 'react';
import { ConnectedGamepadInfo, SectionId } from '../types/evo';

export type InputFocusMode =
  | 'DEFAULT_NAVIGATION'
  | 'CONTROLLER_TEST'
  | 'CALIBRATION'
  | 'MODAL';

export function resolveInputFocusMode(params: {
  isModalOpen: boolean;
  activeSection: SectionId;
  isCalibrating?: boolean;
}): InputFocusMode {
  if (params.isModalOpen) return 'MODAL';
  if (params.activeSection === 'controller-lab') {
    return params.isCalibrating ? 'CALIBRATION' : 'CONTROLLER_TEST';
  }
  return 'DEFAULT_NAVIGATION';
}

export function isExclusiveControllerMode(mode: InputFocusMode): boolean {
  return mode === 'CONTROLLER_TEST' || mode === 'CALIBRATION';
}

function detectGamepadType(id: string): 'xbox' | 'playstation' | 'generic' {
  const lower = id.toLowerCase();
  if (
    lower.includes('dualsense') ||
    lower.includes('dualshock') ||
    lower.includes('playstation') ||
    lower.includes('054c')
  ) {
    return 'playstation';
  }
  if (lower.includes('xbox') || lower.includes('xinput') || lower.includes('045e')) {
    return 'xbox';
  }
  return 'generic';
}

interface UseInputNavOptions {
  onPrevSection: () => void;
  onNextSection: () => void;
  onBack: () => void;
  onToggleQuickMenu: () => void;
  onContextFavorite?: () => void;
  onInteractSound?: () => void;
  quickMenuKey: 'F1' | 'F2' | 'm' | 'Backquote';
  deadzonePercent: number;
  isModalOpen: boolean;
  sectionCyclingEnabled?: boolean;
  inputFocusMode?: InputFocusMode;
}

function getActiveScopeRoot(): HTMLElement | Document {
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : document;
}

function getFocusableElements(root: HTMLElement | Document): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]'
    )
  ).filter((el) => {
    if (el.offsetParent === null) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

function findSpatialNext(
  current: HTMLElement,
  candidates: HTMLElement[],
  dir: 'left' | 'right' | 'up' | 'down'
): HTMLElement | null {
  const cur = current.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;

    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;

    if (dir === 'right') {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (dir === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (dir === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Weight perpendicular drift more heavily so rows/columns feel predictable like a console UI.
    const score = primary + secondary * 2.15;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function useInputNav({
  onPrevSection,
  onNextSection,
  onBack,
  onToggleQuickMenu,
  onContextFavorite,
  onInteractSound,
  quickMenuKey,
  deadzonePercent,
  isModalOpen,
  sectionCyclingEnabled = true,
  inputFocusMode = 'DEFAULT_NAVIGATION',
}: UseInputNavOptions) {
  const [gamepads, setGamepads] = useState<ConnectedGamepadInfo[]>([]);
  const [lastInputMode, setLastInputMode] = useState<'keyboard' | 'gamepad'>('keyboard');
  const prevButtonsRef = useRef<Record<string, boolean>>({});
  const heldOnExitRef = useRef<Record<string, boolean>>({});
  const prevFocusModeRef = useRef<InputFocusMode>(inputFocusMode);
  const lastMoveRef = useRef<number>(0);

  const callbacksRef = useRef({
    onPrevSection,
    onNextSection,
    onBack,
    onToggleQuickMenu,
    onContextFavorite,
    onInteractSound,
    quickMenuKey,
    deadzonePercent,
    isModalOpen,
    sectionCyclingEnabled,
    inputFocusMode,
  });
  callbacksRef.current = {
    onPrevSection,
    onNextSection,
    onBack,
    onToggleQuickMenu,
    onContextFavorite,
    onInteractSound,
    quickMenuKey,
    deadzonePercent,
    isModalOpen,
    sectionCyclingEnabled,
    inputFocusMode,
  };

  // Global keyboard shortcuts (configurable Quick Menu hotkey, Q/E/PageUp/PageDown for L1/R1,
  // Arrow spatial navigation, Escape to back, F for contextual favorite when not typing)
  useEffect(() => {
    const moveSpatial = (dir: 'left' | 'right' | 'up' | 'down') => {
      const scope = getActiveScopeRoot();
      const focusables = getFocusableElements(scope);
      if (focusables.length === 0) return;

      const current = document.activeElement as HTMLElement | null;
      if (!current || !focusables.includes(current)) {
        focusables[0].focus();
        callbacksRef.current.onInteractSound?.();
        return;
      }

      const spatial = findSpatialNext(current, focusables, dir);
      if (spatial) {
        spatial.focus();
        spatial.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        callbacksRef.current.onInteractSound?.();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      );

      setLastInputMode((prev) => (prev === 'keyboard' ? prev : 'keyboard'));

      const configured = callbacksRef.current.quickMenuKey;
      const matchesQuickKey =
        (configured === 'F1' && e.key === 'F1') ||
        (configured === 'F2' && e.key === 'F2') ||
        (configured === 'm' && (e.key === 'm' || e.key === 'M') && !isTyping) ||
        (configured === 'Backquote' && e.code === 'Backquote' && !isTyping);

      if (matchesQuickKey) {
        e.preventDefault();
        callbacksRef.current.onToggleQuickMenu();
        return;
      }

      if (e.key === 'Escape') {
        if (isExclusiveControllerMode(callbacksRef.current.inputFocusMode)) {
          return;
        }
        callbacksRef.current.onBack();
        return;
      }

      if (isTyping) return;

      if (isExclusiveControllerMode(callbacksRef.current.inputFocusMode)) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveSpatial('left');
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveSpatial('right');
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveSpatial('up');
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveSpatial('down');
        return;
      }

      if (e.key === 'x' || e.key === 'X') {
        callbacksRef.current.onContextFavorite?.();
        return;
      }

      if (callbacksRef.current.isModalOpen || !callbacksRef.current.sectionCyclingEnabled) return;

      if (e.key === 'q' || e.key === 'Q' || e.key === 'PageUp') {
        e.preventDefault();
        callbacksRef.current.onPrevSection();
      } else if (e.key === 'e' || e.key === 'E' || e.key === 'PageDown') {
        e.preventDefault();
        callbacksRef.current.onNextSection();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Gamepad API live listener + spatial polling
  useEffect(() => {
    const refreshList = () => {
      if (typeof navigator.getGamepads !== 'function') return;
      const list = Array.from(navigator.getGamepads()).filter((g): g is Gamepad => Boolean(g));
      setGamepads(
        list.map((g) => ({
          index: g.index,
          id: g.id,
          buttonsCount: g.buttons.length,
          axesCount: g.axes.length,
          detectedType: detectGamepadType(g.id),
          mapping: g.mapping || 'non-standard',
        }))
      );
    };

    window.addEventListener('gamepadconnected', refreshList);
    window.addEventListener('gamepaddisconnected', refreshList);
    refreshList();

    const moveFocusByDirection = (dir: 'left' | 'right' | 'up' | 'down') => {
      const scope = getActiveScopeRoot();
      const focusables = getFocusableElements(scope);
      if (focusables.length === 0) return;

      const current = document.activeElement as HTMLElement | null;
      if (!current || !focusables.includes(current)) {
        focusables[0].focus();
        callbacksRef.current.onInteractSound?.();
        return;
      }

      const spatial = findSpatialNext(current, focusables, dir);
      if (spatial) {
        spatial.focus();
        spatial.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        callbacksRef.current.onInteractSound?.();
        return;
      }

      // Wrap fallback only inside compact modal scopes or horizontal edges
      if (dir === 'left' || dir === 'up') {
        const idx = focusables.indexOf(current);
        focusables[(idx - 1 + focusables.length) % focusables.length].focus();
      } else {
        const idx = focusables.indexOf(current);
        focusables[(idx + 1) % focusables.length].focus();
      }
      callbacksRef.current.onInteractSound?.();
    };

    let rafId = 0;
    const poll = () => {
      if (typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads();
        const dz = Math.max(0.1, callbacksRef.current.deadzonePercent / 100);
        const now = performance.now();
        const mode = callbacksRef.current.inputFocusMode;
        const exclusive = isExclusiveControllerMode(mode);

        // If transitioning out of exclusive controller mode, lock any currently held buttons until released
        if (isExclusiveControllerMode(prevFocusModeRef.current) && !exclusive) {
          for (const pad of pads) {
            if (!pad) continue;
            pad.buttons.forEach((btn, idx) => {
              if (btn.pressed) {
                heldOnExitRef.current[`${pad.index}-${idx}`] = true;
              }
            });
          }
          lastMoveRef.current = now + 250;
        }
        prevFocusModeRef.current = mode;

        for (const pad of pads) {
          if (!pad) continue;

          // Always clear held-on-exit lock once the physical button is released
          pad.buttons.forEach((btn, idx) => {
            const key = `${pad.index}-${idx}`;
            if (!btn.pressed) {
              delete heldOnExitRef.current[key];
            }
          });

          if (exclusive) {
            // Capture exclusive mode: keep prevButtonsRef synced so leaving never triggers a phantom edge,
            // and block ALL global navigation, focus moves, quick menu, back, and clicks.
            pad.buttons.forEach((btn, idx) => {
              prevButtonsRef.current[`${pad.index}-${idx}`] = btn.pressed;
            });
            continue;
          }

          const isPressed = (idx: number) =>
            Boolean(pad.buttons[idx]?.pressed) && !heldOnExitRef.current[`${pad.index}-${idx}`];
          const wasPressed = (idx: number) => Boolean(prevButtonsRef.current[`${pad.index}-${idx}`]);

          // L1 / LB (4) and R1 / RB (5) switch top-level OS sections when no overlay is open
          if (
            callbacksRef.current.sectionCyclingEnabled &&
            !callbacksRef.current.isModalOpen &&
            isPressed(4) &&
            !wasPressed(4)
          ) {
            setLastInputMode('gamepad');
            callbacksRef.current.onPrevSection();
          }
          if (
            callbacksRef.current.sectionCyclingEnabled &&
            !callbacksRef.current.isModalOpen &&
            isPressed(5) &&
            !wasPressed(5)
          ) {
            setLastInputMode('gamepad');
            callbacksRef.current.onNextSection();
          }

          // A / Cross (0) confirms active interactive element
          if (isPressed(0) && !wasPressed(0)) {
            setLastInputMode((prev) => (prev === 'gamepad' ? prev : 'gamepad'));
            const active = document.activeElement as HTMLElement | null;
            if (
              active &&
              active !== document.body &&
              active !== document.documentElement &&
              !active.hasAttribute('disabled') &&
              typeof active.click === 'function'
            ) {
              active.click();
            }
          }

          // B / Circle (1) goes back / closes active overlay
          if (isPressed(1) && !wasPressed(1)) {
            setLastInputMode('gamepad');
            callbacksRef.current.onBack();
          }

          // X / Square (2) contextual favorite action on currently focused game card/modal
          if (isPressed(2) && !wasPressed(2)) {
            setLastInputMode('gamepad');
            callbacksRef.current.onContextFavorite?.();
          }

          // Y / Triangle (3) or Guide (16) or Menu/Start (9) opens Quick Menu
          if (
            (isPressed(3) && !wasPressed(3)) ||
            (isPressed(16) && !wasPressed(16)) ||
            (isPressed(9) && !wasPressed(9))
          ) {
            setLastInputMode('gamepad');
            callbacksRef.current.onToggleQuickMenu();
          }

          // D-pad or left stick 2D spatial navigation with repeat throttle
          const stickX = pad.axes[0] ?? 0;
          const stickY = pad.axes[1] ?? 0;
          if (now - lastMoveRef.current > 200) {
            if (isPressed(14) || stickX < -dz) {
              setLastInputMode('gamepad');
              moveFocusByDirection('left');
              lastMoveRef.current = now;
            } else if (isPressed(15) || stickX > dz) {
              setLastInputMode('gamepad');
              moveFocusByDirection('right');
              lastMoveRef.current = now;
            } else if (isPressed(12) || stickY < -dz) {
              setLastInputMode('gamepad');
              moveFocusByDirection('up');
              lastMoveRef.current = now;
            } else if (isPressed(13) || stickY > dz) {
              setLastInputMode('gamepad');
              moveFocusByDirection('down');
              lastMoveRef.current = now;
            }
          }

          pad.buttons.forEach((btn, idx) => {
            prevButtonsRef.current[`${pad.index}-${idx}`] = btn.pressed;
          });
        }
      }
      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', refreshList);
      window.removeEventListener('gamepaddisconnected', refreshList);
    };
  }, []);

  return { gamepads, lastInputMode };
}
