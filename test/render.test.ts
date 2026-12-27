import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Line } from '../src/listing.ts';
import { ASSETS, drawable, fingerprint, readFont, render, sheetCount, shorten } from '../src/render.ts';
import { Web } from '../src/web.ts';

const font = readFont(readFileSync(join(ASSETS, 'hypnoverse.fnt'), 'utf8'));
const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

test('names keep what the font can draw', () => {
  assert.equal(drawable('✨mikes-cool-page✨', font), 'mikes-cool-page');
  assert.equal(drawable('a͓̽l͓̽w͓̽a͓̽y͓̽s', font), 'always');
  assert.equal(drawable('𝓯𝓪𝓷𝓬𝔂-café', font), 'fancy-cafe');
  assert.equal(drawable('activys-amazing-facts-🧠', font), 'activys-amazing-facts');
  assert.equal(drawable('_-xxx-ultimate-pogs-xxx-_', font), '_-xxx-ultimate-pogs-xxx-_');
  for (const odd of ['💀', '❓-❓-❓', '日本語']) assert.equal(drawable(odd, font), '?');
  assert.equal(drawable('', font), '');
});
test('long names are shortened by the letters that show', () => {
  assert.equal(shorten(drawable('x'.repeat(60), font)), `${'x'.repeat(40)}...`);
  assert.equal(shorten(drawable([...'always-watching'].map((c) => c + '\u0353\u033d\u0361').join(''), font)), 'always-watching');
});
test('every line lands on a sheet, two sheets to a picture', async () => {
  assert.deepEqual([0, 41, 42, 89, 90].map(sheetCount), [1, 1, 2, 2, 3]);
  const lines: Line[] = Array.from({ length: 90 }, (_, i) => [`page-${i}`, String(i)]);
  assert.deepEqual((await render(lines)).map(size), [[2400, 1920], [1200, 1920]]);
});
test('the last line is really drawn', async () => {
  const lines: Line[] = Array.from({ length: 41 }, () => ['a', '1']), before = await render(lines);
  assert.notDeepEqual(before, await render([...lines.slice(0, 40), ['b', '1']]));
  assert.notEqual(fingerprint(lines), fingerprint(lines.slice(1)));
});
test('the web server only gives out the pictures', async () => {
  const web = new Web('123'); web.pictures = [Buffer.from('png')];
  await web.listen(0);
  const at = (p: string, method = 'GET') => fetch(`http://127.0.0.1:${(web.server.address() as AddressInfo).port}${p}`, { method });
  try {
    const ok = await at('/gui/123/0.png?r=1'); assert.equal(ok.status, 200); assert.equal(ok.headers.get('content-type'), 'image/png'); assert.equal(await ok.text(), 'png');
    assert.equal((await at('/professor.gif')).status, 200);
    for (const p of ['/gui/123/1.png', '/gui/999/0.png', '/gui/123/..%2f..%2fetc', '/src/.env', '/gui/123/__proto__']) assert.equal((await at(p)).status, 404, p);
    assert.equal((await at('/', 'POST')).status, 405);
  } finally { web.server.close(); }
});
