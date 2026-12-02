const {
  app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, globalShortcut, dialog, shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');

// ── Win32 FFI (Windows only) ────────────────────────────────────────────────
let keybd_event, SendInput, INPUT_T, koffiRef;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    koffiRef = koffi;
    const user32 = koffi.load('user32.dll');
    keybd_event = user32.func('void __stdcall keybd_event(uint8_t bVk, uint8_t bScan, uint32_t dwFlags, uintptr_t dwExtraInfo)');

    const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
      dx: 'long', dy: 'long', mouseData: 'uint32_t', dwFlags: 'uint32_t', time: 'uint32_t', dwExtraInfo: 'uintptr_t',
    });
    const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
      wVk: 'uint16_t', wScan: 'uint16_t', dwFlags: 'uint32_t', time: 'uint32_t', dwExtraInfo: 'uintptr_t',
    });
    const HARDWAREINPUT = koffi.struct('HARDWAREINPUT', {
      uMsg: 'uint32_t', wParamL: 'uint16_t', wParamH: 'uint16_t',
    });
    const INPUT_UNION = koffi.union('INPUT_UNION', { mi: MOUSEINPUT, ki: KEYBDINPUT, hi: HARDWAREINPUT });
    INPUT_T = koffi.struct('INPUT', { type: 'uint32_t', u: INPUT_UNION });
    SendInput = user32.func('uint32_t __stdcall SendInput(uint32_t cInputs, INPUT *pInputs, int cbSize)');
  } catch (e) {
    console.warn('koffi not available – macro sending disabled', e.message);
  }
}

// ── Sabitler ve Varsayılan Ayarlar ──────────────────────────────────────────
const SHORTCUT_KEYS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'];
const VALID_SKINS = ['classic', 'fire', 'lightning', 'ottoman', 'neon'];
const VALID_ACTIONS = [
  'text',
  'whip_game',
  'janissary',
  'nazar',
  'tea_break',
  'pomodoro',
  'url_instant',
  'url',
];

const DUMAN_GURBET = {
  url: 'https://www.youtube.com/watch?v=iwoDBsaQWrQ',
  label: 'DUMAN — GURBET',
};

const PRESET_SHORTCUTS = {
  F4: { action: 'tea_break', url: '', text: '', label: 'ÇAY MOLASI', minutes: 5 },
  F5: { action: 'nazar', url: '', text: 'Hatayı bul ve düzelt', label: 'NAZAR KALKANI', minutes: 5 },
  F6: { action: 'url_instant', url: 'https://www.youtube.com', text: '', label: 'YouTube', minutes: 5 },
  F7: { action: 'url_instant', url: 'https://www.google.com', text: '', label: 'Google', minutes: 5 },
  F8: { action: 'janissary', url: '', text: '', label: 'YENİÇERİLER MASAÜSTÜNÜ BASTI!', minutes: 5 },
  F9: { action: 'url', url: DUMAN_GURBET.url, text: '', label: DUMAN_GURBET.label, minutes: 5 },
  F10: { action: 'whip_game', url: '', text: '', label: 'DÜŞMAN AVI — KIRBAÇ OYUNU', minutes: 5 },
  F11: { action: 'pomodoro', url: '', text: '', label: 'FETİH ODAK SAYACI', minutes: 25 },
};

function resolveExternalUrl(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  const lower = s.toLowerCase();
  if (lower === 'google') return 'https://www.google.com';
  if (lower === 'youtube' || lower === 'yt') return 'https://www.youtube.com';
  if (!/\s/.test(s) && s.includes('.')) return 'https://' + s;
  return 'https://www.google.com/search?q=' + encodeURIComponent(s);
}

function defaultStats() {
  return {
    totalCracks: 0,
    enemiesSlain: 0,
    bossesSlain: 0,
    highScore: 0,
    raidsLaunched: 0,
    nazarsBroken: 0,
  };
}

