import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import readline from 'node:readline';
import type { HotkeyBinding } from './types.js';

export interface HotkeyConflict {
  combo: string;
  bindingIds: string[];
  labels: string[];
}

export function normalizeCombo(combo: string): string {
  const parts = combo
    .toUpperCase()
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  const modifiers: string[] = [];
  const keys: string[] = [];
  for (const p of parts) {
    if (p === 'CONTROL' || p === 'CTRL') {
      if (!modifiers.includes('CTRL')) modifiers.push('CTRL');
    } else if (p === 'ALT' || p === 'MENU') {
      if (!modifiers.includes('ALT')) modifiers.push('ALT');
    } else if (p === 'SHIFT') {
      if (!modifiers.includes('SHIFT')) modifiers.push('SHIFT');
    } else if (p === 'WIN' || p === 'LWIN' || p === 'RWIN') {
      if (!modifiers.includes('WIN')) modifiers.push('WIN');
    } else {
      keys.push(p);
    }
  }
  const order = ['CTRL', 'ALT', 'SHIFT', 'WIN'];
  modifiers.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return [...modifiers, ...keys].join('+');
}

export function detectHotkeyConflicts(bindings: HotkeyBinding[]): HotkeyConflict[] {
  const byCombo = new Map<string, HotkeyBinding[]>();
  for (const b of bindings) {
    if (!b.enabled || !b.combo.trim()) continue;
    const norm = normalizeCombo(b.combo);
    const list = byCombo.get(norm) ?? [];
    list.push(b);
    byCombo.set(norm, list);
  }
  const conflicts: HotkeyConflict[] = [];
  for (const [combo, list] of byCombo.entries()) {
    if (list.length > 1) {
      conflicts.push({
        combo,
        bindingIds: list.map((b) => b.id),
        labels: list.map((b) => b.label)
      });
    }
  }
  return conflicts;
}

const KEY_TO_VK: Record<string, number> = {
  UP: 0x26,
  DOWN: 0x28,
  LEFT: 0x25,
  RIGHT: 0x27,
  ENTER: 0x0d,
  RETURN: 0x0d,
  ESC: 0x1b,
  ESCAPE: 0x1b,
  SPACE: 0x20,
  TAB: 0x09,
  BACKSPACE: 0x08,
  DELETE: 0x2e,
  INSERT: 0x2d,
  HOME: 0x24,
  END: 0x23,
  PAGEUP: 0x21,
  PAGEDOWN: 0x22
};

function keyNameToVk(name: string): number | null {
  const up = name.toUpperCase();
  if (KEY_TO_VK[up]) return KEY_TO_VK[up];
  if (/^F([1-9]|1[0-2])$/.test(up)) return 0x6f + Number(up.slice(1));
  if (/^[A-Z0-9]$/.test(up)) return up.charCodeAt(0);
  return null;
}

export class GlobalHotkeyService {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private bindings: HotkeyBinding[] = [];
  private onTrigger: (binding: HotkeyBinding, phase: 'down' | 'up') => void;
  private lastFire = new Map<string, number>();

  constructor(onTrigger: (binding: HotkeyBinding, phase: 'down' | 'up') => void) {
    this.onTrigger = onTrigger;
  }

  public updateBindings(bindings: HotkeyBinding[]): void {
    this.bindings = bindings.filter((b) => b.enabled && b.combo.trim().length > 0);
    if (process.platform === 'win32') {
      this.restartHook();
    }
  }

  public stop(): void {
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
    }
  }

  private restartHook(): void {
    this.stop();
    const active = this.bindings
      .map((b) => {
        const norm = normalizeCombo(b.combo);
        const parts = norm.split('+');
        const mainKey = parts.find((p) => !['CTRL', 'ALT', 'SHIFT', 'WIN'].includes(p));
        const vk = mainKey ? keyNameToVk(mainKey) : null;
        if (!vk) return null;
        return {
          id: b.id,
          combo: norm,
          vk,
          ctrl: parts.includes('CTRL'),
          alt: parts.includes('ALT'),
          shift: parts.includes('SHIFT'),
          win: parts.includes('WIN')
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (active.length === 0) return;

    const specsJson = JSON.stringify(active).replace(/'/g, "''");

    // Passive WH_KEYBOARD_LL watcher: always forwards events via CallNextHookEx, never intercepts typing
    const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$specs = '${specsJson}' | ConvertFrom-Json
$code = @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public class PassiveHook {
    public delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
    private const int WH_KEYBOARD_LL = 13;
    private const int WM_KEYDOWN = 0x0100;
    private const int WM_SYSKEYDOWN = 0x0104;
    private const int WM_KEYUP = 0x0101;
    private const int WM_SYSKEYUP = 0x0105;

    [DllImport("user32.dll")] private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);
    [DllImport("user32.dll")] private static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("user32.dll")] private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll")] private static extern IntPtr GetModuleHandle(string lpModuleName);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int vKey);

    private static IntPtr _hookID = IntPtr.Zero;
    private static LowLevelKeyboardProc _proc = HookCallback;
    public static Action<int, bool, bool, bool, bool, string> OnKey;

    public static void Start() {
        using (var curProcess = Process.GetCurrentProcess())
        using (var curModule = curProcess.MainModule) {
            _hookID = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, GetModuleHandle(curModule.ModuleName), 0);
        }
        Application.Run();
        if (_hookID != IntPtr.Zero) UnhookWindowsHookEx(_hookID);
    }

    private static bool IsDown(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

    private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
        if (nCode >= 0) {
            int msg = wParam.ToInt32();
            bool isDown = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN);
            bool isUp = (msg == WM_KEYUP || msg == WM_SYSKEYUP);
            if (isDown || isUp) {
                int vkCode = Marshal.ReadInt32(lParam);
                bool ctrl = IsDown(0x11);
                bool alt = IsDown(0x12);
                bool shift = IsDown(0x10);
                bool win = IsDown(0x5B) || IsDown(0x5C);
                if (OnKey != null) OnKey(vkCode, ctrl, alt, shift, win, isDown ? "down" : "up");
            }
        }
        return CallNextHookEx(_hookID, nCode, wParam, lParam);
    }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms
[PassiveHook]::OnKey = {
    param($vk, $ctrl, $alt, $shift, $win, $phase)
    foreach ($s in $specs) {
        if ($s.vk -eq $vk -and $s.ctrl -eq $ctrl -and $s.alt -eq $alt -and $s.shift -eq $shift -and $s.win -eq $win) {
            [Console]::Out.WriteLine(($s.id + "|" + $phase))
            [Console]::Out.Flush()
        }
    }
}
[PassiveHook]::Start()
`;

    try {
      const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
      this.proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
        windowsHide: true
      });
      const rl = readline.createInterface({ input: this.proc.stdout });
      rl.on('line', (line) => {
        const [id, phaseRaw] = line.trim().split('|');
        const phase = phaseRaw === 'up' ? 'up' : 'down';
        const binding = this.bindings.find((b) => b.id === id);
        if (!binding) return;

        if (phase === 'down' && binding.triggerOnPress === false) return;
        if (phase === 'up' && !binding.triggerOnRelease) return;

        const now = Date.now();
        const key = `${id}:${phase}`;
        if (now - (this.lastFire.get(key) ?? 0) < 250) return;
        this.lastFire.set(key, now);
        this.onTrigger(binding, phase);
      });
      this.proc.on('error', () => {
        this.proc = null;
      });
    } catch {
      this.proc = null;
    }
  }
}
