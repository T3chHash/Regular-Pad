import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getSettings, listMacros, listSounds } from './db.js';
import { callObsWebSocket } from './obsClient.js';
import { runPluginAction } from './plugins.js';
import type { ActionSpec } from './types.js';

const execFileAsync = promisify(execFile);

const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'spotify:', 'steam:', 'discord:', 'ms-settings:']);

type SoundBroadcaster = (event: string, payload: unknown) => void;
let soundBroadcaster: SoundBroadcaster | null = null;

export function registerSoundBroadcaster(fn: SoundBroadcaster): void {
  soundBroadcaster = fn;
}

function runPowerShell(script: string): Promise<string> {
  return execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 10000
  }).then((r) => r.stdout.trim());
}

function sendVirtualKey(vkCode: number): Promise<string> {
  const script = `
$sig = '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);'
$type = Add-Type -MemberDefinition $sig -Name "Win32Key" -Namespace Win32 -PassThru
$type::keybd_event(${vkCode}, 0, 0, [UIntPtr]::Zero)
$type::keybd_event(${vkCode}, 0, 2, [UIntPtr]::Zero)
`;
  return runPowerShell(script);
}

const VK_MAP: Record<string, number> = {
  CTRL: 0x11,
  CONTROL: 0x11,
  ALT: 0x12,
  SHIFT: 0x10,
  WIN: 0x5b,
  LWIN: 0x5b,
  ENTER: 0x0d,
  RETURN: 0x0d,
  ESC: 0x1b,
  ESCAPE: 0x1b,
  TAB: 0x09,
  SPACE: 0x20,
  BACKSPACE: 0x08,
  DELETE: 0x2e,
  DEL: 0x2e,
  INSERT: 0x2d,
  HOME: 0x24,
  END: 0x23,
  PAGEUP: 0x21,
  PAGEDOWN: 0x22,
  UP: 0x26,
  DOWN: 0x28,
  LEFT: 0x25,
  RIGHT: 0x27,
  PRINTSCREEN: 0x2c
};

function resolveVkCode(token: string): number | null {
  const up = token.toUpperCase().trim();
  if (VK_MAP[up]) return VK_MAP[up];
  if (/^F([1-9]|1[0-2])$/.test(up)) {
    const n = Number(up.slice(1));
    return 0x6f + n;
  }
  if (/^[A-Z0-9]$/.test(up)) {
    return up.charCodeAt(0);
  }
  return null;
}

function sendKeyCombo(combo: string): Promise<string> {
  const parts = combo
    .toUpperCase()
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  const codes = parts.map(resolveVkCode).filter((c): c is number => c !== null);
  if (codes.length === 0) {
    throw new Error(`Unrecognized key combo: ${combo}`);
  }
  const downs = codes.map((c) => `$type::keybd_event(${c}, 0, 0, [UIntPtr]::Zero)`).join('\n');
  const ups = [...codes].reverse().map((c) => `$type::keybd_event(${c}, 0, 2, [UIntPtr]::Zero)`).join('\n');

  const script = `
$sig = '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);'
$type = Add-Type -MemberDefinition $sig -Name "Win32Combo" -Namespace Win32 -PassThru
${downs}
Start-Sleep -Milliseconds 30
${ups}
`;
  return runPowerShell(script);
}

export async function isProcessRunning(exeName: string): Promise<boolean> {
  const clean = exeName.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!clean) return false;
  try {
    const { stdout } = await execFileAsync('tasklist', ['/FI', `IMAGENAME eq ${clean}`, '/NH'], {
      windowsHide: true,
      timeout: 4000
    });
    return stdout.toLowerCase().includes(clean.toLowerCase());
  } catch {
    return false;
  }
}

export interface AudioDeviceInfo {
  name: string;
  status: string;
  isVirtualMic: boolean;
}

