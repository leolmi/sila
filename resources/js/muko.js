// Invio delle scansioni a muko (l'app che compone i PDF): un progetto muko temporaneo, passato come argomento.
// Le scansioni sono già pulite: immagine intera (nessun ritaglio) e nessun passo di miglioramento.

import { t } from './i18n.js';
import { loadSettings, saveSetting } from './updater.js';

const FULL = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

/** Progetto muko con una pagina per immagine. draft: muko lo tratta come nuovo, non come file da risalvare. */
export function mukoProject(paths) {
  return {
    app: 'muko', version: 3, draft: true, title: '', format: 'a4',
    pages: paths.map((path) => ({ kind: 'image', name: path.split('\\').pop(), path, corners: FULL, rotation: 0, steps: [] })),
  };
}

const folder = async (name) => (await Neutralino.os.getPath(name)).replace(/\//g, '\\');
const exists = (path) => Neutralino.filesystem.getStats(path).then((s) => s.isFile, () => false);

/** exe di muko: quello che muko registra a ogni avvio nelle sue impostazioni, poi quello scelto qui, poi si chiede. */
async function mukoExe() {
  let registered = null;
  try {
    registered = JSON.parse(await Neutralino.filesystem.readFile(`${await folder('data')}\\muko\\settings.json`)).exe;
  } catch { /* muko mai avviato */ }
  for (const path of [registered, (await loadSettings()).mukoPath]) if (path && await exists(path)) return path;
  const [chosen] = (await Neutralino.os.showOpenDialog(t('findMuko'), { filters: [{ name: 'muko', extensions: ['exe'] }] })) || [];
  if (!chosen) return null;
  const path = chosen.replace(/\//g, '\\');
  await saveSetting('mukoPath', path);
  return path;
}

/** Apre muko con le immagini, nell'ordine dato; false se l'utente rinuncia a indicare muko. */
export async function sendToMuko(paths) {
  const exe = await mukoExe();
  if (!exe) return false;
  const dir = `${await folder('temp')}\\sila`;
  await Neutralino.filesystem.createDirectory(dir).catch(() => {});
  const file = `${dir}\\scansioni.muko.json`;
  await Neutralino.filesystem.writeFile(file, JSON.stringify(mukoProject(paths)));
  await Neutralino.os.execCommand(`"${exe}" "${file}"`, { background: true });
  return true;
}
