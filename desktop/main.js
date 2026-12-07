// IPTV для Linux, Windows и macOS: окно Electron с общей веб-основой из папки web/.
const { app, BrowserWindow, Menu, shell, ipcMain, session, powerSaveBlocker, screen } = require('electron');
const fs = require('fs');
const path = require('path');

// Канал должен включаться сам при запуске, без щелчка мышью.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const BLOCKED_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);
const NON_STREAM_TYPES = new Set(['image', 'stylesheet', 'font', 'script', 'mainFrame', 'subFrame']);
const NON_STREAM_EXT = /\.(?:xml|gz|epg|png|jpe?g|webp|svg|ico|gif|css|js|json|woff2?|ttf)$/i;
const FORBIDDEN_HEADER_NAMES = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);
const MAX_REDIRECT_HOSTS = 8;
const MIN_WIN_W = 640;
const MIN_WIN_H = 360;
const DEFAULT_WIN_W = 1280;
const DEFAULT_WIN_H = 720;

let activeStream = null;
let mainWindow = null;
let powerBlockerId = null;

function setPowerSaveBlocked(active) {
  if (!powerSaveBlocker || typeof powerSaveBlocker.start !== 'function') return false;
  try {
    if (active) {
      const started = powerBlockerId !== null &&
        (typeof powerSaveBlocker.isStarted !== 'function' || powerSaveBlocker.isStarted(powerBlockerId));
      if (!started) {
        powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
      }
      return true;
    }
    if (powerBlockerId !== null) {
      if (typeof powerSaveBlocker.isStarted !== 'function' || powerSaveBlocker.isStarted(powerBlockerId)) {
        powerSaveBlocker.stop(powerBlockerId);
      }
      powerBlockerId = null;
    }
    return false;
  } catch (_) {
    powerBlockerId = null;
    return false;
  }
}

function windowStateFile() {
  try {
    if (typeof app.getPath !== 'function') return null;
    return path.join(app.getPath('userData'), 'window-state.json');
  } catch (_) {
    return null;
  }
}

function displayWorkArea(d) {
  const wa = (d && (d.workArea || d.bounds)) || null;
  if (!wa || !Number.isFinite(wa.width) || !Number.isFinite(wa.height)) {
    return { x: 0, y: 0, width: DEFAULT_WIN_W, height: DEFAULT_WIN_H };
  }
  return wa;
}

function resolveWindowBounds(saved, displays, primaryDisplay) {
  const all = Array.isArray(displays) && displays.length ? displays : (primaryDisplay ? [primaryDisplay] : []);
  const primaryWa = displayWorkArea(primaryDisplay || all[0]);
  const defW = Math.max(MIN_WIN_W, Math.min(DEFAULT_WIN_W, primaryWa.width));
  const defH = Math.max(MIN_WIN_H, Math.min(DEFAULT_WIN_H, primaryWa.height));

  if (!saved || typeof saved !== 'object') {
    return { width: defW, height: defH, maximized: false };
  }
  const rawW = Number.isFinite(saved.width) ? Math.round(saved.width) : defW;
  const rawH = Number.isFinite(saved.height) ? Math.round(saved.height) : defH;
  const w = Math.max(MIN_WIN_W, rawW);
  const h = Math.max(MIN_WIN_H, rawH);
  const maximized = !!saved.maximized;

  if (Number.isFinite(saved.x) && Number.isFinite(saved.y) && all.length) {
    const x = Math.round(saved.x);
    const y = Math.round(saved.y);
    for (const d of all) {
      const wa = displayWorkArea(d);
      const ovW = Math.min(x + w, wa.x + wa.width) - Math.max(x, wa.x);
      const ovH = Math.min(y + h, wa.y + wa.height) - Math.max(y, wa.y);
      const titleVisible = y >= wa.y - 10 && y <= wa.y + wa.height - 40;
      if (ovW >= 120 && ovH >= 80 && titleVisible) {
        return {
          x,
          y,
          width: Math.max(MIN_WIN_W, Math.min(w, wa.width)),
          height: Math.max(MIN_WIN_H, Math.min(h, wa.height)),
          maximized,
        };
      }
    }
  }
  // Прежний монитор отключён или координаты вне видимых экранов — центрируем на основном
  const clampedW = Math.max(MIN_WIN_W, Math.min(w, primaryWa.width));
  const clampedH = Math.max(MIN_WIN_H, Math.min(h, primaryWa.height));
  return {
    x: primaryWa.x + Math.round((primaryWa.width - clampedW) / 2),
    y: primaryWa.y + Math.round((primaryWa.height - clampedH) / 2),
    width: clampedW,
    height: clampedH,
    maximized,
  };
}

