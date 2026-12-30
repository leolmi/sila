import test from 'node:test';
import assert from 'node:assert/strict';
import { mukoProject } from '../resources/js/muko.js';

test('progetto per muko: una pagina per scansione, in ordine, a immagine intera e senza ritocchi', () => {
  const project = mukoProject(['C:\\Scansioni\\b.png', 'C:\\Scansioni\\a.png']);
  assert.equal(project.app, 'muko');
  assert.equal(project.draft, true);
  assert.deepEqual(project.pages.map((p) => p.name), ['b.png', 'a.png']);
  for (const page of project.pages) {
    assert.deepEqual(page.corners, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]);
    assert.deepEqual(page.steps, []);
  }
});