function defaultConfig() {
  const texts = { F1: 'Devam et', F2: 'Devam', F3: 'Hızlı' };
  return {
    whip: {
      phrases: ['Devam et', 'Hızlı'],
      order: 'random',          // 'random' | 'sequential'
      interrupt: 'ctrlc',       // 'none' | 'ctrlc' | 'esc'
      pressEnter: true,
      sound: true,
      volume: 100,              // 0-100
      sensitivity: 340,         // uç hızı eşiği
      cooldownMs: 200,
      skin: 'classic',          // 'classic' | 'fire' | 'lightning' | 'ottoman' | 'neon'
      customSoundPath: '',      // özel .mp3/.wav dosya yolu
    },
    launchAtStartup: false,
    shortcutsEnabled: true,
    stats: defaultStats(),
    dumanPresetSeeded: true,
    webPresetsSeeded: true,
    janissarySeeded: true,
    whipGameSeeded: true,
    megaPackSeeded: true,
    shortcuts: SHORTCUT_KEYS.map((key, idx) => {
      if (PRESET_SHORTCUTS[key]) {
        const q = PRESET_SHORTCUTS[key];
        return {
          id: 'slot_' + idx,
          key,
          enabled: true,
          action: q.action,
          text: q.text,
          url: q.url,
          label: q.label,
          minutes: q.minutes,
          interrupt: 'none',
          pressEnter: true,
        };
      }
      return {
        id: 'slot_' + idx,
        key,
        enabled: !!texts[key],
        action: 'text',
        text: texts[key] || '',
        url: '',
        label: '',
        minutes: 5,
        interrupt: 'none',
        pressEnter: true,
      };
    }),
  };
}

const configPath = () => path.join(app.getPath('userData'), 'config.json');
let config = null;
let firstRun = false;

function normalizeShortcutItem(s, fallback, idx) {
  const d = fallback || {
    id: 'slot_' + idx,
    key: SHORTCUT_KEYS[idx] || ('F' + (idx + 1)),
    enabled: false,
    action: 'text',
    text: '',
    url: '',
    label: '',
    minutes: 5,
    interrupt: 'none',
    pressEnter: true,
  };
  const hasEntry = s && typeof s === 'object' && Object.keys(s).length > 0;
  const action = hasEntry && VALID_ACTIONS.includes(s.action)
    ? s.action
    : (hasEntry ? 'text' : d.action);
  const rawKey = hasEntry && s.key !== undefined ? String(s.key).trim() : d.key;
  return {
    id: (hasEntry && s.id) ? String(s.id) : d.id,
    key: rawKey || d.key,
    enabled: hasEntry && s.enabled !== undefined ? !!s.enabled : d.enabled,
    action,
    text: hasEntry && s.text !== undefined ? String(s.text) : d.text,
    url: hasEntry && s.url !== undefined ? String(s.url) : d.url,
    label: hasEntry && s.label !== undefined ? String(s.label) : d.label,
    minutes: Math.max(1, Math.min(180, Number(hasEntry && s.minutes !== undefined ? s.minutes : d.minutes) || 5)),
    interrupt: hasEntry && ['none', 'ctrlc', 'esc'].includes(s.interrupt) ? s.interrupt : d.interrupt,
    pressEnter: hasEntry && s.pressEnter !== undefined ? !!s.pressEnter : d.pressEnter,
  };
}

