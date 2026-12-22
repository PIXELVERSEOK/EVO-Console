import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LinuxTelemetrySensors } from '../src/types/platform.ts';
import { safeReadDirSync, safeReadTextSync } from './fsUtils.ts';

export type GpuVendorId = 'intel' | 'amd' | 'nvidia' | 'unknown';

export interface DetectedGpuInfo {
  card: string;
  vendor: GpuVendorId;
  vendorHex: string;
  deviceHex: string | null;
  driver: string | null;
  tempC: number | null;
  usagePct: number | null;
  powerWatts: number | null;
  freqMhz: number | null;
  usageNote: string | null;
}

export interface DaemonHardwareSnapshot {
  osBase: string;
  platform: NodeJS.Platform;
  arch: string;
  kernelRelease: string;
  cpuModel: string | null;
  cpuLogicalCores: number;
  totalMemoryGb: number;
  freeMemoryGb: number;
  sensors: LinuxTelemetrySensors;
  gpus: DetectedGpuInfo[];
  sensorsAvailable: boolean;
  notes: string;
}

export interface CpuTickSample {
  idle: number;
  total: number;
  timestampMs: number;
}

export interface EnergyCounterSample {
  microJoules: number;
  timestampMs: number;
}

export class HardwareTelemetrySampler {
  private prevCpu: CpuTickSample | null = null;
  private prevEnergy = new Map<string, EnergyCounterSample>();

  public sampleCpuUsagePct(current: CpuTickSample, minWindowMs = 200): number | null {
    const prev = this.prevCpu;
    this.prevCpu = current;
    if (!prev) return null;
    const dt = current.timestampMs - prev.timestampMs;
    if (dt < minWindowMs) {
      // Keep baseline stable when polled too rapidly
      this.prevCpu = prev;
      return null;
    }
    const totalDelta = current.total - prev.total;
    const idleDelta = current.idle - prev.idle;
    if (totalDelta <= 0 || idleDelta < 0 || idleDelta > totalDelta) {
      return null;
    }
    const pct = ((totalDelta - idleDelta) / totalDelta) * 100;
    return Number(Math.max(0, Math.min(100, pct)).toFixed(1));
  }

  public sampleEnergyWatts(key: string, current: EnergyCounterSample, minWindowMs = 200): number | null {
    const prev = this.prevEnergy.get(key);
    this.prevEnergy.set(key, current);
    if (!prev) return null;
    const dtSec = (current.timestampMs - prev.timestampMs) / 1000;
    if (dtSec < minWindowMs / 1000) {
      this.prevEnergy.set(key, prev);
      return null;
    }
    const dj = current.microJoules - prev.microJoules;
    if (dj < 0) {
      // Counter wrapped around
      return null;
    }
    const watts = (dj / 1_000_000) / dtSec;
    return Number.isFinite(watts) && watts >= 0 && watts < 1000 ? Number(watts.toFixed(1)) : null;
  }
}

const defaultSampler = new HardwareTelemetrySampler();

function readOsCpuSample(timestampMs = Date.now()): CpuTickSample {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total, timestampMs };
}

function parseOsRelease(): string {
  if (process.platform !== 'linux') {
    return `${os.type()} ${os.release()} (${process.platform})`;
  }
  const content = safeReadTextSync('/etc/os-release');
  if (!content) return `Linux ${os.release()}`;
  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith('PRETTY_NAME=')) {
      const val = line.slice('PRETTY_NAME='.length).trim();
      return val.replace(/^["']|["']$/g, '') || `Linux ${os.release()}`;
    }
  }
  return `Linux ${os.release()}`;
}

function parseStrictInt(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const val = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(val) ? val : null;
}

function parseMilliTemp(raw: string | null): number | null {
  const milli = parseStrictInt(raw);
  if (milli === null || milli <= 0 || milli >= 150000) return null;
  return Number((milli / 1000).toFixed(1));
}

function parseMicroWatts(raw: string | null): number | null {
  const micro = parseStrictInt(raw);
  if (micro === null || micro <= 0 || micro >= 1_000_000_000) return null;
  return Number((micro / 1_000_000).toFixed(1));
}

function parsePercent(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const val = Number.parseFloat(trimmed);
  if (!Number.isFinite(val) || val < 0 || val > 100) return null;
  return Number(val.toFixed(1));
}

function parseFreqMhz(raw: string | null): number | null {
  const val = parseStrictInt(raw);
  if (val === null || val <= 0 || val > 10000) return null;
  return val;
}

function readDriverName(deviceDir: string): string | null {
  const driverPath = path.join(deviceDir, 'driver');
  try {
    const linkTarget = fs.readlinkSync(driverPath);
    return path.basename(linkTarget) || null;
  } catch {
    return null;
  }
}

function readVendorId(vendorHex: string): GpuVendorId {
  const lower = vendorHex.toLowerCase();
  if (lower === '0x8086') return 'intel';
  if (lower === '0x1002') return 'amd';
  if (lower === '0x10de') return 'nvidia';
  return 'unknown';
}

