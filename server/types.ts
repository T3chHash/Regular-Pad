export type ActionCategory =
  | 'application'
  | 'system'
  | 'media'
  | 'keyboard'
  | 'website'
  | 'soundboard'
  | 'macro'
  | 'custom'
  | 'plugin';

export interface ActionSpec {
  id: string;
  category: ActionCategory;
  type: string;
  label: string;
  params: Record<string, unknown>;
  requiresConfirmation?: boolean;
}

export interface DeckButton {
  id: string;
  row: number;
  col: number;
  rowSpan?: number;
  colSpan?: number;
  label: string;
  icon: string;
  customImage?: string;
  color: string;
  bgColor?: string;
  folderId?: string;
  isFolder?: boolean;
  targetFolderId?: string;
  singleClickActions: ActionSpec[];
  doubleClickActions: ActionSpec[];
  longPressActions: ActionSpec[];
  hotkey?: string;
}

export interface DeckPage {
  id: string;
  name: string;
  rows: number;
  cols: number;
  buttons: DeckButton[];
}

export interface DeckFolder {
  id: string;
  name: string;
  parentFolderId?: string;
  pages: DeckPage[];
}

export interface Profile {
  id: string;
  name: string;
  icon: string;
  color: string;
  autoSwitchApp?: string;
  pages: DeckPage[];
  folders: DeckFolder[];
  createdAt: string;
  updatedAt: string;
}

export interface MacroStep {
  id: string;
  enabled: boolean;
  type: 'action' | 'delay' | 'condition';
  delayMs?: number;
  action?: ActionSpec;
  condition?: {
    kind: 'process_running' | 'process_not_running';
    target: string;
    thenAction?: ActionSpec;
  };
}

export interface Macro {
  id: string;
  name: string;
  description: string;
  steps: MacroStep[];
  createdAt: string;
}

export interface SoundItem {
  id: string;
  name: string;
  category: string;
  filePath: string;
  volume: number;
  loop: boolean;
  outputDevice?: string;
}

export interface Integration {
  id: string;
  name: string;
  icon: string;
  category: string;
  description: string;
  websiteUrl?: string;
  appPath?: string;
  connectionMethod: 'local_app' | 'websocket' | 'rest_api' | 'hotkey' | 'uri_scheme';
  apiBaseUrl?: string;
  docsUrl?: string;
  isBuiltIn: boolean;
  actions: Array<{
    id: string;
    name: string;
    type: string;
    paramsSchema: Record<string, string>;
  }>;
}

export interface PairedDevice {
  id: string;
  name: string;
  userAgent: string;
  ip: string;
  token: string;
  permissions: {
    executeActions: boolean;
    editLayout: boolean;
    systemPower: boolean;
  };
  connected: boolean;
  lastSeen: string;
  pairedAt: string;
}

export interface HotkeyBinding {
  id: string;
  combo: string;
  buttonId: string;
  profileId: string;
  enabled: boolean;
  triggerOnPress?: boolean;
  triggerOnRelease?: boolean;
  label: string;
}

export interface ExecutionLog {
  id: string;
  timestamp: string;
  source: 'desktop' | 'mobile' | 'hotkey' | 'macro' | 'plugin';
  deviceId?: string;
  actionType: string;
  label: string;
  status: 'success' | 'error' | 'blocked';
  detail?: string;
}

export type PluginPermission = 'network' | 'filesystem' | 'system' | 'hotkey' | 'ui';

export interface PluginActionDef {
  id: string;
  name: string;
  description: string;
  paramsSchema: Record<string, { type: 'string' | 'number' | 'boolean'; label: string; required?: boolean }>;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  icon?: string;
  permissions: PluginPermission[];
  configSchema?: Record<string, { type: 'string' | 'number' | 'boolean'; label: string; default?: unknown }>;
  actions: PluginActionDef[];
}

export interface LoadedPlugin {
  manifest: PluginManifest;
  dir: string;
  enabled: boolean;
  error?: string;
  config: Record<string, unknown>;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface AppSettings {
  language: 'en' | 'fa';
  theme: 'crimson-obsidian' | 'amber-forge' | 'midnight-ember';
  serverPort: number;
  autoStart: boolean;
  minimizeToTray: boolean;
  autoSwitchEnabled: boolean;
  onboardingCompleted: boolean;
  obsHost: string;
  obsPort: number;
  obsPassword: string;
  aiProvider: 'gemini' | 'ollama' | 'openai_compatible';
  aiModel: string;
  aiApiKey: string;
  aiBaseUrl: string;
}
