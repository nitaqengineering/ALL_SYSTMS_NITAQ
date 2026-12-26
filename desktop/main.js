'use strict';

const { app, BrowserWindow, Menu, shell, nativeImage, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// ---------------------------------------------------------------------------
// إعدادات ثابتة
// ---------------------------------------------------------------------------
const PORTAL_URL = 'https://nitaqengineering.github.io/ALL_SYSTMS_NITAQ/';
const PORTAL_ORIGIN = 'https://nitaqengineering.github.io'; // https فقط، كل الأقسام تحت نفس الأصل
const ICON_PATH = path.join(__dirname, 'assets', 'icon.ico');
const STATE_FILE = path.join(app.getPath('userData'), 'window-state.json');
const SHOW_FALLBACK_MS = 25000; // أقصى انتظار قبل إظهار النافذة رغم بطء التحميل

let mainWindow = null;
let splashWindow = null;

// ---------------------------------------------------------------------------
// سياسة الروابط: داخلي => داخل التطبيق، خارجي => المتصفح (ببروتوكولات آمنة فقط)
// ---------------------------------------------------------------------------
function isInternal(url) {
  try { return new URL(url).origin === PORTAL_ORIGIN; }
  catch (_) { return false; }
}

function openExternalSafe(url) {
  let protocol;
  try { protocol = new URL(url).protocol; } catch (_) { return; }
  // نسمح فقط بالويب والبريد؛ نرفض file: و البروتوكولات المخصّصة للبرامج
  if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:') {
    shell.openExternal(url).catch(() => { /* لا يوجد معالج (مثلًا mailto بدون بريد) — نتجاهل */ });
  }
}

function attachWindowPolicy(contents) {
  // روابط target=_blank: قسم داخلي => نافذة تطبيق جديدة بنفس الجلسة، غير ذلك => المتصفح
  contents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          backgroundColor: '#101725',
          icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
          autoHideMenuBar: true,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
        }
      };
    }
    openExternalSafe(url);
    return { action: 'deny' };
  });

  // أي انتقال (في أي إطار) أو تحويل لخارج الأصل => يُمنع ويُفتح في المتصفح
  const blockExternal = (event, url) => {
    if (!isInternal(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  };
  // will-frame-navigate يغطّي الإطار الأعلى وكل الـiframes (Electron 22+)
  contents.on('will-frame-navigate', (event) => blockExternal(event, event.url));
  contents.on('will-redirect', (event, url) => blockExternal(event, url));
}

// ---------------------------------------------------------------------------
// حفظ/استرجاع وضع النافذة (مع تحقق من الشاشات المتاحة)
// ---------------------------------------------------------------------------
function defaultState() {
  return { width: 1280, height: 860, maximized: true };
}

function validateState(s) {
  const def = defaultState();
  if (!s || typeof s !== 'object') return def;
  const num = (v) => typeof v === 'number' && Number.isFinite(v);

  let width = (num(s.width) && s.width >= 400) ? Math.round(s.width) : def.width;
  let height = (num(s.height) && s.height >= 300) ? Math.round(s.height) : def.height;
  const out = { width, height, maximized: !!s.maximized };

  // نقبل x/y فقط لو النافذة هتبان فعليًا على إحدى الشاشات الحالية
  if (num(s.x) && num(s.y)) {
    const x = Math.round(s.x), y = Math.round(s.y);
    const visible = screen.getAllDisplays().some((d) => {
      const wa = d.workArea;
      const ix = Math.max(x, wa.x), iy = Math.max(y, wa.y);
      const ax = Math.min(x + width, wa.x + wa.width), ay = Math.min(y + height, wa.y + wa.height);
      return (ax - ix) >= 120 && (ay - iy) >= 120; // على الأقل 120px ظاهرة
    });
    if (visible) { out.x = x; out.y = y; }
  }
  return out; // بدون x/y => Electron بيوسّط النافذة
}

function loadWindowState() {
  try { return validateState(JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))); }
  catch (_) { return defaultState(); }
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const b = mainWindow.getNormalBounds();
    fs.writeFileSync(STATE_FILE, JSON.stringify({
      x: b.x, y: b.y, width: b.width, height: b.height, maximized: mainWindow.isMaximized()
    }), 'utf8');
  } catch (_) { /* تجاهل أخطاء الحفظ */ }
}

// ---------------------------------------------------------------------------
// شاشة البداية (Splash)
// ---------------------------------------------------------------------------
function createSplash() {
  splashWindow = new BrowserWindow({
    width: 420, height: 300,
    frame: false, resizable: false, movable: false, center: true, show: false,
    backgroundColor: '#101725',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
  splashWindow.once('ready-to-show', () => splashWindow && splashWindow.show());
}

function closeSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
    splashWindow = null;
  }
}