export async function listAudioDevices(): Promise<{
  devices: AudioDeviceInfo[];
  virtualMicDetected: boolean;
  guidance: string;
}> {
  if (process.platform !== 'win32') {
    return {
      devices: [],
      virtualMicDetected: false,
      guidance: 'Audio device enumeration requires Windows.'
    };
  }
  try {
    const out = await runPowerShell(
      `Get-CimInstance Win32_SoundDevice | Select-Object Name, Status | ConvertTo-Json -Compress`
    );
    const parsed = out ? JSON.parse(out) : [];
    const list: Array<{ Name?: string; Status?: string }> = Array.isArray(parsed) ? parsed : [parsed];
    const virtualRegex = /(vb-audio|virtual cable|voicemeeter|sonar|wave link|virtual audio)/i;
    const devices: AudioDeviceInfo[] = list
      .filter((d) => d?.Name)
      .map((d) => ({
        name: String(d.Name),
        status: String(d.Status ?? 'OK'),
        isVirtualMic: virtualRegex.test(String(d.Name))
      }));
    const virtualMicDetected = devices.some((d) => d.isVirtualMic);
    return {
      devices,
      virtualMicDetected,
      guidance: virtualMicDetected
        ? 'Compatible virtual audio device detected. Select it in Soundboard Output and choose its Cable Output as your Discord/OBS microphone.'
        : 'No virtual microphone cable detected. To route Soundboard clips into Discord mic input, install VB-Audio Virtual Cable (vb-audio.com) or VoiceMeeter, then pick it as the Soundboard output device.'
    };
  } catch (err) {
    return {
      devices: [],
      virtualMicDetected: false,
      guidance: err instanceof Error ? err.message : 'Unable to query Windows audio devices.'
    };
  }
}

