import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Upload } from 'lucide-react';
import type { AppSettings } from '../types';

interface Props {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onRefreshAll: () => void;
  onReopenOnboarding: () => void;
}

export const SettingsView: React.FC<Props> = ({ settings, onUpdateSettings, onRefreshAll, onReopenOnboarding }) => {
  const [featureStatus, setFeatureStatus] = useState<{
    fullyImplemented: string[];
    partiallyImplemented: string[];
    planned: string[];
  } | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    fetch('/api/features/status')
      .then((r) => r.json())
      .then(setFeatureStatus)
      .catch(() => {});
  }, []);

  const exportBackup = async () => {
    const res = await fetch('/api/backup/export');
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `regular-pad-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await fetch('/api/backup/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: text
    });
    if (res.ok) {
      onRefreshAll();
      setMsg('Full backup restored.');
    } else {
      setMsg('Backup import failed.');
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 18 }}>
      <div className="rp-card" style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
        <h3 style={{ margin: 0 }}>General, Appearance & Localization</h3>
        <div>
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Language / زبان</label>
          <select
            className="rp-select"
            value={settings.language}
            onChange={(e) => void onUpdateSettings({ language: e.target.value as 'en' | 'fa' })}
          >
            <option value="en">English (LTR)</option>
            <option value="fa">فارسی — Persian (RTL)</option>
          </select>
        </div>

        <div>
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Theme</label>
          <select
            className="rp-select"
            value={settings.theme}
            onChange={(e) => void onUpdateSettings({ theme: e.target.value as AppSettings['theme'] })}
          >
            <option value="crimson-obsidian">Crimson Obsidian (Red / Orange / Yellow)</option>
            <option value="amber-forge">Amber Forge (Warm Charcoal)</option>
            <option value="midnight-ember">Midnight Ember (High Contrast)</option>
          </select>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.autoSwitchEnabled}
            onChange={(e) => void onUpdateSettings({ autoSwitchEnabled: e.target.checked })}
          />
          Auto-Switch Profiles by Active Windows App
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.minimizeToTray}
            onChange={(e) => void onUpdateSettings({ minimizeToTray: e.target.checked })}
          />
          Minimize to Windows System Tray on Close
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={settings.autoStart}
            onChange={(e) => {
              const next = e.target.checked;
              void onUpdateSettings({ autoStart: next });
              void window.regularPadDesktop?.setAutoStart(next);
            }}
          />
          Launch Regular Pad on Windows Startup
        </label>

        <button className="rp-btn" onClick={onReopenOnboarding}>
          <RefreshCw size={14} /> Run Onboarding Wizard Again
        </button>
      </div>

      <div className="rp-card" style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
        <h3 style={{ margin: 0 }}>Connection & OBS WebSocket v5</h3>
        <div>
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Local Server Port (restart to apply)</label>
          <input
            type="number"
            className="rp-input"
            value={settings.serverPort}
            onChange={(e) => void onUpdateSettings({ serverPort: Number(e.target.value) })}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: 10 }}>
          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>OBS WebSocket Host</label>
            <input
              className="rp-input"
              value={settings.obsHost}
              onChange={(e) => void onUpdateSettings({ obsHost: e.target.value })}
            />
          </div>
          <div>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Port</label>
            <input
              type="number"
              className="rp-input"
              value={settings.obsPort}
              onChange={(e) => void onUpdateSettings({ obsPort: Number(e.target.value) })}
            />
          </div>
        </div>
        <div>
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>OBS WebSocket Password</label>
          <input
            type="password"
            className="rp-input"
            value={settings.obsPassword}
            onChange={(e) => void onUpdateSettings({ obsPassword: e.target.value })}
          />
        </div>

        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12, display: 'grid', gap: 10 }}>
          <h4 style={{ margin: 0 }}>Data Management & Backup</h4>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="rp-btn rp-btn-primary" onClick={exportBackup}>
              <Download size={14} /> Export All Data
            </button>
            <label className="rp-btn" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Import Backup JSON
              <input type="file" accept=".json" hidden onChange={importBackup} />
            </label>
          </div>
          {msg && <div className="badge-yellow">{msg}</div>}
        </div>
      </div>

      {featureStatus && (
        <div className="rp-card" style={{ gridColumn: '1 / -1', display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>About Regular Pad & Implementation Status</h3>
            <span className="badge-yellow">v1.0.0 Desktop + Web Mobile</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, fontSize: 12.5 }}>
            <div>
              <strong style={{ color: '#eab308' }}>Fully Implemented</strong>
              <ul style={{ paddingInlineStart: 18, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                {featureStatus.fullyImplemented.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <div>
              <strong style={{ color: '#f97316' }}>Partially Implemented / OS Dependent</strong>
              <ul style={{ paddingInlineStart: 18, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                {featureStatus.partiallyImplemented.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <strong style={{ color: '#ef4444' }}>Planned</strong>
              <ul style={{ paddingInlineStart: 18, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                {featureStatus.planned.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