function normalizeConfig(raw) {
  const def = defaultConfig();
  if (!raw || typeof raw !== 'object') return def;

  const whip = { ...def.whip, ...(raw.whip || {}) };
  if (!Array.isArray(whip.phrases)) whip.phrases = def.whip.phrases;
  whip.phrases = whip.phrases.map(s => String(s)).filter(s => s.trim() !== '');
  whip.volume = Math.max(0, Math.min(100, Number(whip.volume) || 0));
  whip.sensitivity = Math.max(80, Math.min(1000, Number(whip.sensitivity) || def.whip.sensitivity));
  whip.cooldownMs = Math.max(0, Math.min(5000, Number(whip.cooldownMs) || 0));
  whip.skin = VALID_SKINS.includes(whip.skin) ? whip.skin : 'classic';
  whip.customSoundPath = whip.customSoundPath ? String(whip.customSoundPath) : '';

  const rawStats = raw.stats || {};
  const stats = {
    totalCracks: Math.max(0, Number(rawStats.totalCracks) || 0),
    enemiesSlain: Math.max(0, Number(rawStats.enemiesSlain) || 0),
    bossesSlain: Math.max(0, Number(rawStats.bossesSlain) || 0),
    highScore: Math.max(0, Number(rawStats.highScore) || 0),
    raidsLaunched: Math.max(0, Number(rawStats.raidsLaunched) || 0),
    nazarsBroken: Math.max(0, Number(rawStats.nazarsBroken) || 0),
  };

  let shortcuts;
  const rawList = Array.isArray(raw.shortcuts) ? raw.shortcuts : [];
  if (raw.megaPackSeeded && rawList.length > 0) {
    // Kullanıcı satır tuşlarını özelleştirmiş olabilir: doğrudan sırayla koru
    shortcuts = rawList.map((item, idx) => normalizeShortcutItem(item, def.shortcuts[idx], idx));
  } else {
    // Eski sürümden geçiş: F1..F12 eşleştir ve yeni boş yuvaları doldur
    const byKey = {};
    rawList.forEach(s => { if (s && s.key) byKey[s.key] = s; });
    shortcuts = def.shortcuts.map((d, idx) => normalizeShortcutItem(byKey[d.key], d, idx));

    // F4 Çay Molası, F5 Nazar Kalkanı, F11 Fetih Sayacı tek seferlik ata (eğer boşsa)
    for (const k of ['F4', 'F5', 'F11']) {
      const slot = shortcuts.find(sc => sc.key === k);
      const pr = PRESET_SHORTCUTS[k];
      if (slot && pr && !slot.enabled && !slot.text.trim() && !slot.url.trim()) {
        slot.enabled = true;
        slot.action = pr.action;
        slot.text = pr.text;
        slot.label = pr.label;
        slot.minutes = pr.minutes;
      }
    }
  }

  return {
    whip,
    launchAtStartup: !!raw.launchAtStartup,
    shortcutsEnabled: raw.shortcutsEnabled !== undefined ? !!raw.shortcutsEnabled : def.shortcutsEnabled,
    stats,
    dumanPresetSeeded: true,
    webPresetsSeeded: true,
    janissarySeeded: true,
    whipGameSeeded: true,
    megaPackSeeded: true,
    shortcuts,
  };
}

function loadConfig() {
  const p = configPath();
  if (!fs.existsSync(p)) {
    const old = path.join(app.getPath('appData'), 'openwhip', 'config.json');
    try {
      if (fs.existsSync(old)) {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.copyFileSync(old, p);
      }
    } catch (e) {
      console.warn('old config migration failed:', e.message);
    }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    const neededMigration = !raw.megaPackSeeded;
    config = normalizeConfig(raw);
    if (neededMigration) saveConfig(config);
  } catch {
    firstRun = true;
    config = defaultConfig();
    saveConfig(config);
  }
}

function saveConfig(c) {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    const tmp = configPath() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(c, null, 2), 'utf8');
    fs.renameSync(tmp, configPath());
  } catch (e) {
    console.warn('config save failed:', e.message);
  }
}

// ── Windows Başlangıçta Otomatik Çalıştırma ─────────────────────────────────
function syncStartupSetting(enable) {
  try {
    if (process.platform === 'win32') {
      const startupDir = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
      const lnkPath = path.join(startupDir, 'McrWhip.lnk');
      if (enable) {
        fs.mkdirSync(startupDir, { recursive: true });
        shell.writeShortcutLink(lnkPath, {
          target: process.execPath,
          args: `"${__dirname}"`,
          cwd: __dirname,
          icon: path.join(__dirname, 'icon', 'icon.ico'),
          iconIndex: 0,
          description: 'McrWhip - Otomatik Başlat',
        });
      } else if (fs.existsSync(lnkPath)) {
        fs.unlinkSync(lnkPath);
      }
    } else {
      app.setLoginItemSettings({ openAtLogin: !!enable, args: [__dirname] });
    }
  } catch (e) {
    console.warn('syncStartupSetting failed:', e.message);
  }
}

// ── Globals ─────────────────────────────────────────────────────────────────
let tray, overlay, settingsWin;
let overlayReady = false;
let spawnQueued = false;
let whipActive = false;
let gameActive = false;
let pendingOverlayQueue = [];
let phraseIndex = 0;
let typing = false;

const VK_CONTROL = 0x11;
const VK_RETURN  = 0x0D;
const VK_C       = 0x43;
const VK_ESCAPE  = 0x1B;
const VK_MENU    = 0x12; // Alt
const VK_TAB     = 0x09;
const KEYUP      = 0x0002;
const KEYEVENTF_UNICODE = 0x0004;

