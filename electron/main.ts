import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let stopServerFn: (() => Promise<void>) | null = null;
let activePort = 4747;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getAppIcon(): Electron.NativeImage {
  const iconCandidates = [
    path.join(ROOT_DIR, 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'build', 'icon.png')
  ];
  for (const p of iconCandidates) {
    if (p && fs.existsSync(p)) {
      return nativeImage.createFromPath(p);
    }
  }
  return nativeImage.createEmpty();
}

function createWindow(url: string): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    title: 'Regular Pad',
    backgroundColor: '#0b0b0d',
    autoHideMenuBar: true,
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadURL(url);

  mainWindow.webContents.setWindowOpenHandler(({ url: extUrl }) => {
    if (extUrl.startsWith('http://') || extUrl.startsWith('https://')) {
      if (extUrl.includes(`127.0.0.1:${activePort}`) || extUrl.includes(`localhost:${activePort}`) || extUrl.includes(':5173')) {
        return { action: 'allow' };
      }
      void shell.openExternal(extUrl);
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
}

function createTray(url: string): void {
  const icon = getAppIcon().resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Regular Pad — Virtual Stream Deck');
  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Regular Pad',
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      }
    },
    {
      label: 'Open Mobile Controller in Browser',
      click: () => void shell.openExternal(`${url.replace(/\/$/, '')}/mobile`)
    },
    { type: 'separator' },
    {
      label: 'Quit Regular Pad',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

app.whenReady().then(async () => {
  const userDataDir = app.getPath('userData');
  process.env.REGULAR_PAD_DATA_DIR = path.join(userDataDir, 'data');
  process.env.REGULAR_PAD_DIST_DIR = path.join(ROOT_DIR, 'dist');
  const bundledPlugins = fs.existsSync(path.join(process.resourcesPath || '', 'plugins'))
    ? path.join(process.resourcesPath, 'plugins')
    : path.join(ROOT_DIR, 'plugins');
  process.env.REGULAR_PAD_PLUGINS_DIR = bundledPlugins;

  const { startServer } = await import('../dist-server/index.js');
  const running = await startServer();
  stopServerFn = running.stop;
  activePort = running.port;

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const targetUrl = devUrl || `http://127.0.0.1:${activePort}`;

  ipcMain.handle('rp:pick-file', async (_evt, opts: { title?: string; filters?: Array<{ name: string; extensions: string[] }> }) => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: opts?.title || 'Select File',
      properties: ['openFile'],
      filters: opts?.filters
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('rp:open-external', async (_evt, target: string) => {
    if (typeof target === 'string' && /^https?:\/\//i.test(target)) {
      await shell.openExternal(target);
    }
  });

  ipcMain.handle('rp:set-autostart', (_evt, enabled: boolean) => {
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    }
    return true;
  });

  ipcMain.handle('rp:quit', () => {
    isQuitting = true;
    app.quit();
  });

  createWindow(targetUrl);
  createTray(targetUrl);
});

app.on('before-quit', async () => {
  isQuitting = true;
  if (stopServerFn) {
    await stopServerFn();
    stopServerFn = null;
  }
});

app.on('window-all-closed', () => {
  // Keep running in tray on Windows until user chooses Quit
});
