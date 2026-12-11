import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface UsbAdbDevice {
  serial: string;
  state: string;
  model?: string;
  reverseActive: boolean;
}

export interface UsbNetworkInterface {
  name: string;
  address: string;
}

function findAdbBinary(): string | null {
  const candidates = [
    'adb',
    path.join(
      process.env.LOCALAPPDATA ?? '',
      'Microsoft',
      'WinGet',
      'Packages',
      'Google.PlatformTools_Microsoft.Winget.Source_8wekyb3d8bbwe',
      'platform-tools',
      'adb.exe'
    ),
    path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    'C:\\platform-tools\\adb.exe'
  ];
  for (const c of candidates) {
    if (c === 'adb') continue;
    if (c && fs.existsSync(c)) return c;
  }
  return 'adb';
}

export function getUsbNetworkInterfaces(): UsbNetworkInterface[] {
  const nets = os.networkInterfaces();
  const list: UsbNetworkInterface[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (/rndis|usb|ethernet|mobile|tether/i.test(name) || net.address.startsWith('192.168.42.') || net.address.startsWith('172.20.10.')) {
          list.push({ name, address: net.address });
        }
      }
    }
  }
  return list;
}

export class UsbBridgeService {
  private timer: NodeJS.Timeout | null = null;
  private adbPath = findAdbBinary();
  private reversedSerials = new Set<string>();
  private portGetter: () => number;
  private onUpdate?: (devices: UsbAdbDevice[]) => void;

  constructor(portGetter: () => number, onUpdate?: (devices: UsbAdbDevice[]) => void) {
    this.portGetter = portGetter;
    this.onUpdate = onUpdate;
  }

  public start(): void {
    if (this.timer) return;
    void this.syncAll();
    this.timer = setInterval(() => {
      void this.syncAll();
    }, 4000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async listDevices(): Promise<{ adbAvailable: boolean; devices: UsbAdbDevice[]; usbInterfaces: UsbNetworkInterface[] }> {
    const usbInterfaces = getUsbNetworkInterfaces();
    if (!this.adbPath) {
      return { adbAvailable: false, devices: [], usbInterfaces };
    }
    try {
      const { stdout } = await execFileAsync(this.adbPath, ['devices', '-l'], { windowsHide: true, timeout: 4000 });
      const lines = stdout
        .split(/\r?\n/)
        .slice(1)
        .map((l) => l.trim())
        .filter(Boolean);
      const devices: UsbAdbDevice[] = [];
      for (const line of lines) {
        const parts = line.split(/\s+/);
        const serial = parts[0];
        const state = parts[1] ?? 'unknown';
        const modelMatch = line.match(/model:([^\s]+)/);
        devices.push({
          serial,
          state,
          model: modelMatch ? modelMatch[1].replace(/_/g, ' ') : undefined,
          reverseActive: this.reversedSerials.has(serial)
        });
      }
      return { adbAvailable: true, devices, usbInterfaces };
    } catch {
      return { adbAvailable: false, devices: [], usbInterfaces };
    }
  }

  public async enableReverse(serial?: string): Promise<{ ok: boolean; detail: string }> {
    if (!this.adbPath) {
      return { ok: false, detail: 'ADB platform-tools not found on PC.' };
    }
    const port = this.portGetter();
    const { devices } = await this.listDevices();
    const targets = serial ? devices.filter((d) => d.serial === serial) : devices.filter((d) => d.state === 'device');
    if (targets.length === 0) {
      return {
        ok: false,
        detail: 'No authorized USB Android device detected. Enable USB Debugging on your phone or use USB Tethering.'
      };
    }

    const results: string[] = [];
    for (const dev of targets) {
      if (dev.state !== 'device') continue;
      try {
        await execFileAsync(this.adbPath, ['-s', dev.serial, 'reverse', `tcp:${port}`, `tcp:${port}`], {
          windowsHide: true,
          timeout: 4000
        });
        this.reversedSerials.add(dev.serial);
        results.push(`${dev.model ?? dev.serial} -> 127.0.0.1:${port}`);
      } catch (err) {
        results.push(`${dev.serial} failed: ${err instanceof Error ? err.message : 'adb error'}`);
      }
    }
    return {
      ok: results.length > 0,
      detail: results.join('; ') || 'No devices bridged'
    };
  }

  private async syncAll(): Promise<void> {
    const info = await this.listDevices();
    if (!info.adbAvailable) return;
    const port = this.portGetter();
    let changed = false;
    for (const dev of info.devices) {
      if (dev.state === 'device' && !this.reversedSerials.has(dev.serial)) {
        try {
          await execFileAsync(this.adbPath!, ['-s', dev.serial, 'reverse', `tcp:${port}`, `tcp:${port}`], {
            windowsHide: true,
            timeout: 3000
          });
          this.reversedSerials.add(dev.serial);
          dev.reverseActive = true;
          changed = true;
        } catch {
          // ignore transient adb lock
        }
      }
    }
    // Cleanup disconnected serials
    for (const s of Array.from(this.reversedSerials)) {
      if (!info.devices.some((d) => d.serial === s && d.state === 'device')) {
        this.reversedSerials.delete(s);
        changed = true;
      }
    }
    if (changed && this.onUpdate) {
      this.onUpdate(info.devices);
    }
  }
}
