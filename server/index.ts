import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';
import {
  UPLOADS_DIR,
  addLog,
  clearLogs,
  deleteDevice,
  deleteProfile,
  exportAllData,
  getActiveProfileId,
  getDeviceById,
  getDeviceByToken,
  getProfile,
  getSettings,
  importAllData,
  listAiHistory,
  listDevices,
  listHotkeys,
  listIntegrations,
  listLogs,
  listMacros,
  listProfiles,
  listSounds,
  saveAiHistory,
  saveDevice,
  saveHotkeys,
  saveIntegrations,
  saveMacros,
  saveProfile,
  saveSettings,
  saveSounds,
  seedIfEmpty,
  setActiveProfileId
} from './db.js';
import { executeAction, listAudioDevices, registerSoundBroadcaster } from './executor.js';
import { detectHotkeyConflicts, GlobalHotkeyService } from './hotkeys.js';
import { discoverPlugins, setPluginState } from './plugins.js';
import { ActiveWindowWatcher } from './windowWatcher.js';
import { startDiscoveryResponder } from './discovery.js';
import { UsbBridgeService } from './usbBridge.js';
import type { ActionSpec, DeckButton, HotkeyBinding, PairedDevice, Profile } from './types.js';

const SYSTEM_POWER_TYPES = new Set(['lock_pc', 'sleep_pc', 'restart_pc', 'shutdown_pc', 'custom_command']);

export function getLocalIPv4(): string {
  const nets = os.networkInterfaces();
  const candidates: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (net.address.startsWith('192.168.') || net.address.startsWith('10.') || net.address.startsWith('172.')) {
          candidates.unshift(net.address);
        } else {
          candidates.push(net.address);
        }
      }
    }
  }
  return candidates[0] ?? '127.0.0.1';
}

function findButtonInProfile(profile: Profile, buttonId: string): DeckButton | null {
  for (const page of profile.pages) {
    const found = page.buttons.find((b) => b.id === buttonId);
    if (found) return found;
  }
  for (const folder of profile.folders ?? []) {
    for (const page of folder.pages) {
      const found = page.buttons.find((b) => b.id === buttonId);
      if (found) return found;
    }
  }
  return null;
}