function loadWindowState() {
  let saved = null;
  const file = windowStateFile();
  if (file) {
    try {
      if (fs.existsSync(file)) {
        saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      }
    } catch (_) {
      saved = null;
    }
  }
  let displays = [];
  let primary = null;
  try {
    if (screen && typeof screen.getAllDisplays === 'function') displays = screen.getAllDisplays() || [];
    if (screen && typeof screen.getPrimaryDisplay === 'function') primary = screen.getPrimaryDisplay();
  } catch (_) {}
  return resolveWindowBounds(saved, displays, primary);
}

function writeWindowState(state) {
  const file = windowStateFile();
  if (!file || !state) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state), 'utf8');
  } catch (_) {
    // Ошибка диска не должна мешать работе окна
  }
}

function parseHttpUrl(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch (_) {
    return null;
  }
}

function cleanHeaderValue(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\r\n]+/g, ' ').trim();
}

function setHeaderCI(headers, name, value) {
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) delete headers[key];
  }
  headers[name] = value;
}

function configureActiveStream(payload) {
  if (!payload || typeof payload !== 'object') {
    activeStream = null;
    return false;
  }
  const u = parseHttpUrl(payload.url);
  if (!u) {
    activeStream = null;
    return false;
  }
  const host = u.host.toLowerCase();
  if (BLOCKED_HOSTS.has(host)) {
    activeStream = null;
    return false;
  }
  const userAgent = cleanHeaderValue(payload.userAgent);
  const referrer = cleanHeaderValue(payload.referrer);
  const extra = {};
  let hasExtra = false;
  if (payload.headers && typeof payload.headers === 'object') {
    for (const [rawKey, rawVal] of Object.entries(payload.headers)) {
      const k = cleanHeaderValue(rawKey);
      const v = cleanHeaderValue(String(rawVal == null ? '' : rawVal));
      if (!k || !v) continue;
      const lower = k.toLowerCase();
      if (FORBIDDEN_HEADER_NAMES.has(lower) || lower === 'user-agent' || lower === 'referer' || lower === 'referrer') continue;
      extra[k] = v;
      hasExtra = true;
    }
  }
  if (!userAgent && !referrer && !hasExtra) {
    activeStream = null;
    return false;
  }
  const excludeUrls = new Set();
  if (Array.isArray(payload.excludeUrls)) {
    for (const ex of payload.excludeUrls) {
      if (typeof ex === 'string' && ex.trim()) excludeUrls.add(ex.trim());
    }
  }
  activeStream = {
    url: payload.url,
    allowedHosts: new Set([host]),
    userAgent,
    referrer,
    headers: extra,
    excludeUrls,
  };
  return true;
}

function isStreamRequest(details, stream) {
  if (!stream) return false;
  if (details.resourceType && NON_STREAM_TYPES.has(details.resourceType)) return false;
  if (stream.excludeUrls.has(details.url)) return false;
  const u = parseHttpUrl(details.url);
  if (!u) return false;
  const host = u.host.toLowerCase();
  if (BLOCKED_HOSTS.has(host)) return false;
  if (details.url !== stream.url) {
    if (!stream.allowedHosts.has(host)) return false;
    if (NON_STREAM_EXT.test(u.pathname)) return false;
  }
  return true;
}

function installStreamHeaderHooks() {
  const filter = { urls: ['http://*/*', 'https://*/*'] };

  // Запоминаем хост после редиректа активного потока, чтобы сегменты с CDN тоже получали заголовки.
  session.defaultSession.webRequest.onBeforeRedirect(filter, (details) => {
    const stream = activeStream;
    if (!isStreamRequest(details, stream)) return;
    const target = parseHttpUrl(details.redirectURL);
    if (!target) return;
    const redirHost = target.host.toLowerCase();
    if (BLOCKED_HOSTS.has(redirHost) || stream.excludeUrls.has(details.redirectURL)) return;
    if (stream.allowedHosts.size < MAX_REDIRECT_HOSTS) {
      stream.allowedHosts.add(redirHost);
    }
  });

  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    const stream = activeStream;
    if (!isStreamRequest(details, stream)) {
      callback({ requestHeaders: details.requestHeaders });
      return;
    }
    const headers = Object.assign({}, details.requestHeaders);
    if (stream.userAgent) setHeaderCI(headers, 'User-Agent', stream.userAgent);
    if (stream.referrer) setHeaderCI(headers, 'Referer', stream.referrer);
    for (const [k, v] of Object.entries(stream.headers)) {
      setHeaderCI(headers, k, v);
    }
    callback({ requestHeaders: headers });
  });
}

ipcMain.on('iptv:stream-headers', (event, payload) => {
  event.returnValue = configureActiveStream(payload);
});
ipcMain.on('iptv:clear-stream-headers', (event) => {
  activeStream = null;
  event.returnValue = true;
});
ipcMain.on('iptv:power-save', (_event, active) => {
  setPowerSaveBlocked(!!active);
});
ipcMain.on('iptv:exit-fullscreen', () => {
  if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.isFullScreen === 'function' && mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
  }
});

