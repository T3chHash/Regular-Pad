import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LogOut, Maximize2, Minimize2, Wifi, WifiOff } from 'lucide-react';
import { useRegularPad } from '../hooks/useRegularPad';
import type { DeckButton } from '../types';
import { DeckIcon } from '../utils/icons';

export const MobileController: React.FC = () => {
  const [token, setToken] = useState<string>(() => localStorage.getItem('rp_mobile_token') ?? '');
  const [customHost, setCustomHost] = useState<string>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('host');
    return fromUrl ?? localStorage.getItem('rp_mobile_host') ?? '';
  });
  const [code, setCode] = useState<string>(() => new URLSearchParams(window.location.search).get('code') ?? '');
  const [deviceName, setDeviceName] = useState('Smartphone Controller');
  const [error, setError] = useState('');
  const [pageIdx, setPageIdx] = useState(0);
  const [folderStack, setFolderStack] = useState<string[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);

  const { connected, profiles, activeProfile, pressButton, switchProfile, pressedButtonId } = useRegularPad(
    'mobile',
    token,
    customHost || undefined
  );

  const apiBase = customHost ? `http://${customHost.replace(/^https?:\/\//, '')}` : '';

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
      if (customHost) localStorage.setItem('rp_mobile_host', customHost);
      setToken(data.token);
    } catch {
      setError('Cannot reach Regular Pad desktop server. Verify Wi-Fi and IP:Port.');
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
      // ignore iOS Safari restrictions
    }
  };

  if (!token) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: 'var(--bg-base)' }}>
        <div className="rp-card" style={{ width: '100%', maxWidth: 400, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="rp-brand-mark">RP</div>
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>Regular Pad Mobile</h2>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pair over local Wi-Fi</span>
            </div>
          </div>
          <div>
            <label style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Device Name</label>
            <input
              className="rp-input"
              placeholder="e.g. Galaxy S25 / iPhone"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Desktop IP:Port (Optional if opened from QR)</label>
            <input
              className="rp-input"
              placeholder="e.g. 192.168.1.25:4747"
              value={customHost}
              onChange={(e) => setCustomHost(e.target.value)}
            />
          </div>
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
      navigator.vibrate?.([30, 20, 30]);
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

    navigator.vibrate?.(22);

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
        padding: 12,
        gap: 12,
        touchAction: 'manipulation'
      }}
    >
      {/* Top Status & Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {connected ? <Wifi size={16} color="#eab308" /> : <WifiOff size={16} color="#ef4444" />}
          <select
            className="rp-select"
            style={{ width: 'auto', padding: '5px 10px' }}
            value={activeProfile?.id ?? ''}
            onChange={(e) => void switchProfile(e.target.value)}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {folderStack.length > 0 && (
            <button
              className="rp-btn rp-btn-yellow"
              style={{ padding: '5px 10px' }}
              onClick={() => {
                setFolderStack((prev) => prev.slice(0, -1));
                setPageIdx(0);
              }}
            >
              <ChevronLeft size={14} /> Back
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {activePages.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                className="rp-btn"
                style={{ padding: '5px 8px' }}
                disabled={safePageIdx === 0}
                onClick={() => setPageIdx(Math.max(0, safePageIdx - 1))}
              >
                <ChevronLeft size={14} />
              </button>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', padding: '0 4px' }}>
                {safePageIdx + 1}/{activePages.length}
              </span>
              <button
                className="rp-btn"
                style={{ padding: '5px 8px' }}
                disabled={safePageIdx >= activePages.length - 1}
                onClick={() => setPageIdx(Math.min(activePages.length - 1, safePageIdx + 1))}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
          <button className="rp-btn" style={{ padding: '6px 9px' }} onClick={toggleFullscreen} title="Fullscreen">
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button className="rp-btn" style={{ padding: '6px 9px', color: '#ef4444' }} onClick={disconnect} title="Unpair">
            <LogOut size={15} />
          </button>
        </div>
      </div>

      {/* Responsive Portrait / Landscape Deck Grid */}
      {page && (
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
                {btn.customImage ? (
                  <img
                    src={btn.customImage}
                    alt={btn.label}
                    style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 7 }}
                  />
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
      )}
    </div>
  );
};
