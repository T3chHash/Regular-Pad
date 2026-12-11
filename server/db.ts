import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AiChatMessage,
  AppSettings,
  ExecutionLog,
  HotkeyBinding,
  Integration,
  Macro,
  PairedDevice,
  Profile,
  SoundItem
} from './types.js';

export const DATA_DIR = process.env.REGULAR_PAD_DATA_DIR
  ? path.resolve(process.env.REGULAR_PAD_DATA_DIR)
  : path.resolve(process.cwd(), 'data');

export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'regular-pad.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS kv_store (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    data TEXT NOT NULL,
    last_seen TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS execution_logs (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    source TEXT NOT NULL,
    device_id TEXT,
    action_type TEXT NOT NULL,
    label TEXT NOT NULL,
    status TEXT NOT NULL,
    detail TEXT
  );
`);

function getKV<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM kv_store WHERE key = ?').get(key) as { value: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

function setKV<T>(key: string, value: T): void {
  db.prepare('INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)').run(key, JSON.stringify(value));
}

export const defaultSettings: AppSettings = {
  language: 'en',
  theme: 'crimson-obsidian',
  serverPort: 4747,
  autoStart: false,
  minimizeToTray: true,
  autoSwitchEnabled: true,
  onboardingCompleted: false,
  obsHost: '127.0.0.1',
  obsPort: 4455,
  obsPassword: '',
  aiProvider: 'gemini',
  aiModel: 'gemini-2.5-flash',
  aiApiKey: '',
  aiBaseUrl: 'http://localhost:11434'
};

export function getSettings(): AppSettings {
  return { ...defaultSettings, ...getKV<Partial<AppSettings>>('settings', {}) };
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...getSettings(), ...patch };
  setKV('settings', next);
  return next;
}

export function getActiveProfileId(): string {
  return getKV<string>('activeProfileId', 'profile-general');
}

export function setActiveProfileId(id: string): void {
  setKV('activeProfileId', id);
}

export function listProfiles(): Profile[] {
  const rows = db.prepare('SELECT data FROM profiles ORDER BY updated_at DESC').all() as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as Profile);
}

export function getProfile(id: string): Profile | null {
  const row = db.prepare('SELECT data FROM profiles WHERE id = ?').get(id) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Profile) : null;
}

export function saveProfile(profile: Profile): Profile {
  const updated = { ...profile, updatedAt: new Date().toISOString() };
  db.prepare('INSERT OR REPLACE INTO profiles (id, name, data, updated_at) VALUES (?, ?, ?, ?)').run(
    updated.id,
    updated.name,
    JSON.stringify(updated),
    updated.updatedAt
  );
  return updated;
}

export function deleteProfile(id: string): void {
  db.prepare('DELETE FROM profiles WHERE id = ?').run(id);
}

export function listMacros(): Macro[] {
  return getKV<Macro[]>('macros', []);
}

export function saveMacros(macros: Macro[]): void {
  setKV('macros', macros);
}

export function listSounds(): SoundItem[] {
  return getKV<SoundItem[]>('sounds', []);
}

export function saveSounds(sounds: SoundItem[]): void {
  setKV('sounds', sounds);
}

export function listIntegrations(): Integration[] {
  return getKV<Integration[]>('integrations', []);
}

export function saveIntegrations(integrations: Integration[]): void {
  setKV('integrations', integrations);
}

export function listHotkeys(): HotkeyBinding[] {
  return getKV<HotkeyBinding[]>('hotkeys', []);
}

export function saveHotkeys(hotkeys: HotkeyBinding[]): void {
  setKV('hotkeys', hotkeys);
}

export function listAiHistory(): AiChatMessage[] {
  return getKV<AiChatMessage[]>('aiHistory', []);
}

export function saveAiHistory(messages: AiChatMessage[]): void {
  setKV('aiHistory', messages.slice(-100));
}

export interface PluginPersistedState {
  enabled: boolean;
  config: Record<string, unknown>;
}

export function getPluginStates(): Record<string, PluginPersistedState> {
  return getKV<Record<string, PluginPersistedState>>('pluginStates', {});
}

export function savePluginStates(states: Record<string, PluginPersistedState>): void {
  setKV('pluginStates', states);
}

export function listDevices(): PairedDevice[] {
  const rows = db.prepare('SELECT data FROM devices ORDER BY last_seen DESC').all() as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as PairedDevice);
}

export function getDeviceByToken(token: string): PairedDevice | null {
  if (!token) return null;
  const row = db.prepare('SELECT data FROM devices WHERE token = ?').get(token) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as PairedDevice) : null;
}

export function getDeviceById(id: string): PairedDevice | null {
  const row = db.prepare('SELECT data FROM devices WHERE id = ?').get(id) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as PairedDevice) : null;
}

export function saveDevice(device: PairedDevice): void {
  db.prepare('INSERT OR REPLACE INTO devices (id, name, token, data, last_seen) VALUES (?, ?, ?, ?, ?)').run(
    device.id,
    device.name,
    device.token,
    JSON.stringify(device),
    device.lastSeen
  );
}

export function deleteDevice(id: string): void {
  db.prepare('DELETE FROM devices WHERE id = ?').run(id);
}

export function addLog(entry: Omit<ExecutionLog, 'id' | 'timestamp'>): ExecutionLog {
  const log: ExecutionLog = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry
  };
  db.prepare(
    'INSERT INTO execution_logs (id, timestamp, source, device_id, action_type, label, status, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(log.id, log.timestamp, log.source, log.deviceId ?? null, log.actionType, log.label, log.status, log.detail ?? null);
  return log;
}

export function listLogs(limit = 50): ExecutionLog[] {
  const rows = db
    .prepare('SELECT * FROM execution_logs ORDER BY timestamp DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    timestamp: String(r.timestamp),
    source: r.source as ExecutionLog['source'],
    deviceId: r.device_id ? String(r.device_id) : undefined,
    actionType: String(r.action_type),
    label: String(r.label),
    status: r.status as ExecutionLog['status'],
    detail: r.detail ? String(r.detail) : undefined
  }));
}

export function clearLogs(): void {
  db.prepare('DELETE FROM execution_logs').run();
}

export function exportAllData(): Record<string, unknown> {
  return {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    settings: { ...getSettings(), aiApiKey: '' },
    activeProfileId: getActiveProfileId(),
    profiles: listProfiles(),
    macros: listMacros(),
    sounds: listSounds(),
    integrations: listIntegrations(),
    hotkeys: listHotkeys()
  };
}

export function importAllData(payload: Record<string, unknown>): void {
  if (Array.isArray(payload.profiles)) {
    for (const p of payload.profiles as Profile[]) {
      if (p?.id && p?.name && Array.isArray(p?.pages)) {
        saveProfile(p);
      }
    }
  }
  if (typeof payload.activeProfileId === 'string') setActiveProfileId(payload.activeProfileId);
  if (Array.isArray(payload.macros)) saveMacros(payload.macros as Macro[]);
  if (Array.isArray(payload.sounds)) saveSounds(payload.sounds as SoundItem[]);
  if (Array.isArray(payload.integrations)) saveIntegrations(payload.integrations as Integration[]);
  if (Array.isArray(payload.hotkeys)) saveHotkeys(payload.hotkeys as HotkeyBinding[]);
  if (payload.settings && typeof payload.settings === 'object') {
    const patch = payload.settings as Partial<AppSettings>;
    saveSettings({ ...patch, aiApiKey: getSettings().aiApiKey });
  }
}

export function seedIfEmpty(): void {
  const existing = listProfiles();
  if (existing.length === 0) {
    const now = new Date().toISOString();
    const general: Profile = {
      id: 'profile-general',
      name: 'General Desktop',
      icon: 'Monitor',
      color: '#ef4444',
      pages: [
        {
          id: 'page-1',
          name: 'Main Deck',
          rows: 4,
          cols: 4,
          buttons: [
            {
              id: 'btn-vol-up',
              row: 0,
              col: 0,
              label: 'Vol +',
              icon: 'Volume2',
              color: '#f97316',
              singleClickActions: [{ id: 'a1', category: 'system', type: 'volume_up', label: 'Volume Up', params: { step: 5 } }],
              doubleClickActions: [],
              longPressActions: [{ id: 'a1-lp', category: 'system', type: 'volume_mute', label: 'Toggle Mute', params: {} }],
              hotkey: 'CTRL+ALT+UP'
            },
            {
              id: 'btn-vol-down',
              row: 0,
              col: 1,
              label: 'Vol -',
              icon: 'Volume1',
              color: '#f97316',
              singleClickActions: [{ id: 'a2', category: 'system', type: 'volume_down', label: 'Volume Down', params: { step: 5 } }],
              doubleClickActions: [],
              longPressActions: [],
              hotkey: 'CTRL+ALT+DOWN'
            },
            {
              id: 'btn-mute',
              row: 0,
              col: 2,
              label: 'Mute',
              icon: 'VolumeX',
              color: '#ef4444',
              singleClickActions: [{ id: 'a3', category: 'system', type: 'volume_mute', label: 'Toggle Mute', params: {} }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-play-pause',
              row: 0,
              col: 3,
              label: 'Play/Pause',
              icon: 'Play',
              color: '#eab308',
              singleClickActions: [{ id: 'a4', category: 'media', type: 'media_play_pause', label: 'Play / Pause', params: {} }],
              doubleClickActions: [{ id: 'a4-dc', category: 'media', type: 'media_next', label: 'Next Track', params: {} }],
              longPressActions: []
            },
            {
              id: 'btn-prev',
              row: 1,
              col: 0,
              label: 'Prev Track',
              icon: 'SkipBack',
              color: '#f97316',
              singleClickActions: [{ id: 'a5', category: 'media', type: 'media_prev', label: 'Previous Track', params: {} }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-next',
              row: 1,
              col: 1,
              label: 'Next Track',
              icon: 'SkipForward',
              color: '#f97316',
              singleClickActions: [{ id: 'a6', category: 'media', type: 'media_next', label: 'Next Track', params: {} }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-screenshot',
              row: 1,
              col: 2,
              label: 'Screenshot',
              icon: 'Camera',
              color: '#eab308',
              singleClickActions: [{ id: 'a-shot', category: 'system', type: 'screenshot', label: 'Capture Screen', params: {} }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-lock',
              row: 1,
              col: 3,
              label: 'Lock PC',
              icon: 'Lock',
              color: '#dc2626',
              singleClickActions: [{ id: 'a7', category: 'system', type: 'lock_pc', label: 'Lock Windows', params: {}, requiresConfirmation: true }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-notepad',
              row: 2,
              col: 0,
              label: 'Notepad',
              icon: 'FileText',
              color: '#eab308',
              singleClickActions: [{ id: 'a8', category: 'application', type: 'open_app', label: 'Open Notepad', params: { target: 'notepad.exe' } }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-youtube',
              row: 2,
              col: 1,
              label: 'YouTube',
              icon: 'Globe',
              color: '#ef4444',
              singleClickActions: [{ id: 'a9', category: 'website', type: 'open_url', label: 'Open YouTube', params: { url: 'https://youtube.com' } }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-folder-sys',
              row: 2,
              col: 2,
              label: 'Power Tools',
              icon: 'Folder',
              color: '#eab308',
              isFolder: true,
              targetFolderId: 'folder-power',
              singleClickActions: [],
              doubleClickActions: [],
              longPressActions: []
            }
          ]
        }
      ],
      folders: [
        {
          id: 'folder-power',
          name: 'Power & System Tools',
          pages: [
            {
              id: 'folder-power-p1',
              name: 'Power',
              rows: 3,
              cols: 3,
              buttons: [
                {
                  id: 'btn-win-settings',
                  row: 0,
                  col: 0,
                  label: 'Win Settings',
                  icon: 'Settings',
                  color: '#f97316',
                  singleClickActions: [{ id: 'fp-1', category: 'system', type: 'open_win_settings', label: 'Windows Settings', params: { page: 'ms-settings:' } }],
                  doubleClickActions: [],
                  longPressActions: []
                },
                {
                  id: 'btn-sleep-pc',
                  row: 0,
                  col: 1,
                  label: 'Sleep PC',
                  icon: 'Moon',
                  color: '#eab308',
                  singleClickActions: [{ id: 'fp-2', category: 'system', type: 'sleep_pc', label: 'Sleep PC', params: {}, requiresConfirmation: true }],
                  doubleClickActions: [],
                  longPressActions: []
                }
              ]
            }
          ]
        }
      ],
      createdAt: now,
      updatedAt: now
    };

    const streaming: Profile = {
      id: 'profile-streaming',
      name: 'Streaming & Discord',
      icon: 'Radio',
      color: '#f97316',
      autoSwitchApp: 'obs64.exe',
      pages: [
        {
          id: 'page-stream-1',
          name: 'Live Controls',
          rows: 3,
          cols: 5,
          buttons: [
            {
              id: 'btn-mic-mute',
              row: 0,
              col: 0,
              label: 'Mic Toggle',
              icon: 'Mic',
              color: '#ef4444',
              singleClickActions: [{ id: 's1', category: 'keyboard', type: 'hotkey', label: 'Discord Mute', params: { keys: 'CTRL+SHIFT+M' } }],
              doubleClickActions: [],
              longPressActions: [],
              hotkey: 'CTRL+SHIFT+M'
            },
            {
              id: 'btn-deafen',
              row: 0,
              col: 1,
              label: 'Deafen',
              icon: 'Headphones',
              color: '#f97316',
              singleClickActions: [{ id: 's2', category: 'keyboard', type: 'hotkey', label: 'Discord Deafen', params: { keys: 'CTRL+SHIFT+D' } }],
              doubleClickActions: [],
              longPressActions: [],
              hotkey: 'CTRL+SHIFT+D'
            },
            {
              id: 'btn-obs-rec',
              row: 0,
              col: 2,
              label: 'OBS Record',
              icon: 'Video',
              color: '#ef4444',
              singleClickActions: [{ id: 's3', category: 'custom', type: 'obs_toggle_record', label: 'OBS Toggle Recording', params: {} }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-obs-stream',
              row: 0,
              col: 3,
              label: 'Go Live',
              icon: 'Radio',
              color: '#eab308',
              singleClickActions: [{ id: 's4', category: 'custom', type: 'obs_toggle_stream', label: 'OBS Toggle Stream', params: {} }],
              doubleClickActions: [],
              longPressActions: []
            }
          ]
        }
      ],
      folders: [],
      createdAt: now,
      updatedAt: now
    };

    const gaming: Profile = {
      id: 'profile-gaming',
      name: 'Gaming',
      icon: 'Gamepad2',
      color: '#eab308',
      autoSwitchApp: 'steam.exe',
      pages: [
        {
          id: 'page-game-1',
          name: 'Game Launchers',
          rows: 4,
          cols: 4,
          buttons: [
            {
              id: 'btn-steam',
              row: 0,
              col: 0,
              label: 'Steam',
              icon: 'Gamepad2',
              color: '#f97316',
              singleClickActions: [{ id: 'g1', category: 'website', type: 'open_url', label: 'Open Steam', params: { url: 'steam://open/main' } }],
              doubleClickActions: [],
              longPressActions: []
            },
            {
              id: 'btn-clip',
              row: 0,
              col: 1,
              label: 'Game Clip',
              icon: 'Camera',
              color: '#ef4444',
              singleClickActions: [{ id: 'g2', category: 'keyboard', type: 'hotkey', label: 'Xbox Game Bar Record', params: { keys: 'WIN+ALT+G' } }],
              doubleClickActions: [],
              longPressActions: []
            }
          ]
        }
      ],
      folders: [],
      createdAt: now,
      updatedAt: now
    };

    saveProfile(general);
    saveProfile(streaming);
    saveProfile(gaming);
    setActiveProfileId(general.id);
  }

  if (listIntegrations().length === 0) {
    saveIntegrations([
      {
        id: 'int-windows',
        name: 'Windows System',
        icon: 'Monitor',
        category: 'System',
        description: 'Native Windows volume, media keys, lock screen, screenshot, power, and app launching.',
        connectionMethod: 'local_app',
        isBuiltIn: true,
        actions: [
          { id: 'w-vol-up', name: 'Volume Up', type: 'volume_up', paramsSchema: { step: 'number' } },
          { id: 'w-vol-down', name: 'Volume Down', type: 'volume_down', paramsSchema: { step: 'number' } },
          { id: 'w-mute', name: 'Toggle Mute', type: 'volume_mute', paramsSchema: {} },
          { id: 'w-shot', name: 'Take Screenshot', type: 'screenshot', paramsSchema: {} },
          { id: 'w-lock', name: 'Lock PC', type: 'lock_pc', paramsSchema: {} }
        ]
      },
      {
        id: 'int-discord',
        name: 'Discord',
        icon: 'MessageSquare',
        category: 'Communication',
        description: 'Control Discord mute, deafen, and push-to-talk via two-way global hotkeys.',
        websiteUrl: 'https://discord.com',
        appPath: 'Discord.exe',
        connectionMethod: 'hotkey',
        isBuiltIn: true,
        actions: [
          { id: 'd-mute', name: 'Toggle Mute', type: 'hotkey', paramsSchema: { keys: 'string' } },
          { id: 'd-deafen', name: 'Toggle Deafen', type: 'hotkey', paramsSchema: { keys: 'string' } }
        ]
      },
      {
        id: 'int-spotify',
        name: 'Spotify',
        icon: 'Music',
        category: 'Media',
        description: 'Playback control via Windows media keys or spotify: URI scheme.',
        websiteUrl: 'https://open.spotify.com',
        appPath: 'Spotify.exe',
        connectionMethod: 'uri_scheme',
        isBuiltIn: true,
        actions: [
          { id: 'sp-play', name: 'Play / Pause', type: 'media_play_pause', paramsSchema: {} },
          { id: 'sp-next', name: 'Next Track', type: 'media_next', paramsSchema: {} },
          { id: 'sp-prev', name: 'Previous Track', type: 'media_prev', paramsSchema: {} },
          { id: 'sp-open', name: 'Open Spotify', type: 'open_url', paramsSchema: { url: 'string' } }
        ]
      },
      {
        id: 'int-obs',
        name: 'OBS Studio',
        icon: 'Video',
        category: 'Streaming',
        description: 'Direct OBS Studio WebSocket v5 scene switching, stream/record toggling, and audio mute.',
        websiteUrl: 'https://obsproject.com',
        appPath: 'obs64.exe',
        connectionMethod: 'websocket',
        apiBaseUrl: 'ws://127.0.0.1:4455',
        docsUrl: 'https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md',
        isBuiltIn: true,
        actions: [
          { id: 'obs-rec', name: 'Toggle Recording', type: 'obs_toggle_record', paramsSchema: {} },
          { id: 'obs-stream', name: 'Toggle Streaming', type: 'obs_toggle_stream', paramsSchema: {} },
          { id: 'obs-scene', name: 'Switch Scene', type: 'obs_set_scene', paramsSchema: { sceneName: 'string' } }
        ]
      },
      {
        id: 'int-steam',
        name: 'Steam',
        icon: 'Gamepad2',
        category: 'Gaming',
        description: 'Launch Steam client, Big Picture mode, or specific Steam game IDs via steam:// URI.',
        websiteUrl: 'https://store.steampowered.com',
        appPath: 'steam.exe',
        connectionMethod: 'uri_scheme',
        isBuiltIn: true,
        actions: [
          { id: 'st-open', name: 'Open Steam', type: 'open_url', paramsSchema: { url: 'string' } },
          { id: 'st-game', name: 'Launch Game by AppID', type: 'launch_steam_game', paramsSchema: { appId: 'string' } }
        ]
      },
      {
        id: 'int-youtube',
        name: 'YouTube',
        icon: 'Play',
        category: 'Media',
        description: 'Open YouTube channels, Studio, subscriptions, or control active media playback.',
        websiteUrl: 'https://www.youtube.com',
        connectionMethod: 'uri_scheme',
        isBuiltIn: true,
        actions: [
          { id: 'yt-open', name: 'Open YouTube URL', type: 'open_url', paramsSchema: { url: 'string' } }
        ]
      },
      {
        id: 'int-twitch',
        name: 'Twitch',
        icon: 'Radio',
        category: 'Streaming',
        description: 'Open Twitch Creator Dashboard, stream manager, or launch chat overlay.',
        websiteUrl: 'https://dashboard.twitch.tv',
        connectionMethod: 'uri_scheme',
        isBuiltIn: true,
        actions: [
          { id: 'tw-dash', name: 'Open Creator Dashboard', type: 'open_url', paramsSchema: { url: 'string' } }
        ]
      },
      {
        id: 'int-chrome',
        name: 'Google Chrome',
        icon: 'Globe',
        category: 'Browser',
        description: 'Launch Chrome or open target web apps directly inside Google Chrome.',
        websiteUrl: 'https://www.google.com/chrome/',
        appPath: 'chrome.exe',
        connectionMethod: 'local_app',
        isBuiltIn: true,
        actions: [
          { id: 'ch-url', name: 'Open URL in Chrome', type: 'open_url', paramsSchema: { url: 'string', browser: 'string' } }
        ]
      },
      {
        id: 'int-edge',
        name: 'Microsoft Edge',
        icon: 'Globe',
        category: 'Browser',
        description: 'Launch Microsoft Edge or open target web pages directly inside Edge.',
        websiteUrl: 'https://www.microsoft.com/edge',
        appPath: 'msedge.exe',
        connectionMethod: 'local_app',
        isBuiltIn: true,
        actions: [
          { id: 'ed-url', name: 'Open URL in Edge', type: 'open_url', paramsSchema: { url: 'string', browser: 'string' } }
        ]
      }
    ]);
  }

  if (listMacros().length === 0) {
    saveMacros([
      {
        id: 'macro-stream-prep',
        name: 'Stream Prep Routine',
        description: 'Open OBS Studio, wait 2 seconds, and open Twitch Creator Dashboard.',
        createdAt: new Date().toISOString(),
        steps: [
          {
            id: 'ms-1',
            enabled: true,
            type: 'action',
            action: { id: 'ma-1', category: 'website', type: 'open_url', label: 'Open Twitch Dashboard', params: { url: 'https://dashboard.twitch.tv' } }
          },
          { id: 'ms-2', enabled: true, type: 'delay', delayMs: 1500 },
          {
            id: 'ms-3',
            enabled: true,
            type: 'action',
            action: { id: 'ma-2', category: 'keyboard', type: 'hotkey', label: 'Unmute Discord', params: { keys: 'CTRL+SHIFT+M' } }
          }
        ]
      }
    ]);
  }

  if (listHotkeys().length === 0) {
    saveHotkeys([
      {
        id: 'hk-discord-mute',
        combo: 'CTRL+SHIFT+M',
        buttonId: 'btn-mic-mute',
        profileId: 'profile-streaming',
        enabled: true,
        triggerOnPress: true,
        triggerOnRelease: false,
        label: 'Discord Mic Toggle'
      },
      {
        id: 'hk-discord-deafen',
        combo: 'CTRL+SHIFT+D',
        buttonId: 'btn-deafen',
        profileId: 'profile-streaming',
        enabled: true,
        triggerOnPress: true,
        triggerOnRelease: false,
        label: 'Discord Deafen Toggle'
      }
    ]);
  }
}
