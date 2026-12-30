# sila

Scansiona una pagina e la ripulisce: toglie i bordi scuri lasciati dalla luce dello scanner, uniforma lo sfondo e regola luminosità e contrasto. Usa gli scanner già riconosciuti da Windows, senza programmi del produttore.

*Scan a page and clean it up: sila removes the dark edges left by the scanner light, evens out the background and adjusts brightness and contrast. It uses the scanners Windows already knows, with no vendor software. Interface in Italian and English.*

![sila](docs/screenshot.png)

## Uso

Scarica `sila-win_x64.exe` dalle [release](https://github.com/leolmi/sila/releases), metti il foglio sul vetro e scegli **Colori** o **Bianco e nero**. La pagina è salvata a 300 dpi in `Immagini\Sila`; cartella, formato (PNG o JPG), lingua e tema si cambiano nelle impostazioni.

Le scansioni successive si aggiungono in fila sotto l'anteprima: un clic su una miniatura la riporta a tutta pagina, la × la chiude (il file resta salvato). **PDF con muko** le apre tutte, nell'ordine, in [muko](https://github.com/leolmi/muko) per farne un unico PDF.

## Sviluppo

```
npm install       # strumenti e binari Neutralino
npm run dev       # app desktop
npm test          # test della pulizia e dei testi
npm run package   # exe e manifest in release/
npm run release   # pubblica la release su GitHub
```
