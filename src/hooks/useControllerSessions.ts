import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  ControllerProfile,
  identifyControllerProfile,
  mergeControllerSources,
  UnifiedControllerInput,
} from '../services/controllerLab';
import {
  ControllerSessionManager,
  FrequencyMetrics,
} from '../services/controllerSessionManager';
import {
  EvoPlatform,
  NativeConnectivityStats,
  NativeControllerScanResult,
  NativeControllerState,
  NativeWindowsControllerDevice,
} from '../types/platform';

function readRawGamepads(): Gamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return [];
  }
  return Array.from(navigator.getGamepads()).filter((pad): pad is Gamepad => Boolean(pad));
}

export function useControllerSessions(platform: EvoPlatform) {
  const runningInTauri = isTauri();
  const managerRef = useRef<ControllerSessionManager>(new ControllerSessionManager());

  const [browserSnapshots, setBrowserSnapshots] = useState<UnifiedControllerInput[]>([]);
  const [nativeDevices, setNativeDevices] = useState<NativeWindowsControllerDevice[]>([]);
  const [nativeStates, setNativeStates] = useState<Record<string, NativeControllerState>>({});
  const [connectivity, setConnectivity] = useState<NativeConnectivityStats | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);

  const [nativeEngineHz, setNativeEngineHz] = useState<number | null>(null);
  const [uiRenderHz, setUiRenderHz] = useState<number | null>(null);

  const nativeFramesRef = useRef({ count: 0, windowStart: performance.now() });
  const prevConnectedKeysRef = useRef<Set<string>>(new Set());

  const scanDevices = useCallback(
    async (es: boolean) => {
      setScanning(true);
      setScanFeedback(null);
      try {
        if (platform.scanNativeControllers) {
          const res = await platform.scanNativeControllers();
          setNativeDevices(res.devices);
          setConnectivity(res.connectivity);
          const readableCount = res.devices.filter((d) => d.readable).length;
          setScanFeedback(
            res.devices.length === 0
              ? es
                ? 'Escaneo completado: 0 dispositivos de mando detectados por Windows.'
                : 'Scan complete: 0 controller devices detected by Windows.'
              : es
                ? `Escaneo completado: ${res.devices.length} dispositivo(s) detectado(s) (${readableCount} con lectura activa).`
                : `Scan complete: ${res.devices.length} device(s) detected (${readableCount} readable).`
          );
        } else {
          const pads = readRawGamepads();
          setScanFeedback(
            es
              ? `Escaneo Gamepad API: ${pads.length} mando(s) activo(s).`
              : `Gamepad API scan: ${pads.length} active controller(s).`
          );
        }
      } catch (err) {
        setScanFeedback(err instanceof Error ? err.message : String(err));
      } finally {
        setScanning(false);
      }
    },
    [platform]
  );

  // Tauri native stream subscription
  useEffect(() => {
    if (!runningInTauri || !platform.startNativeControllerStream) return;
    let active = true;
    let unlistenDevices: (() => void) | null = null;
    let unlistenStates: (() => void) | null = null;

    const setup = async () => {
      unlistenDevices = await listen<NativeControllerScanResult>(
        'evo://controllers-updated',
        (event) => {
          if (!active) return;
          setNativeDevices(event.payload.devices);
          if (event.payload.connectivity) {
            setConnectivity(event.payload.connectivity);
          }
        }
      );

      unlistenStates = await listen<NativeControllerState[]>(
        'evo://controller-states',
        (event) => {
          if (!active) return;
          const map: Record<string, NativeControllerState> = {};
          for (const st of event.payload) {
            map[st.id] = st;
          }
          setNativeStates(map);

          const now = performance.now();
          nativeFramesRef.current.count += 1;
          if (now - nativeFramesRef.current.windowStart >= 500) {
            setNativeEngineHz(
              Math.round(
                (nativeFramesRef.current.count * 1000) /
                  (now - nativeFramesRef.current.windowStart)
              )
            );
            nativeFramesRef.current = { count: 0, windowStart: now };
          }
        }
      );

      await platform.startNativeControllerStream?.();
    };

    void setup();

    return () => {
      active = false;
      unlistenDevices?.();
      unlistenStates?.();
      void platform.stopNativeControllerStream?.();
    };
  }, [platform, runningInTauri]);

  // Web Gamepad API observer
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    let hzWindowStart = performance.now();
    let mounted = true;

    const tick = (now: number) => {
      if (!mounted) return;
      const pads = readRawGamepads();
      if (pads.length === 0) {
        setBrowserSnapshots([]);
        setUiRenderHz(null);
        rafId = 0;
        return;
      }

      setBrowserSnapshots(
        pads.map((pad) => ({
          key: `browser-${pad.index}`,
          source: 'browser',
          browserIndex: pad.index,
          id: pad.id,
          mapping: pad.mapping,
          connected: pad.connected,
          timestamp: pad.timestamp,
          buttons: pad.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
          axes: Array.from(pad.axes),
          hasVibration: Boolean(pad.vibrationActuator),
        }))
      );

      frameCount += 1;
      if (now - hzWindowStart >= 500) {
        setUiRenderHz(Math.round((frameCount * 1000) / (now - hzWindowStart)));
        frameCount = 0;
        hzWindowStart = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const handleChange = () => {
      const pads = readRawGamepads();
      if (pads.length === 0) {
        setBrowserSnapshots([]);
        setUiRenderHz(null);
        return;
      }
      if (!rafId) {
        frameCount = 0;
        hzWindowStart = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('gamepadconnected', handleChange);
    window.addEventListener('gamepaddisconnected', handleChange);
    handleChange();
    const timer = window.setInterval(() => {
      if (!rafId && readRawGamepads().length > 0) handleChange();
    }, 600);

    return () => {
      mounted = false;
      window.clearInterval(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', handleChange);
      window.removeEventListener('gamepaddisconnected', handleChange);
    };
  }, []);

  const unifiedControllers = useMemo<UnifiedControllerInput[]>(
    () => mergeControllerSources(nativeDevices, nativeStates, browserSnapshots),
    [nativeDevices, nativeStates, browserSnapshots]
  );

  const degradedNativeDevices = useMemo(
    () => nativeDevices.filter((d) => !d.readable),
    [nativeDevices]
  );

  const activePad = useMemo(() => {
    if (unifiedControllers.length === 0) return null;
    return unifiedControllers.find((c) => c.key === selectedKey) ?? unifiedControllers[0];
  }, [unifiedControllers, selectedKey]);

  const activeProfile = useMemo<ControllerProfile | null>(() => {
    if (!activePad) return null;
    if (activePad.nativeDevice) {
      const nd = activePad.nativeDevice;
      const protocol =
        nd.protocol === 'XInput' || nd.protocol === 'DirectInput' || nd.protocol === 'HID'
          ? nd.protocol
          : 'HID';
      return {
        modelId: nd.modelId as ControllerProfile['modelId'],
        modelName: nd.modelName,
        manufacturer: nd.manufacturer,
        family: nd.family as ControllerProfile['family'],
        vendorId: nd.vendorId,
        productId: nd.productId,
        protocol,
        protocolSource: 'windows-native',
        capabilities: {
          standardMapping: true,
          analogTriggers: nd.modelId !== 'switch-pro',
          rumble: nd.supportsRumble,
          independentMotors: nd.supportsIndependentMotors,
          batteryExposed: nd.battery.available,
          gyroExposed: false,
          touchpadExposed: false,
        },
      };
    }

    return identifyControllerProfile({
      id: activePad.id,
      mapping: activePad.mapping,
      buttonsCount: activePad.buttons.length,
      axesCount: activePad.axes.length,
      hasVibrationActuator: activePad.hasVibration,
    });
  }, [activePad]);

  // Handle disconnects cleanly without contaminating other devices
  useEffect(() => {
    const currentKeys = new Set<string>();
    for (const pad of unifiedControllers) {
      const prof = pad.nativeDevice
        ? identifyControllerProfile({
            id: pad.id,
            mapping: pad.mapping,
            buttonsCount: pad.buttons.length,
            axesCount: pad.axes.length,
            hasVibrationActuator: pad.hasVibration,
            nativeMatch: pad.nativeDevice,
          })
        : identifyControllerProfile({
            id: pad.id,
            mapping: pad.mapping,
            buttonsCount: pad.buttons.length,
            axesCount: pad.axes.length,
            hasVibrationActuator: pad.hasVibration,
          });
      currentKeys.add(managerRef.current.resolveAssociationKey(pad, prof));
    }

    for (const prevKey of prevConnectedKeysRef.current) {
      if (!currentKeys.has(prevKey)) {
        managerRef.current.handleDisconnect(prevKey);
      }
    }
    prevConnectedKeysRef.current = currentKeys;
  }, [unifiedControllers]);

  const activeSession = useMemo(() => {
    if (!activePad || !activeProfile) return null;
    return managerRef.current.selectDevice(activePad, activeProfile);
  }, [activePad?.key, activeProfile?.modelId]);

  useEffect(() => {
    if (!activePad || !activeSession) return;
    managerRef.current.ingestFrame(
      activeSession.associationKey,
      activePad,
      performance.now(),
      Date.now()
    );
  }, [activePad, activeSession]);

  const frequencyMetrics: FrequencyMetrics = useMemo(
    () => ({
      nativeEngineHz,
      uiRenderHz,
      note: runningInTauri
        ? 'Motor nativo mide recepción IPC en Rust; la tasa visual corresponde al refresco de pantalla y no al polling físico USB.'
        : 'En navegador la tasa medida corresponde al ciclo de renderizado (requestAnimationFrame), no al polling USB físico.',
    }),
    [nativeEngineHz, uiRenderHz, runningInTauri]
  );

  return {
    manager: managerRef.current,
    unifiedControllers,
    degradedNativeDevices,
    nativeDevices,
    connectivity,
    activePad,
    activeProfile,
    activeSession,
    selectedKey,
    setSelectedKey,
    scanning,
    scanFeedback,
    scanDevices,
    frequencyMetrics,
  };
}
