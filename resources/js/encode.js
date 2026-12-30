// Risoluzione della scansione nei metadati dell'immagine, così si stampa a misura reale (il canvas non la scrive).

/** JPEG: densità nell'intestazione JFIF. */
function jpegDpi(bytes, dpi) {
  const view = new DataView(bytes.buffer);
  if (view.getUint32(6) === 0x4a464946) {
    view.setUint8(13, 1);
    view.setUint16(14, dpi);
    view.setUint16(16, dpi);
  }
  return bytes;
}

function crc32(bytes) {
  let crc = ~0;
  for (const b of bytes) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

/** PNG: blocco pHYs subito dopo IHDR (8 byte di firma + 25). */
function pngDpi(bytes, dpi) {
  const at = 33;
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  const perMeter = Math.round(dpi / 0.0254);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);
  view.setUint32(8, perMeter);
  view.setUint32(12, perMeter);
  chunk[16] = 1;
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, at));
  out.set(chunk, at);
  out.set(bytes.subarray(at), at + chunk.length);
  return out;
}

export const FORMATS = {
  png: { type: 'image/png', ext: 'png', setDpi: pngDpi },
  jpg: { type: 'image/jpeg', ext: 'jpg', quality: 0.92, setDpi: jpegDpi },
};
