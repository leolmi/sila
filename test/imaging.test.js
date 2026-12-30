import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanScan, findBorders } from '../resources/js/imaging.js';

const W = 850, H = 1169;
/** Come l'ImageData del browser: i campi sono getter del prototipo. */
class FakeImageData {
  #d; #w; #h;
  constructor(data, w, h) { this.#d = data; this.#w = w; this.#h = h; }
  get data() { return this.#d; }
  get width() { return this.#w; }
  get height() { return this.#h; }
}
function image(fn) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...fn(x, y), 255], (y * W + x) * 4);
  return new FakeImageData(data, W, H);
}
const px = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];
const isText = (x, y) => x > 80 && x < 760 && y > 80 && y < 900 && y % 20 < 4 && x % 9 < 5;
const PAPER = [232, 232, 240];
// bordo sinistro obliquo e bordo inferiore scuri; una riga nera attraversa la pagina fino a sinistra
const page = () => image((x, y) => {
  if (x < 6 + y / 100 || y >= H - 10) return [20, 30, 60];
  if (y >= 500 && y < 503) return [30, 30, 30];
  if (x > 300 && x < 340 && y > 950 && y < 990) return [200, 40, 40];
  return isText(x, y) ? [110, 110, 115] : PAPER;
});

test('i bordi scuri diventano bianchi e la pagina resta della sua misura', () => {
  const out = cleanScan(page());
  assert.equal(out.document, true);
  assert.deepEqual([out.width, out.height], [W, H]);
  for (const [x, y] of [[0, 0], [2, 600], [15, 1100], [400, H - 1], [0, H - 1], [W - 1, H - 1]]) assert.deepEqual(px(out, x, y), [255, 255, 255], `${x},${y}`);
});

test('un filo di ombra breve sul bordo diventa bianco', () => {
  const out = cleanScan(image((x, y) => (y < 2 && x > 80 && x < 95 ? [120, 120, 125] : isText(x, y) ? [90, 90, 90] : PAPER)));
  assert.deepEqual(px(out, 88, 0), [255, 255, 255]);
});

test('una riga che tocca il bordo non è presa per bordo', () => {
  const out = cleanScan(page());
  assert.ok(px(out, 40, 501)[0] < 90);
  assert.ok(px(out, 800, 501)[0] < 90);
});

test('carta bianca, testo più scuro, colori conservati', () => {
  const out = cleanScan(page());
  assert.deepEqual(px(out, 600, 1050), [255, 255, 255]);
  assert.ok(px(out, 82, 100)[0] < 110);
  const [r, g] = px(out, 320, 970);
  assert.ok(r - g > 100);
});

test('bianco e nero: nessun colore', () => {
  const [r, g, b] = px(cleanScan(page(), { gray: true }), 320, 970);
  assert.ok(r === g && g === b && r < 200);
});

test('pagina senza bordi: niente da togliere', () => {
  const b = findBorders(image((x, y) => (isText(x, y) ? [60, 60, 60] : PAPER)));
  for (const side of Object.values(b)) assert.ok(side.every((d) => d === 0));
});

test('una foto scura fino al bordo non è ritagliata', () => {
  const out = cleanScan(image((x, y) => [40 + (x * 90) / W, 60 + (y * 90) / H, 90]));
  assert.equal(out.document, false);
  assert.deepEqual([out.width, out.height], [W, H]);
});