function createWindow() {
  const initialState = loadWindowState();
  const winOpts = {
    width: initialState.width,
    height: initialState.height,
    minWidth: MIN_WIN_W,
    minHeight: MIN_WIN_H,
    useContentSize: true,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    title: 'IPTV',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      // Плейлисты и потоки лежат на чужих серверах без заголовков CORS.
      // Окно показывает только встроенные страницы приложения, поэтому проверку можно отключить.
      webSecurity: false,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  };
  if (Number.isFinite(initialState.x) && Number.isFinite(initialState.y)) {
    winOpts.x = initialState.x;
    winOpts.y = initialState.y;
  }

  const win = new BrowserWindow(winOpts);
  mainWindow = win;
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  if (initialState.maximized && typeof win.maximize === 'function') {
    win.maximize();
  }
  win.loadFile(path.join(__dirname, 'app', 'index.html'));

  let lastNormalBounds = {
    x: initialState.x,
    y: initialState.y,
    width: initialState.width,
    height: initialState.height,
  };
  let saveBoundsTimer = null;

  function captureBounds(immediate) {
    if (win.isDestroyed && win.isDestroyed()) return;
    const isMax = typeof win.isMaximized === 'function' && win.isMaximized();
    const isFs = typeof win.isFullScreen === 'function' && win.isFullScreen();
    if (!isMax && !isFs && typeof win.getBounds === 'function') {
      const b = win.getBounds();
      if (b && Number.isFinite(b.width) && Number.isFinite(b.height)) {
        lastNormalBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
    } else if (typeof win.getNormalBounds === 'function') {
      const nb = win.getNormalBounds();
      if (nb && Number.isFinite(nb.width) && Number.isFinite(nb.height)) {
        lastNormalBounds = { x: nb.x, y: nb.y, width: nb.width, height: nb.height };
      }
    }
    const payload = {
      x: lastNormalBounds.x,
      y: lastNormalBounds.y,
      width: lastNormalBounds.width,
      height: lastNormalBounds.height,
      maximized: isMax,
    };
    if (immediate) {
      clearTimeout(saveBoundsTimer);
      saveBoundsTimer = null;
      writeWindowState(payload);
      return;
    }
    clearTimeout(saveBoundsTimer);
    saveBoundsTimer = setTimeout(() => {
      saveBoundsTimer = null;
      writeWindowState(payload);
    }, 300);
  }

  win.on('resize', () => captureBounds(false));
  win.on('move', () => captureBounds(false));
  win.on('maximize', () => captureBounds(true));
  win.on('unmaximize', () => captureBounds(true));
  win.on('close', () => {
    captureBounds(true);
    setPowerSaveBlocked(false);
  });
  win.on('minimize', () => setPowerSaveBlocked(false));
  win.on('hide', () => setPowerSaveBlocked(false));
  win.on('closed', () => {
    clearTimeout(saveBoundsTimer);
    activeStream = null;
    setPowerSaveBlocked(false);
    if (mainWindow === win) mainWindow = null;
  });

  // Синхронизируем нативный fullscreen окна (например, кнопка окна/F11) с состоянием страницы.
  win.on('enter-full-screen', () => {
    if (win.webContents && typeof win.webContents.executeJavaScript === 'function') {
      win.webContents.executeJavaScript('if(window.__iptvSyncFull)window.__iptvSyncFull(true)').catch(() => {});
    }
  });
  win.on('leave-full-screen', () => {
    if (win.webContents && typeof win.webContents.executeJavaScript === 'function') {
      win.webContents.executeJavaScript('if(window.__iptvSyncFull)window.__iptvSyncFull(false)').catch(() => {});
    }
  });

  // F11 или двойной щелчок — на весь экран. Полный экран включает сама страница: тогда интерфейс
  // переходит из режима окна в ТВ-вид, а Esc возвращает окно.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) {
      win.webContents.executeJavaScript(
        'window.__iptvToggleFull ? window.__iptvToggleFull() : (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())',
        true
      ).catch(() => win.setFullScreen(!win.isFullScreen()));
      event.preventDefault();
    }
  });
  // Наружу открываем только страницу загрузки на GitHub — в обычном браузере
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/github\.com\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

const gotSingleLock = typeof app.requestSingleInstanceLock === 'function' ? app.requestSingleInstanceLock() : true;
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || (typeof mainWindow.isDestroyed === 'function' && mainWindow.isDestroyed())) return;
    if (typeof mainWindow.isMinimized === 'function' && mainWindow.isMinimized()) mainWindow.restore();
    if (typeof mainWindow.show === 'function') mainWindow.show();
    if (typeof mainWindow.focus === 'function') mainWindow.focus();
  });

  app.whenReady().then(() => {
    installStreamHeaderHooks();
    createWindow();
  });
}

app.on('before-quit', () => {
  setPowerSaveBlocked(false);
});
app.on('window-all-closed', () => {
  activeStream = null;
  setPowerSaveBlocked(false);
  app.quit();
});

module.exports = {
  resolveWindowBounds,
  setPowerSaveBlocked,
  configureActiveStream,
  isStreamRequest,
};