function readHwmonMetrics(
  hwmonDir: string,
  sampler: HardwareTelemetrySampler,
  nowMs: number
): { tempC: number | null; powerWatts: number | null; fanRpm: number | null } {
  const tempC = parseMilliTemp(safeReadTextSync(path.join(hwmonDir, 'temp1_input')));
  let powerWatts =
    parseMicroWatts(safeReadTextSync(path.join(hwmonDir, 'power1_average'))) ??
    parseMicroWatts(safeReadTextSync(path.join(hwmonDir, 'power1_input')));

  if (powerWatts === null) {
    const microJoules = parseStrictInt(safeReadTextSync(path.join(hwmonDir, 'energy1_input')));
    if (microJoules !== null && microJoules >= 0) {
      powerWatts = sampler.sampleEnergyWatts(hwmonDir, { microJoules, timestampMs: nowMs });
    }
  }

  let fanRpm: number | null = null;
  const rpm = parseStrictInt(safeReadTextSync(path.join(hwmonDir, 'fan1_input')));
  if (rpm !== null && rpm >= 0 && rpm < 20000) {
    fanRpm = rpm;
  }

  return { tempC, powerWatts, fanRpm };
}

function readCpuTempC(sysfsRoot: string): number | null {
  const hwmonRoot = path.join(sysfsRoot, 'class', 'hwmon');
  for (const entry of safeReadDirSync(hwmonRoot)) {
    const dir = path.join(hwmonRoot, entry.name);
    const name = safeReadTextSync(path.join(dir, 'name'))?.trim().toLowerCase() ?? '';
    if (name.includes('coretemp') || name.includes('k10temp') || name.includes('zenpower')) {
      const temp = parseMilliTemp(safeReadTextSync(path.join(dir, 'temp1_input')));
      if (temp !== null) return temp;
    }
  }
  return parseMilliTemp(safeReadTextSync(path.join(sysfsRoot, 'class', 'thermal', 'thermal_zone0', 'temp')));
}

function detectGpusFromSysfs(
  sysfsRoot: string,
  sampler: HardwareTelemetrySampler,
  nowMs: number
): { gpus: DetectedGpuInfo[]; firstFanRpm: number | null } {
  const drmRoot = path.join(sysfsRoot, 'class', 'drm');
  const gpus: DetectedGpuInfo[] = [];
  let firstFanRpm: number | null = null;

  const entries = safeReadDirSync(drmRoot)
    .filter((e) => /^card\d+$/.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const cardDir = path.join(drmRoot, entry.name);
    const deviceDir = path.join(cardDir, 'device');
    const vendorHex = safeReadTextSync(path.join(deviceDir, 'vendor'))?.trim() ?? '';
    if (!vendorHex) continue;

    const vendor = readVendorId(vendorHex);
    const deviceHex = safeReadTextSync(path.join(deviceDir, 'device'))?.trim() ?? null;
    const driver = readDriverName(deviceDir);

    let tempC: number | null = null;
    let powerWatts: number | null = null;

    // 1. Inspect nested DRM hwmon directory (preferred for i915, xe, amdgpu)
    const nestedHwmonRoot = path.join(deviceDir, 'hwmon');
    for (const hm of safeReadDirSync(nestedHwmonRoot)) {
      const metrics = readHwmonMetrics(path.join(nestedHwmonRoot, hm.name), sampler, nowMs);
      if (tempC === null) tempC = metrics.tempC;
      if (powerWatts === null) powerWatts = metrics.powerWatts;
      if (firstFanRpm === null) firstFanRpm = metrics.fanRpm;
    }

    // 2. Read direct sysfs utilization & frequency if driver exposes them
    let usagePct = parsePercent(safeReadTextSync(path.join(deviceDir, 'gpu_busy_percent')));
    let freqMhz: number | null = null;
    let usageNote: string | null = null;

    if (vendor === 'intel') {
      freqMhz =
        parseFreqMhz(safeReadTextSync(path.join(cardDir, 'gt_act_freq_mhz'))) ??
        parseFreqMhz(safeReadTextSync(path.join(cardDir, 'gt_cur_freq_mhz'))) ??
        parseFreqMhz(safeReadTextSync(path.join(deviceDir, 'gt', 'gt0', 'rps_act_freq_mhz')));
      if (usagePct === null) {
        usagePct = parsePercent(safeReadTextSync(path.join(deviceDir, 'gt', 'gt0', 'busy_percent')));
      }
      if (usagePct === null) {
        usageNote =
          'Intel i915/xe no expone gpu_busy_percent estándar en sysfs sin permisos perf/DRM adicionales.';
      }
    }

    gpus.push({
      card: entry.name,
      vendor,
      vendorHex,
      deviceHex,
      driver,
      tempC,
      usagePct,
      powerWatts,
      freqMhz,
      usageNote,
    });
  }

  // Fallback scan across /sys/class/hwmon for GPU & fan metrics when not nested under DRM card
  const hwmonRoot = path.join(sysfsRoot, 'class', 'hwmon');
  for (const entry of safeReadDirSync(hwmonRoot)) {
    const dir = path.join(hwmonRoot, entry.name);
    const name = safeReadTextSync(path.join(dir, 'name'))?.trim().toLowerCase() ?? '';
    const metrics = readHwmonMetrics(dir, sampler, nowMs);
    if (firstFanRpm === null && metrics.fanRpm !== null) {
      firstFanRpm = metrics.fanRpm;
    }
    const isIntelGpuHwmon = name === 'i915' || name === 'xe';
    const isAmdGpuHwmon = name.includes('amdgpu') || name.includes('radeon');
    const isNvidiaHwmon = name.includes('nouveau');
    if (isIntelGpuHwmon || isAmdGpuHwmon || isNvidiaHwmon) {
      const targetVendor: GpuVendorId = isIntelGpuHwmon
        ? 'intel'
        : isAmdGpuHwmon
        ? 'amd'
        : 'nvidia';
      const existing = gpus.find((g) => g.vendor === targetVendor);
      if (existing) {
        if (existing.tempC === null) existing.tempC = metrics.tempC;
        if (existing.powerWatts === null) existing.powerWatts = metrics.powerWatts;
      } else {
        gpus.push({
          card: name,
          vendor: targetVendor,
          vendorHex: isIntelGpuHwmon ? '0x8086' : isAmdGpuHwmon ? '0x1002' : '0x10de',
          deviceHex: null,
          driver: name,
          tempC: metrics.tempC,
          usagePct: null,
          powerWatts: metrics.powerWatts,
          freqMhz: null,
          usageNote: isIntelGpuHwmon
            ? 'Sensor hwmon Intel detectado; utilización % requiere perf/intel_gpu_top si no hay archivo sysfs.'
            : null,
        });
      }
    }
  }

  return { gpus, firstFanRpm };
}

