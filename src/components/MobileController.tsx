import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Grid,
  Layers,
  LogOut,
  Maximize2,
  Minimize2,
  Settings,
  Smartphone,
  Usb,
  Wifi,
  WifiOff
} from 'lucide-react';
import { useRegularPad } from '../hooks/useRegularPad';
import { translations } from '../i18n/translations';
import type { AppSettings, DeckButton } from '../types';
import { DeckIcon } from '../utils/icons';

type MobileTab = 'deck' | 'profiles' | 'logs' | 'settings';
type ConnMode = 'usb' | 'wifi';

const isCapacitorNative =
  typeof (window as any).Capacitor !== 'undefined' &&
  Boolean((window as any).Capacitor?.isNativePlatform?.());

export const MobileController: React.FC = () => {
  const [token, setToken] = useState<string>(() => localStorage.getItem('rp_mobile_token') ?? '');
  const [connMode, setConnMode] = useState<ConnMode>(() => {
    const saved = localStorage.getItem('rp_mobile_conn_mode') as ConnMode | null;
    if (saved) return saved;
    return isCapacitorNative ? 'usb' : 'wifi';
  });
  const [customHost, setCustomHost] = useState<string>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('host');
    if (fromUrl) return fromUrl;
    const saved = localStorage.getItem('rp_mobile_host');
    if (saved) return saved;
    return isCapacitorNative ? '127.0.0.1:4747' : '';
  });
  const [code, setCode] = useState<string>(() => new URLSearchParams(window.location.search).get('code') ?? '');
  const [deviceName, setDeviceName] = useState('Android Controller');
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [tab, setTab] = useState<MobileTab>('deck');
  const [pageIdx, setPageIdx] = useState(0);
  const [folderStack, setFolderStack] = useState<string[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Local mobile UI preferences (sync defaults from desktop settings when available, overridable locally)
  const [localTheme, setLocalTheme] = useState<AppSettings['theme']>(
    () => (localStorage.getItem('rp_mobile_theme') as AppSettings['theme']) || 'crimson-obsidian'
  );
  const [localLang, setLocalLang] = useState<'en' | 'fa'>(
    () => (localStorage.getItem('rp_mobile_lang') as 'en' | 'fa') || 'en'
  );
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(
    () => localStorage.getItem('rp_mobile_haptics') !== 'false'
  );

  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);

  const effectiveHost =
    connMode === 'usb' ? '127.0.0.1:4747' : customHost || (isCapacitorNative ? '192.168.1.100:4747' : '');

  const { connected, profiles, activeProfile, logs, settings, pressButton, switchProfile, pressedButtonId, refresh } =
    useRegularPad('mobile', token, effectiveHost || undefined);

  const apiBase = effectiveHost ? `http://${effectiveHost.replace(/^https?:\/\//, '')}` : '';
  const t = translations[localLang];

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', localTheme);
    localStorage.setItem('rp_mobile_theme', localTheme);
  }, [localTheme]);

  useEffect(() => {
    document.documentElement.dir = localLang === 'fa' ? 'rtl' : 'ltr';
    localStorage.setItem('rp_mobile_lang', localLang);
  }, [localLang]);

  useEffect(() => {
    if (settings?.theme && !localStorage.getItem('rp_mobile_theme')) {
      setLocalTheme(settings.theme);
    }
    if (settings?.language && !localStorage.getItem('rp_mobile_lang')) {
      setLocalLang(settings.language);
    }
  }, [settings]);

  const applyConnectionMode = (mode: ConnMode, hostOverride?: string) => {
    setConnMode(mode);
    localStorage.setItem('rp_mobile_conn_mode', mode);
    if (mode === 'usb') {
      setCustomHost('127.0.0.1:4747');
      localStorage.setItem('rp_mobile_host', '127.0.0.1:4747');
    } else if (hostOverride !== undefined) {
      setCustomHost(hostOverride);
      localStorage.setItem('rp_mobile_host', hostOverride);
    }
  };

  const pair = async (pairCode: string) => {
    setError('');
    try {
      const res = await fetch(`${apiBase}/api/pairing/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: pairCode.trim(), deviceName })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Pairing failed');
        return;
      }
      localStorage.setItem('rp_mobile_token', data.token);
      if (effectiveHost) localStorage.setItem('rp_mobile_host', effectiveHost);
      setToken(data.token);
    } catch {
      setError(
        connMode === 'usb'
          ? 'Cannot reach PC over USB (127.0.0.1:4747). Make sure Regular Pad Desktop is open and USB Debugging is authorized.'
          : 'Cannot reach Regular Pad desktop server. Verify Wi-Fi and IP:Port.'
      );
    }
  };

  const testDesktopConnection = async () => {
    setStatusMsg('Checking desktop host...');
    try {
      const res = await fetch(`${apiBase}/api/health`);
      const data = await res.json();
      if (res.ok && data.ok) {
        setStatusMsg(`Connected: ${data.name} v${data.version} on port ${data.port}`);
      } else {
        setStatusMsg('Desktop responded with error.');
      }
    } catch {
      setStatusMsg(`Unreachable at ${apiBase || window.location.origin}`);
    }
  };

  useEffect(() => {
    const urlCode = new URLSearchParams(window.location.search).get('code');
    if (urlCode && !token) {
      void pair(urlCode);
    }
  }, []);

  useEffect(() => {
    setFolderStack([]);
    setPageIdx(0);
  }, [activeProfile?.id]);

  const disconnect = () => {
    localStorage.removeItem('rp_mobile_token');
    setToken('');
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch {
      // ignore WebView fullscreen restriction
    }
  };

  if (!token) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 18, background: 'var(--bg-base)' }}>
        <div className="rp-card" style={{ width: '100%', maxWidth: 420, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div className="rp-brand-mark">RP</div>
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>{t.appName} Mobile</h2>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>USB Wired or Local Wi-Fi Controller</span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              className={`rp-btn ${connMode === 'usb' ? 'rp-btn-yellow' : ''}`}
              onClick={() => applyConnectionMode('usb')}
            >
              <Usb size={14} /> USB Cable
            </button>
            <button
              className={`rp-btn ${connMode === 'wifi' ? 'rp-btn-yellow' : ''}`}
              onClick={() => applyConnectionMode('wifi', customHost === '127.0.0.1:4747' ? '' : customHost)}
            >
              <Wifi size={14} /> Wi-Fi / LAN
            </button>
          </div>

          <div>
            <label style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Device Name</label>
            <input
              className="rp-input"
              placeholder="e.g. Galaxy S25"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
            />
          </div>

          {connMode === 'usb' ? (
            <div style={{ padding: 10, borderRadius: 8, background: 'var(--bg-base)', border: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--text-muted)' }}>
              USB Wired Mode targets <strong style={{ color: '#eab308' }}>127.0.0.1:4747</strong> via Regular Pad Desktop ADB tunnel. Plug in your phone via USB cable and keep Regular Pad open on Windows.
            </div>
          ) : (
            <div>
              <label style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Desktop IP:Port</label>
              <input
                className="rp-input"
                placeholder="e.g. 192.168.1.25:4747"
                value={customHost}
                onChange={(e) => {
                  setCustomHost(e.target.value);
                  localStorage.setItem('rp_mobile_host', e.target.value);
                }}
              />
            </div>
          )}

          <div>
            <label style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>6-Digit Pairing Code</label>
            <input
              className="rp-input"
              inputMode="numeric"
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>

          {error && <div style={{ color: '#ef4444', fontSize: 12.5 }}>{error}</div>}
          <button className="rp-btn rp-btn-primary" style={{ padding: '11px 16px' }} onClick={() => void pair(code)}>
            Connect to Desktop
          </button>
        </div>
      </div>
    );
  }

  const currentFolderId = folderStack[folderStack.length - 1] ?? null;
  const currentFolder = currentFolderId
    ? activeProfile?.folders?.find((f) => f.id === currentFolderId) ?? null
    : null;
  const activePages = currentFolder ? currentFolder.pages : activeProfile?.pages ?? [];
  const safePageIdx = Math.min(pageIdx, Math.max(0, activePages.length - 1));
  const page = activePages[safePageIdx];

  const handlePointerDown = (btn: DeckButton) => {
    longPressFiredRef.current = false;
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      if (hapticsEnabled) navigator.vibrate?.([30, 20, 30]);
      if (!btn.isFolder && btn.longPressActions.length > 0) {
        pressButton(btn.id, 'long');
      }
    }, 520);
  };

  const handlePointerUp = (btn: DeckButton) => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (longPressFiredRef.current) return;

    if (hapticsEnabled) navigator.vibrate?.(22);

    if (btn.isFolder && btn.targetFolderId) {
      setFolderStack((prev) => [...prev, btn.targetFolderId!]);
      setPageIdx(0);
      return;
    }

    const now = Date.now();
    if (btn.doubleClickActions.length > 0 && lastTapRef.current?.id === btn.id && now - lastTapRef.current.time < 320) {
      lastTapRef.current = null;
      pressButton(btn.id, 'double');
      return;
    }
    lastTapRef.current = { id: btn.id, time: now };
    pressButton(btn.id, 'single');
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-base)',
        touchAction: 'manipulation'
      }}
    >
      {/* Top Bar matching Desktop */}
      <header
        style={{
          height: 54,
          background: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 12px',
          gap: 8
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="rp-brand-mark" style={{ width: 28, height: 28, fontSize: 11 }}>RP</div>
          {connected ? (
            connMode === 'usb' ? (
              <Usb size={15} color="#eab308" />
            ) : (
              <Wifi size={15} color="#eab308" />
            )
          ) : (
            <WifiOff size={15} color="#ef4444" />
          )}
          <select
            className="rp-select"
            style={{ width: 'auto', padding: '4px 8px', fontSize: 12.5 }}
            value={activeProfile?.id ?? ''}
            onChange={(e) => void switchProfile(e.target.value)}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {folderStack.length > 0 && tab === 'deck' && (
            <button
              className="rp-btn rp-btn-yellow"
              style={{ padding: '4px 8px', fontSize: 12 }}
              onClick={() => {
                setFolderStack((prev) => prev.slice(0, -1));
                setPageIdx(0);
              }}
            >
              <ChevronLeft size={13} /> Back
            </button>
          )}
          <button className="rp-btn" style={{ padding: '5px 8px' }} onClick={toggleFullscreen} title="Fullscreen">
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {tab === 'deck' && page && (
          <>
            {activePages.length > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
                <button
                  className="rp-btn"
                  style={{ padding: '4px 9px' }}
                  disabled={safePageIdx === 0}
                  onClick={() => setPageIdx(Math.max(0, safePageIdx - 1))}
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="badge-yellow">
                  {page.name} ({safePageIdx + 1}/{activePages.length})
                </span>
                <button
                  className="rp-btn"
                  style={{ padding: '4px 9px' }}
                  disabled={safePageIdx >= activePages.length - 1}
                  onClick={() => setPageIdx(Math.min(activePages.length - 1, safePageIdx + 1))}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            <div
              className="deck-grid"
              style={{
                flex: 1,
                gridTemplateColumns: `repeat(${page.cols}, minmax(0, 1fr))`,
                alignContent: 'center',
                maxWidth: 780,
                width: '100%',
                margin: '0 auto'
              }}
            >
              {Array.from({ length: page.rows * page.cols }).map((_, idx) => {
                const r = Math.floor(idx / page.cols);
                const c = idx % page.cols;
                const btn = page.buttons.find((b) => b.row === r && b.col === c);
                if (!btn) {
                  return <div key={`${r}-${c}`} className="deck-key deck-key-empty" style={{ opacity: 0.22 }} />;
                }
                const imgSrc =
                  btn.customImage && btn.customImage.startsWith('/uploads/')
                    ? `${apiBase}${btn.customImage}`
                    : btn.customImage;
                return (
                  <button
                    key={btn.id}
                    className={`deck-key ${pressedButtonId === btn.id ? 'pressed' : ''}`}
                    style={{
                      borderTop: `3px solid ${btn.color}`,
                      background: btn.bgColor || '#111115',
                      gridColumn: btn.colSpan && btn.colSpan > 1 ? `span ${btn.colSpan}` : undefined,
                      gridRow: btn.rowSpan && btn.rowSpan > 1 ? `span ${btn.rowSpan}` : undefined
                    }}
                    onPointerDown={() => handlePointerDown(btn)}
                    onPointerUp={() => handlePointerUp(btn)}
                    onPointerCancel={() => {
                      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                    }}
                  >
                    {btn.isFolder && <span className="deck-key-badge">FOLDER</span>}
                    {imgSrc ? (
                      <img src={imgSrc} alt={btn.label} style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 7 }} />
                    ) : (
                      <DeckIcon name={btn.icon} size={24} color={btn.color} />
                    )}
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: '#fff', textAlign: 'center', lineHeight: 1.15 }}>
                      {btn.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {tab === 'profiles' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>{t.nav.profiles}</h3>
            {profiles.map((p) => (
              <div
                key={p.id}
                className="rp-card"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderColor: p.id === activeProfile?.id ? 'var(--accent-yellow)' : 'var(--border-subtle)'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {p.pages.length} page(s) • {p.pages.reduce((a, pg) => a + pg.buttons.length, 0)} keys
                  </div>
                </div>
                <button
                  className={`rp-btn ${p.id === activeProfile?.id ? 'rp-btn-yellow' : 'rp-btn-primary'}`}
                  onClick={() => {
                    void switchProfile(p.id);
                    setTab('deck');
                  }}
                >
                  {p.id === activeProfile?.id ? 'Active' : 'Use'}
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'logs' && (
          <div className="rp-card" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>{t.overview.recentActions}</h3>
              <button className="rp-btn" onClick={() => void refresh()}>
                Refresh
              </button>
            </div>
            {logs.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{t.overview.noLogs}</div>
            ) : (
              logs.slice(0, 20).map((l) => (
                <div
                  key={l.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    background: 'var(--bg-base)',
                    borderRadius: 8,
                    fontSize: 12.5
                  }}
                >
                  <div>
                    <strong>{l.label}</strong> <span style={{ color: 'var(--text-muted)' }}>({l.source})</span>
                    {l.detail && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{l.detail}</div>}
                  </div>
                  <span className={l.status === 'success' ? 'badge-yellow' : 'badge-red'}>{l.status}</span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'settings' && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="rp-card" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Smartphone size={17} color="#eab308" />
                <h3 style={{ margin: 0, fontSize: 15 }}>Connection (USB Cable & Wi-Fi)</h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  className={`rp-btn ${connMode === 'usb' ? 'rp-btn-yellow' : ''}`}
                  onClick={() => applyConnectionMode('usb')}
                >
                  <Usb size={14} /> USB Wired (ADB)
                </button>
                <button
                  className={`rp-btn ${connMode === 'wifi' ? 'rp-btn-yellow' : ''}`}
                  onClick={() => applyConnectionMode('wifi', customHost === '127.0.0.1:4747' ? '' : customHost)}
                >
                  <Wifi size={14} /> Wi-Fi / LAN
                </button>
              </div>

              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Target PC Host:Port</label>
                <input
                  className="rp-input"
                  value={effectiveHost}
                  disabled={connMode === 'usb'}
                  onChange={(e) => applyConnectionMode('wifi', e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="rp-btn rp-btn-primary" onClick={testDesktopConnection}>
                  Test Connection
                </button>
                <button className="rp-btn" style={{ color: '#ef4444' }} onClick={disconnect}>
                  <LogOut size={14} /> Unpair Device
                </button>
              </div>
              {statusMsg && <div className="badge-yellow">{statusMsg}</div>}
            </div>

            <div className="rp-card" style={{ display: 'grid', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>Appearance, Language & Touch</h3>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Theme</label>
                <select
                  className="rp-select"
                  value={localTheme}
                  onChange={(e) => setLocalTheme(e.target.value as AppSettings['theme'])}
                >
                  <option value="crimson-obsidian">Crimson Obsidian (Red / Orange / Yellow)</option>
                  <option value="amber-forge">Amber Forge</option>
                  <option value="midnight-ember">Midnight Ember</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Language / زبان</label>
                <select
                  className="rp-select"
                  value={localLang}
                  onChange={(e) => setLocalLang(e.target.value as 'en' | 'fa')}
                >
                  <option value="en">English (LTR)</option>
                  <option value="fa">فارسی — Persian (RTL)</option>
                </select>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={hapticsEnabled}
                  onChange={(e) => {
                    setHapticsEnabled(e.target.checked);
                    localStorage.setItem('rp_mobile_haptics', String(e.target.checked));
                  }}
                />
                Haptic Vibration Feedback
              </label>

              <button className="rp-btn" onClick={toggleFullscreen}>
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              </button>
            </div>

            <div className="rp-card" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              <strong style={{ color: '#fff' }}>Regular Pad Mobile v1.0.0</strong> • Syncs in real time with Regular Pad Desktop over USB (`adb reverse tcp:4747`) or local Wi-Fi.
            </div>
          </div>
        )}
      </main>

      {/* Bottom Navigation Bar matching Desktop Theme */}
      <nav
        style={{
          height: 58,
          background: 'var(--bg-elevated)',
          borderTop: '1px solid var(--border-subtle)',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          padding: '6px 8px',
          gap: 6
        }}
      >
        {(
          [
            { key: 'deck', label: 'Deck', icon: Grid },
            { key: 'profiles', label: t.nav.profiles, icon: Layers },
            { key: 'logs', label: 'Activity', icon: Activity },
            { key: 'settings', label: t.nav.settings, icon: Settings }
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              className={`rp-nav-item ${active ? 'active' : ''}`}
              style={{ flexDirection: 'column', gap: 2, padding: '4px 6px', justifyContent: 'center', fontSize: 11 }}
              onClick={() => setTab(item.key)}
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