export async function executeAction(action: ActionSpec, depth = 0): Promise<{ ok: boolean; detail?: string }> {
  if (depth > 5) {
    return { ok: false, detail: 'Macro recursion limit exceeded' };
  }
  const { type, params } = action;

  switch (type) {
    case 'volume_up': {
      const steps = Math.min(Math.max(Math.round(Number(params.step ?? 2) / 2), 1), 10);
      for (let i = 0; i < steps; i++) await sendVirtualKey(0xaf);
      return { ok: true, detail: 'Volume increased' };
    }
    case 'volume_down': {
      const steps = Math.min(Math.max(Math.round(Number(params.step ?? 2) / 2), 1), 10);
      for (let i = 0; i < steps; i++) await sendVirtualKey(0xae);
      return { ok: true, detail: 'Volume decreased' };
    }
    case 'volume_mute': {
      await sendVirtualKey(0xad);
      return { ok: true, detail: 'Audio mute toggled' };
    }
    case 'media_play_pause': {
      await sendVirtualKey(0xb3);
      return { ok: true, detail: 'Media play/pause toggled' };
    }
    case 'media_next': {
      await sendVirtualKey(0xb0);
      return { ok: true, detail: 'Next track' };
    }
    case 'media_prev': {
      await sendVirtualKey(0xb1);
      return { ok: true, detail: 'Previous track' };
    }
    case 'media_stop': {
      await sendVirtualKey(0xb2);
      return { ok: true, detail: 'Media stopped' };
    }
    case 'lock_pc': {
      await execFileAsync('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true });
      return { ok: true, detail: 'Workstation locked' };
    }
    case 'sleep_pc': {
      await execFileAsync('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'], { windowsHide: true });
      return { ok: true, detail: 'PC entering sleep' };
    }
    case 'restart_pc': {
      await execFileAsync('shutdown.exe', ['/r', '/t', '5'], { windowsHide: true });
      return { ok: true, detail: 'PC restarting in 5 seconds' };
    }
    case 'shutdown_pc': {
      await execFileAsync('shutdown.exe', ['/s', '/t', '5'], { windowsHide: true });
      return { ok: true, detail: 'PC shutting down in 5 seconds' };
    }
    case 'screenshot': {
      const shotsDir = path.join(os.homedir(), 'Pictures', 'RegularPad');
      if (!fs.existsSync(shotsDir)) fs.mkdirSync(shotsDir, { recursive: true });
      const file = path.join(shotsDir, `shot-${Date.now()}.png`);
      const escaped = file.replace(/'/g, "''");
      await runPowerShell(`
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('${escaped}', [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
`);
      return { ok: true, detail: `Saved screenshot: ${file}` };
    }
    case 'open_win_settings': {
      const page = String(params.page ?? 'ms-settings:').trim();
      if (!page.startsWith('ms-settings:')) {
        return { ok: false, detail: 'Settings URI must start with ms-settings:' };
      }
      spawn('cmd.exe', ['/c', 'start', '', page], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      return { ok: true, detail: `Opened ${page}` };
    }
    case 'open_app': {
      const target = String(params.target ?? '').trim();
      if (!target) return { ok: false, detail: 'Missing application target' };
      if (/[&|;<>`$\n\r]/.test(target)) {
        return { ok: false, detail: 'Blocked unsafe characters in target path' };
      }
      const args = typeof params.args === 'string' && params.args.trim() ? [params.args.trim()] : [];
      spawn('cmd.exe', ['/c', 'start', '', target, ...args], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      }).unref();
      return { ok: true, detail: `Launched ${target}` };
    }
    case 'close_app': {
      const proc = String(params.target ?? '').trim().replace(/[^a-zA-Z0-9._-]/g, '');
      if (!proc) return { ok: false, detail: 'Missing process name (e.g. notepad.exe)' };
      const exe = proc.toLowerCase().endsWith('.exe') ? proc : `${proc}.exe`;
      await execFileAsync('taskkill.exe', ['/IM', exe, '/F'], { windowsHide: true });
      return { ok: true, detail: `Closed ${exe}` };
    }
    case 'open_file':
    case 'open_folder': {
      const target = String(params.path ?? params.target ?? '').trim();
      if (!target || /[&|;<>`$\n\r]/.test(target)) {
        return { ok: false, detail: 'Invalid file or folder path' };
      }
      if (!fs.existsSync(target)) {
        return { ok: false, detail: `Path does not exist: ${target}` };
      }
      spawn('explorer.exe', [target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      return { ok: true, detail: `Opened ${target}` };
    }
    case 'launch_steam_game': {
      const appId = String(params.appId ?? '').replace(/[^0-9]/g, '');
      if (!appId) return { ok: false, detail: 'Missing Steam numeric AppID' };
      const uri = `steam://rungameid/${appId}`;
      spawn('cmd.exe', ['/c', 'start', '', uri], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      return { ok: true, detail: `Launching Steam game ${appId}` };
    }
    case 'open_url': {
      const rawUrl = String(params.url ?? '').trim();
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return { ok: false, detail: 'Invalid URL' };
      }
      if (!ALLOWED_URL_PROTOCOLS.has(parsed.protocol)) {
        return { ok: false, detail: `Blocked protocol: ${parsed.protocol}` };
      }
      const browser = String(params.browser ?? 'default').toLowerCase();
      if (browser === 'chrome') {
        spawn('cmd.exe', ['/c', 'start', '', 'chrome', rawUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      } else if (browser === 'msedge' || browser === 'edge') {
        spawn('cmd.exe', ['/c', 'start', '', 'msedge', rawUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      } else if (browser === 'firefox') {
        spawn('cmd.exe', ['/c', 'start', '', 'firefox', rawUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      } else {
        spawn('cmd.exe', ['/c', 'start', '', rawUrl], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      }
      return { ok: true, detail: `Opened ${rawUrl}` };
    }
    case 'hotkey': {
      const keys = String(params.keys ?? '').trim();
      if (!keys) return { ok: false, detail: 'Missing hotkey combination' };
      await sendKeyCombo(keys);
      return { ok: true, detail: `Sent hotkey ${keys}` };
    }
    case 'type_text': {
      const text = String(params.text ?? '');
      if (!text) return { ok: false, detail: 'Empty text' };
      const escaped = text
        .replace(/[+^%~(){}]/g, '{$&}')
        .replace(/'/g, "''");
      await runPowerShell(`$ws = New-Object -ComObject WScript.Shell; $ws.SendKeys('${escaped}')`);
      return { ok: true, detail: 'Typed text' };
    }
    case 'soundboard_play': {
      const soundId = String(params.soundId ?? '').trim();
      const sounds = listSounds();
      const found = soundId ? sounds.find((s) => s.id === soundId) : undefined;
      const filePath = String(found?.filePath ?? params.filePath ?? '').trim();
      const volume = found?.volume ?? Number(params.volume ?? 0.85);
      const loop = Boolean(found?.loop ?? params.loop ?? false);
      const outputDevice = found?.outputDevice ?? (params.outputDevice ? String(params.outputDevice) : undefined);

      if (!filePath) return { ok: false, detail: 'Missing audio file path' };
      if (soundBroadcaster) {
        soundBroadcaster('sound:play', {
          soundId: found?.id ?? soundId,
          filePath,
          volume,
          loop,
          outputDevice
        });
      }
      // Also support headless WAV fallback if no WebSocket audio host is attached
      if (filePath.toLowerCase().endsWith('.wav') && fs.existsSync(filePath) && !soundBroadcaster) {
        const escaped = filePath.replace(/'/g, "''");
        await runPowerShell(`(New-Object Media.SoundPlayer '${escaped}').Play()`);
      }
      return { ok: true, detail: `Playing ${found?.name ?? path.basename(filePath)}` };
    }
    case 'soundboard_stop': {
      if (soundBroadcaster) {
        soundBroadcaster('sound:stop', {});
      }
      return { ok: true, detail: 'Stopped soundboard playback' };
    }
    case 'obs_toggle_record':
    case 'obs_toggle_stream':
    case 'obs_set_scene':
    case 'obs_toggle_mute': {
      const settings = getSettings();
      const reqMap: Record<string, string> = {
        obs_toggle_record: 'ToggleRecord',
        obs_toggle_stream: 'ToggleStream',
        obs_set_scene: 'SetCurrentProgramScene',
        obs_toggle_mute: 'ToggleInputMute'
      };
      const reqData: Record<string, unknown> = {};
      if (type === 'obs_set_scene') reqData.sceneName = String(params.sceneName ?? '');
      if (type === 'obs_toggle_mute') reqData.inputName = String(params.inputName ?? 'Mic/Aux');
      return callObsWebSocket({
        host: settings.obsHost,
        port: settings.obsPort,
        password: settings.obsPassword,
        requestType: reqMap[type],
        requestData: reqData
      });
    }
    case 'run_macro': {
      const macroId = String(params.macroId ?? '').trim();
      const macro = listMacros().find((m) => m.id === macroId);
      if (!macro) return { ok: false, detail: `Macro not found: ${macroId}` };
      let executed = 0;
      for (const step of macro.steps) {
        if (!step.enabled) continue;
        if (step.type === 'delay') {
          const ms = Math.min(Math.max(Number(step.delayMs ?? 500), 50), 30000);
          await new Promise((r) => setTimeout(r, ms));
          executed++;
        } else if (step.type === 'condition' && step.condition) {
          const running = await isProcessRunning(step.condition.target);
          const match =
            step.condition.kind === 'process_running' ? running : !running;
          if (match && step.condition.thenAction) {
            await executeAction(step.condition.thenAction, depth + 1);
            executed++;
          }
        } else if (step.type === 'action' && step.action) {
          await executeAction(step.action, depth + 1);
          executed++;
        }
      }
      return { ok: true, detail: `Macro "${macro.name}" ran (${executed} steps)` };
    }
    case 'custom_command': {
      const exe = String(params.executable ?? '').trim();
      const rawArgs = String(params.args ?? '').trim();
      if (!exe) return { ok: false, detail: 'Missing executable path' };
      if (/[&|;<>`$\n\r]/.test(exe) || /[&|;<>`$\n\r]/.test(rawArgs)) {
        return { ok: false, detail: 'Blocked unsafe shell metacharacters in custom command' };
      }
      const args = rawArgs ? rawArgs.split(/\s+/) : [];
      const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      return { ok: true, detail: `Executed ${exe}` };
    }
    case 'plugin_action': {
      const pluginId = String(params.pluginId ?? '').trim();
      const actionId = String(params.actionId ?? '').trim();
      if (!pluginId || !actionId) return { ok: false, detail: 'Missing pluginId or actionId' };
      return runPluginAction(pluginId, actionId, (params.pluginParams as Record<string, unknown>) ?? {});
    }
    case 'delay': {
      const ms = Math.min(Math.max(Number(params.ms ?? 500), 50), 30000);
      await new Promise((r) => setTimeout(r, ms));
      return { ok: true, detail: `Waited ${ms}ms` };
    }
    default:
      return { ok: false, detail: `Unsupported action type: ${type}` };
  }
}
