import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Copy,
  Download,
  Grid,
  Keyboard,
  Layers,
  LayoutDashboard,
  Play,
  Plus,
  Puzzle,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Trash2,
  Upload,
  Usb,
  Volume2,
  Wifi,
  WifiOff,
  Workflow,
  Zap
} from 'lucide-react';
import { useRegularPad } from './hooks/useRegularPad';
import { DeckEditor } from './components/DeckEditor';
import { SoundboardView } from './components/SoundboardView';
import { MacrosView } from './components/MacrosView';
import { HotkeysView } from './components/HotkeysView';
import { IntegrationsView } from './components/IntegrationsView';
import { AiAssistantView } from './components/AiAssistantView';
import { SettingsView } from './components/SettingsView';
import { OnboardingWizard } from './components/OnboardingWizard';
import { translations } from './i18n/translations';
import { DeckIcon } from './utils/icons';
import type { ActionSpec, Profile } from './types';

type TabKey =
  | 'overview'
  | 'devices'
  | 'editor'
  | 'profiles'
  | 'actions'
  | 'soundboard'
  | 'macros'
  | 'hotkeys'
  | 'integrations'
  | 'ai'
  | 'settings';

const QUICK_ACTIONS_LIBRARY: Array<{ name: string; category: string; spec: Omit<ActionSpec, 'id'> }> = [
  { name: 'Volume Up', category: 'System', spec: { category: 'system', type: 'volume_up', label: 'Volume Up', params: { step: 5 } } },
  { name: 'Volume Down', category: 'System', spec: { category: 'system', type: 'volume_down', label: 'Volume Down', params: { step: 5 } } },
  { name: 'Toggle Mute', category: 'System', spec: { category: 'system', type: 'volume_mute', label: 'Toggle Mute', params: {} } },
  { name: 'Take Screenshot', category: 'System', spec: { category: 'system', type: 'screenshot', label: 'Take Screenshot', params: {} } },
  { name: 'Lock Windows', category: 'System', spec: { category: 'system', type: 'lock_pc', label: 'Lock Windows', params: {}, requiresConfirmation: true } },
  { name: 'Play / Pause Media', category: 'Media', spec: { category: 'media', type: 'media_play_pause', label: 'Play / Pause', params: {} } },
  { name: 'Next Track', category: 'Media', spec: { category: 'media', type: 'media_next', label: 'Next Track', params: {} } },
  { name: 'Previous Track', category: 'Media', spec: { category: 'media', type: 'media_prev', label: 'Previous Track', params: {} } },
  { name: 'Open Notepad', category: 'Application', spec: { category: 'application', type: 'open_app', label: 'Open Notepad', params: { target: 'notepad.exe' } } },
  { name: 'Open Windows Settings', category: 'System', spec: { category: 'system', type: 'open_win_settings', label: 'Windows Settings', params: { page: 'ms-settings:' } } },
  { name: 'OBS Toggle Record', category: 'OBS Studio', spec: { category: 'custom', type: 'obs_toggle_record', label: 'OBS Toggle Record', params: {} } },
  { name: 'OBS Toggle Stream', category: 'OBS Studio', spec: { category: 'custom', type: 'obs_toggle_stream', label: 'OBS Toggle Stream', params: {} } }
];

