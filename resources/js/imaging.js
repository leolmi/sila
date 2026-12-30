// Pulizia delle scansioni in puro JS su oggetti {data, width, height} (compatibili con ImageData).
// estimatePaper, flatten e autoLevels vengono da muko (resources/js/imaging.js).

/**
 * Stima il colore della carta su una griglia di blocchi (illuminazione locale) e se la carta è bianca.
 * Per ogni blocco prende la media dei pixel più chiari (sopra l'85° percentile): con testo o righe la carta
 * resta comunque la parte chiara. I blocchi che non somigliano alla carta (foto, macchie) vengono ricostruiti
 * dai vicini.
 */
function estimatePaper({ data, width: w, height: h }) {
  const B = Math.max(8, Math.round(Math.max(w, h) / 32));
  const gw = Math.ceil(w / B), gh = Math.ceil(h / B), G = gw * gh;
  const R = new Float32Array(G), Gc = new Float32Array(G), Bc = new Float32Array(G), L = new Float32Array(G);
  const hist = new Uint32Array(256);
  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      const x0 = bx * B, y0 = by * B, x1 = Math.min(w, x0 + B), y1 = Math.min(h, y0 + B);
      hist.fill(0);
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = (y * w + x) * 4;
        hist[(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) | 0]++;
        n++;
      }
      let acc = 0, th = 255;
      for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.15) { th = i; break; } }
      let r = 0, g = 0, b = 0, c = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = (y * w + x) * 4;
        if ((0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) >= th) { r += data[p]; g += data[p + 1]; b += data[p + 2]; c++; }
      }
      const k = by * gw + bx;
      R[k] = r / c; Gc[k] = g / c; Bc[k] = b / c;
      L[k] = 0.299 * R[k] + 0.587 * Gc[k] + 0.114 * Bc[k];
    }
  }
  // colore della carta: mediana dei blocchi più chiari (metà superiore)
  const order = [...L.keys()].sort((a, b) => L[b] - L[a]).slice(0, Math.max(1, Math.ceil(G / 2)));
  const med = (arr) => { const v = order.map((k) => arr[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const paper = { r: med(R), g: med(Gc), b: med(Bc) };
  paper.l = 0.299 * paper.r + 0.587 * paper.g + 0.114 * paper.b;
  const mx = Math.max(paper.r, paper.g, paper.b), mn = Math.min(paper.r, paper.g, paper.b);
  // bianca anche se fotografata con luce calda/fredda: saturazione contenuta
  const white = paper.l > 70 && (mx - mn) / Math.max(mx, 1) < 0.3;

  // blocchi validi = simili alla carta (anche se in ombra); gli altri ricostruiti dai vicini
  const valid = new Uint8Array(G);
  const pc = [paper.r / paper.l, paper.g / paper.l, paper.b / paper.l];
  for (let k = 0; k < G; k++) {
    const l = Math.max(L[k], 1);
    const dc = Math.max(Math.abs(R[k] / l - pc[0]), Math.abs(Gc[k] / l - pc[1]), Math.abs(Bc[k] / l - pc[2]));
    valid[k] = L[k] >= paper.l * 0.45 && dc < 0.18 ? 1 : 0;
  }
  if (!valid.some(Boolean)) { R.fill(paper.r); Gc.fill(paper.g); Bc.fill(paper.b); valid.fill(1); }
  for (let iter = 0; iter < gw + gh && valid.some((v) => !v); iter++) {
    const add = [];
    for (let k = 0; k < G; k++) {
      if (valid[k]) continue;
      const x = k % gw, y = (k / gw) | 0;
      let r = 0, g = 0, b = 0, c = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const j = ny * gw + nx;
        if (valid[j]) { r += R[j]; g += Gc[j]; b += Bc[j]; c++; }
      }
      if (c) add.push([k, r / c, g / c, b / c]);
    }
    for (const [k, r, g, b] of add) { R[k] = r; Gc[k] = g; Bc[k] = b; valid[k] = 1; }
  }
  // leggera sfocatura della griglia (3x3)
  const blur = (A) => {
    const out = new Float32Array(G);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < gw && ny < gh) { s += A[ny * gw + nx]; c++; }
      }
      out[y * gw + x] = s / c;
    }
    return out;
  };
  return { white, paper, B, gw, gh, grid: [blur(R), blur(Gc), blur(Bc)] };
}

const luma = (d, p) => 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];

function applyLut(data, lut) {
  for (let p = 0; p < data.length; p += 4) { data[p] = lut[data[p]]; data[p + 1] = lut[data[p + 1]]; data[p + 2] = lut[data[p + 2]]; }
}

