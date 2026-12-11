import React, { useState } from 'react';
import { ExternalLink, Play, Plus, Puzzle, Shield, Trash2 } from 'lucide-react';
import type { Integration, LoadedPlugin } from '../types';
import { DeckIcon } from '../utils/icons';

interface Props {
  integrations: Integration[];
  plugins: LoadedPlugin[];
  onSaveIntegrations: (next: Integration[]) => Promise<void>;
  onRefreshPlugins: () => void;
  onExecuteAction: (action: any) => Promise<{ ok: boolean; detail?: string }>;
}

export const IntegrationsView: React.FC<Props> = ({
  integrations,
  plugins,
  onSaveIntegrations,
  onRefreshPlugins,
  onExecuteAction
}) => {
  const [subTab, setSubTab] = useState<'platforms' | 'plugins'>('platforms');
  const [showBuilder, setShowBuilder] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Custom Platform Builder state
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('Puzzle');
  const [category, setCategory] = useState('Custom');
  const [description, setDescription] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [appPath, setAppPath] = useState('');
  const [docsUrl, setDocsUrl] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [connectionMethod, setConnectionMethod] = useState<Integration['connectionMethod']>('local_app');
  const [actionName, setActionName] = useState('Launch App');
  const [actionType, setActionType] = useState('open_app');

  const createIntegration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const item: Integration = {
      id: `int-custom-${Date.now()}`,
      name: name.trim(),
      icon,
      category,
      description: description.trim() || `Custom integration for ${name}`,
      websiteUrl: websiteUrl.trim() || undefined,
      appPath: appPath.trim() || undefined,
      docsUrl: docsUrl.trim() || undefined,
      apiBaseUrl: apiBaseUrl.trim() || undefined,
      connectionMethod,
      isBuiltIn: false,
      actions: [
        {
          id: `act-${Date.now()}`,
          name: actionName.trim() || 'Default Action',
          type: actionType,
          paramsSchema:
            actionType === 'open_app'
              ? { target: 'string' }
              : actionType === 'open_url'
                ? { url: 'string' }
                : actionType === 'hotkey'
                  ? { keys: 'string' }
                  : {}
        }
      ]
    };
    await onSaveIntegrations([...integrations, item]);
    setShowBuilder(false);
    setName('');
    setDescription('');
    setStatusMsg(`Added custom platform "${item.name}"`);
  };

  const togglePlugin = async (plugin: LoadedPlugin) => {
    await fetch(`/api/plugins/${plugin.manifest.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !plugin.enabled })
    });
    onRefreshPlugins();
  };

  const testPluginAction = async (plugin: LoadedPlugin, actionId: string, actionNameLabel: string) => {
    const res = await onExecuteAction({
      id: `plug-test-${Date.now()}`,
      category: 'plugin',
      type: 'plugin_action',
      label: actionNameLabel,
      params: { pluginId: plugin.manifest.id, actionId, pluginParams: {} }
    });
    setStatusMsg(res.detail ?? (res.ok ? 'Plugin executed' : 'Plugin error'));
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`rp-btn ${subTab === 'platforms' ? 'rp-btn-yellow' : ''}`}
            onClick={() => setSubTab('platforms')}
          >
            Integrations Center ({integrations.length})
          </button>
          <button
            className={`rp-btn ${subTab === 'plugins' ? 'rp-btn-yellow' : ''}`}
            onClick={() => setSubTab('plugins')}
          >
            Plugin Architecture ({plugins.length})
          </button>
        </div>

        {subTab === 'platforms' && (
          <button className="rp-btn rp-btn-primary" onClick={() => setShowBuilder(true)}>
            <Plus size={14} /> Custom Platform Builder
          </button>
        )}
      </div>

      {statusMsg && <div className="badge-yellow">{statusMsg}</div>}

      {subTab === 'platforms' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
          {integrations.map((intg) => (
            <div key={intg.id} className="rp-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <DeckIcon name={intg.icon} size={18} color="#f97316" />
                  <strong>{intg.name}</strong>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="badge-yellow">{intg.category}</span>
                  {!intg.isBuiltIn && (
                    <button
                      className="rp-btn"
                      style={{ color: '#ef4444', padding: '3px 7px' }}
                      onClick={() => void onSaveIntegrations(integrations.filter((x) => x.id !== intg.id))}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{intg.description}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'grid', gap: 3 }}>
                <div>Method: <strong style={{ color: '#fff' }}>{intg.connectionMethod}</strong></div>
                {intg.appPath && <div>App: <code>{intg.appPath}</code></div>}
                {intg.apiBaseUrl && <div>Endpoint: <code>{intg.apiBaseUrl}</code></div>}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <span style={{ fontSize: 11.5, color: 'var(--accent-yellow)' }}>{intg.actions.length} action(s)</span>
                {intg.websiteUrl && (
                  <a
                    href={intg.websiteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rp-btn"
                    style={{ textDecoration: 'none', padding: '4px 9px', fontSize: 11.5 }}
                  >
                    <ExternalLink size={12} /> Site
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'plugins' && (
        <div style={{ display: 'grid', gap: 14 }}>
          {plugins.map((p) => (
            <div key={p.manifest.id} className="rp-card" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Puzzle size={20} color="#eab308" />
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {p.manifest.name} <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>v{p.manifest.version}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      by {p.manifest.author} • {p.manifest.description}
                    </div>
                  </div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input type="checkbox" checked={p.enabled} onChange={() => void togglePlugin(p)} />
                  {p.enabled ? 'Enabled' : 'Disabled'}
                </label>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Shield size={13} color="#f97316" /> Permissions:
                </span>
                {p.manifest.permissions.map((perm) => (
                  <span key={perm} className="badge-red">
                    {perm}
                  </span>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {p.manifest.actions.map((act) => (
                  <button
                    key={act.id}
                    className="rp-btn"
                    disabled={!p.enabled}
                    onClick={() => void testPluginAction(p, act.id, act.name)}
                  >
                    <Play size={13} color="#eab308" /> Run: {act.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {showBuilder && (
        <div className="rp-modal-backdrop" onClick={() => setShowBuilder(false)}>
          <form className="rp-modal" onClick={(e) => e.stopPropagation()} onSubmit={createIntegration} style={{ display: 'grid', gap: 12 }}>
            <h3 style={{ margin: 0 }}>Custom Platform Builder</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Platform Name *</label>
                <input className="rp-input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. DaVinci Resolve" />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Category</label>
                <input className="rp-input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Editing / Gaming / Dev" />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Connection Method</label>
                <select className="rp-select" value={connectionMethod} onChange={(e) => setConnectionMethod(e.target.value as any)}>
                  <option value="local_app">Local Desktop Application</option>
                  <option value="hotkey">Global Keyboard Shortcuts</option>
                  <option value="websocket">WebSocket API</option>
                  <option value="rest_api">REST API</option>
                  <option value="uri_scheme">URI Scheme / Web URL</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Icon Name</label>
                <select className="rp-select" value={icon} onChange={(e) => setIcon(e.target.value)}>
                  <option value="Puzzle">Puzzle</option>
                  <option value="Video">Video</option>
                  <option value="Gamepad2">Gamepad</option>
                  <option value="Music">Music</option>
                  <option value="Terminal">Terminal</option>
                  <option value="Globe">Globe</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Desktop App Path (Optional)</label>
                <input className="rp-input" value={appPath} onChange={(e) => setAppPath(e.target.value)} placeholder="C:\Program Files\...\app.exe" />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Website URL (Optional)</label>
                <input className="rp-input" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://..." />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>API / WebSocket Endpoint (Optional)</label>
                <input className="rp-input" value={apiBaseUrl} onChange={(e) => setApiBaseUrl(e.target.value)} placeholder="http://127.0.0.1:8080" />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Documentation URL (Optional)</label>
                <input className="rp-input" value={docsUrl} onChange={(e) => setDocsUrl(e.target.value)} placeholder="https://docs..." />
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Description</label>
              <input className="rp-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this platform controls..." />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Primary Action Label</label>
                <input className="rp-input" value={actionName} onChange={(e) => setActionName(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Action Handler</label>
                <select className="rp-select" value={actionType} onChange={(e) => setActionType(e.target.value)}>
                  <option value="open_app">Open Application</option>
                  <option value="open_url">Open URL</option>
                  <option value="hotkey">Send Hotkey</option>
                  <option value="custom_command">Custom Command</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button type="button" className="rp-btn" onClick={() => setShowBuilder(false)}>
                Cancel
              </button>
              <button type="submit" className="rp-btn rp-btn-primary">
                Save Custom Integration
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