export const App: React.FC = () => {
  const {
    connected,
    profiles,
    activeProfile,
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
    refresh
  } = useRegularPad('desktop');

  const [tab, setTab] = useState<TabKey>('overview');
  const [qrInfo, setQrInfo] = useState<{ pairingCode: string; url: string; qrDataUrl: string; localIp: string; port?: number } | null>(null);
  const [sysInfo, setSysInfo] = useState<Record<string, any> | null>(null);
  const [usbStatus, setUsbStatus] = useState<{
    adbAvailable: boolean;
    devices: Array<{ serial: string; state: string; model?: string; reverseActive: boolean }>;
    usbInterfaces: Array<{ name: string; address: string }>;
  } | null>(null);
  const [usbMsg, setUsbMsg] = useState('');
  const [actionSearch, setActionSearch] = useState('');
  const [forceOnboarding, setForceOnboarding] = useState(false);

  const lang = settings?.language ?? 'en';
  const t = translations[lang];

  useEffect(() => {
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings?.theme ?? 'crimson-obsidian');
  }, [settings?.theme]);

  const loadMeta = () => {
    fetch('/api/pairing/qr').then((r) => r.json()).then(setQrInfo).catch(() => {});
    fetch('/api/system/info').then((r) => r.json()).then(setSysInfo).catch(() => {});
    fetch('/api/usb/status').then((r) => r.json()).then(setUsbStatus).catch(() => {});
  };

  useEffect(() => {
    loadMeta();
  }, []);

  const navItems: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ size?: number }> }> = [
    { key: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { key: 'devices', label: t.nav.devices, icon: Smartphone },
    { key: 'editor', label: t.nav.editor, icon: Grid },
    { key: 'profiles', label: t.nav.profiles, icon: Layers },
    { key: 'actions', label: t.nav.actions, icon: Zap },
    { key: 'soundboard', label: t.nav.soundboard, icon: Volume2 },
    { key: 'macros', label: t.nav.macros, icon: Workflow },
    { key: 'hotkeys', label: t.nav.hotkeys, icon: Keyboard },
    { key: 'integrations', label: t.nav.integrations, icon: Puzzle },
    { key: 'ai', label: t.nav.ai, icon: Bot },
    { key: 'settings', label: t.nav.settings, icon: Settings }
  ];

  const createProfile = async (customName?: string) => {
    const now = new Date().toISOString();
    const p: Profile = {
      id: `profile-${Date.now()}`,
      name: customName?.trim() || `Profile ${profiles.length + 1}`,
      icon: 'Layers',
      color: '#f97316',
      pages: [{ id: `page-${Date.now()}`, name: 'Page 1', rows: 4, cols: 4, buttons: [] }],
      folders: [],
      createdAt: now,
      updatedAt: now
    };
    await saveProfile(p);
    await switchProfile(p.id);
  };

  const duplicateProfile = async (src: Profile) => {
    const now = new Date().toISOString();
    const copy: Profile = {
      ...JSON.parse(JSON.stringify(src)),
      id: `profile-${Date.now()}`,
      name: `${src.name} (Copy)`,
      createdAt: now,
      updatedAt: now
    };
    await saveProfile(copy);
  };

  const totalConfiguredActions = useMemo(() => {
    return profiles.reduce(
      (acc, p) =>
        acc +
        p.pages.reduce(
          (pa, pg) =>
            pa +
            pg.buttons.reduce(
              (ba, b) => ba + b.singleClickActions.length + b.doubleClickActions.length + b.longPressActions.length,
              0
            ),
          0
        ),
      0
    );
  }, [profiles]);

  const quickButtons = useMemo(() => {
    return activeProfile?.pages[0]?.buttons.slice(0, 8) ?? [];
  }, [activeProfile]);

  const showOnboarding = forceOnboarding || (settings !== null && !settings.onboardingCompleted);

  return (
    <div className="rp-shell">
      <aside className="rp-sidebar">
        <div className="rp-brand">
          <div className="rp-brand-mark">RP</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{t.appName}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.subtitle}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1, overflowY: 'auto' }}>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={`rp-nav-item ${tab === item.key ? 'active' : ''}`}
                onClick={() => setTab(item.key)}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
            fontSize: 12,
            color: 'var(--text-muted)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            {connected ? <Wifi size={14} color="#eab308" /> : <WifiOff size={14} color="#ef4444" />}
            <span>{connected ? t.status.connected : t.status.offline}</span>
          </span>
          <span style={{ fontSize: 11 }}>{devices.filter((d) => d.connected).length} 📱</span>
        </div>
      </aside>

      <main className="rp-main">
        <header className="rp-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              {navItems.find((n) => n.key === tab)?.label}
            </h2>
            {activeProfile && <span className="badge-yellow">{activeProfile.name}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <select
              className="rp-select"
              style={{ width: 175 }}
              value={activeProfile?.id ?? ''}
              onChange={(e) => void switchProfile(e.target.value)}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <a
              href="/mobile"
              target="_blank"
              rel="noreferrer"
              className="rp-btn rp-btn-primary"
              style={{ textDecoration: 'none' }}
            >
              <Smartphone size={14} /> {t.status.openMobile}
            </a>
          </div>
        </header>

        <div className="rp-content">
          {tab === 'overview' && (
            <div style={{ display: 'grid', gap: 18 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
                <div className="rp-card">
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.overview.serverStatus}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6, color: connected ? '#eab308' : '#ef4444' }}>
                    {connected ? t.overview.online : t.status.offline}
                  </div>
                </div>
                <div className="rp-card">
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.overview.pairedDevices}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                    {devices.filter((d) => d.connected).length} / {devices.length}
                  </div>
                </div>
                <div className="rp-card">
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.overview.activeKeys}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>{totalConfiguredActions} actions</div>
                </div>
                <div className="rp-card">
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.overview.localIp}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>
                    {sysInfo?.localIp ?? '127.0.0.1'}:{sysInfo?.port ?? 4747}
                  </div>
                </div>
              </div>

              {/* Quick Access Keys */}
              <div className="rp-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <h3 style={{ margin: 0, fontSize: 15 }}>{t.overview.quickAccess}</h3>
                  <button className="rp-btn" onClick={() => setTab('editor')}>
                    Customize Deck
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))', gap: 12 }}>
                  {quickButtons.map((btn) => (
                    <button
                      key={btn.id}
                      className={`deck-key ${pressedButtonId === btn.id ? 'pressed' : ''}`}
                      style={{ borderTop: `3px solid ${btn.color}` }}
                      onClick={() => pressButton(btn.id, 'single')}
                    >
                      <DeckIcon name={btn.icon} size={22} color={btn.color} />
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: '#fff' }}>{btn.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 18 }}>
                <div className="rp-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h3 style={{ margin: 0, fontSize: 15 }}>{t.overview.recentActions}</h3>
                    {logs.length > 0 && (
                      <button
                        className="rp-btn"
                        style={{ padding: '4px 9px', fontSize: 11.5 }}
                        onClick={async () => {
                          await fetch('/api/logs', { method: 'DELETE' });
                          refresh();
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {logs.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{t.overview.noLogs}</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                      {logs.slice(0, 12).map((l) => (
                        <div
                          key={l.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                            fontSize: 12.5,
                            padding: '8px 10px',
                            background: 'var(--bg-base)',
                            borderRadius: 8
                          }}
                        >
                          <div>
                            <strong>{l.label}</strong>{' '}
                            <span style={{ color: 'var(--text-muted)' }}>({l.source})</span>
                            {l.detail && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{l.detail}</div>}
                          </div>
                          <span className={l.status === 'success' ? 'badge-yellow' : 'badge-red'}>{l.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rp-card">
                  <h3 style={{ marginTop: 0, fontSize: 15 }}>{t.overview.desktopHost}</h3>
                  {sysInfo && (
                    <div style={{ display: 'grid', gap: 9, fontSize: 13 }}>
                      <div>Hostname: <strong>{sysInfo.hostname}</strong></div>
                      <div>OS / Arch: <strong>{sysInfo.platform} ({sysInfo.arch})</strong></div>
                      <div>CPU Cores: <strong>{sysInfo.cpus}</strong></div>
                      <div>Memory: <strong>{sysInfo.freeMemGb} GB free / {sysInfo.totalMemGb} GB</strong></div>
                      <div>Mobile URL: <code style={{ color: '#eab308' }}>{sysInfo.mobileUrl}</code></div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'devices' && (
            <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 20 }}>
              <div className="rp-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <QrCode size={18} color="#eab308" />
                  <h3 style={{ margin: 0, fontSize: 15 }}>QR & LAN Mobile Pairing</h3>
                </div>
                {qrInfo?.qrDataUrl && (
                  <img src={qrInfo.qrDataUrl} alt="Pairing QR" style={{ width: 215, height: 215, borderRadius: 12 }} />
                )}
                <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
                  Pairing Code: <strong style={{ color: '#eab308', fontSize: 18 }}>{qrInfo?.pairingCode}</strong>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', wordBreak: 'break-all', textAlign: 'center' }}>
                  {qrInfo?.url}
                </div>
                <button
                  className="rp-btn"
                  onClick={async () => {
                    const res = await fetch('/api/pairing/regenerate', { method: 'POST' });
                    setQrInfo(await res.json());
                  }}
                >
                  <RefreshCw size={13} /> Regenerate Code
                </button>
              </div>

              <div style={{ display: 'grid', gap: 18 }}>
                <div className="rp-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Usb size={17} color="#eab308" />
                      <h3 style={{ margin: 0, fontSize: 15 }}>USB Wired Connection (ADB & USB Tethering)</h3>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="rp-btn" onClick={loadMeta}>
                        <RefreshCw size={13} /> Scan USB
                      </button>
                      <button
                        className="rp-btn rp-btn-primary"
                        onClick={async () => {
                          const res = await fetch('/api/usb/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
                          const data = await res.json();
                          setUsbMsg(data.detail ?? '');
                          if (data.status) setUsbStatus(data.status);
                        }}
                      >
                        <Usb size={13} /> Bridge USB Phone
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10 }}>
                    Plug your phone into PC via USB cable. Regular Pad automatically forwards <code>127.0.0.1:4747</code> over ADB, or use USB Tethering interfaces below.
                  </div>
                  {usbMsg && <div className="badge-yellow" style={{ marginBottom: 10 }}>{usbMsg}</div>}
                  {usbStatus?.devices && usbStatus.devices.length > 0 ? (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {usbStatus.devices.map((u) => (
                        <div key={u.serial} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-base)', borderRadius: 8, fontSize: 12.5 }}>
                          <span><strong>{u.model ?? u.serial}</strong> <span style={{ color: 'var(--text-muted)' }}>({u.state})</span></span>
                          <span className={u.reverseActive ? 'badge-yellow' : 'badge-red'}>
                            {u.reverseActive ? 'USB Tunnel Active (127.0.0.1:4747)' : u.state}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      No ADB USB devices detected yet. {usbStatus?.usbInterfaces?.length ? `USB Network IPs: ${usbStatus.usbInterfaces.map((i) => i.address).join(', ')}` : ''}
                    </div>
                  )}
                </div>

                <div className="rp-card">
                  <h3 style={{ marginTop: 0, fontSize: 15 }}>Connected & Paired Devices ({devices.length})</h3>
                {devices.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    No mobile devices paired yet. Scan the QR code or open the Mobile Controller URL on your phone over Wi-Fi.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {devices.map((d) => (
                      <div
                        key={d.id}
                        style={{
                          display: 'grid',
                          gap: 10,
                          padding: 14,
                          background: 'var(--bg-base)',
                          borderRadius: 10,
                          border: '1px solid var(--border-subtle)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <div style={{ fontWeight: 700 }}>{d.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {d.ip} • {d.connected ? 'Online' : 'Disconnected'}
                            </div>
                          </div>
                          <button
                            className="rp-btn"
                            style={{ color: '#ef4444' }}
                            onClick={async () => {
                              await fetch(`/api/devices/${d.id}`, { method: 'DELETE' });
                              refresh();
                            }}
                          >
                            <Trash2 size={14} /> Revoke
                          </button>
                        </div>

                        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
                          {(['executeActions', 'editLayout', 'systemPower'] as const).map((perm) => (
                            <label key={perm} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <input
                                type="checkbox"
                                checked={d.permissions[perm]}
                                onChange={async (e) => {
                                  await fetch(`/api/devices/${d.id}`, {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ permissions: { [perm]: e.target.checked } })
                                  });
                                  refresh();
                                }}
                              />
                              {perm === 'executeActions'
                                ? 'Execute Actions'
                                : perm === 'editLayout'
                                  ? 'Edit Layout'
                                  : 'System Power / Custom Commands'}
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                </div>
              </div>
            </div>
          )}

          {tab === 'editor' && activeProfile && (
            <DeckEditor
              profile={activeProfile}
              pressedButtonId={pressedButtonId}
              macros={macros}
              sounds={sounds}
              integrations={integrations}
              plugins={plugins}
              onSaveProfile={saveProfile}
              onPressButton={(id, tr) => pressButton(id, tr)}
            />
          )}

          {tab === 'profiles' && (
            <div className="rp-card" style={{ display: 'grid', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <h3 style={{ margin: 0 }}>Profiles & Auto-Switch Rules</h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  <label className="rp-btn" style={{ cursor: 'pointer' }}>
                    <Upload size={14} /> Import Profile
                    <input
                      type="file"
                      accept=".json"
                      hidden
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const parsed = JSON.parse(await file.text()) as Profile;
                        await saveProfile({ ...parsed, id: `profile-${Date.now()}` });
                      }}
                    />
                  </label>
                  <button className="rp-btn rp-btn-primary" onClick={() => void createProfile()}>
                    <Plus size={14} /> New Profile
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className="rp-card"
                    style={{
                      background: 'var(--bg-base)',
                      borderColor: p.id === activeProfile?.id ? 'var(--accent-yellow)' : 'var(--border-subtle)',
                      display: 'grid',
                      gap: 10
                    }}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        className="rp-input"
                        style={{ fontWeight: 700 }}
                        value={p.name}
                        onChange={(e) => void saveProfile({ ...p, name: e.target.value })}
                      />
                      <span className="badge-yellow">{p.pages.reduce((a, pg) => a + pg.buttons.length, 0)} keys</span>
                    </div>

                    <div>
                      <label style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Auto-Switch When Active App Is (e.g. Discord.exe)</label>
                      <input
                        className="rp-input"
                        placeholder="e.g. obs64.exe"
                        value={p.autoSwitchApp ?? ''}
                        onChange={(e) => void saveProfile({ ...p, autoSwitchApp: e.target.value })}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        className={`rp-btn ${p.id === activeProfile?.id ? 'rp-btn-yellow' : 'rp-btn-primary'}`}
                        onClick={() => void switchProfile(p.id)}
                      >
                        {p.id === activeProfile?.id ? 'Active' : 'Activate'}
                      </button>
                      <button className="rp-btn" onClick={() => void duplicateProfile(p)} title="Duplicate">
                        <Copy size={13} />
                      </button>
                      <button
                        className="rp-btn"
                        title="Export JSON"
                        onClick={() => {
                          const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${p.name.toLowerCase().replace(/\s+/g, '-')}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        <Download size={13} />
                      </button>
                      {profiles.length > 1 && (
                        <button className="rp-btn" style={{ color: '#ef4444' }} onClick={() => void deleteProfile(p.id)}>
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'actions' && (
            <div className="rp-card" style={{ display: 'grid', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0 }}>Actions Library</h3>
                <div style={{ position: 'relative', width: 280 }}>
                  <Search size={14} style={{ position: 'absolute', top: 10, insetInlineStart: 10, color: 'var(--text-muted)' }} />
                  <input
                    className="rp-input"
                    style={{ paddingInlineStart: 32 }}
                    placeholder="Filter actions..."
                    value={actionSearch}
                    onChange={(e) => setActionSearch(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
                {QUICK_ACTIONS_LIBRARY.filter(
                  (a) =>
                    a.name.toLowerCase().includes(actionSearch.toLowerCase()) ||
                    a.category.toLowerCase().includes(actionSearch.toLowerCase())
                ).map((item) => (
                  <div key={item.name} className="rp-card" style={{ background: 'var(--bg-base)', display: 'grid', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{item.name}</strong>
                      <span className="badge-yellow">{item.category}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Type: <code>{item.spec.type}</code></div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="rp-btn rp-btn-primary"
                        onClick={() => void executeSingleAction({ ...item.spec, id: `test-${Date.now()}` })}
                      >
                        <Play size={13} /> Execute
                      </button>
                      {activeProfile?.pages[0] && (
                        <button
                          className="rp-btn"
                          onClick={async () => {
                            const pg = activeProfile.pages[0];
                            for (let r = 0; r < pg.rows; r++) {
                              for (let c = 0; c < pg.cols; c++) {
                                if (!pg.buttons.some((b) => b.row === r && b.col === c)) {
                                  await saveProfile({
                                    ...activeProfile,
                                    pages: activeProfile.pages.map((p, idx) =>
                                      idx === 0
                                        ? {
                                            ...p,
                                            buttons: [
                                              ...p.buttons,
                                              {
                                                id: `btn-${Date.now()}`,
                                                row: r,
                                                col: c,
                                                label: item.name.slice(0, 14),
                                                icon: 'Zap',
                                                color: '#f97316',
                                                singleClickActions: [{ ...item.spec, id: `act-${Date.now()}` }],
                                                doubleClickActions: [],
                                                longPressActions: []
                                              }
                                            ]
                                          }
                                        : p
                                    )
                                  });
                                  setTab('editor');
                                  return;
                                }
                              }
                            }
                          }}
                        >
                          <Plus size={13} /> Add to Deck
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'soundboard' && (
            <SoundboardView
              sounds={sounds}
              activeProfile={activeProfile}
              onSaveSounds={saveSounds}
              onSaveProfile={saveProfile}
              onPlayLocal={playSoundPayload}
              onStopAll={stopAllSounds}
            />
          )}

          {tab === 'macros' && (
            <MacrosView
              macros={macros}
              activeProfile={activeProfile}
              onSaveMacros={saveMacros}
              onSaveProfile={saveProfile}
            />
          )}

          {tab === 'hotkeys' && (
            <HotkeysView
              hotkeys={hotkeys}
              conflicts={hotkeyConflicts}
              profiles={profiles}
              onSaveHotkeys={saveHotkeys}
              onTestButtonFlash={(id) => pressButton(id, 'single')}
            />
          )}

          {tab === 'integrations' && (
            <IntegrationsView
              integrations={integrations}
              plugins={plugins}
              onSaveIntegrations={saveIntegrations}
              onRefreshPlugins={refresh}
              onExecuteAction={executeSingleAction}
            />
          )}

          {tab === 'ai' && <AiAssistantView settings={settings} onUpdateSettings={updateSettings} />}

          {tab === 'settings' && settings && (
            <SettingsView
              settings={settings}
              onUpdateSettings={updateSettings}
              onRefreshAll={refresh}
              onReopenOnboarding={() => setForceOnboarding(true)}
            />
          )}
        </div>
      </main>

      {showOnboarding && (
        <OnboardingWizard
          qrInfo={qrInfo}
          connectedDevicesCount={devices.length}
          profiles={profiles}
          onCreateFirstProfile={async (name) => createProfile(name)}
          onComplete={async () => {
            setForceOnboarding(false);
            await updateSettings({ onboardingCompleted: true });
          }}
        />
      )}
    </div>
  );
};