/** Tono della carta = media dei pixel più chiari (40%). white = carta bianca (anche con luce calda/fredda). */
function paperTone({ data }) {
  const hist = new Uint32Array(256);
  const n = data.length / 4;
  for (let p = 0; p < data.length; p += 4) hist[luma(data, p) | 0]++;
  let acc = 0, th = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.4) { th = i; break; } }
  let r = 0, g = 0, b = 0, c = 0;
  for (let p = 0; p < data.length; p += 4) if (luma(data, p) >= th) { r += data[p]; g += data[p + 1]; b += data[p + 2]; c++; }
  r /= c; g /= c; b /= c;
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return { r, g, b, l, white: l > 70 && (mx - mn) / Math.max(mx, 1) < 0.3 };
}

/**
 * Uniforma la luce: divide per la mappa di illuminazione stimata sulla carta.
 * Carta bianca → anche bilanciamento del bianco locale; colorata → solo luminosità (il colore resta).
 */
function flatten(img, strength) {
  const { data, width: w, height: h } = img;
  const s = strength / 100;
  if (s <= 0) return;
  const { white, paper, B, gw, gh, grid } = estimatePaper(img);
  const row = [new Float32Array(w), new Float32Array(w), new Float32Array(w)];
  for (let y = 0; y < h; y++) {
    const gy = Math.min(Math.max((y + 0.5) / B - 0.5, 0), gh - 1);
    const y0 = gy | 0, y1 = Math.min(y0 + 1, gh - 1), fy = gy - y0;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(Math.max((x + 0.5) / B - 0.5, 0), gw - 1);
      const x0 = gx | 0, x1 = Math.min(x0 + 1, gw - 1), fx = gx - x0;
      for (let c = 0; c < 3; c++) {
        const A = grid[c];
        const top = A[y0 * gw + x0] + (A[y0 * gw + x1] - A[y0 * gw + x0]) * fx;
        const bot = A[y1 * gw + x0] + (A[y1 * gw + x1] - A[y1 * gw + x0]) * fx;
        row[c][x] = Math.max(top + (bot - top) * fy, 1);
      }
    }
    for (let x = 0, p = y * w * 4; x < w; x++, p += 4) {
      const k = white ? null : paper.l / (0.299 * row[0][x] + 0.587 * row[1][x] + 0.114 * row[2][x]);
      for (let c = 0; c < 3; c++) {
        const v = data[p + c];
        const f = white ? (v * 255) / row[c][x] : v * k;
        data[p + c] = v + (f - v) * s;
      }
    }
  }
}

/** Livelli automatici: nero dai pixel più scuri, bianco dalla carta (carta bianca) o dal canale più alto. */
function autoLevels(img) {
  const { data } = img;
  const n = data.length / 4;
  const hist = new Uint32Array(256);
  for (let p = 0; p < data.length; p += 4) hist[luma(data, p) | 0]++;
  const pct = (q) => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= q * n) return i; } return 255; };
  const bp = Math.min(pct(0.005), 90);
  const tone = paperTone(img);
  let wp;
  if (tone.white) {
    wp = tone.l * 0.94;
  } else {
    hist.fill(0);
    for (let p = 0; p < data.length; p += 4) hist[Math.max(data[p], data[p + 1], data[p + 2])]++;
    wp = pct(0.99);
  }
  wp = Math.max(bp + 40, wp);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = ((v - bp) * 255) / (wp - bp);
  applyLut(data, lut);
}

function grayscale({ data }) {
  for (let p = 0; p < data.length; p += 4) data[p] = data[p + 1] = data[p + 2] = luma(data, p);
}

// ---------- bordi scuri ----------

const LIMIT = 0.05;       // profondità massima di un bordo, in frazione del lato: oltre è contenuto, non luce dello scanner
const DARK = 0.8;         // scuro = sotto questa frazione della luminosità della carta
const GAP = 0.004;        // interruzione chiara ammessa dentro il bordo (circa 1 mm in A4)
const MARGIN = 0.003;     // margine aggiunto oltre il bordo trovato
const DOCUMENT_LUMA = 165;    // carta più scura di così: non è un documento
const DOCUMENT_SHARE = 0.35;  // parte minima della pagina vicina al tono della carta

/** Luminanza ridotta di un fattore intero (media dei blocchi). */
function smallLuma({ data, width, height }, f) {
  const w = Math.floor(width / f), h = Math.floor(height / f);
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) s += luma(data, ((y * f + dy) * width + x * f + dx) * 4);
    g[y * w + x] = s / (f * f);
  }
  return { g, w, h };
}

/**
 * Profondità del bordo scuro lungo un lato: n linee, at(i, d) = luminanza a distanza d dal bordo.
 * Le linee che restano scure fino al limite (angoli, tratti che toccano il bordo) prendono il valore delle vicine;
 * la mediana lungo il lato evita che una firma o una riga che arriva al bordo sia presa per bordo.
 */
