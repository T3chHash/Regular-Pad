import React, { useState } from 'react';
import { AlertTriangle, Keyboard, Plus, Trash2, Zap } from 'lucide-react';
import type { HotkeyBinding, HotkeyConflict, Profile } from '../types';

interface Props {
  hotkeys: HotkeyBinding[];
  conflicts: HotkeyConflict[];
  profiles: Profile[];
  onSaveHotkeys: (next: HotkeyBinding[]) => Promise<void>;
  onTestButtonFlash: (buttonId: string) => void;
}

export const HotkeysView: React.FC<Props> = ({ hotkeys, conflicts, profiles, onSaveHotkeys, onTestButtonFlash }) => {
  const [combo, setCombo] = useState('CTRL+SHIFT+K');
  const [selectedProfileId, setSelectedProfileId] = useState(profiles[0]?.id ?? '');
  const [selectedButtonId, setSelectedButtonId] = useState('');

  const targetProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0];
  const buttons = targetProfile?.pages.flatMap((pg) => pg.buttons) ?? [];
  const effectiveButtonId = selectedButtonId || buttons[0]?.id || '';

  const addBinding = async () => {
    if (!combo.trim() || !targetProfile || !effectiveButtonId) return;
    const btn = buttons.find((b) => b.id === effectiveButtonId);
    const next: HotkeyBinding = {
      id: `hk-${Date.now()}`,
      combo: combo.trim().toUpperCase(),
      profileId: targetProfile.id,
      buttonId: effectiveButtonId,
      enabled: true,
      triggerOnPress: true,
      triggerOnRelease: false,
      label: btn ? `${btn.label} (${targetProfile.name})` : combo.trim().toUpperCase()
    };
    await onSaveHotkeys([...hotkeys, next]);
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="rp-card" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Keyboard size={18} color="#eab308" />
          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>Two-Way Global Hotkey Synchronization</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Pressing a registered physical shortcut on Windows flashes and activates the linked Stream Deck button. Pressing the button on your phone sends the shortcut to Windows. Normal typing is never blocked.
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 10, alignItems: 'end' }}>
          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Shortcut Combo (e.g. CTRL+SHIFT+D)</label>
            <input
              className="rp-input"
              value={combo}
              onChange={(e) => setCombo(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                const mods: string[] = [];
                if (e.ctrlKey) mods.push('CTRL');
                if (e.altKey) mods.push('ALT');
                if (e.shiftKey) mods.push('SHIFT');
                if (e.metaKey) mods.push('WIN');
                const k = e.key.toUpperCase();
                if (!['CONTROL', 'ALT', 'SHIFT', 'META'].includes(k) && mods.length > 0) {
                  e.preventDefault();
                  setCombo([...mods, k === ' ' ? 'SPACE' : k].join('+'));
                }
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Target Profile</label>
            <select
              className="rp-select"
              value={targetProfile?.id ?? ''}
              onChange={(e) => {
                setSelectedProfileId(e.target.value);
                setSelectedButtonId('');
              }}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Linked Stream Deck Button</label>
            <select
              className="rp-select"
              value={effectiveButtonId}
              onChange={(e) => setSelectedButtonId(e.target.value)}
            >
              {buttons.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <button className="rp-btn rp-btn-primary" onClick={addBinding} disabled={!effectiveButtonId}>
            <Plus size={14} /> Bind Hotkey
          </button>
        </div>
      </div>

      {conflicts.length > 0 && (
        <div className="rp-card" style={{ borderColor: '#ef4444', background: 'rgba(239, 68, 68, 0.08)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#fca5a5', fontWeight: 700, marginBottom: 6 }}>
            <AlertTriangle size={16} /> Hotkey Conflicts Detected
          </div>
          {conflicts.map((c) => (
            <div key={c.combo} style={{ fontSize: 12.5, color: '#fecaca' }}>
              <strong>{c.combo}</strong> is bound multiple times: {c.labels.join(' & ')}
            </div>
          ))}
        </div>
      )}

      <div className="rp-card" style={{ display: 'grid', gap: 10 }}>
        <h4 style={{ margin: 0 }}>Registered Shortcuts ({hotkeys.length})</h4>
        {hotkeys.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No global hotkeys registered yet.</div>
        ) : (
          hotkeys.map((hk) => (
            <div
              key={hk.id}
              style={{
                display: 'grid',
                gridTemplateColumns: '180px 1fr auto auto auto auto',
                gap: 10,
                alignItems: 'center',
                padding: 10,
                background: 'var(--bg-base)',
                borderRadius: 10,
                border: '1px solid var(--border-subtle)'
              }}
            >
              <input
                className="rp-input"
                value={hk.combo}
                onChange={(e) =>
                  void onSaveHotkeys(hotkeys.map((x) => (x.id === hk.id ? { ...x, combo: e.target.value.toUpperCase() } : x)))
                }
              />
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{hk.label}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Button ID: {hk.buttonId}</div>
              </div>
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                <input
                  type="checkbox"
                  checked={hk.triggerOnPress !== false}
                  onChange={(e) =>
                    void onSaveHotkeys(hotkeys.map((x) => (x.id === hk.id ? { ...x, triggerOnPress: e.target.checked } : x)))
                  }
                />
                Press
              </label>
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                <input
                  type="checkbox"
                  checked={Boolean(hk.triggerOnRelease)}
                  onChange={(e) =>
                    void onSaveHotkeys(hotkeys.map((x) => (x.id === hk.id ? { ...x, triggerOnRelease: e.target.checked } : x)))
                  }
                />
                Release
              </label>
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                <input
                  type="checkbox"
                  checked={hk.enabled}
                  onChange={(e) =>
                    void onSaveHotkeys(hotkeys.map((x) => (x.id === hk.id ? { ...x, enabled: e.target.checked } : x)))
                  }
                />
                Enabled
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="rp-btn" onClick={() => onTestButtonFlash(hk.buttonId)} title="Trigger Linked Button">
                  <Zap size={13} color="#eab308" />
                </button>
                <button
                  className="rp-btn"
                  style={{ color: '#ef4444' }}
                  onClick={() => void onSaveHotkeys(hotkeys.filter((x) => x.id !== hk.id))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
