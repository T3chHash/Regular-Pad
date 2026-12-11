import React, { useState } from 'react';
import { Clock, Play, Plus, ShieldAlert, Trash2, Workflow } from 'lucide-react';
import type { ActionSpec, Macro, MacroStep, Profile } from '../types';

interface Props {
  macros: Macro[];
  activeProfile: Profile | null;
  onSaveMacros: (next: Macro[]) => Promise<void>;
  onSaveProfile: (p: Profile) => Promise<void>;
}

export const MacrosView: React.FC<Props> = ({ macros, activeProfile, onSaveMacros, onSaveProfile }) => {
  const [selectedId, setSelectedId] = useState<string>(macros[0]?.id ?? '');
  const [statusMsg, setStatusMsg] = useState('');

  const selected = macros.find((m) => m.id === selectedId) ?? macros[0] ?? null;

  const updateMacro = (patch: Partial<Macro>) => {
    if (!selected) return;
    void onSaveMacros(macros.map((m) => (m.id === selected.id ? { ...m, ...patch } : m)));
  };

  const createMacro = async () => {
    const m: Macro = {
      id: `macro-${Date.now()}`,
      name: `New Macro ${macros.length + 1}`,
      description: 'Sequential automation workflow',
      createdAt: new Date().toISOString(),
      steps: [
        {
          id: `step-${Date.now()}`,
          enabled: true,
          type: 'action',
          action: { id: `ma-${Date.now()}`, category: 'application', type: 'open_app', label: 'Open Notepad', params: { target: 'notepad.exe' } }
        },
        { id: `step-${Date.now() + 1}`, enabled: true, type: 'delay', delayMs: 1000 }
      ]
    };
    await onSaveMacros([...macros, m]);
    setSelectedId(m.id);
  };

  const addStep = (type: MacroStep['type']) => {
    if (!selected) return;
    const step: MacroStep =
      type === 'delay'
        ? { id: `st-${Date.now()}`, enabled: true, type: 'delay', delayMs: 1500 }
        : type === 'condition'
          ? {
              id: `st-${Date.now()}`,
              enabled: true,
              type: 'condition',
              condition: {
                kind: 'process_not_running',
                target: 'Discord.exe',
                thenAction: { id: `ca-${Date.now()}`, category: 'application', type: 'open_app', label: 'Open Discord', params: { target: 'Discord.exe' } }
              }
            }
          : {
              id: `st-${Date.now()}`,
              enabled: true,
              type: 'action',
              action: { id: `sa-${Date.now()}`, category: 'keyboard', type: 'hotkey', label: 'Send Hotkey', params: { keys: 'CTRL+SHIFT+M' } }
            };
    updateMacro({ steps: [...selected.steps, step] });
  };

  const runSelected = async () => {
    if (!selected) return;
    setStatusMsg(`Running "${selected.name}"...`);
    const res = await fetch(`/api/macros/${selected.id}/run`, { method: 'POST' });
    const data = await res.json();
    setStatusMsg(data.detail ?? (data.ok ? 'Macro completed' : 'Macro failed'));
  };

  const assignToDeck = async () => {
    if (!selected || !activeProfile || !activeProfile.pages[0]) return;
    const pg = activeProfile.pages[0];
    for (let r = 0; r < pg.rows; r++) {
      for (let c = 0; c < pg.cols; c++) {
        if (!pg.buttons.some((b) => b.row === r && b.col === c)) {
          await onSaveProfile({
            ...activeProfile,
            pages: activeProfile.pages.map((p, idx) =>
              idx === 0
                ? {
                    ...p,
                    buttons: [
                      ...p.buttons,
                      {
                        id: `btn-macro-${Date.now()}`,
                        row: r,
                        col: c,
                        label: selected.name.slice(0, 14),
                        icon: 'Workflow',
                        color: '#eab308',
                        singleClickActions: [
                          { id: `act-${Date.now()}`, category: 'macro', type: 'run_macro', label: selected.name, params: { macroId: selected.id } }
                        ],
                        doubleClickActions: [],
                        longPressActions: []
                      }
                    ]
                  }
                : p
            )
          });
          setStatusMsg(`Added "${selected.name}" to ${activeProfile.name}`);
          return;
        }
      }
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 18, alignItems: 'start' }}>
      <div className="rp-card" style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Saved Macros</h3>
          <button className="rp-btn rp-btn-primary" onClick={createMacro}>
            <Plus size={14} /> New
          </button>
        </div>
        <div style={{ display: 'grid', gap: 6 }}>
          {macros.map((m) => (
            <button
              key={m.id}
              className={`rp-nav-item ${selected?.id === m.id ? 'active' : ''}`}
              onClick={() => setSelectedId(m.id)}
            >
              <Workflow size={15} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rp-card" style={{ display: 'grid', gap: 14 }}>
        {selected ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 220 }}>
                <input
                  className="rp-input"
                  style={{ fontWeight: 700, fontSize: 15 }}
                  value={selected.name}
                  onChange={(e) => updateMacro({ name: e.target.value })}
                />
                <input
                  className="rp-input"
                  placeholder="Description..."
                  value={selected.description}
                  onChange={(e) => updateMacro({ description: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="rp-btn rp-btn-primary" onClick={runSelected}>
                  <Play size={14} /> Run Macro
                </button>
                <button className="rp-btn" onClick={assignToDeck}>
                  <Plus size={14} /> Add to Deck
                </button>
                <button
                  className="rp-btn"
                  style={{ color: '#ef4444' }}
                  onClick={() => void onSaveMacros(macros.filter((m) => m.id !== selected.id))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {statusMsg && <div className="badge-yellow">{statusMsg}</div>}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="rp-btn" onClick={() => addStep('action')}>
                <Plus size={13} /> Add Action Step
              </button>
              <button className="rp-btn" onClick={() => addStep('delay')}>
                <Clock size={13} /> Add Wait Delay
              </button>
              <button className="rp-btn" onClick={() => addStep('condition')}>
                <ShieldAlert size={13} /> Add Process Condition
              </button>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              {selected.steps.map((step, idx) => (
                <div
                  key={step.id}
                  style={{
                    padding: 12,
                    background: 'var(--bg-base)',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    opacity: step.enabled ? 1 : 0.5,
                    display: 'grid',
                    gap: 8
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={step.enabled}
                        onChange={(e) =>
                          updateMacro({
                            steps: selected.steps.map((s) => (s.id === step.id ? { ...s, enabled: e.target.checked } : s))
                          })
                        }
                      />
                      <span className="badge-yellow">Step {idx + 1}: {step.type.toUpperCase()}</span>
                    </div>
                    <button
                      className="rp-btn"
                      style={{ color: '#ef4444', padding: '4px 8px' }}
                      onClick={() => updateMacro({ steps: selected.steps.filter((s) => s.id !== step.id) })}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  {step.type === 'delay' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Wait Duration (ms):</span>
                      <input
                        type="number"
                        className="rp-input"
                        style={{ width: 130 }}
                        value={step.delayMs ?? 1000}
                        onChange={(e) =>
                          updateMacro({
                            steps: selected.steps.map((s) =>
                              s.id === step.id ? { ...s, delayMs: Number(e.target.value) } : s
                            )
                          })
                        }
                      />
                    </div>
                  )}

                  {step.type === 'action' && step.action && (
                    <MacroActionEditor
                      action={step.action}
                      onChange={(nextAct) =>
                        updateMacro({
                          steps: selected.steps.map((s) => (s.id === step.id ? { ...s, action: nextAct } : s))
                        })
                      }
                    />
                  )}

                  {step.type === 'condition' && step.condition && (
                    <div style={{ display: 'grid', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <select
                          className="rp-select"
                          style={{ width: 200 }}
                          value={step.condition.kind}
                          onChange={(e) =>
                            updateMacro({
                              steps: selected.steps.map((s) =>
                                s.id === step.id && s.condition
                                  ? { ...s, condition: { ...s.condition, kind: e.target.value as any } }
                                  : s
                              )
                            })
                          }
                        >
                          <option value="process_running">If Process Is Running</option>
                          <option value="process_not_running">If Process Not Running</option>
                        </select>
                        <input
                          className="rp-input"
                          placeholder="e.g. Discord.exe"
                          value={step.condition.target}
                          onChange={(e) =>
                            updateMacro({
                              steps: selected.steps.map((s) =>
                                s.id === step.id && s.condition
                                  ? { ...s, condition: { ...s.condition, target: e.target.value } }
                                  : s
                              )
                            })
                          }
                        />
                      </div>
                      {step.condition.thenAction && (
                        <MacroActionEditor
                          action={step.condition.thenAction}
                          onChange={(nextAct) =>
                            updateMacro({
                              steps: selected.steps.map((s) =>
                                s.id === step.id && s.condition
                                  ? { ...s, condition: { ...s.condition, thenAction: nextAct } }
                                  : s
                              )
                            })
                          }
                        />
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div style={{ color: 'var(--text-muted)' }}>Create or select a macro on the left.</div>
        )}
      </div>
    </div>
  );
};

const MacroActionEditor: React.FC<{ action: ActionSpec; onChange: (a: ActionSpec) => void }> = ({ action, onChange }) => {
  const paramKey =
    action.type === 'open_app' || action.type === 'close_app'
      ? 'target'
      : action.type === 'open_url'
        ? 'url'
        : action.type === 'hotkey'
          ? 'keys'
          : action.type === 'type_text'
            ? 'text'
            : action.type === 'soundboard_play'
              ? 'filePath'
              : null;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '190px 1fr', gap: 8 }}>
      <select
        className="rp-select"
        value={action.type}
        onChange={(e) => onChange({ ...action, type: e.target.value, label: e.target.value })}
      >
        <option value="open_app">Open Application</option>
        <option value="close_app">Close Application</option>
        <option value="hotkey">Send Hotkey</option>
        <option value="type_text">Type Text</option>
        <option value="open_url">Open URL</option>
        <option value="media_play_pause">Media Play/Pause</option>
        <option value="volume_mute">Toggle Mute</option>
        <option value="soundboard_play">Play Sound File</option>
        <option value="obs_toggle_record">OBS Toggle Record</option>
      </select>
      {paramKey ? (
        <input
          className="rp-input"
          placeholder={`Parameter (${paramKey})...`}
          value={String(action.params?.[paramKey] ?? '')}
          onChange={(e) => onChange({ ...action, params: { ...action.params, [paramKey]: e.target.value } })}
        />
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', alignSelf: 'center' }}>No parameters required</div>
      )}
    </div>
  );
};
