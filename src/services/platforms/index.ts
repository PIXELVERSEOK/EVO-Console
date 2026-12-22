import { EvoPlatform, PlatformMode } from '../../types/platform';
import { DEFAULT_LINUX_SERVICE_URL } from '../linuxBridge';
import { StorageLike } from '../storage';
import { DemoPlatformAdapter } from './demoPlatform';
import { LinuxPlatformAdapter } from './linuxPlatform';
import { WindowsCommandInvoker, WindowsPlatformAdapter } from './windowsPlatform';

export interface CreatePlatformOptions {
  linuxServiceUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  storage?: StorageLike | null;
  windowsInvokeImpl?: WindowsCommandInvoker;
}

export function createEvoPlatform(
  mode: PlatformMode,
  options: CreatePlatformOptions = {}
): EvoPlatform {
  if (mode === 'linux') {
    return new LinuxPlatformAdapter({
      endpointUrl: options.linuxServiceUrl ?? DEFAULT_LINUX_SERVICE_URL,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
      storage: options.storage,
    });
  }
  if (mode === 'windows') {
    return new WindowsPlatformAdapter({
      storage: options.storage,
      invokeImpl: options.windowsInvokeImpl,
    });
  }
  return new DemoPlatformAdapter(options.storage);
}

export { DemoPlatformAdapter } from './demoPlatform';
export { LinuxPlatformAdapter } from './linuxPlatform';
export { WindowsPlatformAdapter } from './windowsPlatform';