// ---------------------------------------------------------------------------
// النافذة الرئيسية
// ---------------------------------------------------------------------------
function showMain() {
  closeSplash();
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) mainWindow.show();
}

function createMainWindow() {
  const state = loadWindowState();

  mainWindow = new BrowserWindow({
    x: state.x, y: state.y,
    width: state.width, height: state.height,
    minWidth: 980, minHeight: 640,
    show: false,
    backgroundColor: '#101725',
    title: 'نطاق ERP',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      additionalArguments: ['--nitaq-version=' + app.getVersion()]
    }
  });

  if (state.maximized) mainWindow.maximize();

  mainWindow.loadURL(PORTAL_URL);

  // نُظهر النافذة بمجرد جاهزيتها للعرض (مش بعد اكتمال كل الموارد) حتى لا تعلّق الـsplash
  mainWindow.once('ready-to-show', showMain);
  mainWindow.webContents.on('did-finish-load', showMain);

  // أمان: لو التحميل اتأخر جدًا، نعرض النافذة على أي حال
  setTimeout(showMain, SHOW_FALLBACK_MS);

  // فشل تحميل الإطار الأعلى (غالبًا انقطاع الإنترنت) => صفحة عدم الاتصال
  mainWindow.webContents.on('did-fail-load', (_e, errorCode, _desc, _url, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // -3 = ABORTED (طبيعي)
    mainWindow.loadFile(path.join(__dirname, 'offline.html'));
    showMain();
  });

  mainWindow.on('close', saveWindowState);
  mainWindow.on('closed', () => { mainWindow = null; });
}

// ---------------------------------------------------------------------------
// الانتقال بين الأقسام
// ---------------------------------------------------------------------------
function gotoSection(tabId, hash) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = mainWindow.webContents;
  let onPortal = false;
  try { onPortal = new URL(wc.getURL()).origin === PORTAL_ORIGIN; } catch (_) { onPortal = false; }

  if (!onPortal) { wc.loadURL(PORTAL_URL + hash); return; }

  wc.executeJavaScript(
    `(function(){var b=document.getElementById(${JSON.stringify(tabId)});` +
    `if(b){b.click();return true;}return false;})();`
  ).then((clicked) => {
    if (!clicked) wc.loadURL(PORTAL_URL + hash);
  }).catch(() => wc.loadURL(PORTAL_URL + hash));
}

function reloadPortal() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(PORTAL_URL);
}

// ---------------------------------------------------------------------------
// القائمة (عربية)
// ---------------------------------------------------------------------------
function buildMenu() {
  const template = [
    {
      label: 'نطاق',
      submenu: [
        { label: 'الصفحة الرئيسية', accelerator: 'CmdOrCtrl+Home', click: reloadPortal },
        { label: 'إعادة تحميل', accelerator: 'CmdOrCtrl+R', click: () => mainWindow && mainWindow.webContents.reload() },
        { type: 'separator' },
        { label: 'خروج', accelerator: 'CmdOrCtrl+Q', role: 'quit' }
      ]
    },
    {
      label: 'الأقسام',
      submenu: [
        { label: 'متابعة المشاريع', accelerator: 'CmdOrCtrl+1', click: () => gotoSection('tab-engineering', '#engineering') },
        { label: 'CRM · العملاء والاسكتشات', accelerator: 'CmdOrCtrl+2', click: () => gotoSection('tab-crm', '#crm') },
        { label: 'الحسابات', accelerator: 'CmdOrCtrl+3', click: () => gotoSection('tab-accounting', '#accounting') },
        { label: 'استديو نطاق', accelerator: 'CmdOrCtrl+4', click: () => gotoSection('tab-studio', '#studio') }
      ]
    },
    {
      label: 'عرض',
      submenu: [
        { label: 'تكبير', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
        { label: 'تصغير', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { label: 'الحجم الأصلي', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'ملء الشاشة', accelerator: 'F11', role: 'togglefullscreen' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// منع تشغيل أكثر من نسخة
// ---------------------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) { createMainWindow(); return; }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  // سياسة الروابط تُطبّق على كل نافذة تُنشأ (الرئيسية والفرعية)
  app.on('browser-window-created', (_e, win) => attachWindowPolicy(win.webContents));

  app.whenReady().then(() => {
    try {
      if (process.platform === 'darwin' && app.dock && fs.existsSync(ICON_PATH)) {
        app.dock.setIcon(nativeImage.createFromPath(ICON_PATH));
      }
    } catch (_) { /* ويندوز لا يملك dock */ }
    buildMenu();
    createSplash();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
