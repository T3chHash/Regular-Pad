import React, { useState } from 'react';
import { CheckCircle2, QrCode, Smartphone, Sparkles, Wifi } from 'lucide-react';
import type { Profile } from '../types';

interface Props {
  qrInfo: { pairingCode: string; url: string; qrDataUrl: string; localIp: string; port?: number } | null;
  connectedDevicesCount: number;
  profiles: Profile[];
  onCreateFirstProfile: (name: string) => Promise<void>;
  onComplete: () => Promise<void>;
}

export const OnboardingWizard: React.FC<Props> = ({
  qrInfo,
  connectedDevicesCount,
  profiles,
  onCreateFirstProfile,
  onComplete
}) => {
  const [step, setStep] = useState(0);
  const [profileName, setProfileName] = useState('My Custom Deck');

  const steps = [
    {
      title: 'Welcome to Regular Pad',
      body: 'Turn any smartphone on your local Wi-Fi into a tactile, two-way virtual Stream Deck for Windows — complete with soundboards, macros, OBS WebSocket control, and custom integrations.'
    },
    {
      title: 'Local Service Ready',
      body: `Your local Regular Pad server is active on ${qrInfo?.localIp ?? '127.0.0.1'}:${qrInfo?.port ?? 4747} with zero cloud dependency. All profiles, hotkeys, and devices are stored locally in SQLite.`
    },
    {
      title: 'Pair Your Smartphone',
      body: 'Scan this QR code with your phone camera on the same Wi-Fi network, or open the address below in your mobile browser and enter the 6-digit code.'
    },
    {
      title: 'Create or Pick Your First Profile',
      body: 'Profiles organize pages, folders, and buttons per workflow (Gaming, Streaming, Discord, Productivity) and can auto-switch with your active Windows app.'
    },
    {
      title: 'Ready to Control',
      body: 'Open the Stream Deck Editor to customize grid sizes, drag-and-drop buttons, attach multi-step macros, or bind physical keyboard shortcuts.'
    }
  ];

  const current = steps[step];

  return (
    <div className="rp-modal-backdrop">
      <div className="rp-modal" style={{ display: 'grid', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="rp-brand-mark">RP</div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--accent-yellow)', fontWeight: 700 }}>
                STEP {step + 1} OF {steps.length}
              </div>
              <h2 style={{ margin: 0, fontSize: 19 }}>{current.title}</h2>
            </div>
          </div>
          <button className="rp-btn" onClick={() => void onComplete()}>
            Skip Setup
          </button>
        </div>

        <p style={{ margin: 0, color: 'var(--text-muted)', lineHeight: 1.6, fontSize: 14 }}>{current.body}</p>

        {step === 1 && (
          <div className="rp-card" style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--bg-base)' }}>
            <Wifi size={22} color="#eab308" />
            <div>
              <div style={{ fontWeight: 700 }}>Local WebSocket & HTTP Endpoint</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{qrInfo?.url ?? 'Initializing...'}</div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="rp-card" style={{ display: 'flex', alignItems: 'center', gap: 20, background: 'var(--bg-base)', flexWrap: 'wrap' }}>
            {qrInfo?.qrDataUrl && (
              <img src={qrInfo.qrDataUrl} alt="Pairing QR" style={{ width: 170, height: 170, borderRadius: 12 }} />
            )}
            <div style={{ display: 'grid', gap: 8, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <QrCode size={16} color="#eab308" />
                <span>6-Digit Code: <strong style={{ color: '#eab308', fontSize: 18 }}>{qrInfo?.pairingCode}</strong></span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-all' }}>{qrInfo?.url}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <Smartphone size={15} color={connectedDevicesCount > 0 ? '#eab308' : '#9898a6'} />
                <span>Paired devices detected: <strong>{connectedDevicesCount}</strong></span>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Create a new profile (optional — {profiles.length} built-in profiles already ready):</label>
            <div style={{ display: 'flex', gap: 10 }}>
              <input className="rp-input" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
              <button
                className="rp-btn rp-btn-yellow"
                onClick={async () => {
                  await onCreateFirstProfile(profileName);
                  setStep(4);
                }}
              >
                <Sparkles size={14} /> Create & Continue
              </button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="rp-card" style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(234, 179, 8, 0.08)', borderColor: 'rgba(234, 179, 8, 0.35)' }}>
            <CheckCircle2 size={22} color="#eab308" />
            <div>Everything is configured and synced. Click Finish to enter your Regular Pad dashboard.</div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
          <button className="rp-btn" disabled={step === 0} onClick={() => setStep(Math.max(0, step - 1))}>
            Back
          </button>
          {step < steps.length - 1 ? (
            <button className="rp-btn rp-btn-primary" onClick={() => setStep(step + 1)}>
              Next Step
            </button>
          ) : (
            <button className="rp-btn rp-btn-primary" onClick={() => void onComplete()}>
              Finish & Open Dashboard
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
