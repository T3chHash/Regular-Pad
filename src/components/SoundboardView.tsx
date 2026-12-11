import React, { useEffect, useState } from 'react';
import { Mic, Play, Plus, Square, Trash2, Upload, Volume2 } from 'lucide-react';
import type { Profile, SoundItem } from '../types';

interface Props {
  sounds: SoundItem[];
  activeProfile: Profile | null;
  onSaveSounds: (next: SoundItem[]) => Promise<void>;
  onSaveProfile: (p: Profile) => Promise<void>;
  onPlayLocal: (payload: { filePath: string; volume?: number; loop?: boolean; outputDevice?: string }) => Promise<void>;
  onStopAll: () => void;
}

export const SoundboardView: React.FC<Props> = ({
  sounds,
  activeProfile,
  onSaveSounds,
  onSaveProfile,
  onPlayLocal,
  onStopAll
}) => {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState('');
  const [sysAudioInfo, setSysAudioInfo] = useState<{
    virtualMicDetected: boolean;
    guidance: string;
    devices: Array<{ name: string; status: string; isVirtualMic: boolean }>;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    fetch('/api/audio/devices')
      .then((r) => r.json())
      .then(setSysAudioInfo)
      .catch(() => {});

    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devs) => setAudioDevices(devs.filter((d) => d.kind === 'audiooutput')))
        .catch(() => {});
    }
  }, []);

  const uploadSound = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg('Uploading audio clip...');
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = String(reader.result ?? '');
      const res = await fetch('/api/uploads/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, base64 })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error ?? 'Failed to import audio');
        return;
      }
      const next: SoundItem = {
        id: `snd-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        category: categoryFilter === 'All' ? 'General' : categoryFilter,
        filePath: data.url,
        volume: 0.85,
        loop: false,
        outputDevice: selectedSinkId || undefined
      };
      await onSaveSounds([...sounds, next]);
      setStatusMsg(`Imported "${next.name}"`);
    };
    reader.readAsDataURL(file);
  };

  const assignToNextDeckSlot = async (snd: SoundItem) => {
    if (!activeProfile || !activeProfile.pages[0]) return;
    const pg = activeProfile.pages[0];
    for (let r = 0; r < pg.rows; r++) {
      for (let c = 0; c < pg.cols; c++) {
        if (!pg.buttons.some((b) => b.row === r && b.col === c)) {
          const updated = {
            ...activeProfile,
            pages: activeProfile.pages.map((p, idx) =>
              idx === 0
                ? {
                    ...p,
                    buttons: [
                      ...p.buttons,
                      {
                        id: `btn-snd-${Date.now()}`,
                        row: r,
                        col: c,
                        label: snd.name.slice(0, 14),
                        icon: 'Volume2',
                        color: '#f97316',
                        singleClickActions: [
                          {
                            id: `act-${Date.now()}`,
                            category: 'soundboard' as const,
                            type: 'soundboard_play',
                            label: `Play ${snd.name}`,
                            params: { soundId: snd.id, filePath: snd.filePath }
                          }
                        ],
                        doubleClickActions: [],
                        longPressActions: []
                      }
                    ]
                  }
                : p
            )
          };
          await onSaveProfile(updated);
          setStatusMsg(`Assigned "${snd.name}" to ${activeProfile.name} (${r + 1},${c + 1})`);
          return;
        }
      }
    }
    setStatusMsg('No empty slots left on Page 1 of the active profile.');
  };

  const categories = ['All', ...Array.from(new Set(sounds.map((s) => s.category || 'General')))];
  const visibleSounds = categoryFilter === 'All' ? sounds : sounds.filter((s) => s.category === categoryFilter);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {/* Virtual Microphone & Audio Output Banner */}
      <div className="rp-card" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Mic size={18} color={sysAudioInfo?.virtualMicDetected ? '#eab308' : '#f97316'} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                Soundboard Audio & Virtual Mic Status:{' '}
                <span style={{ color: sysAudioInfo?.virtualMicDetected ? '#eab308' : '#f97316' }}>
                  {sysAudioInfo?.virtualMicDetected ? 'Virtual Audio Cable Detected' : 'Standard Speaker Output'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {sysAudioInfo?.guidance ?? 'Checking Windows audio devices...'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              className="rp-select"
              style={{ width: 220 }}
              value={selectedSinkId}
              onChange={(e) => setSelectedSinkId(e.target.value)}
            >
              <option value="">Default Windows Audio Output</option>
              {audioDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Audio Output (${d.deviceId.slice(0, 6)})`}
                </option>
              ))}
            </select>
            <button className="rp-btn" onClick={onStopAll} style={{ color: '#ef4444' }}>
              <Square size={13} /> Stop All
            </button>
            <label className="rp-btn rp-btn-primary" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Import MP3 / WAV / OGG
              <input type="file" accept=".mp3,.wav,.ogg,.m4a,audio/*" hidden onChange={uploadSound} />
            </label>
          </div>
        </div>
        {statusMsg && <div className="badge-yellow">{statusMsg}</div>}
      </div>

      {/* Category Filter */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {categories.map((cat) => (
          <button
            key={cat}
            className={`rp-btn ${categoryFilter === cat ? 'rp-btn-yellow' : ''}`}
            onClick={() => setCategoryFilter(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Sound Clips Grid */}
      {visibleSounds.length === 0 ? (
        <div className="rp-card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 36 }}>
          No soundboard clips imported yet. Click <strong>Import MP3 / WAV / OGG</strong> above to add sound effects.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
          {visibleSounds.map((snd) => (
            <div key={snd.id} className="rp-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Volume2 size={16} color="#f97316" />
                  <input
                    className="rp-input"
                    style={{ width: 140, padding: '4px 8px', fontWeight: 600 }}
                    value={snd.name}
                    onChange={(e) =>
                      void onSaveSounds(sounds.map((x) => (x.id === snd.id ? { ...x, name: e.target.value } : x)))
                    }
                  />
                </div>
                <button
                  className="rp-btn"
                  style={{ color: '#ef4444', padding: '5px 8px' }}
                  onClick={() => void onSaveSounds(sounds.filter((x) => x.id !== snd.id))}
                >
                  <Trash2 size={13} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Category</span>
                  <input
                    className="rp-input"
                    value={snd.category}
                    onChange={(e) =>
                      void onSaveSounds(sounds.map((x) => (x.id === snd.id ? { ...x, category: e.target.value } : x)))
                    }
                  />
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Volume ({Math.round(snd.volume * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={snd.volume}
                    onChange={(e) =>
                      void onSaveSounds(sounds.map((x) => (x.id === snd.id ? { ...x, volume: Number(e.target.value) } : x)))
                    }
                    style={{ width: '100%', accentColor: '#eab308', marginTop: 8 }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)' }}>
                  <input
                    type="checkbox"
                    checked={snd.loop}
                    onChange={(e) =>
                      void onSaveSounds(sounds.map((x) => (x.id === snd.id ? { ...x, loop: e.target.checked } : x)))
                    }
                  />
                  Loop
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="rp-btn rp-btn-primary"
                    onClick={() =>
                      void onPlayLocal({
                        filePath: snd.filePath,
                        volume: snd.volume,
                        loop: snd.loop,
                        outputDevice: selectedSinkId || snd.outputDevice
                      })
                    }
                  >
                    <Play size={13} /> Preview
                  </button>
                  <button className="rp-btn" onClick={() => void assignToNextDeckSlot(snd)} title="Add to active deck">
                    <Plus size={13} /> To Deck
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
