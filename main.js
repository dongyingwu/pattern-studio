// Pattern Studio: Electron main process.
// Serves src/ over a custom app:// scheme so the shell and module iframes share one origin.
const { app, BrowserWindow, Menu, protocol, net, shell, screen, clipboard, ipcMain, ClipboardItem } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { readSvg, FORMATS, MAX_BYTES } = require('./clipboard-svg.js');

const ROOT = path.join(__dirname, 'src');

// Inline scripts are part of the original tools; the policy still blocks remote loads and requests.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:"
].join('; ');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);

const FILTERS = {
  png: { name: 'PNG', extensions: ['png'] },
  jpg: { name: 'JPEG', extensions: ['jpg', 'jpeg'] },
  jpeg: { name: 'JPEG', extensions: ['jpg', 'jpeg'] },
  svg: { name: 'SVG', extensions: ['svg'] },
  json: { name: 'Pattern Studio Library (JSON)', extensions: ['json'] }
};

function createWindow() {
  // Fit the work area: high-DPI laptops have small logical screens.
  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1480, area.width),
    height: Math.min(920, area.height),
    minWidth: Math.min(960, area.width),
    minHeight: Math.min(600, area.height),
    center: true,
    backgroundColor: '#0c1117',
    title: 'Pattern Studio',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') }
  });
  if (process.platform !== 'darwin') {
    win.removeMenu();
    win.webContents.on('did-create-window', (child) => child.removeMenu());
  }
  win.loadURL('app://studio/index.html');

  // Frames never navigate away from the app (e.g. a link inside an imported SVG).
  win.webContents.on('will-frame-navigate', (e) => {
    if (!/^(app|blob|data):/.test(e.url)) e.preventDefault();
  });

  // Links that leave the app open in the system browser.
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (frameName === 'studio-lib' && url === 'about:blank') {
      const b = win.getBounds();
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 250, height: Math.min(600, b.height - 60), x: b.x + 20, y: b.y + 60,
          minWidth: 210, minHeight: 240, parent: win, title: 'Kaleidoscope elements', autoHideMenuBar: true,
          minimizable: false, maximizable: false, fullscreenable: false, backgroundColor: '#1a1b1e',
          webPreferences: { contextIsolation: true, sandbox: true }
        }
      };
    }
    // The vector tool panel pops out into a small window that stays above the main one.
    if (frameName === 'studio-tools' && url === 'about:blank') {
      const b = win.getBounds();
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 296, height: Math.min(880, b.height - 40), x: b.x + b.width - 316, y: b.y + 40,
          minWidth: 250, minHeight: 360, parent: win, title: 'Tools', autoHideMenuBar: true,
          minimizable: false, maximizable: false, fullscreenable: false, backgroundColor: '#141c25',
          webPreferences: { contextIsolation: true, sandbox: true }
        }
      };
    }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Every export goes through a native Save dialog with the right file type.
  win.webContents.session.on('will-download', (_e, item) => {
    const ext = path.extname(item.getFilename()).slice(1).toLowerCase();
    item.setSaveDialogOptions({
      defaultPath: path.join(app.getPath('pictures'), item.getFilename()),
      filters: FILTERS[ext] ? [FILTERS[ext]] : []
    });
  });
}

// SVG clipboard, for copy and paste with Inkscape, Affinity Designer and others. Only the app's own pages may ask.
// Other programs' own clipboard formats are reached through Electron's raw OS clipboard type.
const fromApp = (e) => !!(e.senderFrame && e.senderFrame.url.startsWith('app://'));
const RAW = (f) => `electron application/osclipboard;format="${f}"`;
ipcMain.handle('clipboard:read-svg', async (e) => {
  if (!fromApp(e)) return null;
  const bufs = {};
  let text = '';
  try {
    for (const item of await clipboard.read()) {
      for (const f of FORMATS) {
        // A format can be listed raw or under its standard name (image/svg+xml, public.svg-image, etc.).
        const key = [RAW(f), f].find((k) => item.types.includes(k));
        if (bufs[f] || !key) continue;
        const blob = await item.getType(key);
        if (blob.size <= MAX_BYTES) bufs[f] = Buffer.from(await blob.arrayBuffer());
      }
      if (!text && item.types.includes('text/plain')) {
        const t = await item.getType('text/plain');
        text = typeof t === 'string' ? t : (t.size <= MAX_BYTES ? await t.text() : '');
      }
    }
  } catch { /* fall back to plain-text read below */ }
  if (!text) {
    try { text = clipboard.readText() || ''; } catch { text = ''; }
  }
  return readSvg(Object.keys(bufs), (f) => bufs[f], () => text);
});
ipcMain.handle('clipboard:write-svg', async (e, svg) => {
  if (!fromApp(e) || typeof svg !== 'string' || !svg.length || svg.length > MAX_BYTES || !/<svg[\s>]/i.test(svg)) return false;
  // Standard SVG format (Inkscape / Affinity Designer), Inkscape's own format (or macOS UTI), and plain text.
  const payload = process.platform === 'darwin'
    ? {
        [RAW('public.svg-image')]: new Blob([svg], { type: 'image/svg+xml' }),
        [RAW('image/svg+xml')]: new Blob([svg], { type: 'image/svg+xml' }),
        'text/plain': svg
      }
    : {
        [RAW('image/svg+xml')]: new Blob([svg], { type: 'image/svg+xml' }),
        [RAW('image/x-inkscape-svg')]: new Blob([svg], { type: 'image/svg+xml' }),
        'text/plain': svg
      };
  try {
    await clipboard.write([new ClipboardItem(payload)]);
    return true;
  } catch {
    try {
      clipboard.writeText(svg);
      return true;
    } catch {
      return false;
    }
  }
});

app.whenReady().then(() => {
  if (process.platform === 'darwin') {
    // macOS requires an Edit menu so Cmd+C / Cmd+V / Cmd+Z route reliably across frames and windows.
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' }
        ]
      },
      { role: 'windowMenu' }
    ]));
  }
  protocol.handle('app', async (req) => {
    let file;
    try { file = path.join(ROOT, decodeURIComponent(new URL(req.url).pathname)); } catch { return new Response('Bad request', { status: 400 }); }
    const rel = path.relative(ROOT, file);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return new Response('Not found', { status: 404 });
    const res = await net.fetch(pathToFileURL(file).toString());
    if (!file.endsWith('.html')) return res;
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', CSP);
    return new Response(res.body, { status: res.status, headers });
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