function refocusPreviousApp() {
  const delayMs = 80;
  const run = () => {
    if (process.platform === 'win32') {
      if (!keybd_event) return;
      keybd_event(VK_MENU, 0, 0, 0);
      keybd_event(VK_TAB, 0, 0, 0);
      keybd_event(VK_TAB, 0, KEYUP, 0);
      keybd_event(VK_MENU, 0, KEYUP, 0);
    } else if (process.platform === 'darwin') {
      const script = [
        'tell application "System Events"',
        '  key down command',
        '  key code 48',
        '  key up command',
        'end tell',
      ].join('\n');
      execFile('osascript', ['-e', script], err => {
        if (err) console.warn('refocus previous app (Cmd+Tab) failed:', err.message);
      });
    } else if (process.platform === 'linux') {
      execFile('xdotool', ['key', '--clearmodifiers', 'alt+Tab'], err => {
        if (err) console.warn('refocus previous app (Alt+Tab) failed. Install xdotool:', err.message);
      });
    }
  };
  setTimeout(run, delayMs);
}

function createTrayIconFallback() {
  for (const name of ['logo.png', 'Template.png']) {
    const p = path.join(__dirname, 'icon', name);
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) {
        return process.platform === 'darwin'
          ? img.resize({ width: 22, height: 22 })
          : img;
      }
    }
  }
  return nativeImage.createEmpty();
}

async function getTrayIcon() {
  const iconDir = path.join(__dirname, 'icon');
  if (process.platform === 'win32') {
    const file = path.join(iconDir, 'icon.ico');
    if (fs.existsSync(file)) {
      const img = nativeImage.createFromPath(file);
      if (!img.isEmpty()) return img;
    }
  }
  return createTrayIconFallback();
}

// ── İstatistik Kayıt Yardımcısı ─────────────────────────────────────────────
function bumpStats(delta = {}) {
  if (!config || !config.stats) return;
  const st = config.stats;
  if (delta.cracks) st.totalCracks += delta.cracks;
  if (delta.kills) st.enemiesSlain += delta.kills;
  if (delta.bosses) st.bossesSlain += delta.bosses;
  if (delta.raids) st.raidsLaunched += delta.raids;
  if (delta.nazars) st.nazarsBroken += delta.nazars;
  if (delta.highScore && delta.highScore > st.highScore) st.highScore = delta.highScore;
  saveConfig(config);
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.webContents.send('stats-updated', st);
  }
}

// ── Overlay window ──────────────────────────────────────────────────────────
function overlaySettings() {
  const w = config.whip;
  let customSoundUrl = '';
  if (w.customSoundPath && fs.existsSync(w.customSoundPath)) {
    try { customSoundUrl = pathToFileURL(w.customSoundPath).href; } catch {}
  }
  return {
    sound: w.sound,
    volume: w.volume,
    sensitivity: w.sensitivity,
    cooldownMs: w.cooldownMs,
    skin: w.skin || 'classic',
    customSoundUrl,
    highScore: (config.stats && config.stats.highScore) || 0,
  };
}

function sendToOverlay(channel, payload, interactive = false) {
  if (!overlay) createOverlay();
  if (interactive) {
    overlay.setIgnoreMouseEvents(false);
  } else if (!whipActive && !gameActive) {
    overlay.setIgnoreMouseEvents(true, { forward: true });
  }
  overlay.show();
  if (overlayReady) {
    overlay.webContents.send(channel, payload);
  } else {
    pendingOverlayQueue.push({ channel, payload, interactive });
  }
}

