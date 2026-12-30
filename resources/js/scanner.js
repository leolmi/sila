// Scanner riconosciuti da Windows, tramite WIA (Windows Image Acquisition) e uno script PowerShell: nessun driver
// o programma del produttore. La procedura guidata di Windows (wiaacmgr) scarta i dispositivi eSCL, che dichiarano
// un tipo non standard: qui si escludono solo fotocamere e video.

import { t } from './i18n.js';

export const DPI = 300;


let workPromise = null;

/** Cartella di lavoro, con lo script aggiornato. */
function workDir() {
  workPromise ??= (async () => {
    const dir = `${(await Neutralino.os.getPath('temp')).replace(/\//g, '\\')}\\sila`;
    await Neutralino.filesystem.createDirectory(dir).catch(() => {});
    await Neutralino.filesystem.writeFile(`${dir}\\scan.ps1`, SCAN_SCRIPT);
    return dir;
  })();
  return workPromise;
}

/** Esegue lo script; i parametri passano da un file JSON, così gli id dei dispositivi non toccano la riga di comando. */
async function runScript(request) {
  const dir = await workDir();
  await Neutralino.filesystem.writeFile(`${dir}\\request.json`, JSON.stringify(request));
  const { stdOut, stdErr } = await Neutralino.os.execCommand(
    `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${dir}\\scan.ps1" -Request "${dir}\\request.json"`);
  let result;
  try {
    result = JSON.parse(stdOut.trim().split(/\r?\n/).pop());
  } catch {
    throw new Error(stdErr.trim() || t('badAnswer'));
  }
  if (result.error) throw new Error(t(`err${result.code}`) || `${result.error} (${result.code})`);
  return result;
}

/** Scanner disponibili adesso: [{ id, name }] */
export async function listScanners() {
  return (await runScript({ action: 'list' })).scanners;
}

/** Scansiona una pagina a colori e restituisce i byte dell'immagine. */
export async function scan(id) {
  const file = `${await workDir()}\\scan.img`;
  await runScript({ action: 'scan', id, dpi: DPI, file });
  try {
    return await Neutralino.filesystem.readBinaryFile(file);
  } finally {
    await Neutralino.filesystem.remove(file).catch(() => {});
  }
}

// Solo ASCII: Windows PowerShell 5.1 legge uno script senza BOM nella code page ANSI. Risponde con una riga JSON,
// anch'essa ASCII (gli altri caratteri come \uXXXX).
const SCAN_SCRIPT = String.raw`
param([Parameter(Mandatory = $true)][string]$Request)
$ErrorActionPreference = 'Stop'

function Write-Result($value) {
  $json = $value | ConvertTo-Json -Compress -Depth 4
  [regex]::Replace($json, '[^\x20-\x7e]', { param($m) '\u{0:x4}' -f [int][char]$m.Value })
}

function Set-WiaProperty($properties, [int]$id, $value) {
  # not every driver accepts every property: keep its default
  try { $properties.Item([string]$id).Value = $value } catch { }
}

try {
  $req = Get-Content -Raw -Encoding UTF8 -LiteralPath $Request | ConvertFrom-Json
  $manager = New-Object -ComObject WIA.DeviceManager
  # 2 = camera, 3 = video
  $devices = @($manager.DeviceInfos | Where-Object { $_.Type -ne 2 -and $_.Type -ne 3 })

  if ($req.action -eq 'list') {
    $list = @($devices | ForEach-Object { @{ id = $_.DeviceID; name = [string]$_.Properties.Item('Name').Value } })
    Write-Result @{ scanners = $list }
    exit 0
  }

  $info = $devices | Where-Object { $_.DeviceID -eq $req.id } | Select-Object -First 1
  if (-not $info) { Write-Result @{ error = 'scanner not found'; code = '80210015' }; exit 0 }
  $item = $info.Connect().Items.Item(1)
  Set-WiaProperty $item.Properties 4103 3
  Set-WiaProperty $item.Properties 6147 $req.dpi
  Set-WiaProperty $item.Properties 6148 $req.dpi
  $jpeg = '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}'
  $bmp = '{B96B3CAB-0728-11D3-9D7B-0000F81EF32E}'
  $format = $bmp
  foreach ($f in $item.Formats) { if ($f -eq $jpeg) { $format = $jpeg } }
  # right after a page the scanner stays busy while the head returns: wait for it
  $deadline = (Get-Date).AddSeconds(30)
  while ($true) {
    try { $image = $item.Transfer($format); break } catch {
      if ($_.Exception.GetBaseException().HResult -ne 0x80210006 -or (Get-Date) -gt $deadline) { throw }
      Start-Sleep -Seconds 1
    }
  }
  if (Test-Path -LiteralPath $req.file) { Remove-Item -LiteralPath $req.file -Force }
  $image.SaveFile($req.file)
  Write-Result @{ width = $image.Width; height = $image.Height }
} catch {
  $e = $_.Exception.GetBaseException()
  Write-Result @{ error = $e.Message; code = ('{0:X8}' -f $e.HResult) }
}
`;
