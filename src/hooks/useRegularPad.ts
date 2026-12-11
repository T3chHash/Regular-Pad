import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  ExecutionLog,
  HotkeyBinding,
  HotkeyConflict,
  Integration,
  LoadedPlugin,
  Macro,
  PairedDevice,
  Profile,
  SoundItem
} from '../types';

export function useRegularPad(role: 'desktop' | 'mobile' = 'desktop', token?: string, customHost?: string) {
  const [connected, setConnected] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [logs, setLogs] = useState<ExecutionLog[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [macros, setMacros] = useState<Macro[]>([]);
  const [sounds, setSounds] = useState<SoundItem[]>([]);
  const [hotkeys, setHotkeys] = useState<HotkeyBinding[]>([]);
  const [hotkeyConflicts, setHotkeyConflicts] = useState<HotkeyConflict[]>([]);
  const [plugins, setPlugins] = useState<LoadedPlugin[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [pressedButtonId, setPressedButtonId] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const audioPlayersRef = useRef<HTMLAudioElement[]>([]);

  const apiBase = customHost ? `http://${customHost.replace(/^https?:\/\//, '')}` : '';

  const apiHeaders = useCallback(
    (extra?: Record<string, string>) => {
      const h: Record<string, string> = { ...extra };
      if (token) h['x-device-token'] = token;
      return h;
    },
    [token]
  );

  const stopAllSounds = useCallback(() => {
    for (const a of audioPlayersRef.current) {
      try {
        a.pause();
        a.currentTime = 0;
      } catch {
        // ignore
      }
    }
    audioPlayersRef.current = [];
  }, []);

  const playSoundPayload = useCallback(async (payload: {
    filePath: string;
    volume?: number;
    loop?: boolean;
    outputDevice?: string;
  }) => {
    try {
      const src = payload.filePath.startsWith('/uploads/')
        ? `${apiBase}${payload.filePath}`
        : payload.filePath.startsWith('http')
          ? payload.filePath
          : `file:///${payload.filePath.replace(/\\/g, '/')}`;
      const audio = new Audio(src);
      audio.volume = Math.min(Math.max(payload.volume ?? 0.85, 0), 1);
      audio.loop = Boolean(payload.loop);
      if (payload.outputDevice && 'setSinkId' in audio && typeof (audio as any).setSinkId === 'function') {
        try {
          await (audio as any).setSinkId(payload.outputDevice);
        } catch {
          // fallback to default audio device
        }
      }
      audioPlayersRef.current.push(audio);
      audio.onended = () => {
        audioPlayersRef.current = audioPlayersRef.current.filter((x) => x !== audio);
      };
      await audio.play();
    } catch {
      // ignore autoplay/browser restriction
    }
  }, [apiBase]);

  const fetchInitial = useCallback(async () => {
    try {
      const headers = apiHeaders();
      const [profRes, devRes, logRes, intRes, macroRes, soundRes, hkRes, plugRes, setRes] = await Promise.all([
        fetch(`${apiBase}/api/profiles`, { headers }).then((r) => (r.ok ? r.json() : {}) as Promise<{ profiles?: Profile[]; activeProfileId?: string }>),
        fetch(`${apiBase}/api/devices`, { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${apiBase}/api/logs`, { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${apiBase}/api/integrations`, { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${apiBase}/api/macros`, { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${apiBase}/api/sounds`, { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${apiBase}/api/hotkeys`, { headers }).then((r) => (r.ok ? r.json() : { hotkeys: [], conflicts: [] })),
        fetch(`${apiBase}/api/plugins`, { headers }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${apiBase}/api/settings`, { headers }).then((r) => (r.ok ? r.json() : null))
      ]);
      if (profRes.profiles) setProfiles(profRes.profiles);
      if (profRes.activeProfileId) setActiveProfileId(profRes.activeProfileId);
      if (Array.isArray(devRes)) setDevices(devRes);
      if (Array.isArray(logRes)) setLogs(logRes);
      if (Array.isArray(intRes)) setIntegrations(intRes);
      if (Array.isArray(macroRes)) setMacros(macroRes);
      if (Array.isArray(soundRes)) setSounds(soundRes);
      if (hkRes?.hotkeys) {
        setHotkeys(hkRes.hotkeys);
        setHotkeyConflicts(hkRes.conflicts ?? []);
      }
      if (Array.isArray(plugRes)) setPlugins(plugRes);
      if (setRes && !setRes.error) setSettings(setRes);
    } catch {
      // server may still be starting
    }
  }, [apiBase, apiHeaders]);

  useEffect(() => {
    if (role === 'mobile' && !token) return;
    fetchInitial();
  }, [fetchInitial, role, token]);

  useEffect(() => {
    if (role === 'mobile' && !token) return;
    let alive = true;
    let timer: number | undefined;

    const connect = () => {
      const host = customHost ? customHost.replace(/^https?:\/\//, '') : window.location.host;
      const proto = customHost ? 'ws:' : window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ role });
      if (token) qs.set('token', token);
      const ws = new WebSocket(`${proto}//${host}/ws?${qs.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (alive) setConnected(true);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as { event: string; payload: any };
          if (msg.event === 'state:init') {
            setProfiles(msg.payload.profiles ?? []);
            setActiveProfileId(msg.payload.activeProfileId ?? '');
            setDevices(msg.payload.devices ?? []);
            if (msg.payload.macros) setMacros(msg.payload.macros);
            if (msg.payload.sounds) setSounds(msg.payload.sounds);
            if (msg.payload.hotkeys) setHotkeys(msg.payload.hotkeys);
            if (msg.payload.integrations) setIntegrations(msg.payload.integrations);
            setSettings((prev) => ({ ...(prev ?? msg.payload.settings), ...msg.payload.settings, aiApiKey: prev?.aiApiKey ?? '' }));
          } else if (msg.event === 'profiles:updated') {
            setProfiles(msg.payload ?? []);
          } else if (msg.event === 'profile:active') {
            setActiveProfileId(msg.payload.profileId);
          } else if (msg.event === 'devices:updated') {
            setDevices(msg.payload ?? []);
          } else if (msg.event === 'logs:updated') {
            setLogs(msg.payload ?? []);
          } else if (msg.event === 'macros:updated') {
            setMacros(msg.payload ?? []);
          } else if (msg.event === 'sounds:updated') {
            setSounds(msg.payload ?? []);
          } else if (msg.event === 'hotkeys:updated') {
            setHotkeys(msg.payload ?? []);
          } else if (msg.event === 'integrations:updated') {
            setIntegrations(msg.payload ?? []);
          } else if (msg.event === 'settings:updated') {
            setSettings((prev) => ({ ...(prev ?? msg.payload), ...msg.payload, aiApiKey: prev?.aiApiKey ?? '' }));
          } else if (msg.event === 'button:feedback') {
            setPressedButtonId(msg.payload.buttonId);
            setTimeout(() => setPressedButtonId(null), 240);
          } else if (msg.event === 'sound:play' && role === 'desktop') {
            void playSoundPayload(msg.payload);
          } else if (msg.event === 'sound:stop' && role === 'desktop') {
            stopAllSounds();
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (alive) {
          setConnected(false);
          timer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      wsRef.current?.close();
    };
  }, [role, token, customHost, playSoundPayload, stopAllSounds]);

  const pressButton = useCallback(
    (buttonId: string, trigger: 'single' | 'double' | 'long' = 'single') => {
      wsRef.current?.send(
        JSON.stringify({
          event: 'button:press',
          payload: { buttonId, trigger, profileId: activeProfileId }
        })
      );
    },
    [activeProfileId]
  );

  const switchProfile = useCallback(
    async (profileId: string) => {
      setActiveProfileId(profileId);
      await fetch(`${apiBase}/api/profiles/active`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ profileId })
      });
    },
    [apiBase, apiHeaders]
  );

  const saveProfile = useCallback(
    async (profile: Profile) => {
      await fetch(`${apiBase}/api/profiles`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(profile)
      });
    },
    [apiBase, apiHeaders]
  );

  const deleteProfile = useCallback(
    async (profileId: string) => {
      await fetch(`${apiBase}/api/profiles/${profileId}`, {
        method: 'DELETE',
        headers: apiHeaders()
      });
    },
    [apiBase, apiHeaders]
  );

  const saveMacros = useCallback(
    async (next: Macro[]) => {
      setMacros(next);
      await fetch(`${apiBase}/api/macros`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(next)
      });
    },
    [apiBase, apiHeaders]
  );

  const saveSounds = useCallback(
    async (next: SoundItem[]) => {
      setSounds(next);
      await fetch(`${apiBase}/api/sounds`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(next)
      });
    },
    [apiBase, apiHeaders]
  );

  const saveHotkeys = useCallback(
    async (next: HotkeyBinding[]) => {
      setHotkeys(next);
      const res = await fetch(`${apiBase}/api/hotkeys`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(next)
      });
      const data = await res.json();
      setHotkeyConflicts(data.conflicts ?? []);
    },
    [apiBase, apiHeaders]
  );

  const saveIntegrations = useCallback(
    async (next: Integration[]) => {
      setIntegrations(next);
      await fetch(`${apiBase}/api/integrations`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(next)
      });
    },
    [apiBase, apiHeaders]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const res = await fetch(`${apiBase}/api/settings`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch)
      });
      const next = await res.json();
      setSettings(next);
    },
    [apiBase, apiHeaders]
  );

  const executeSingleAction = useCallback(
    async (action: any) => {
      const res = await fetch(`${apiBase}/api/actions/execute`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(action)
      });
      return res.json();
    },
    [apiBase, apiHeaders]
  );

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  return {
    connected,
    profiles,
    activeProfile,
    activeProfileId,
    devices,
    logs,
    integrations,
    macros,
    sounds,
    hotkeys,
    hotkeyConflicts,
    plugins,
    settings,
    pressedButtonId,
    pressButton,
    switchProfile,
    saveProfile,
    deleteProfile,
    saveMacros,
    saveSounds,
    saveHotkeys,
    saveIntegrations,
    updateSettings,
    executeSingleAction,
    playSoundPayload,
    stopAllSounds,
    refresh: fetchInitial
  };
}
