import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Play,
  Plus,
  Search,
  Trash2,
  Upload
} from 'lucide-react';
import type { ActionCategory, ActionSpec, DeckButton, DeckFolder, DeckPage, Integration, LoadedPlugin, Macro, Profile, SoundItem } from '../types';
import { DeckIcon, ICON_MAP } from '../utils/icons';

interface Props {
  profile: Profile;
  pressedButtonId: string | null;
  macros: Macro[];
  sounds: SoundItem[];
  integrations: Integration[];
  plugins: LoadedPlugin[];
  onSaveProfile: (p: Profile) => Promise<void>;
  onPressButton: (buttonId: string, trigger?: 'single' | 'double' | 'long') => void;
}

const ACTION_CATALOG: Array<{
  group: string;
  items: Array<{ label: string; category: ActionCategory; type: string; defaultParams: Record<string, unknown> }>;
}> = [
  {
    group: 'System',
    items: [
      { label: 'Volume Up', category: 'system', type: 'volume_up', defaultParams: { step: 5 } },
      { label: 'Volume Down', category: 'system', type: 'volume_down', defaultParams: { step: 5 } },
      { label: 'Toggle Mute', category: 'system', type: 'volume_mute', defaultParams: {} },
      { label: 'Take Screenshot', category: 'system', type: 'screenshot', defaultParams: {} },
      { label: 'Windows Settings', category: 'system', type: 'open_win_settings', defaultParams: { page: 'ms-settings:' } },
      { label: 'Lock Windows', category: 'system', type: 'lock_pc', defaultParams: {} },
      { label: 'Sleep PC', category: 'system', type: 'sleep_pc', defaultParams: {} },
      { label: 'Restart PC', category: 'system', type: 'restart_pc', defaultParams: {} },
      { label: 'Shut Down PC', category: 'system', type: 'shutdown_pc', defaultParams: {} }
    ]
  },
  {
    group: 'Media',
    items: [
      { label: 'Play / Pause', category: 'media', type: 'media_play_pause', defaultParams: {} },
      { label: 'Next Track', category: 'media', type: 'media_next', defaultParams: {} },
      { label: 'Previous Track', category: 'media', type: 'media_prev', defaultParams: {} },
      { label: 'Stop Media', category: 'media', type: 'media_stop', defaultParams: {} }
    ]
  },
  {
    group: 'Application & Files',
    items: [
      { label: 'Open Application', category: 'application', type: 'open_app', defaultParams: { target: 'notepad.exe' } },
      { label: 'Close Application', category: 'application', type: 'close_app', defaultParams: { target: 'notepad.exe' } },
      { label: 'Open Folder', category: 'application', type: 'open_folder', defaultParams: { path: 'C:\\' } },
      { label: 'Open File', category: 'application', type: 'open_file', defaultParams: { path: '' } },
      { label: 'Launch Steam Game', category: 'application', type: 'launch_steam_game', defaultParams: { appId: '730' } },
      { label: 'Custom Command', category: 'custom', type: 'custom_command', defaultParams: { executable: '', args: '' } }
    ]
  },
  {
    group: 'Keyboard & Text',
    items: [
      { label: 'Send Hotkey Combo', category: 'keyboard', type: 'hotkey', defaultParams: { keys: 'CTRL+SHIFT+M' } },
      { label: 'Type Text Snippet', category: 'keyboard', type: 'type_text', defaultParams: { text: '' } }
    ]
  },
  {
    group: 'Websites & Browsers',
    items: [
      { label: 'Open Website URL', category: 'website', type: 'open_url', defaultParams: { url: 'https://youtube.com', browser: 'default' } }
    ]
  },
  {
    group: 'OBS Studio',
    items: [
      { label: 'OBS Toggle Recording', category: 'custom', type: 'obs_toggle_record', defaultParams: {} },
      { label: 'OBS Toggle Stream', category: 'custom', type: 'obs_toggle_stream', defaultParams: {} },
      { label: 'OBS Switch Scene', category: 'custom', type: 'obs_set_scene', defaultParams: { sceneName: 'Main' } },
      { label: 'OBS Toggle Audio Mute', category: 'custom', type: 'obs_toggle_mute', defaultParams: { inputName: 'Mic/Aux' } }
    ]
  }
];