function isLocalhostAddress(addr?: string): boolean {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

export interface RunningServer {
  app: express.Express;
  server: http.Server;
  port: number;
  stop: () => Promise<void>;
}

export async function startServer(overridePort?: number): Promise<RunningServer> {
  seedIfEmpty();
  discoverPlugins();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '25mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  interface ClientSocket {
    ws: WebSocket;
    role: 'desktop' | 'mobile';
    deviceId?: string;
  }

  const clients = new Set<ClientSocket>();
  let pairingCode = crypto.randomInt(100000, 999999).toString();
  let activePort = overridePort ?? (getSettings().serverPort || 4747);

  function broadcast(event: string, payload: unknown): void {
    const msg = JSON.stringify({ event, payload });
    for (const client of clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(msg);
      }
    }
  }

  registerSoundBroadcaster(broadcast);

  function syncHotkeyBindingsFromProfilesAndStore(): void {
    const stored = listHotkeys();
    hotkeyService.updateBindings(stored);
  }

  const hotkeyService = new GlobalHotkeyService(async (binding: HotkeyBinding, phase) => {
    const prof = getProfile(binding.profileId) ?? getProfile(getActiveProfileId());
    if (!prof) return;
    const btn = findButtonInProfile(prof, binding.buttonId);
    if (!btn) return;

    broadcast('button:feedback', { buttonId: btn.id, trigger: 'hotkey', phase, status: 'executed' });
    for (const action of btn.singleClickActions) {
      const result = await executeAction(action);
      addLog({
        source: 'hotkey',
        actionType: action.type,
        label: `${btn.label} [${binding.combo}]`,
        status: result.ok ? 'success' : 'error',
        detail: result.detail
      });
    }
    broadcast('logs:updated', listLogs(40));
  });

  syncHotkeyBindingsFromProfilesAndStore();

  const windowWatcher = new ActiveWindowWatcher((profileId, procName) => {
    broadcast('profile:active', { profileId, autoSwitchedFrom: procName });
  });
  windowWatcher.start();

  const stopDiscovery = startDiscoveryResponder(() => activePort);

  const usbBridge = new UsbBridgeService(
    () => activePort,
    (usbDevices) => broadcast('usb:updated', usbDevices)
  );
  usbBridge.start();

  // Security guard for LAN requests: localhost desktop UI is trusted; remote callers must present valid paired device token
  function requireAuthorizedClient(req: Request, res: Response, next: NextFunction): void {
    if (isLocalhostAddress(req.socket.remoteAddress)) {
      next();
      return;
    }
    const token = String(req.headers['x-device-token'] ?? '');
    const dev = getDeviceByToken(token);
    if (!dev) {
      res.status(401).json({ error: 'Unauthorized: pair this device first.' });
      return;
    }
    (req as Request & { pairedDevice?: PairedDevice }).pairedDevice = dev;
    next();
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url ?? '/ws', 'http://localhost');
    const role = url.searchParams.get('role') === 'mobile' ? 'mobile' : 'desktop';
    const token = url.searchParams.get('token') ?? '';

    let deviceId: string | undefined;
    if (role === 'mobile') {
      const dev = getDeviceByToken(token);
      if (!dev) {
        ws.close(4001, 'Unauthorized device');
        return;
      }
      deviceId = dev.id;
      saveDevice({ ...dev, connected: true, lastSeen: new Date().toISOString() });
      broadcast('devices:updated', listDevices());
    } else if (!isLocalhostAddress(req.socket.remoteAddress)) {
      ws.close(4003, 'Desktop socket restricted to localhost');
      return;
    }

    const client: ClientSocket = { ws, role, deviceId };
    clients.add(client);

    ws.send(
      JSON.stringify({
        event: 'state:init',
        payload: {
          activeProfileId: getActiveProfileId(),
          profiles: listProfiles(),
          settings: { ...getSettings(), aiApiKey: '' },
          devices: listDevices(),
          macros: listMacros(),
          sounds: listSounds(),
          hotkeys: listHotkeys(),
          integrations: listIntegrations()
        }
      })
    );

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { event: string; payload?: Record<string, unknown> };
        if (msg.event === 'button:press' && msg.payload) {
          const { buttonId, trigger = 'single', profileId } = msg.payload as {
            buttonId: string;
            trigger?: 'single' | 'double' | 'long';
            profileId?: string;
          };

          const dev = deviceId ? getDeviceById(deviceId) : null;
          if (role === 'mobile') {
            if (!dev) {
              ws.close(4001, 'Device revoked');
              return;
            }
            if (!dev.permissions.executeActions) {
              addLog({
                source: 'mobile',
                deviceId,
                actionType: 'permission_denied',
                label: buttonId,
                status: 'blocked',
                detail: 'Device lacks executeActions permission'
              });
              broadcast('logs:updated', listLogs(40));
              return;
            }
          }

          const prof = getProfile(profileId ?? getActiveProfileId());
          if (!prof) return;
          const btn = findButtonInProfile(prof, buttonId);
          if (!btn) return;

          const actions =
            trigger === 'double'
              ? btn.doubleClickActions
              : trigger === 'long'
                ? btn.longPressActions
                : btn.singleClickActions;

          for (const action of actions) {
            if (role === 'mobile' && dev && SYSTEM_POWER_TYPES.has(action.type) && !dev.permissions.systemPower) {
              addLog({
                source: 'mobile',
                deviceId,
                actionType: action.type,
                label: `${btn.label} (${action.label})`,
                status: 'blocked',
                detail: 'Device lacks systemPower permission'
              });
              continue;
            }
            const result = await executeAction(action);
            addLog({
              source: role,
              deviceId,
              actionType: action.type,
              label: `${btn.label} (${action.label})`,
              status: result.ok ? 'success' : 'error',
              detail: result.detail
            });
          }
          broadcast('button:feedback', { buttonId, trigger, status: 'executed' });
          broadcast('logs:updated', listLogs(40));
        } else if (msg.event === 'profile:switch' && msg.payload?.profileId) {
          const nextId = String(msg.payload.profileId);
          setActiveProfileId(nextId);
          broadcast('profile:active', { profileId: nextId });
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      clients.delete(client);
      if (deviceId) {
        const dev = getDeviceById(deviceId);
        if (dev) {
          saveDevice({ ...dev, connected: false, lastSeen: new Date().toISOString() });
          broadcast('devices:updated', listDevices());
        }
      }
    });
  });

  // Health & System Info
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'Regular Pad', version: '1.0.0', port: activePort });
  });

  app.get('/api/system/info', (_req, res) => {
    const ip = getLocalIPv4();
    res.json({
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      cpus: os.cpus().length,
      totalMemGb: Math.round(os.totalmem() / 1024 / 1024 / 1024),
      freeMemGb: Math.round((os.freemem() / 1024 / 1024 / 1024) * 10) / 10,
      uptimeSec: Math.round(os.uptime()),
      localIp: ip,
      port: activePort,
      mobileUrl: `http://${ip}:${activePort}/mobile`
    });
  });

  app.get('/api/audio/devices', async (_req, res) => {
    const info = await listAudioDevices();
    res.json(info);
  });

  app.get('/api/usb/status', async (_req, res) => {
    const status = await usbBridge.listDevices();
    res.json(status);
  });

  app.post('/api/usb/connect', async (req, res) => {
    const serial = typeof req.body?.serial === 'string' ? req.body.serial : undefined;
    const result = await usbBridge.enableReverse(serial);
    const status = await usbBridge.listDevices();
    res.json({ ...result, status });
  });

  app.get('/api/features/status', (_req, res) => {
    res.json({
      fullyImplemented: [
        'Local Express + WebSocket Sync Server',
        'QR Code + Manual IP Mobile Pairing & Revocation',
        'Visual Stream Deck Editor (Multi-page, Nested Folders, Drag-and-Drop, Span, Custom Images)',
        'Profiles (Create, Rename, Duplicate, Delete, Import/Export, Auto-Switch by Active Window)',
        'Windows Action Executor (Apps, System, Media, Win32 Hotkeys with WIN key, Websites, Screenshots)',
        'OBS Studio WebSocket v5 Integration',
        'Two-Way Windows Global Hotkey Hook + Conflict Detection',
        'Soundboard (MP3/WAV/OGG, Categories, Loop, Volume, Output Device Routing & Virtual Mic Detection)',
        'Visual Macro Automation Builder (Actions, Delays, Process Conditions)',
        'Integrations Center & Custom Platform Builder',
        'Plugin Architecture with Manifest Validation & Permission Isolation',
        'AI Assistant (Gemini, Ollama, OpenAI-Compatible + Test Connection + History)',
        'English & Persian (RTL) Localization + Onboarding Wizard'
      ],
      partiallyImplemented: [
        'Virtual Microphone Injection (Requires third-party virtual cable driver like VB-Cable or VoiceMeeter; auto-detected when installed)',
        'UDP Discovery Responder (Port 4748 UDP responder active for native clients; browser mobile clients connect via QR or LAN IP)'
      ],
      planned: [
        'Native iOS / Android Companion Store Apps (Web Mobile Controller works on iOS/Android browsers today)'
      ]
    });
  });

  // Pairing & QR
  app.get('/api/pairing/qr', async (req, res) => {
    const ip = getLocalIPv4();
    const referer = String(req.headers.referer ?? '');
    const isViteDev = referer.includes(':5173');
    const mobilePort = isViteDev ? 5173 : activePort;
    const url = `http://${ip}:${mobilePort}/mobile?code=${pairingCode}&host=${ip}:${activePort}`;
    const qrDataUrl = await QRCode.toDataURL(url, {
      color: { dark: '#ffffff', light: '#141416' },
      margin: 2,
      width: 240
    });
    res.json({ pairingCode, url, qrDataUrl, localIp: ip, port: activePort });
  });

  app.post('/api/pairing/regenerate', requireAuthorizedClient, async (_req, res) => {
    pairingCode = crypto.randomInt(100000, 999999).toString();
    const ip = getLocalIPv4();
    const url = `http://${ip}:${activePort}/mobile?code=${pairingCode}&host=${ip}:${activePort}`;
    const qrDataUrl = await QRCode.toDataURL(url, {
      color: { dark: '#ffffff', light: '#141416' },
      margin: 2,
      width: 240
    });
    res.json({ pairingCode, url, qrDataUrl, localIp: ip, port: activePort });
  });

  app.post('/api/pairing/pair', (req, res) => {
    const { code, deviceName } = req.body as { code?: string; deviceName?: string };
    if (!code || code.trim() !== pairingCode) {
      res.status(401).json({ error: 'Invalid pairing code' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    const device: PairedDevice = {
      id: crypto.randomUUID(),
      name: deviceName?.trim() || 'Mobile Controller',
      userAgent: req.headers['user-agent'] ?? 'Unknown',
      ip: req.ip ?? 'local',
      token,
      permissions: { executeActions: true, editLayout: false, systemPower: false },
      connected: true,
      lastSeen: new Date().toISOString(),
      pairedAt: new Date().toISOString()
    };
    saveDevice(device);
    pairingCode = crypto.randomInt(100000, 999999).toString();
    broadcast('devices:updated', listDevices());
    res.json({ token, device });
  });

  app.get('/api/devices', requireAuthorizedClient, (_req, res) => res.json(listDevices()));

  app.patch('/api/devices/:id', requireAuthorizedClient, (req, res) => {
    const existing = getDeviceById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Device not found' });
      return;
    }
    const next: PairedDevice = {
      ...existing,
      name: typeof req.body.name === 'string' ? req.body.name : existing.name,
      permissions: req.body.permissions ? { ...existing.permissions, ...req.body.permissions } : existing.permissions
    };
    saveDevice(next);
    broadcast('devices:updated', listDevices());
    res.json(next);
  });

  app.delete('/api/devices/:id', requireAuthorizedClient, (req, res) => {
    const targetId = req.params.id;
    for (const c of clients) {
      if (c.deviceId === targetId) {
        c.ws.close(4001, 'Device access revoked');
        clients.delete(c);
      }
    }
    deleteDevice(targetId);
    broadcast('devices:updated', listDevices());
    res.json({ ok: true });
  });

  // Profiles
  app.get('/api/profiles', requireAuthorizedClient, (_req, res) => {
    res.json({ activeProfileId: getActiveProfileId(), profiles: listProfiles() });
  });

  app.post('/api/profiles', requireAuthorizedClient, (req, res) => {
    const profile = req.body as Profile;
    if (!profile?.id || !profile?.name || !Array.isArray(profile?.pages)) {
      res.status(400).json({ error: 'Invalid profile payload' });
      return;
    }
    const saved = saveProfile(profile);
    broadcast('profiles:updated', listProfiles());
    res.json(saved);
  });

  app.post('/api/profiles/active', requireAuthorizedClient, (req, res) => {
    const { profileId } = req.body as { profileId: string };
    setActiveProfileId(profileId);
    broadcast('profile:active', { profileId });
    res.json({ ok: true, activeProfileId: profileId });
  });

  app.delete('/api/profiles/:id', requireAuthorizedClient, (req, res) => {
    const all = listProfiles();
    if (all.length <= 1) {
      res.status(400).json({ error: 'Cannot delete the last remaining profile' });
      return;
    }
    deleteProfile(req.params.id);
    const remaining = listProfiles();
    if (getActiveProfileId() === req.params.id && remaining[0]) {
      setActiveProfileId(remaining[0].id);
      broadcast('profile:active', { profileId: remaining[0].id });
    }
    broadcast('profiles:updated', remaining);
    res.json({ ok: true });
  });

  // Actions execution
  app.post('/api/actions/execute', requireAuthorizedClient, async (req, res) => {
    const action = req.body as ActionSpec;
    if (!action?.type) {
      res.status(400).json({ error: 'Missing action type' });
      return;
    }
    const result = await executeAction(action);
    addLog({
      source: 'desktop',
      actionType: action.type,
      label: action.label || action.type,
      status: result.ok ? 'success' : 'error',
      detail: result.detail
    });
    broadcast('logs:updated', listLogs(40));
    res.json(result);
  });

  // Macros
  app.get('/api/macros', requireAuthorizedClient, (_req, res) => res.json(listMacros()));
  app.post('/api/macros', requireAuthorizedClient, (req, res) => {
    saveMacros(req.body);
    broadcast('macros:updated', listMacros());
    res.json({ ok: true });
  });
  app.post('/api/macros/:id/run', requireAuthorizedClient, async (req, res) => {
    const result = await executeAction({
      id: `macro-run-${Date.now()}`,
      category: 'macro',
      type: 'run_macro',
      label: `Macro ${req.params.id}`,
      params: { macroId: req.params.id }
    });
    addLog({
      source: 'macro',
      actionType: 'run_macro',
      label: req.params.id,
      status: result.ok ? 'success' : 'error',
      detail: result.detail
    });
    broadcast('logs:updated', listLogs(40));
    res.json(result);
  });

  // Sounds & Uploads
  app.get('/api/sounds', requireAuthorizedClient, (_req, res) => res.json(listSounds()));
  app.post('/api/sounds', requireAuthorizedClient, (req, res) => {
    saveSounds(req.body);
    broadcast('sounds:updated', listSounds());
    res.json({ ok: true });
  });

  app.post('/api/uploads/audio', requireAuthorizedClient, (req, res) => {
    const { filename, base64 } = req.body as { filename: string; base64: string };
    const ext = path.extname(filename || '').toLowerCase();
    if (!['.mp3', '.wav', '.ogg', '.m4a'].includes(ext)) {
      res.status(400).json({ error: 'Unsupported audio format. Use MP3, WAV, or OGG.' });
      return;
    }
    const safeName = `${Date.now()}-${path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const rawB64 = base64.includes(',') ? base64.split(',')[1] : base64;
    fs.writeFileSync(path.join(UPLOADS_DIR, safeName), Buffer.from(rawB64, 'base64'));
    res.json({ url: `/uploads/${safeName}`, filename: safeName });
  });

  app.post('/api/uploads/image', requireAuthorizedClient, (req, res) => {
    const { filename, base64 } = req.body as { filename: string; base64: string };
    const ext = path.extname(filename || '').toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) {
      res.status(400).json({ error: 'Unsupported image format.' });
      return;
    }
    const safeName = `img-${Date.now()}-${path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const rawB64 = base64.includes(',') ? base64.split(',')[1] : base64;
    fs.writeFileSync(path.join(UPLOADS_DIR, safeName), Buffer.from(rawB64, 'base64'));
    res.json({ url: `/uploads/${safeName}`, filename: safeName });
  });

  // Integrations
  app.get('/api/integrations', requireAuthorizedClient, (_req, res) => res.json(listIntegrations()));
  app.post('/api/integrations', requireAuthorizedClient, (req, res) => {
    saveIntegrations(req.body);
    broadcast('integrations:updated', listIntegrations());
    res.json({ ok: true });
  });

  // Hotkeys
  app.get('/api/hotkeys', requireAuthorizedClient, (_req, res) => {
    const hotkeys = listHotkeys();
    res.json({ hotkeys, conflicts: detectHotkeyConflicts(hotkeys) });
  });
  app.post('/api/hotkeys', requireAuthorizedClient, (req, res) => {
    const hotkeys = req.body as HotkeyBinding[];
    saveHotkeys(hotkeys);
    hotkeyService.updateBindings(hotkeys);
    const conflicts = detectHotkeyConflicts(hotkeys);
    broadcast('hotkeys:updated', hotkeys);
    res.json({ ok: true, conflicts });
  });

  // Plugins
  app.get('/api/plugins', requireAuthorizedClient, (_req, res) => {
    res.json(discoverPlugins());
  });
  app.patch('/api/plugins/:id', requireAuthorizedClient, (req, res) => {
    const updated = setPluginState(req.params.id, {
      enabled: typeof req.body.enabled === 'boolean' ? req.body.enabled : undefined,
      config: req.body.config && typeof req.body.config === 'object' ? req.body.config : undefined
    });
    if (!updated) {
      res.status(404).json({ error: 'Plugin not found' });
      return;
    }
    res.json(updated);
  });

  // Logs
  app.get('/api/logs', requireAuthorizedClient, (_req, res) => res.json(listLogs(60)));
  app.delete('/api/logs', requireAuthorizedClient, (_req, res) => {
    clearLogs();
    broadcast('logs:updated', []);
    res.json({ ok: true });
  });

  // Settings & Backup
  app.get('/api/settings', requireAuthorizedClient, (_req, res) => res.json(getSettings()));
  app.post('/api/settings', requireAuthorizedClient, (req, res) => {
    const next = saveSettings(req.body);
    broadcast('settings:updated', { ...next, aiApiKey: '' });
    res.json(next);
  });

  app.get('/api/backup/export', requireAuthorizedClient, (_req, res) => {
    res.json(exportAllData());
  });
  app.post('/api/backup/import', requireAuthorizedClient, (req, res) => {
    importAllData(req.body);
    syncHotkeyBindingsFromProfilesAndStore();
    broadcast('profiles:updated', listProfiles());
    broadcast('macros:updated', listMacros());
    broadcast('sounds:updated', listSounds());
    broadcast('integrations:updated', listIntegrations());
    broadcast('hotkeys:updated', listHotkeys());
    res.json({ ok: true });
  });

  // AI Assistant
  app.get('/api/ai/history', requireAuthorizedClient, (_req, res) => res.json(listAiHistory()));
  app.delete('/api/ai/history', requireAuthorizedClient, (_req, res) => {
    saveAiHistory([]);
    res.json({ ok: true });
  });

  app.post('/api/ai/test', requireAuthorizedClient, async (_req, res) => {
    const settings = getSettings();
    try {
      if (settings.aiProvider === 'ollama') {
        const r = await fetch(`${settings.aiBaseUrl.replace(/\/$/, '')}/api/tags`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = (await r.json()) as { models?: Array<{ name: string }> };
        res.json({ ok: true, detail: `Connected to Ollama (${data.models?.length ?? 0} local models)` });
        return;
      }
      if (!settings.aiApiKey) {
        res.status(400).json({ ok: false, detail: 'API key is empty.' });
        return;
      }
      if (settings.aiProvider === 'gemini') {
        const model = settings.aiModel || 'gemini-2.5-flash';
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}?key=${encodeURIComponent(settings.aiApiKey)}`
        );
        const data = (await r.json()) as { name?: string; error?: { message?: string } };
        if (data.error) throw new Error(data.error.message);
        res.json({ ok: true, detail: `Connected to Gemini (${data.name ?? model})` });
        return;
      }
      const r = await fetch(`${settings.aiBaseUrl.replace(/\/$/, '')}/v1/models`, {
        headers: { Authorization: `Bearer ${settings.aiApiKey}` }
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      res.json({ ok: true, detail: 'Connected to OpenAI-compatible endpoint' });
    } catch (err) {
      res.status(400).json({ ok: false, detail: err instanceof Error ? err.message : 'Connection failed' });
    }
  });

  app.post('/api/ai/chat', requireAuthorizedClient, async (req, res) => {
    const { message } = req.body as { message: string };
    const settings = getSettings();
    const integrationsList = listIntegrations()
      .map((i) => `${i.name} (${i.connectionMethod})`)
      .join(', ');
    const systemPrompt = [
      'You are the Regular Pad AI Assistant built into Regular Pad (a Virtual Stream Deck & Remote PC Control platform for Windows).',
      'Regular Pad supports: Button actions (open_app, close_app, open_url, hotkey with CTRL/ALT/SHIFT/WIN, type_text, volume_up/down/mute, media_*, screenshot, lock_pc, obs_toggle_record, obs_toggle_stream, obs_set_scene, soundboard_play, run_macro, plugin_action), multi-step Macros, Custom Platform Integrations, Two-Way Windows Hotkeys, and Plugins (manifest.json + index.mjs).',
      `Installed integrations: ${integrationsList}.`,
      'Give practical, accurate, step-by-step guidance. Provide valid JSON snippets when helpful. NEVER claim you installed, edited, or configured something yourself—tell the user the exact steps inside Regular Pad.'
    ].join(' ');

    const history = listAiHistory();
    const nextHistory = [
      ...history,
      { id: crypto.randomUUID(), role: 'user' as const, text: message, timestamp: new Date().toISOString() }
    ];

    try {
      let reply = '';
      if (settings.aiProvider === 'ollama') {
        const resp = await fetch(`${settings.aiBaseUrl.replace(/\/$/, '')}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: settings.aiModel || 'llama3.2',
            stream: false,
            messages: [
              { role: 'system', content: systemPrompt },
              ...nextHistory.slice(-10).map((m) => ({ role: m.role, content: m.text }))
            ]
          })
        });
        const data = (await resp.json()) as { message?: { content?: string }; error?: string };
        if (data.error) throw new Error(data.error);
        reply = data.message?.content ?? 'No response from Ollama.';
      } else if (settings.aiProvider === 'gemini') {
        if (!settings.aiApiKey) {
          res.status(400).json({ error: 'Gemini API key is not configured in Settings > AI Providers.' });
          return;
        }
        const model = settings.aiModel || 'gemini-2.5-flash';
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(settings.aiApiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: nextHistory.slice(-10).map((m) => ({
                role: m.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: m.text }]
              }))
            })
          }
        );
        const data = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          error?: { message?: string };
          usageMetadata?: { totalTokenCount?: number };
        };
        if (data.error) {
          res.status(400).json({ error: data.error.message });
          return;
        }
        reply = data.candidates?.[0]?.content?.parts?.[0]?.text ?? 'Empty Gemini response.';
      } else {
        if (!settings.aiApiKey) {
          res.status(400).json({ error: 'API key is not configured in Settings > AI Providers.' });
          return;
        }
        const resp = await fetch(`${settings.aiBaseUrl.replace(/\/$/, '')}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${settings.aiApiKey}`
          },
          body: JSON.stringify({
            model: settings.aiModel || 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              ...nextHistory.slice(-10).map((m) => ({ role: m.role, content: m.text }))
            ]
          })
        });
        const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } };
        if (data.error) throw new Error(data.error.message);
        reply = data.choices?.[0]?.message?.content ?? 'Empty response.';
      }

      const finalHistory = [
        ...nextHistory,
        { id: crypto.randomUUID(), role: 'assistant' as const, text: reply, timestamp: new Date().toISOString() }
      ];
      saveAiHistory(finalHistory);
      res.json({ reply, history: finalHistory });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI request failed' });
    }
  });

  // Serve built frontend in production / Electron
  const distDir = process.env.REGULAR_PAD_DIST_DIR
    ? path.resolve(process.env.REGULAR_PAD_DIST_DIR)
    : path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  await new Promise<void>((resolve) => {
    server.listen(activePort, '0.0.0.0', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        activePort = addr.port;
      }
      console.log(`[Regular Pad] Server listening on http://${getLocalIPv4()}:${activePort}`);
      resolve();
    });
  });

  const stop = async () => {
    hotkeyService.stop();
    windowWatcher.stop();
    usbBridge.stop();
    stopDiscovery();
    for (const c of clients) {
      try {
        c.ws.close();
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };

  return { app, server, port: activePort, stop };
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  void startServer();
}
