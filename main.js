/**
 * FlashToken Creator — Electron Main Process v2.0
 */
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs   = require('fs');

let mainWindow;

// ── Persistent storage path ──────────────────────────────────────
const DATA_DIR  = app.getPath('userData');
const DATA_FILE = path.join(DATA_DIR, 'flashtoken-config.json');

function readConfig() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch(e) { console.warn('readConfig error:', e.message); }
  return {};
}

function writeConfig(data) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch(e) {
    console.error('writeConfig error:', e.message);
    return false;
  }
}

// ────────────────────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    icon: path.join(__dirname, 'src', 'assets', 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'src', 'preload.js'),
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
    backgroundColor: '#080c10',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));

  mainWindow.once('ready-to-show', () => { mainWindow.show(); });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools();
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── IPC Handlers ─────────────────────────────────────────────────

ipcMain.handle('open-external', async (_, url) => {
  await shell.openExternal(url);
});

ipcMain.handle('get-version', () => app.getVersion());

// Config: read all
ipcMain.handle('config-read', () => readConfig());

// Config: save contract + ABI
ipcMain.handle('config-save-contract', (_, { address, abi }) => {
  const cfg = readConfig();
  cfg.contractAddress = address;
  cfg.contractABI     = abi;
  cfg.savedAt         = new Date().toISOString();
  return writeConfig(cfg);
});

// Config: delete contract + ABI
ipcMain.handle('config-delete-contract', () => {
  const cfg = readConfig();
  delete cfg.contractAddress;
  delete cfg.contractABI;
  delete cfg.savedAt;
  return writeConfig(cfg);
});

// Config: save any key/value
ipcMain.handle('config-set', (_, { key, value }) => {
  const cfg = readConfig();
  cfg[key] = value;
  return writeConfig(cfg);
});

// Security: block external navigation
app.on('web-contents-created', (_, contents) => {
  contents.on('will-navigate', (event, url) => {
    const parsed = new URL(url);
    if (parsed.origin !== 'null' && !url.startsWith('file://')) {
      event.preventDefault();
    }
  });
});
