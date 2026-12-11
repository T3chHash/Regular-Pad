import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Send, Trash2 } from 'lucide-react';
import type { AiChatMessage, AppSettings } from '../types';

interface Props {
  settings: AppSettings | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const STARTER_PROMPTS = [
  'How do I configure OBS Studio scene switching?',
  'How can I set up two-way Discord mute hotkeys?',
  'Give me a 4-step macro for starting a stream.',
  'How do I route Soundboard audio into Discord mic?'
];

export const AiAssistantView: React.FC<Props> = ({ settings, onUpdateSettings }) => {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);

  useEffect(() => {
    fetch('/api/ai/history')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setMessages(data);
      })
      .catch(() => {});
  }, []);

  const testConnection = async () => {
    setTestResult({ ok: true, detail: 'Testing AI provider...' });
    try {
      const res = await fetch('/api/ai/test', { method: 'POST' });
      const data = await res.json();
      setTestResult({ ok: Boolean(data.ok), detail: data.detail ?? 'Checked' });
    } catch {
      setTestResult({ ok: false, detail: 'Failed to reach local backend' });
    }
  };

  const send = async (overrideMsg?: string) => {
    const text = (overrideMsg ?? input).trim();
    if (!text || loading) return;
    if (!overrideMsg) setInput('');
    const optimistic: AiChatMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString()
    };
    setMessages((prev) => [...prev, optimistic]);
    setLoading(true);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text })
      });
      const data = await res.json();
      if (Array.isArray(data.history)) {
        setMessages(data.history);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: data.reply ?? data.error ?? 'No response',
            timestamp: new Date().toISOString()
          }
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, role: 'assistant', text: 'Failed to reach AI endpoint.', timestamp: new Date().toISOString() }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = async () => {
    await fetch('/api/ai/history', { method: 'DELETE' });
    setMessages([]);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 310px', gap: 18, height: 'calc(100vh - 110px)' }}>
      <div className="rp-card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bot size={20} color="#eab308" />
            <div>
              <h3 style={{ margin: 0, fontSize: 15 }}>Regular Pad AI Assistant</h3>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {settings?.aiProvider ?? 'gemini'} • {settings?.aiModel ?? 'gemini-2.5-flash'}
              </span>
            </div>
          </div>
          <button className="rp-btn" onClick={clearHistory}>
            <Trash2 size={13} /> Clear
          </button>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: 12,
            background: 'var(--bg-base)',
            borderRadius: 10,
            marginBottom: 12
          }}
        >
          {messages.length === 0 && (
            <div style={{ display: 'grid', gap: 10, color: 'var(--text-muted)', fontSize: 13 }}>
              <div>Ask about OBS WebSocket setup, Discord hotkeys, custom macros, or building integrations:</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {STARTER_PROMPTS.map((p) => (
                  <button key={p} className="rp-btn" onClick={() => void send(p)}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '78%',
                padding: '10px 14px',
                borderRadius: 12,
                background: m.role === 'user' ? 'var(--gradient-brand)' : 'var(--bg-surface)',
                border: m.role === 'assistant' ? '1px solid var(--border-subtle)' : 'none',
                fontSize: 13,
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap'
              }}
            >
              {m.text}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <input
            className="rp-input"
            placeholder="Ask Regular Pad AI..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void send()}
          />
          <button className="rp-btn rp-btn-primary" onClick={() => void send()} disabled={loading}>
            <Send size={14} /> {loading ? 'Thinking...' : 'Send'}
          </button>
        </div>
      </div>

      {/* Quick Provider Configuration */}
      <div className="rp-card" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
        <h4 style={{ margin: 0 }}>AI Provider Setup</h4>
        {settings && (
          <>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Provider</label>
              <select
                className="rp-select"
                value={settings.aiProvider}
                onChange={(e) => void onUpdateSettings({ aiProvider: e.target.value as any })}
              >
                <option value="gemini">Google Gemini API (Free Tier)</option>
                <option value="ollama">Ollama (100% Local)</option>
                <option value="openai_compatible">OpenAI-Compatible</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Model</label>
              <input
                className="rp-input"
                value={settings.aiModel}
                onChange={(e) => void onUpdateSettings({ aiModel: e.target.value })}
              />
            </div>
            {settings.aiProvider !== 'gemini' && (
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Base URL</label>
                <input
                  className="rp-input"
                  value={settings.aiBaseUrl}
                  onChange={(e) => void onUpdateSettings({ aiBaseUrl: e.target.value })}
                />
              </div>
            )}
            {settings.aiProvider !== 'ollama' && (
              <div>
                <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>API Key (Stored Locally)</label>
                <input
                  type="password"
                  className="rp-input"
                  placeholder="Enter your API key..."
                  value={settings.aiApiKey}
                  onChange={(e) => void onUpdateSettings({ aiApiKey: e.target.value })}
                />
              </div>
            )}
            <button className="rp-btn rp-btn-yellow" onClick={testConnection}>
              <CheckCircle2 size={14} /> Test Connection
            </button>
            {testResult && (
              <div className={testResult.ok ? 'badge-yellow' : 'badge-red'} style={{ whiteSpace: 'normal', padding: '6px 10px' }}>
                {testResult.detail}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
