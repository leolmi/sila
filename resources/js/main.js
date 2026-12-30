import { listScanners, scan, DPI } from './scanner.js';
import { cleanScan } from './imaging.js';
import { FORMATS } from './encode.js';
import { t, setLanguage } from './i18n.js';
import { compareVersions, latestRelease, updateBlocker, installUpdate, finishUpdate, loadSettings, saveSetting } from './updater.js';

const UPDATE_STARTUP_DELAY = 3000;

const $ = (id) => document.getElementById(id);
const buttons = [$('color'), $('gray')];
let working = false;
let savedPath = null;

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));

/** Stato in fondo alla finestra: chiave e parametri, così si ritraduce quando cambia la lingua. */
let status = null;
function setStatus(key, params, error = false) {
  status = { key, params, error };
  $('status').textContent = key ? t(key, params) ?? key : '';
  $('status').classList.toggle('error', error);
}

const messageOf = (err) => err?.message || String(err);

function setWorking(on) {
  working = on;
  document.body.classList.toggle('working', on);
  for (const b of buttons) b.disabled = on || !$('scanner').value;
  $('scanner').disabled = $('refresh').disabled = on;
}

// ---------- scanner ----------

async function refreshScanners() {
  if (working) return;
  const select = $('scanner');
  const wanted = select.value || (await loadSettings()).scanner;
  select.replaceChildren(new Option(t('searching'), ''));
  setWorking(true);
  try {
    const scanners = await listScanners();
    if (scanners.length) {
      select.replaceChildren(...scanners.map((s) => new Option(s.name, s.id)));
      if (scanners.some((s) => s.id === wanted)) select.value = wanted;
      setStatus('ready');
    } else {
      select.replaceChildren(new Option(t('noScanner'), ''));
      setStatus('noScannerHint', {}, true);
    }
  } catch (err) {
    select.replaceChildren(new Option(t('noScanner'), ''));
    setStatus('searchFailed', { message: messageOf(err) }, true);
  } finally {
    setWorking(false);
  }
}

// ---------- scansione ----------

/** Pulisce l'immagine e la disegna su un canvas. */
async function process(bytes, gray) {
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const result = cleanScan(ctx.getImageData(0, 0, canvas.width, canvas.height), { gray });
  canvas.width = result.width;
  canvas.height = result.height;
  ctx.putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
  return canvas;
}

async function encode(canvas, format) {
  const blob = await canvas.convertToBlob({ type: format.type, quality: format.quality });
  return format.setDpi(new Uint8Array(await blob.arrayBuffer()), DPI);
}

/** Cartella scelta nelle impostazioni, altrimenti Immagini\\Sila. */
async function outputDir() {
  const dir = (await loadSettings()).outputDir || `${(await Neutralino.os.getPath('pictures')).replace(/\//g, '\\')}\\Sila`;
  await Neutralino.filesystem.createDirectory(dir).catch(() => {});
  return dir;
}

function fileName(ext) {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `scan-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.${ext}`;
}

async function startScan(gray) {
  if (working) return;
  const id = $('scanner').value;
  setWorking(true);
  try {
    setStatus('scanning');
    saveSetting('scanner', id).catch(() => {});
    const bytes = await scan(id);
    setStatus('cleaning');
    await nextFrame();
    const format = FORMATS[(await loadSettings()).format] || FORMATS.png;
    const image = await encode(await process(bytes, gray), format);
    const path = `${await outputDir()}\\${fileName(format.ext)}`;
    await Neutralino.filesystem.writeBinaryFile(path, image.buffer);
    savedPath = path;
    const preview = $('preview');
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(new Blob([image], { type: format.type }));
    preview.hidden = false;
    $('empty').hidden = true;
    setStatus('saved', { path });
  } catch (err) {
    setStatus(messageOf(err), {}, true);
  } finally {
    setWorking(false);
  }
}

$('color').onclick = () => startScan(false);
$('gray').onclick = () => startScan(true);
$('refresh').onclick = refreshScanners;
$('preview').onclick = () => savedPath && Neutralino.os.open(savedPath);
$('folder').onclick = async () => Neutralino.os.open(await outputDir());

// ---------- impostazioni ----------

const systemDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const theme = $('setting-theme').value;
  document.documentElement.dataset.theme = theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : theme;
}