export interface ProbeHardwareOptions {
  sysfsRoot?: string;
  sampler?: HardwareTelemetrySampler;
  cpuSample?: CpuTickSample;
  nowMs?: number;
  forceLinuxProbe?: boolean;
}

export function probeSystemHardwareWithOptions(options?: ProbeHardwareOptions): DaemonHardwareSnapshot {
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || null;
  const totalMemoryGb = Number((os.totalmem() / (1024 * 1024 * 1024)).toFixed(2));
  const freeMemoryGb = Number((os.freemem() / (1024 * 1024 * 1024)).toFixed(2));
  const sampler = options?.sampler ?? defaultSampler;
  const nowMs = options?.nowMs ?? Date.now();
  const sysfsRoot = options?.sysfsRoot ?? '/sys';
  const inspectSysfs = options?.forceLinuxProbe ?? process.platform === 'linux';

  const cpuUsagePct = sampler.sampleCpuUsagePct(options?.cpuSample ?? readOsCpuSample(nowMs));
  const cpuTempC = inspectSysfs ? readCpuTempC(sysfsRoot) : null;
  const { gpus, firstFanRpm } = inspectSysfs
    ? detectGpusFromSysfs(sysfsRoot, sampler, nowMs)
    : { gpus: [], firstFanRpm: null };

  const primaryGpu = gpus.find((g) => g.tempC !== null || g.usagePct !== null || g.powerWatts !== null) ?? gpus[0] ?? null;

  const sensors: LinuxTelemetrySensors = {
    cpuTempC,
    gpuTempC: primaryGpu?.tempC ?? null,
    cpuUsagePct,
    gpuUsagePct: primaryGpu?.usagePct ?? null,
    powerTdpWatts: primaryGpu?.powerWatts ?? null,
    fanRpm: firstFanRpm,
  };
  const sensorsAvailable = Object.values(sensors).some((v) => v !== null);

  let notes: string;
  if (sensorsAvailable) {
    const gpuSummary = primaryGpu
      ? ` GPU principal: ${primaryGpu.vendor.toUpperCase()} (${primaryGpu.driver ?? primaryGpu.card}).`
      : '';
    notes = `Sensores y muestreo leídos directamente de sysfs/DRM/OS.${gpuSummary}`;
  } else if (inspectSysfs) {
    notes = 'No se detectaron sensores térmicos/ventilador activos en sysfs/DRM/hwmon (muestreo CPU requiere 2 lecturas separadas por ≥200 ms).';
  } else {
    notes = 'Telemetría sysfs/DRM/hwmon disponible únicamente en Linux.';
  }

  return {
    osBase: parseOsRelease(),
    platform: process.platform,
    arch: process.arch,
    kernelRelease: os.release(),
    cpuModel,
    cpuLogicalCores: cpus.length,
    totalMemoryGb,
    freeMemoryGb,
    sensors,
    gpus,
    sensorsAvailable,
    notes,
  };
}

export function probeSystemHardware(): DaemonHardwareSnapshot {
  return probeSystemHardwareWithOptions();
}
