import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'regular-pad-test-'));
process.env.REGULAR_PAD_DATA_DIR = tempDataDir;

const { startServer } = await import('../index.js');
const { db } = await import('../db.js');
const { executeAction } = await import('../executor.js');
const { detectHotkeyConflicts, normalizeCombo } = await import('../hotkeys.js');
const { validateManifest, runPluginAction, discoverPlugins } = await import('../plugins.js');

const running = await startServer(0);
const baseUrl = `http://127.0.0.1:${running.port}`;

after(async () => {
  await running.stop();
  try {
    db.close();
  } catch {
    // ignore
  }
  try {
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  } catch {
    // ignore on Windows file lock
  }
});

describe('Regular Pad Core Suite', () => {
  it('serves health check and seeds default profiles', async () => {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.name, 'Regular Pad');

    const profRes = await fetch(`${baseUrl}/api/profiles`).then((r) => r.json());
    assert.ok(Array.isArray(profRes.profiles));
    assert.ok(profRes.profiles.length >= 3);
  });

  it('rejects invalid pairing codes and creates pairing tokens for valid codes', async () => {
    const qr = await fetch(`${baseUrl}/api/pairing/qr`).then((r) => r.json());
    assert.match(qr.pairingCode, /^\d{6}$/);

    const bad = await fetch(`${baseUrl}/api/pairing/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '000000', deviceName: 'Bad Phone' })
    });
    assert.equal(bad.status, 401);

    const good = await fetch(`${baseUrl}/api/pairing/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: qr.pairingCode, deviceName: 'Test Pixel' })
    });
    assert.equal(good.status, 200);
    const data = await good.json();
    assert.ok(data.token);

    // Cleanup device
    const del = await fetch(`${baseUrl}/api/devices/${data.device.id}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
  });

  it('blocks unsafe URLs and shell metacharacters in executor', async () => {
    const badUrl = await executeAction({
      id: 't1',
      category: 'website',
      type: 'open_url',
      label: 'Bad URL',
      params: { url: 'javascript:alert(1)' }
    });
    assert.equal(badUrl.ok, false);

    const badCmd = await executeAction({
      id: 't2',
      category: 'custom',
      type: 'custom_command',
      label: 'Bad Cmd',
      params: { executable: 'cmd.exe', args: 'echo hi && calc.exe' }
    });
    assert.equal(badCmd.ok, false);
  });

  it('normalizes hotkey combinations and detects conflicts', () => {
    assert.equal(normalizeCombo('shift + control + m'), 'CTRL+SHIFT+M');
    const conflicts = detectHotkeyConflicts([
      { id: '1', combo: 'CTRL+SHIFT+D', buttonId: 'b1', profileId: 'p1', enabled: true, label: 'A' },
      { id: '2', combo: 'shift+ctrl+d', buttonId: 'b2', profileId: 'p1', enabled: true, label: 'B' },
      { id: '3', combo: 'CTRL+ALT+X', buttonId: 'b3', profileId: 'p1', enabled: true, label: 'C' }
    ]);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].combo, 'CTRL+SHIFT+D');
  });

  it('validates plugin manifests and executes bundled system-stats plugin', async () => {
    const invalid = validateManifest({ id: 'BAD ID', name: 'X' });
    assert.equal(invalid.valid, false);

    const plugins = discoverPlugins();
    assert.ok(plugins.some((p) => p.manifest.id === 'system-stats'));

    const res = await runPluginAction('system-stats', 'memory-snapshot', {});
    assert.equal(res.ok, true);
    assert.match(res.detail, /RAM:/);
  });
});
