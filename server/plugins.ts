import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_DIR, getPluginStates, savePluginStates } from './db.js';
import type { LoadedPlugin, PluginManifest, PluginPermission } from './types.js';

const VALID_PERMISSIONS = new Set<PluginPermission>(['network', 'filesystem', 'system', 'hotkey', 'ui']);

export function getPluginsDirs(): string[] {
  const dirs = [path.resolve(process.cwd(), 'plugins'), path.join(DATA_DIR, 'plugins')];
  if (process.env.REGULAR_PAD_PLUGINS_DIR) {
    dirs.unshift(path.resolve(process.env.REGULAR_PAD_PLUGINS_DIR));
  }
  return Array.from(new Set(dirs));
}

export function validateManifest(raw: unknown): { valid: true; manifest: PluginManifest } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object') return { valid: false, error: 'Manifest must be an object' };
  const m = raw as Record<string, unknown>;
  for (const field of ['id', 'name', 'version', 'description', 'author']) {
    if (typeof m[field] !== 'string' || !String(m[field]).trim()) {
      return { valid: false, error: `Missing or invalid field: ${field}` };
    }
  }
  if (!/^[a-z0-9-]+$/.test(String(m.id))) {
    return { valid: false, error: 'Plugin id must be lowercase alphanumeric/hyphen' };
  }
  if (!Array.isArray(m.permissions)) {
    return { valid: false, error: 'permissions must be an array' };
  }
  for (const p of m.permissions) {
    if (!VALID_PERMISSIONS.has(p as PluginPermission)) {
      return { valid: false, error: `Unsupported permission: ${String(p)}` };
    }
  }
  if (!Array.isArray(m.actions)) {
    return { valid: false, error: 'actions must be an array' };
  }
  return { valid: true, manifest: raw as PluginManifest };
}

const loadedPluginsCache = new Map<string, LoadedPlugin>();

export function discoverPlugins(): LoadedPlugin[] {
  const states = getPluginStates();
  const discovered = new Map<string, LoadedPlugin>();

  for (const root of getPluginsDirs()) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pluginDir = path.join(root, entry.name);
      const manifestPath = path.join(pluginDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;

      try {
        const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
        const check = validateManifest(raw);
        if (!check.valid) {
          discovered.set(entry.name, {
            manifest: {
              id: entry.name,
              name: entry.name,
              version: '0.0.0',
              description: check.error,
              author: 'Unknown',
              permissions: [],
              actions: []
            },
            dir: pluginDir,
            enabled: false,
            error: check.error,
            config: {}
          });
          continue;
        }
        const st = states[check.manifest.id];
        const defaults: Record<string, unknown> = {};
        if (check.manifest.configSchema) {
          for (const [k, def] of Object.entries(check.manifest.configSchema)) {
            if (def.default !== undefined) defaults[k] = def.default;
          }
        }
        discovered.set(check.manifest.id, {
          manifest: check.manifest,
          dir: pluginDir,
          enabled: st ? st.enabled : true,
          config: { ...defaults, ...(st?.config ?? {}) }
        });
      } catch (err) {
        discovered.set(entry.name, {
          manifest: {
            id: entry.name,
            name: entry.name,
            version: '0.0.0',
            description: 'Invalid manifest JSON',
            author: 'Unknown',
            permissions: [],
            actions: []
          },
          dir: pluginDir,
          enabled: false,
          error: err instanceof Error ? err.message : 'Failed to parse manifest',
          config: {}
        });
      }
    }
  }

  loadedPluginsCache.clear();
  for (const [k, v] of discovered.entries()) {
    loadedPluginsCache.set(k, v);
  }
  return Array.from(discovered.values());
}

export function setPluginState(pluginId: string, patch: { enabled?: boolean; config?: Record<string, unknown> }): LoadedPlugin | null {
  const plugins = discoverPlugins();
  const found = plugins.find((p) => p.manifest.id === pluginId);
  if (!found) return null;
  const states = getPluginStates();
  const prev = states[pluginId] ?? { enabled: found.enabled, config: found.config };
  states[pluginId] = {
    enabled: patch.enabled ?? prev.enabled,
    config: patch.config ? { ...prev.config, ...patch.config } : prev.config
  };
  savePluginStates(states);
  return discoverPlugins().find((p) => p.manifest.id === pluginId) ?? null;
}

export async function runPluginAction(
  pluginId: string,
  actionId: string,
  params: Record<string, unknown>
): Promise<{ ok: boolean; detail: string }> {
  if (loadedPluginsCache.size === 0) discoverPlugins();
  const plugin = loadedPluginsCache.get(pluginId);
  if (!plugin) return { ok: false, detail: `Plugin not found: ${pluginId}` };
  if (plugin.error) return { ok: false, detail: `Plugin invalid: ${plugin.error}` };
  if (!plugin.enabled) return { ok: false, detail: `Plugin disabled: ${plugin.manifest.name}` };

  const actionDef = plugin.manifest.actions.find((a) => a.id === actionId);
  if (!actionDef) return { ok: false, detail: `Action ${actionId} not declared in ${pluginId}` };

  const entryFile = path.join(plugin.dir, 'index.mjs');
  const fallbackFile = path.join(plugin.dir, 'index.js');
  const targetFile = fs.existsSync(entryFile) ? entryFile : fs.existsSync(fallbackFile) ? fallbackFile : null;
  if (!targetFile) return { ok: false, detail: `Missing plugin entry file (index.mjs / index.js)` };

  const perms = new Set(plugin.manifest.permissions);
  const sandboxedContext = {
    pluginId: plugin.manifest.id,
    config: { ...plugin.config },
    permissions: Array.from(perms),
    fetch: perms.has('network')
      ? (url: string, init?: RequestInit) => globalThis.fetch(url, init)
      : () => Promise.reject(new Error('Permission denied: plugin lacks "network" permission')),
    log: (msg: string) => console.log(`[Plugin:${plugin.manifest.id}] ${msg}`)
  };

  try {
    const mod = (await import(`${pathToFileURL(targetFile).href}?t=${Date.now()}`)) as {
      execute?: (actionId: string, params: Record<string, unknown>, ctx: typeof sandboxedContext) => Promise<{ ok: boolean; detail: string }>;
    };
    if (typeof mod.execute !== 'function') {
      return { ok: false, detail: `Plugin ${pluginId} does not export an execute() function` };
    }
    const result = await mod.execute(actionId, params, sandboxedContext);
    return {
      ok: Boolean(result?.ok),
      detail: String(result?.detail ?? `${plugin.manifest.name}: ${actionDef.name}`)
    };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : 'Plugin execution error' };
  }
}