export const DeckEditor: React.FC<Props> = ({
  profile,
  pressedButtonId,
  macros,
  sounds,
  integrations,
  plugins,
  onSaveProfile,
  onPressButton
}) => {
  const [folderStack, setFolderStack] = useState<string[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [selectedBtnId, setSelectedBtnId] = useState<string | null>(null);
  const [triggerTab, setTriggerTab] = useState<'single' | 'double' | 'long'>('single');
  const [inspectorTab, setInspectorTab] = useState<'style' | 'actions'>('actions');
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedBtnId, setDraggedBtnId] = useState<string | null>(null);
  const [customRows, setCustomRows] = useState(4);
  const [customCols, setCustomCols] = useState(4);

  const currentFolderId = folderStack[folderStack.length - 1] ?? null;
  const currentFolder: DeckFolder | null = currentFolderId
    ? profile.folders?.find((f) => f.id === currentFolderId) ?? null
    : null;

  const activePages = currentFolder ? currentFolder.pages : profile.pages;
  const safePageIdx = Math.min(pageIdx, Math.max(0, activePages.length - 1));
  const page = activePages[safePageIdx] ?? activePages[0];

  const selectedBtn = useMemo(
    () => page?.buttons.find((b) => b.id === selectedBtnId) ?? null,
    [page, selectedBtnId]
  );

  if (!page) return null;

  const updateCurrentPage = (updater: (pg: DeckPage) => DeckPage) => {
    if (currentFolder) {
      const nextFolders = (profile.folders ?? []).map((f) =>
        f.id === currentFolder.id
          ? { ...f, pages: f.pages.map((pg, i) => (i === safePageIdx ? updater(pg) : pg)) }
          : f
      );
      void onSaveProfile({ ...profile, folders: nextFolders });
    } else {
      const nextPages = profile.pages.map((pg, i) => (i === safePageIdx ? updater(pg) : pg));
      void onSaveProfile({ ...profile, pages: nextPages });
    }
  };

  const addPage = () => {
    const newPage: DeckPage = {
      id: `page-${Date.now()}`,
      name: `Page ${activePages.length + 1}`,
      rows: page.rows,
      cols: page.cols,
      buttons: []
    };
    if (currentFolder) {
      const nextFolders = (profile.folders ?? []).map((f) =>
        f.id === currentFolder.id ? { ...f, pages: [...f.pages, newPage] } : f
      );
      void onSaveProfile({ ...profile, folders: nextFolders });
    } else {
      void onSaveProfile({ ...profile, pages: [...profile.pages, newPage] });
    }
    setPageIdx(activePages.length);
  };

  const deleteCurrentPage = () => {
    if (activePages.length <= 1) return;
    if (currentFolder) {
      const nextFolders = (profile.folders ?? []).map((f) =>
        f.id === currentFolder.id ? { ...f, pages: f.pages.filter((_, i) => i !== safePageIdx) } : f
      );
      void onSaveProfile({ ...profile, folders: nextFolders });
    } else {
      void onSaveProfile({ ...profile, pages: profile.pages.filter((_, i) => i !== safePageIdx) });
    }
    setPageIdx(Math.max(0, safePageIdx - 1));
    setSelectedBtnId(null);
  };

  const createFolderButtonAt = (row: number, col: number) => {
    const folderId = `folder-${Date.now()}`;
    const newFolder: DeckFolder = {
      id: folderId,
      name: 'New Folder',
      parentFolderId: currentFolderId ?? undefined,
      pages: [{ id: `fpage-${Date.now()}`, name: 'Page 1', rows: 4, cols: 4, buttons: [] }]
    };
    const btn: DeckButton = {
      id: `btn-${Date.now()}`,
      row,
      col,
      label: 'Folder',
      icon: 'Folder',
      color: '#eab308',
      isFolder: true,
      targetFolderId: folderId,
      singleClickActions: [],
      doubleClickActions: [],
      longPressActions: []
    };
    const nextFolders = [...(profile.folders ?? []), newFolder];
    if (currentFolder) {
      const updatedFolders = nextFolders.map((f) =>
        f.id === currentFolder.id
          ? {
              ...f,
              pages: f.pages.map((pg, i) =>
                i === safePageIdx ? { ...pg, buttons: [...pg.buttons, btn] } : pg
              )
            }
          : f
      );
      void onSaveProfile({ ...profile, folders: updatedFolders });
    } else {
      const nextPages = profile.pages.map((pg, i) =>
        i === safePageIdx ? { ...pg, buttons: [...pg.buttons, btn] } : pg
      );
      void onSaveProfile({ ...profile, pages: nextPages, folders: nextFolders });
    }
    setSelectedBtnId(btn.id);
  };

  const handleSlotClick = (row: number, col: number) => {
    const existing = page.buttons.find((b) => b.row === row && b.col === col);
    if (existing) {
      setSelectedBtnId(existing.id);
      return;
    }
    const newBtn: DeckButton = {
      id: `btn-${Date.now()}`,
      row,
      col,
      label: 'New Key',
      icon: 'Zap',
      color: '#f97316',
      singleClickActions: [
        { id: `act-${Date.now()}`, category: 'system', type: 'volume_up', label: 'Volume Up', params: { step: 5 } }
      ],
      doubleClickActions: [],
      longPressActions: []
    };
    updateCurrentPage((pg) => ({ ...pg, buttons: [...pg.buttons, newBtn] }));
    setSelectedBtnId(newBtn.id);
  };

  const handleDropOnSlot = (targetRow: number, targetCol: number) => {
    if (!draggedBtnId) return;
    const source = page.buttons.find((b) => b.id === draggedBtnId);
    if (!source) return;
    const occupant = page.buttons.find((b) => b.row === targetRow && b.col === targetCol);
    updateCurrentPage((pg) => ({
      ...pg,
      buttons: pg.buttons.map((b) => {
        if (b.id === source.id) return { ...b, row: targetRow, col: targetCol };
        if (occupant && b.id === occupant.id) return { ...b, row: source.row, col: source.col };
        return b;
      })
    }));
    setDraggedBtnId(null);
  };

  const updateSelectedButton = (patch: Partial<DeckButton>) => {
    if (!selectedBtn) return;
    updateCurrentPage((pg) => ({
      ...pg,
      buttons: pg.buttons.map((b) => (b.id === selectedBtn.id ? { ...b, ...patch } : b))
    }));
  };

  const deleteSelectedButton = () => {
    if (!selectedBtn) return;
    updateCurrentPage((pg) => ({ ...pg, buttons: pg.buttons.filter((b) => b.id !== selectedBtn.id) }));
    setSelectedBtnId(null);
  };

  const setGridSize = (rows: number, cols: number) => {
    const r = Math.min(Math.max(rows, 2), 8);
    const c = Math.min(Math.max(cols, 2), 8);
    updateCurrentPage((pg) => ({
      ...pg,
      rows: r,
      cols: c,
      buttons: pg.buttons.filter((b) => b.row < r && b.col < c)
    }));
  };

  const getTriggerKey = (t: 'single' | 'double' | 'long') =>
    t === 'double' ? 'doubleClickActions' : t === 'long' ? 'longPressActions' : 'singleClickActions';

  const appendActionToSelected = (spec: Omit<ActionSpec, 'id'>) => {
    if (!selectedBtn) return;
    const key = getTriggerKey(triggerTab);
    const existing = selectedBtn[key];
    const next: ActionSpec = { ...spec, id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` };
    updateSelectedButton({ [key]: [...existing, next] });
  };

  const uploadButtonImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedBtn) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = String(reader.result ?? '');
      const res = await fetch('/api/uploads/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, base64 })
      });
      const data = await res.json();
      if (data.url) {
        updateSelectedButton({ customImage: data.url });
      }
    };
    reader.readAsDataURL(file);
  };

  const exportProfile = () => {
    const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.name.toLowerCase().replace(/\s+/g, '-')}.regularpad.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importProfile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text) as Profile;
    await onSaveProfile({ ...parsed, id: profile.id });
  };

  const currentActions = selectedBtn ? selectedBtn[getTriggerKey(triggerTab)] : [];

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const groups = [...ACTION_CATALOG];
    if (sounds.length > 0) {
      groups.push({
        group: 'Soundboard Clips',
        items: sounds.map((s) => ({
          label: `Play: ${s.name}`,
          category: 'soundboard' as ActionCategory,
          type: 'soundboard_play',
          defaultParams: { soundId: s.id, filePath: s.filePath }
        }))
      });
    }
    if (macros.length > 0) {
      groups.push({
        group: 'Macros',
        items: macros.map((m) => ({
          label: `Run: ${m.name}`,
          category: 'macro' as ActionCategory,
          type: 'run_macro',
          defaultParams: { macroId: m.id }
        }))
      });
    }
    if (plugins.length > 0) {
      for (const p of plugins.filter((pl) => pl.enabled && !pl.error)) {
        groups.push({
          group: `Plugin: ${p.manifest.name}`,
          items: p.manifest.actions.map((a) => ({
            label: a.name,
            category: 'plugin' as ActionCategory,
            type: 'plugin_action',
            defaultParams: { pluginId: p.manifest.id, actionId: a.id, pluginParams: {} }
          }))
        });
      }
    }
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) => item.label.toLowerCase().includes(q) || g.group.toLowerCase().includes(q) || item.type.toLowerCase().includes(q)
        )
      }))
      .filter((g) => g.items.length > 0);
  }, [searchQuery, sounds, macros, plugins]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 290px', gap: 18, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        {/* Main Stream Deck Surface */}
        <div className="rp-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                className="rp-btn"
                onClick={() => {
                  setFolderStack([]);
                  setPageIdx(0);
                }}
              >
                <Layers size={13} /> {profile.name}
              </button>
              {folderStack.map((fid, idx) => {
                const f = profile.folders?.find((x) => x.id === fid);
                return (
                  <React.Fragment key={fid}>
                    <ChevronRight size={14} color="var(--text-muted)" />
                    <button
                      className="rp-btn rp-btn-yellow"
                      onClick={() => {
                        setFolderStack(folderStack.slice(0, idx + 1));
                        setPageIdx(0);
                      }}
                    >
                      <Folder size={13} /> {f?.name ?? 'Folder'}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="rp-select"
                style={{ width: 96 }}
                value={`${page.rows}x${page.cols}`}
                onChange={(e) => {
                  if (e.target.value === 'custom') return;
                  const [r, c] = e.target.value.split('x').map(Number);
                  setGridSize(r, c);
                }}
              >
                <option value="3x3">3 × 3</option>
                <option value="4x4">4 × 4</option>
                <option value="5x5">5 × 5</option>
                <option value="3x5">3 × 5</option>
                <option value="4x6">4 × 6</option>
                <option value="custom">{page.rows} × {page.cols}</option>
              </select>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={customRows}
                  onChange={(e) => setCustomRows(Number(e.target.value))}
                  className="rp-input"
                  style={{ width: 48, padding: '5px 6px' }}
                  title="Custom Rows"
                />
                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>×</span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={customCols}
                  onChange={(e) => setCustomCols(Number(e.target.value))}
                  className="rp-input"
                  style={{ width: 48, padding: '5px 6px' }}
                  title="Custom Columns"
                />
                <button className="rp-btn" onClick={() => setGridSize(customRows, customCols)}>
                  Apply
                </button>
              </div>

              <button className="rp-btn" onClick={exportProfile} title="Export Profile JSON">
                <Download size={14} /> Export
              </button>
              <label className="rp-btn" style={{ cursor: 'pointer' }}>
                <Upload size={14} /> Import
                <input type="file" accept=".json" hidden onChange={importProfile} />
              </label>
            </div>
          </div>

          {/* Grid Canvas */}
          <div
            className="deck-grid"
            style={{
              gridTemplateColumns: `repeat(${page.cols}, minmax(68px, 1fr))`,
              maxWidth: page.cols * 106,
              margin: '0 auto'
            }}
          >
            {Array.from({ length: page.rows * page.cols }).map((_, idx) => {
              const r = Math.floor(idx / page.cols);
              const c = idx % page.cols;
              const btn = page.buttons.find((b) => b.row === r && b.col === c);
              if (!btn) {
                return (
                  <button
                    key={`${r}-${c}`}
                    className="deck-key deck-key-empty"
                    onClick={() => handleSlotClick(r, c)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropOnSlot(r, c)}
                    title="Click to create button or drop button here"
                  >
                    <Plus size={18} />
                  </button>
                );
              }
              const isSelected = btn.id === selectedBtnId;
              const isPressed = btn.id === pressedButtonId;
              return (
                <button
                  key={btn.id}
                  draggable
                  onDragStart={() => setDraggedBtnId(btn.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOnSlot(r, c)}
                  className={`deck-key ${isSelected ? 'selected' : ''} ${isPressed ? 'pressed' : ''}`}
                  onClick={() => handleSlotClick(r, c)}
                  onDoubleClick={() => {
                    if (btn.isFolder && btn.targetFolderId) {
                      setFolderStack([...folderStack, btn.targetFolderId]);
                      setPageIdx(0);
                      setSelectedBtnId(null);
                    } else {
                      onPressButton(btn.id, 'single');
                    }
                  }}
                  style={{
                    borderTop: `3px solid ${btn.color}`,
                    background: btn.bgColor || '#111115',
                    gridColumn: btn.colSpan && btn.colSpan > 1 ? `span ${btn.colSpan}` : undefined,
                    gridRow: btn.rowSpan && btn.rowSpan > 1 ? `span ${btn.rowSpan}` : undefined
                  }}
                >
                  {btn.isFolder && <span className="deck-key-badge">FOLDER</span>}
                  {!btn.isFolder && btn.hotkey && <span className="deck-key-badge">{btn.hotkey}</span>}
                  {btn.customImage ? (
                    <img
                      src={btn.customImage}
                      alt={btn.label}
                      style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 7 }}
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

          {/* Page Navigator Footer (Image 2 style) */}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 18 }}>
            <button
              className="rp-btn"
              disabled={safePageIdx === 0}
              onClick={() => setPageIdx(Math.max(0, safePageIdx - 1))}
            >
              <ChevronLeft size={14} />
            </button>
            <div style={{ display: 'flex', gap: 6 }}>
              {activePages.map((pg, idx) => (
                <button
                  key={pg.id}
                  className={`rp-btn ${idx === safePageIdx ? 'rp-btn-yellow' : ''}`}
                  onClick={() => {
                    setPageIdx(idx);
                    setSelectedBtnId(null);
                  }}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
            <button className="rp-btn" onClick={addPage} title="Add Page">
              <Plus size={14} />
            </button>
            {activePages.length > 1 && (
              <button className="rp-btn" onClick={deleteCurrentPage} style={{ color: '#ef4444' }} title="Delete Page">
                <Trash2 size={14} />
              </button>
            )}
            <button
              className="rp-btn"
              onClick={() => {
                // Find first empty slot for a new folder
                for (let r = 0; r < page.rows; r++) {
                  for (let c = 0; c < page.cols; c++) {
                    if (!page.buttons.some((b) => b.row === r && b.col === c)) {
                      createFolderButtonAt(r, c);
                      return;
                    }
                  }
                }
              }}
              title="Create Folder Button in Next Empty Slot"
            >
              <FolderPlus size={14} /> Folder
            </button>
          </div>
        </div>

        {/* Bottom Button Inspector (Image 2 style) */}
        <div className="rp-card">
          {selectedBtn ? (
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <h4 style={{ margin: 0 }}>Inspector: {selectedBtn.label}</h4>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className={`rp-btn ${inspectorTab === 'actions' ? 'rp-btn-yellow' : ''}`}
                      onClick={() => setInspectorTab('actions')}
                    >
                      Actions & Triggers
                    </button>
                    <button
                      className={`rp-btn ${inspectorTab === 'style' ? 'rp-btn-yellow' : ''}`}
                      onClick={() => setInspectorTab('style')}
                    >
                      Appearance & Layout
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {selectedBtn.isFolder && selectedBtn.targetFolderId ? (
                    <button
                      className="rp-btn rp-btn-yellow"
                      onClick={() => {
                        setFolderStack([...folderStack, selectedBtn.targetFolderId!]);
                        setPageIdx(0);
                        setSelectedBtnId(null);
                      }}
                    >
                      <Folder size={13} /> Open Folder
                    </button>
                  ) : (
                    <button className="rp-btn rp-btn-primary" onClick={() => onPressButton(selectedBtn.id, triggerTab)}>
                      <Play size={13} /> Test ({triggerTab})
                    </button>
                  )}
                  <button className="rp-btn" onClick={deleteSelectedButton} style={{ color: '#ef4444' }}>
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              </div>

              {inspectorTab === 'style' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Button Label</label>
                    <input
                      className="rp-input"
                      value={selectedBtn.label}
                      onChange={(e) => updateSelectedButton({ label: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Icon</label>
                    <select
                      className="rp-select"
                      value={selectedBtn.icon}
                      onChange={(e) => updateSelectedButton({ icon: e.target.value })}
                    >
                      {Object.keys(ICON_MAP).map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Accent Color</label>
                    <input
                      type="color"
                      className="rp-input"
                      style={{ height: 36, padding: 3 }}
                      value={selectedBtn.color}
                      onChange={(e) => updateSelectedButton({ color: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Background Color</label>
                    <input
                      type="color"
                      className="rp-input"
                      style={{ height: 36, padding: 3 }}
                      value={selectedBtn.bgColor || '#111115'}
                      onChange={(e) => updateSelectedButton({ bgColor: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Button Size Span</label>
                    <select
                      className="rp-select"
                      value={`${selectedBtn.rowSpan ?? 1}x${selectedBtn.colSpan ?? 1}`}
                      onChange={(e) => {
                        const [rs, cs] = e.target.value.split('x').map(Number);
                        updateSelectedButton({ rowSpan: rs, colSpan: cs });
                      }}
                    >
                      <option value="1x1">1 × 1 (Standard)</option>
                      <option value="1x2">1 × 2 (Wide)</option>
                      <option value="2x1">2 × 1 (Tall)</option>
                      <option value="2x2">2 × 2 (Large)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Two-Way Hotkey</label>
                    <input
                      className="rp-input"
                      placeholder="CTRL+SHIFT+D"
                      value={selectedBtn.hotkey ?? ''}
                      onChange={(e) => updateSelectedButton({ hotkey: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Custom Button Image</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <label className="rp-btn" style={{ cursor: 'pointer', flex: 1 }}>
                        <ImageIcon size={13} /> Upload Image
                        <input type="file" accept="image/*" hidden onChange={uploadButtonImage} />
                      </label>
                      {selectedBtn.customImage && (
                        <button className="rp-btn" onClick={() => updateSelectedButton({ customImage: undefined })}>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {inspectorTab === 'actions' && !selectedBtn.isFolder && (
                <div style={{ display: 'grid', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {(['single', 'double', 'long'] as const).map((tr) => (
                      <button
                        key={tr}
                        className={`rp-btn ${triggerTab === tr ? 'rp-btn-yellow' : ''}`}
                        onClick={() => setTriggerTab(tr)}
                      >
                        {tr === 'single'
                          ? `Single Click (${selectedBtn.singleClickActions.length})`
                          : tr === 'double'
                            ? `Double Click (${selectedBtn.doubleClickActions.length})`
                            : `Long Press (${selectedBtn.longPressActions.length})`}
                      </button>
                    ))}
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Click any action in the right drawer to append it to this stack.
                    </span>
                  </div>

                  {currentActions.length === 0 ? (
                    <div style={{ padding: 14, borderRadius: 8, background: 'var(--bg-base)', color: 'var(--text-muted)', fontSize: 12.5 }}>
                      No actions assigned for {triggerTab} trigger yet. Pick one from the right-hand Actions Library.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {currentActions.map((act, idx) => {
                        const paramKey =
                          act.type === 'open_app' || act.type === 'close_app'
                            ? 'target'
                            : act.type === 'open_folder' || act.type === 'open_file'
                              ? 'path'
                              : act.type === 'open_url'
                                ? 'url'
                                : act.type === 'hotkey'
                                  ? 'keys'
                                  : act.type === 'type_text'
                                    ? 'text'
                                    : act.type === 'obs_set_scene'
                                      ? 'sceneName'
                                      : act.type === 'launch_steam_game'
                                        ? 'appId'
                                        : act.type === 'custom_command'
                                          ? 'executable'
                                          : null;
                        return (
                          <div
                            key={act.id}
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '1fr auto',
                              gap: 10,
                              alignItems: 'center',
                              padding: 10,
                              background: 'var(--bg-base)',
                              borderRadius: 8,
                              border: '1px solid var(--border-subtle)'
                            }}
                          >
                            <div style={{ display: 'grid', gap: 6 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                                #{idx + 1} • {act.label} <span className="badge-yellow">{act.type}</span>
                              </div>
                              {paramKey && (
                                <input
                                  className="rp-input"
                                  placeholder={`Enter ${paramKey}...`}
                                  value={String(act.params?.[paramKey] ?? '')}
                                  onChange={(e) => {
                                    const key = getTriggerKey(triggerTab);
                                    const updated = currentActions.map((a) =>
                                      a.id === act.id ? { ...a, params: { ...a.params, [paramKey]: e.target.value } } : a
                                    );
                                    updateSelectedButton({ [key]: updated });
                                  }}
                                />
                              )}
                              {act.type === 'custom_command' && (
                                <input
                                  className="rp-input"
                                  placeholder="Arguments (optional)"
                                  value={String(act.params?.args ?? '')}
                                  onChange={(e) => {
                                    const key = getTriggerKey(triggerTab);
                                    const updated = currentActions.map((a) =>
                                      a.id === act.id ? { ...a, params: { ...a.params, args: e.target.value } } : a
                                    );
                                    updateSelectedButton({ [key]: updated });
                                  }}
                                />
                              )}
                            </div>
                            <button
                              className="rp-btn"
                              style={{ color: '#ef4444' }}
                              onClick={() => {
                                const key = getTriggerKey(triggerTab);
                                updateSelectedButton({ [key]: currentActions.filter((a) => a.id !== act.id) });
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: '16px 8px' }}>
              Click any slot on the Stream Deck grid to add or edit a key. Drag buttons to swap or rearrange. Double-click a Folder key to open it.
            </div>
          )}
        </div>
      </div>

      {/* Right Searchable Actions Drawer (Image 2 style) */}
      <div className="rp-card" style={{ position: 'sticky', top: 0, maxHeight: 'calc(100vh - 110px)', overflowY: 'auto' }}>
        <div style={{ position: 'relative', marginBottom: 14 }}>
          <Search size={14} style={{ position: 'absolute', top: 10, insetInlineStart: 10, color: 'var(--text-muted)' }} />
          <input
            className="rp-input"
            style={{ paddingInlineStart: 32 }}
            placeholder="Search actions, apps, plugins..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gap: 14 }}>
          {filteredCatalog.map((group) => (
            <div key={group.group}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent-yellow)', textTransform: 'uppercase', marginBottom: 6 }}>
                {group.group}
              </div>
              <div style={{ display: 'grid', gap: 5 }}>
                {group.items.map((item, i) => (
                  <button
                    key={`${item.type}-${i}`}
                    className="rp-btn"
                    style={{ justifyContent: 'flex-start', fontWeight: 500, background: 'var(--bg-base)' }}
                    disabled={!selectedBtn || Boolean(selectedBtn.isFolder)}
                    onClick={() =>
                      appendActionToSelected({
                        category: item.category,
                        type: item.type,
                        label: item.label,
                        params: { ...item.defaultParams }
                      })
                    }
                  >
                    <Plus size={13} color="#f97316" />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border-subtle)', fontSize: 11.5, color: 'var(--text-muted)' }}>
          {integrations.length} integrations loaded • Select a button on the grid to attach actions.
        </div>
      </div>
    </div>
  );
};
