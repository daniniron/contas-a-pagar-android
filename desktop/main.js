const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, dialog, nativeImage, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_ID = 'br.com.fratelli.contas';
let win = null;
let tray = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.setAppUserModelId(APP_ID);

const dataFile = () => path.join(app.getPath('userData'), 'contas.json');
const sentFile = () => path.join(app.getPath('userData'), 'avisos-enviados.json');

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeJSON(file, value) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1), 'utf8');
  fs.renameSync(tmp, file);
}
const loadBills = () => readJSON(dataFile(), []);

const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---------- notifications ----------
// Every minute: for each open bill, a reminder the day before and on the due day at the chosen hour.
// A reminder missed while the computer was off is shown when it is back on, up to 3 days late.
function checkReminders() {
  const sent = readJSON(sentFile(), {});
  const now = Date.now();
  const due = [];
  for (const c of loadBills()) {
    if (c.pago || !/^\d{4}-\d{2}-\d{2}$/.test(c.venc || '')) continue;
    const [y, m, d] = c.venc.split('-').map(Number);
    const hora = parseInt(c.hora || '09', 10) || 9;
    for (const antes of [1, 0]) {
      const at = new Date(y, m - 1, d - antes, hora, 0, 0).getTime();
      const key = c.id + ':' + c.venc + ':' + antes;
      if (sent[key] || at > now || now - at > 3 * 864e5) continue;
      // Skip the "tomorrow" reminder once the due day itself has arrived.
      if (antes === 1 && now >= new Date(y, m - 1, d, hora).getTime()) { sent[key] = now; continue; }
      sent[key] = now;
      due.push({ c, antes });
    }
  }
  if (!due.length) return;
  writeJSON(sentFile(), sent);
  for (const { c, antes } of due.slice(0, 5)) {
    show((antes ? 'Vence amanhã: ' : 'Vence hoje: ') + c.nome, brl(c.valor) + (c.forn ? ' para ' + c.forn : ''));
  }
  if (due.length > 5) show('Mais ' + (due.length - 5) + ' contas para pagar', 'Abra o app para ver todas.');
}

function overdueSummary() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const late = loadBills().filter(c => !c.pago && c.venc && new Date(c.venc + 'T00:00:00') < today);
  if (late.length) {
    const total = late.reduce((a, c) => a + (Number(c.valor) || 0), 0);
    show(late.length + (late.length > 1 ? ' contas atrasadas' : ' conta atrasada'), 'Total ' + brl(total) + '. Clique para ver.');
  }
}

function show(title, body) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'app', 'icon64.png') });
  n.on('click', openWindow);
  n.show();
}

// ---------- window and tray ----------
function createWindow(hidden) {
  win = new BrowserWindow({
    width: 1180, height: 820, minWidth: 420, minHeight: 500,
    show: !hidden,
    title: 'Contas a pagar',
    icon: path.join(__dirname, 'app', 'icon64.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
  win.on('show', () => win.webContents.executeJavaScript('window.onResume && window.onResume()').catch(() => {}));
}

function openWindow() {
  if (!win) createWindow(false);
  win.show(); win.focus();
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'app', 'tray.png')));
  tray.setToolTip('Contas a pagar');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir', click: openWindow },
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', openWindow);
}

// ---------- data bridge ----------
ipcMain.on('load', (e) => { e.returnValue = JSON.stringify(loadBills()); });
ipcMain.on('save', (e, json) => {
  try { writeJSON(dataFile(), JSON.parse(json)); e.returnValue = true; checkReminders(); }
  catch (err) { e.returnValue = false; }
});
ipcMain.on('copy', (e, text) => clipboard.writeText(text));
ipcMain.handle('backup', async () => {
  const d = new Date();
  const name = 'contas-backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
  const r = await dialog.showSaveDialog(win, { title: 'Salvar backup', defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: 'Backup', extensions: ['json'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, JSON.stringify(loadBills(), null, 1), 'utf8');
  return r.filePath;
});
ipcMain.handle('restore', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Restaurar backup', properties: ['openFile'], filters: [{ name: 'Backup', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  let list;
  try { list = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch (e) { list = null; }
  if (!Array.isArray(list)) { dialog.showErrorBox('Backup inválido', 'Esse arquivo não é um backup do Contas a pagar.'); return null; }
  const ok = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Restaurar', 'Cancelar'], defaultId: 1, cancelId: 1, message: 'Substituir as contas atuais pelas ' + list.length + ' do backup?' });
  if (ok.response !== 0) return null;
  writeJSON(dataFile(), list);
  return list.length;
});

// ---------- start ----------
app.on('second-instance', openWindow);
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', (e) => { /* stays in the tray */ });

app.whenReady().then(() => {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
  const hidden = process.argv.includes('--hidden');
  createTray();
  createWindow(hidden);
  setTimeout(() => { overdueSummary(); checkReminders(); }, 4000);
  setInterval(checkReminders, 60 * 1000);
});
