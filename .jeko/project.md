# sila

App Windows che scansiona una pagina (colori o scala di grigi) con gli scanner riconosciuti da Windows, la ripulisce e la salva.

## Stack
- Neutralino 6 + JavaScript ESM senza build, stesso stampo di muko; `neu` in devDependencies, binari in `bin/`

## Struttura
- `resources/js/scanner.js` — elenco e scansione via WIA, con uno script PowerShell scritto in `%TEMP%\sila` (solo ASCII, risponde con una riga JSON). Esclude solo fotocamere (2) e video (3): i dispositivi eSCL dichiarano tipo 65535. Se lo scanner è occupato riprova per 30 s
- `resources/js/imaging.js` — `cleanScan`: bordi scuri (`findBorders`, al massimo il 5% del lato), luce e livelli (`estimatePaper`, `flatten`, `autoLevels` da muko). Documento: bordi sbiancati, misura invariata; foto: bordi ritagliati, solo livelli
- `resources/js/encode.js` — formati di uscita (`FORMATS`) e dpi nei metadati
- `resources/js/i18n.js` — testi it/en: stesse chiavi nelle due lingue (verificato dai test)
- `resources/js/main.js` — interfaccia, impostazioni, aggiornamenti
- `resources/js/updater.js` — aggiornamenti dalle release GitHub `leolmi/sila`, come muko; impostazioni in `%APPDATA%\sila\settings.json` (`language`, `theme`, `format`, `outputDir`, `scanner`, `checkUpdates`, `skippedVersion`)
- `test/` — `npm test`

## Convenzioni
- Messaggi e commenti in italiano; ogni testo dell'interfaccia passa da `i18n.js`
- MAI scansioni nel repository: immagini e PDF sono in `.gitignore` (tranne `resources/icons/app.png` e `docs/screenshot.png`, che mostra una pagina inventata), prove solo in `tmp/`
- Rilascio: versione in `package.json` e `neutralino.config.json`, commit e push, `npm run package`, `npm run release`
- `neu build` usa e cancella `.tmp/`: file di lavoro in `tmp/`
