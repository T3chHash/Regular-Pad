import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getActiveProfileId, getSettings, listProfiles, setActiveProfileId } from './db.js';

const execFileAsync = promisify(execFile);

export class ActiveWindowWatcher {
  private timer: NodeJS.Timeout | null = null;
  private lastProcess = '';
  private onSwitch: (profileId: string, processName: string) => void;

  constructor(onSwitch: (profileId: string, processName: string) => void) {
    this.onSwitch = onSwitch;
  }

  public start(): void {
    if (process.platform !== 'win32' || this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, 2000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    const settings = getSettings();
    if (!settings.autoSwitchEnabled) return;

    try {
      const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
$hwnd = [WinFg]::GetForegroundWindow()
[uint32]$fgPid = 0
[void][WinFg]::GetWindowThreadProcessId($hwnd, [ref]$fgPid)
if ($fgPid -gt 0) { (Get-Process -Id $fgPid -ErrorAction SilentlyContinue).ProcessName }
`;
      const encoded = Buffer.from(script, 'utf16le').toString('base64');
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
        windowsHide: true,
        timeout: 1800
      });
      const proc = stdout.trim().toLowerCase();
      if (!proc || proc === this.lastProcess) return;
      this.lastProcess = proc;

      const profiles = listProfiles();
      const matched = profiles.find((p) => {
        if (!p.autoSwitchApp) return false;
        const target = p.autoSwitchApp.trim().toLowerCase().replace(/\.exe$/, '');
        return target === proc;
      });

      if (matched && matched.id !== getActiveProfileId()) {
        setActiveProfileId(matched.id);
        this.onSwitch(matched.id, proc);
      }
    } catch {
      // ignore transient foreground window errors
    }
  }
}