function createOverlay() {
  const { bounds } = screen.getPrimaryDisplay();
  overlay = new BrowserWindow({
    x: bounds.x, y: bounds.y,
    width: bounds.width, height: bounds.height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlayReady = false;
  overlay.loadFile('overlay.html');
  overlay.webContents.on('did-finish-load', () => {
    overlayReady = true;
    overlay.webContents.send('settings', overlaySettings());
    if (spawnQueued && overlay && overlay.isVisible()) {
      spawnQueued = false;
      whipActive = true;
      overlay.setIgnoreMouseEvents(false);
      overlay.webContents.send('spawn-whip');
      refocusPreviousApp();
    }
    while (pendingOverlayQueue.length > 0) {
      const item = pendingOverlayQueue.shift();
      if (item.interactive) overlay.setIgnoreMouseEvents(false);
      else if (!whipActive && !gameActive) overlay.setIgnoreMouseEvents(true, { forward: true });
      overlay.webContents.send(item.channel, item.payload);
    }
  });
  overlay.on('closed', () => {
    overlay = null;
    overlayReady = false;
    spawnQueued = false;
    whipActive = false;
    gameActive = false;
    pendingOverlayQueue = [];
  });
}

function toggleOverlay() {
  if (overlay && overlay.isVisible() && gameActive) {
    gameActive = false;
    whipActive = false;
    overlay.webContents.send('stop-whip-game');
    return;
  }
  if (overlay && overlay.isVisible() && whipActive) {
    overlay.webContents.send('drop-whip');
    return;
  }
  if (!overlay) createOverlay();
  whipActive = true;
  overlay.setIgnoreMouseEvents(false);
  overlay.show();
  if (overlayReady) {
    overlay.webContents.send('spawn-whip');
    refocusPreviousApp();
  } else {
    spawnQueued = true;
  }
}

// ── Efekt & Mod Tetikleyicileri ─────────────────────────────────────────────
function openUrlDirect(rawUrl) {
  const u = resolveExternalUrl(rawUrl);
  if (u) {
    shell.openExternal(u).catch(err => console.warn('openExternal failed:', err.message));
  }
}

function triggerAnimatedUrl({ url, label }) {
  const cleanUrl = resolveExternalUrl(url);
  if (!cleanUrl) return;
  sendToOverlay('play-url-intro', {
    url: cleanUrl,
    label: String(label || '').trim() || cleanUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42),
  }, false);
}

function triggerJanissaryRaid(payload = {}) {
  bumpStats({ raids: 1 });
  sendToOverlay('play-janissary-raid', {
    label: String(payload.label || '').trim() || 'YENİÇERİLER MASAÜSTÜNÜ BASTI!',
  }, false);
}

function triggerNazarShield(sc = {}) {
  bumpStats({ nazars: 1 });
  sendToOverlay('play-nazar-shield', {
    label: String(sc.label || '').trim() || 'NAZAR DEĞDİ — KALKAN KIRILDI!',
  }, false);
  const promptText = String(sc.text || '').trim();
  if (promptText && !gameActive && (!settingsWin || !settingsWin.isFocused())) {
    setTimeout(() => {
      runMacro({ text: promptText, interrupt: sc.interrupt || 'none', pressEnter: sc.pressEnter !== false });
    }, 650);
  }
}

function triggerCornerTimer(kind, sc = {}) {
  const mins = Math.max(1, Math.min(180, Number(sc.minutes) || (kind === 'pomodoro' ? 25 : 5)));
  sendToOverlay('toggle-corner-timer', {
    kind, // 'tea_break' | 'pomodoro'
    minutes: mins,
    label: String(sc.label || '').trim() || (kind === 'pomodoro' ? 'FETİH ODAK SAYACI' : 'ÇAY MOLASI'),
  }, false);
}

function triggerWhipGame() {
  if (overlay && overlay.isVisible() && gameActive) {
    gameActive = false;
    whipActive = false;
    overlay.webContents.send('stop-whip-game');
    return;
  }
  whipActive = true;
  gameActive = true;
  sendToOverlay('start-whip-game', {}, true);
}

// ── Settings window (panel) ─────────────────────────────────────────────────
function openSettings() {
  if (settingsWin) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 960,
    height: 880,
    minWidth: 780,
    minHeight: 560,
    title: 'McrWhip Ayarları',
    icon: path.join(__dirname, 'icon', process.platform === 'win32' ? 'icon.ico' : 'logo.png'),
    autoHideMenuBar: true,
    backgroundColor: '#15171c',
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
    },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile('settings.html');
  settingsWin.webContents.on('will-prevent-unload', e => {
    const choice = dialog.showMessageBoxSync(settingsWin, {
      type: 'question',
      buttons: ['Kaydetmeden kapat', 'Vazgeç'],
      defaultId: 1,
      cancelId: 1,
      title: 'McrWhip',
      message: 'Kaydedilmemiş değişiklikler var. Yine de kapatılsın mı?',
    });
    if (choice === 0) e.preventDefault();
  });
  settingsWin.on('focus', () => registerShortcuts(true));
  settingsWin.on('blur', () => registerShortcuts(false));
  settingsWin.on('closed', () => {
    settingsWin = null;
    registerShortcuts(false);
  });
}