function applyLanguage() {
  setLanguage($('setting-language').value);
  $('app-version').textContent = t('version', { version: NL_APPVERSION });
  if (status) setStatus(status.key, status.params, status.error);
  const placeholder = $('scanner').options[0];
  if (placeholder && !placeholder.value) placeholder.textContent = t(working ? 'searching' : 'noScanner');
}

async function initSettings() {
  const settings = await loadSettings();
  const bind = (id, key, def, apply) => {
    const select = $(id);
    select.value = settings[key] ?? def;
    if (!select.value) select.value = def;
    select.onchange = async () => { apply?.(); await saveSetting(key, select.value); };
    apply?.();
  };
  bind('setting-language', 'language', 'system', applyLanguage);
  bind('setting-theme', 'theme', 'system', applyTheme);
  bind('setting-format', 'format', 'png');
  systemDark.onchange = applyTheme;
  $('setting-check-updates').checked = settings.checkUpdates !== false;
  $('setting-check-updates').onchange = (e) => saveSetting('checkUpdates', e.target.checked);
  $('output-dir').textContent = await outputDir();
  $('btn-output-dir').onclick = async () => {
    const dir = await Neutralino.os.showFolderDialog(t('outputFolder'), { defaultPath: await outputDir() });
    if (!dir) return;
    await saveSetting('outputDir', dir.replace(/\//g, '\\'));
    $('output-dir').textContent = await outputDir();
  };
  $('settings-btn').onclick = () => $('settings').showModal();
}

// ---------- aggiornamenti (updater.js, come in muko) ----------

let checkingUpdates = false;

/** manual: chiesto dall'utente, che vede l'esito anche se non c'è nulla di nuovo e a cui si ripropone una versione saltata. */
async function checkForUpdates(manual) {
  if (checkingUpdates) return;
  checkingUpdates = true;
  const btn = $('btn-check-updates');
  btn.disabled = true;
  btn.textContent = t('checking');
  let release = null;
  try {
    release = await latestRelease();
  } catch (err) {
    if (manual) Neutralino.os.showMessageBox(t('updates'), t('checkFailed', { message: messageOf(err) }), 'OK', 'ERROR');
    else console.warn('Verifica degli aggiornamenti non riuscita', err);
    return;
  } finally {
    checkingUpdates = false;
    btn.disabled = false;
    btn.textContent = t('checkNow');
  }
  if (!release || compareVersions(release.version, NL_APPVERSION) <= 0) {
    if (manual) Neutralino.os.showMessageBox(t('updates'), t('upToDate', { version: NL_APPVERSION }), 'OK', 'INFO');
    return;
  }
  if (!manual && (await loadSettings()).skippedVersion === release.version) return;
  await offerUpdate(release);
}

async function offerUpdate(release) {
  const blocker = await updateBlocker();
  $('update-text').textContent = t('updateText', {
    version: release.version, current: NL_APPVERSION, size: (release.download.size / 1048576).toFixed(1),
  });
  $('update-notes').textContent = release.notes.trim();
  $('update-blocker').textContent = blocker || '';
  $('btn-install-update').disabled = !!blocker;
  if ($('settings').open) $('settings').close();
  const dlg = $('update');
  dlg.returnValue = '';
  dlg.showModal();
  const choice = await new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue), { once: true }));
  if (choice === 'skip') saveSetting('skippedVersion', release.version);
  if (choice === 'page') Neutralino.os.open(release.page);
  if (choice === 'install') await startUpdate(release);
}

async function startUpdate(release) {
  if (working) {
    Neutralino.os.showMessageBox(t('updates'), t('waitScan'), 'OK', 'INFO');
    return;
  }
  setWorking(true);
  setStatus('downloading', { version: release.version });
  try {
    await installUpdate(release, []);
  } catch (err) {
    setWorking(false);
    setStatus('');
    Neutralino.os.showMessageBox(t('updates'), t('installFailed', { message: messageOf(err) }), 'OK', 'ERROR');
  }
}

async function initUpdates() {
  const settings = await loadSettings();
  $('btn-check-updates').onclick = () => checkForUpdates(true);
  const updated = await finishUpdate().catch(() => null);
  if (updated) Neutralino.os.showMessageBox(t('updates'), t('updated', { version: updated.to }), 'OK', 'INFO');
  if (settings.checkUpdates !== false) setTimeout(() => checkForUpdates(false), UPDATE_STARTUP_DELAY);
}

Neutralino.init();
await initSettings();
initUpdates();
refreshScanners();