function sideProfile(n, depth, at, threshold, gap) {
  const limit = Math.max(2, Math.round(depth * LIMIT));
  const raw = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let last = -1, d = 0;
    for (; d < limit && d - last <= gap + 1; d++) if (at(i, d) < threshold) last = d;
    raw[i] = last >= limit - 2 ? -1 : last + 1;
  }
  const r = Math.max(2, Math.round(n * 0.02));
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const near = [];
    for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) if (raw[j] >= 0) near.push(raw[j]);
    out[i] = near.length ? near.sort((a, b) => a - b)[near.length >> 1] : 0;
  }
  // i piccoli denti oltre la mediana (bordo irregolare) sono coperti; i tratti lunghi restano
  for (let i = 0; i < n; i++) if (out[i] > 0 && raw[i] > out[i] && raw[i] <= out[i] + gap * 2) out[i] = raw[i];
  return out;
}

/** Bordi scuri dei quattro lati, in pixel dell'immagine: { left, right (per riga), top, bottom (per colonna) }. */
export function findBorders(img) {
  const { width, height } = img;
  const long = Math.max(width, height);
  const f = Math.max(1, Math.round(long / 1200));
  const { g, w, h } = smallLuma(img, f);
  const threshold = paperTone(img).l * DARK;
  const gap = Math.max(1, Math.round((long / f) * GAP));
  const margin = Math.max(1, Math.round(long * MARGIN));
  const expand = (profile, size) => {
    const out = new Int32Array(size);
    for (let i = 0; i < size; i++) {
      const d = profile[Math.min(profile.length - 1, (i / f) | 0)];
      out[i] = d ? d * f + margin : 0;
    }
    return out;
  };
  return {
    left: expand(sideProfile(h, w, (y, d) => g[y * w + d], threshold, gap), height),
    right: expand(sideProfile(h, w, (y, d) => g[y * w + w - 1 - d], threshold, gap), height),
    top: expand(sideProfile(w, h, (x, d) => g[d * w + x], threshold, gap), width),
    bottom: expand(sideProfile(w, h, (x, d) => g[(h - 1 - d) * w + x], threshold, gap), width),
  };
}

/** Chiama fn(pixel, pixel interno più vicino sulla stessa linea) per ogni pixel dei bordi. */
function eachBorderPixel({ width: w, height: h }, { left, right, top, bottom }, fn) {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < left[y]; x++) fn(y * w + x, y * w + left[y]);
    for (let x = w - right[y]; x < w; x++) fn(y * w + x, y * w + w - 1 - right[y]);
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < top[x]; y++) fn(y * w + x, top[x] * w + x);
    for (let y = h - bottom[x]; y < h; y++) fn(y * w + x, (h - 1 - bottom[x]) * w + x);
  }
}

/** Documento = la maggior parte della pagina è carta chiara; altrimenti è una foto. */
export function isDocument(img) {
  const tone = paperTone(img);
  if (!tone.white || tone.l < DOCUMENT_LUMA) return false;
  let near = 0;
  for (let p = 0; p < img.data.length; p += 4) if (luma(img.data, p) > tone.l * 0.88) near++;
  return near / (img.data.length / 4) >= DOCUMENT_SHARE;
}

function crop(img, x0, y0, x1, y1) {
  const width = x1 - x0, height = y1 - y0;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * img.width + x0) * 4;
    data.set(img.data.subarray(from, from + width * 4), y * width * 4);
  }
  return { data, width, height };
}

/**
 * Pulisce una scansione. gray = scala di grigi.
 * Documento: i bordi diventano carta bianca (la pagina resta della sua misura), la luce è uniformata e i livelli
 * portano la carta al bianco. Foto: i bordi si ritagliano e si regolano solo i livelli.
 */
export function cleanScan(img, { gray = false } = {}) {
  const borders = findBorders(img);
  const doc = isDocument(img);
  let out = img;
  if (doc) {
    const { data } = img;
    // l'ultimo millimetro è sempre sbiancato: può restarci un filo di ombra troppo sottile o chiaro per findBorders
    const frame = Math.round(Math.max(img.width, img.height) * MARGIN);
    for (const side of Object.values(borders)) for (let i = 0; i < side.length; i++) side[i] = Math.max(side[i], frame);
    // tono locale della carta al posto del bordo, perché non falsi la stima di luce e livelli
    eachBorderPixel(img, borders, (to, from) => { for (let c = 0; c < 3; c++) data[to * 4 + c] = data[from * 4 + c]; });
    flatten(img, 100);
    autoLevels(img);
    eachBorderPixel(img, borders, (to) => { data[to * 4] = data[to * 4 + 1] = data[to * 4 + 2] = 255; });
  } else {
    const depth = (side) => Int32Array.from(side).sort()[Math.floor(side.length * 0.9)];
    out = crop(img, depth(borders.left), depth(borders.top), img.width - depth(borders.right), img.height - depth(borders.bottom));
    autoLevels(out);
  }
  if (gray) grayscale(out);
  // campi espliciti: in un ImageData sono getter, lo spread non li copia
  return { data: out.data, width: out.width, height: out.height, document: doc };
}