// ── Global shortcuts ────────────────────────────────────────────────────────
let shortcutStatus = {};

function isUrlAction(action) {
  return action === 'url' || action === 'url_instant';
}

function isNonTextAction(action) {
  return action !== 'text';
}

function isShortcutConfigured(s) {
  if (!s || !s.enabled || !String(s.key || '').trim()) return false;
  if (['janissary', 'whip_game', 'nazar', 'tea_break', 'pomodoro'].includes(s.action)) return true;
  return isUrlAction(s.action) ? !!String(s.url || '').trim() : !!String(s.text || '').trim();
}

function executeShortcut(s) {
  if (!s) return;
  switch (s.action) {
    case 'whip_game':
      triggerWhipGame();
      break;
    case 'janissary':
      triggerJanissaryRaid({ label: s.label });
      break;
    case 'nazar':
      triggerNazarShield(s);
      break;
    case 'tea_break':
      triggerCornerTimer('tea_break', s);
      break;
    case 'pomodoro':
      triggerCornerTimer('pomodoro', s);
      break;
    case 'url':
      triggerAnimatedUrl({ url: s.url, label: s.label });
      break;
    case 'url_instant':
      openUrlDirect(s.url);
      break;
    default:
      if (gameActive) return;
      runMacro({ text: s.text, interrupt: s.interrupt, pressEnter: s.pressEnter });
      break;
  }
}

function registerShortcuts(onlyNonTextShortcuts = false) {
  globalShortcut.unregisterAll();
  const measured = {};
  if (!config.shortcutsEnabled) {
    shortcutStatus = {};
    return shortcutStatus;
  }
  for (const s of config.shortcuts) {
    if (!isShortcutConfigured(s)) continue;
    if (onlyNonTextShortcuts && !isNonTextAction(s.action)) {
      measured[s.id] = shortcutStatus[s.id] || 'ok';
      continue;
    }
    let ok = false;
    try {
      ok = globalShortcut.register(s.key, () => executeShortcut(s));
    } catch {
      ok = false;
    }
    measured[s.id] = ok ? 'ok' : 'busy';
  }
  shortcutStatus = measured;
  return shortcutStatus;
}

// ── IPC ─────────────────────────────────────────────────────────────────────
ipcMain.on('whip-crack', () => {
  if (gameActive) return;
  bumpStats({ cracks: 1 });
  try {
    sendWhipMacro();
  } catch (err) {
    console.warn('sendMacro failed:', err?.message || err);
  }
});

ipcMain.on('record-stat', (_e, delta) => {
  if (delta && typeof delta === 'object') bumpStats(delta);
});

ipcMain.on('pomodoro-finished', () => {
  triggerJanissaryRaid({ label: 'MOLA VAKTİ HÜNKARIM! FETİH TAMAMLANDI!' });
});

ipcMain.on('whip-ended', () => {
  whipActive = false;
  gameActive = false;
  if (overlay) overlay.setIgnoreMouseEvents(true, { forward: true });
});

ipcMain.on('hide-overlay', () => {
  whipActive = false;
  gameActive = false;
  if (overlay) overlay.hide();
});

ipcMain.on('open-external-url', (_e, rawUrl) => {
  openUrlDirect(rawUrl);
});

ipcMain.handle('preview-url-intro', (_e, payload) => {
  if (!payload) return false;
  switch (payload.action) {
    case 'whip_game':
      triggerWhipGame();
      break;
    case 'janissary':
      triggerJanissaryRaid(payload);
      break;
    case 'nazar':
      triggerNazarShield(payload);
      break;
    case 'tea_break':
      triggerCornerTimer('tea_break', payload);
      break;
    case 'pomodoro':
      triggerCornerTimer('pomodoro', payload);
      break;
    default:
      if (payload.instant) openUrlDirect(payload.url);
      else triggerAnimatedUrl(payload.url ? payload : DUMAN_GURBET);
      break;
  }
  return true;
});

ipcMain.handle('pick-custom-sound', async () => {
  const res = await dialog.showOpenDialog(settingsWin || null, {
    title: 'Özel Şaklama Sesi Seç',
    filters: [{ name: 'Ses Dosyaları', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('set-key-capture', (_e, capturing) => {
  // Tuş atama modundayken tüm global kısayolları durdur ki basılan F tuşu yakalanabilsin
  if (capturing) {
    globalShortcut.unregisterAll();
  } else {
    registerShortcuts(!!(settingsWin && settingsWin.isFocused()));
  }
  return true;
});

ipcMain.handle('get-config', () => ({
  config,
  defaults: defaultConfig(),
  status: shortcutStatus,
  platform: process.platform,
  configPath: configPath(),
}));

ipcMain.handle('save-config', (_e, newConfig) => {
  const prevStartup = config ? config.launchAtStartup : false;
  const preservedStats = config ? config.stats : defaultStats();
  config = normalizeConfig({ ...newConfig, stats: newConfig.stats || preservedStats });
  saveConfig(config);
  if (config.launchAtStartup !== prevStartup) {
    syncStartupSetting(config.launchAtStartup);
  }
  phraseIndex = 0;
  if (overlay && overlayReady) overlay.webContents.send('settings', overlaySettings());
  const status = registerShortcuts(false);
  if (settingsWin && settingsWin.isFocused()) registerShortcuts(true);
  rebuildTrayMenu();
  return { config, status };
});

// ── Macro ───────────────────────────────────────────────────────────────────
function sendWhipMacro() {
  const w = config.whip;
  const phrases = w.phrases.length ? w.phrases : ['Devam et'];
  let chosen;
  if (w.order === 'sequential') {
    chosen = phrases[phraseIndex % phrases.length];
    phraseIndex = (phraseIndex + 1) % phrases.length;
  } else {
    chosen = phrases[Math.floor(Math.random() * phrases.length)];
  }
  runMacro({ text: chosen, interrupt: w.interrupt, pressEnter: w.pressEnter });
}

function runMacro(opts) {
  if (typing) return;
  typing = true;
  const done = () => { typing = false; };
  try {
    if (process.platform === 'win32') {
      sendMacroWindows(opts);
      done();
    } else if (process.platform === 'darwin') {
      sendMacroMac(opts, done);
    } else if (process.platform === 'linux') {
      sendMacroLinux(opts, done);
    } else {
      done();
    }
  } catch (e) {
    done();
    throw e;
  }
}

function typeUnicodeWindows(text) {
  if (!SendInput || !INPUT_T) return;
  const size = koffiRef.sizeof(INPUT_T);
  const inputs = [];
  for (const ch of text) {
    if (ch === '\n') {
      inputs.push({ type: 1, u: { ki: { wVk: VK_RETURN, wScan: 0, dwFlags: 0, time: 0, dwExtraInfo: 0 } } });
      inputs.push({ type: 1, u: { ki: { wVk: VK_RETURN, wScan: 0, dwFlags: KEYUP, time: 0, dwExtraInfo: 0 } } });
      continue;
    }
    for (let i = 0; i < ch.length; i++) {
      const code = ch.charCodeAt(i);
      inputs.push({ type: 1, u: { ki: { wVk: 0, wScan: code, dwFlags: KEYEVENTF_UNICODE, time: 0, dwExtraInfo: 0 } } });
      inputs.push({ type: 1, u: { ki: { wVk: 0, wScan: code, dwFlags: KEYEVENTF_UNICODE | KEYUP, time: 0, dwExtraInfo: 0 } } });
    }
  }
  if (inputs.length) SendInput(inputs.length, inputs, size);
}

function sendMacroWindows({ text, interrupt, pressEnter }) {
  if (!keybd_event) return;
  const tapKey = vk => {
    keybd_event(vk, 0, 0, 0);
    keybd_event(vk, 0, KEYUP, 0);
  };
  if (interrupt === 'ctrlc') {
    keybd_event(VK_CONTROL, 0, 0, 0);
    keybd_event(VK_C, 0, 0, 0);
    keybd_event(VK_C, 0, KEYUP, 0);
    keybd_event(VK_CONTROL, 0, KEYUP, 0);
  } else if (interrupt === 'esc') {
    tapKey(VK_ESCAPE);
  }
  typeUnicodeWindows(text);
  if (pressEnter) tapKey(VK_RETURN);
}

function sendMacroMac({ text, interrupt, pressEnter }, done) {
  const escaped = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const typeLines = ['tell application "System Events"', `  keystroke "${escaped}"`];
  if (pressEnter) typeLines.push('  key code 36');
  typeLines.push('end tell');
  const typeScript = typeLines.join('\n');

  const runType = () => {
    execFile('osascript', ['-e', typeScript], err2 => {
      if (err2) console.warn('mac macro failed:', err2.message);
      done();
    });
  };

  if (interrupt === 'none') return runType();
  const keyLine = interrupt === 'esc' ? '  key code 53' : '  key code 8 using {control down}';
  const interruptScript = ['tell application "System Events"', keyLine, 'end tell'].join('\n');
  execFile('osascript', ['-e', interruptScript], err => {
    if (err) return done();
    setTimeout(runType, 300);
  });
}

function sendMacroLinux({ text, interrupt, pressEnter }, done) {
  const args = [];
  if (interrupt === 'ctrlc') args.push('key', '--clearmodifiers', 'ctrl+c');
  else if (interrupt === 'esc') args.push('key', '--clearmodifiers', 'Escape');
  args.push('type', '--delay', '1', '--clearmodifiers', '--', text);
  if (pressEnter) args.push('key', 'Return');
  execFile('xdotool', args, err => {
    if (err) console.warn('linux macro failed:', err.message);
    done();
  });
}

// ── Tray menu ───────────────────────────────────────────────────────────────
function rebuildTrayMenu() {
  if (!tray) return;
  const hint = act => {
    const s = config.shortcuts.find(x => x.enabled && x.action === act);
    return s ? ` (${s.key})` : '';
  };
  const dumanSc = config.shortcuts.find(
    s => s.enabled && s.action === 'url' && s.url.includes('iwoDBsaQWrQ')
  );
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '🪢 Kırbaç çıkar / bırak', click: toggleOverlay },
      { label: `🎯 Kırbaç Oyunu — Boss & Düşman Avı${hint('whip_game')}`, click: () => triggerWhipGame() },
      { label: `⚔️ Yeniçeri Baskını!${hint('janissary')}`, click: () => triggerJanissaryRaid({}) },
      { label: `🧿 Nazar Boncuğu Kalkanı${hint('nazar')}`, click: () => triggerNazarShield({}) },
      { label: `🍵 Çay Molası Başlat / Bitir${hint('tea_break')}`, click: () => triggerCornerTimer('tea_break', { minutes: 5 }) },
      { label: `🦅 Fetih Sayacı (Pomodoro)${hint('pomodoro')}`, click: () => triggerCornerTimer('pomodoro', { minutes: 25 }) },
      {
        label: `🎸 Duman — Gurbet Aç${dumanSc ? ` (${dumanSc.key})` : ''}`,
        click: () => triggerAnimatedUrl(dumanSc || DUMAN_GURBET),
      },
      { type: 'separator' },
      { label: '⚙️ Ayarlar ve Rütbe…', click: openSettings },
      {
        label: 'Kısayolları kullan',
        type: 'checkbox',
        checked: config.shortcutsEnabled,
        click: item => {
          config.shortcutsEnabled = item.checked;
          saveConfig(config);
          registerShortcuts();
          if (settingsWin) settingsWin.webContents.send('config-changed');
        },
      },
      { type: 'separator' },
      { label: 'Çıkış', click: () => app.quit() },
    ])
  );
}

// ── App lifecycle ───────────────────────────────────────────────────────────
if (process.platform === 'win32') {
  app.setAppUserModelId('com.mcrwhip.app');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openSettings());

  app.whenReady().then(async () => {
    loadConfig();
    if (config.launchAtStartup) syncStartupSetting(true);
    tray = new Tray(await getTrayIcon());
    tray.setToolTip('McrWhip - tıkla: kırbaç | sağ tık: menü & ayarlar');
    rebuildTrayMenu();
    tray.on('click', toggleOverlay);
    registerShortcuts();
    if (process.argv.includes('--settings') || firstRun) openSettings();
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', e => e.preventDefault());
}
