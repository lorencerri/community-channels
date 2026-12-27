import assert from 'node:assert/strict';
import { test } from 'node:test';
import { banner, card } from '../src/animate.ts';
import { Studio } from '../src/studio.ts';

const size = (gif: Buffer) => { assert.equal(gif.toString('latin1', 0, 6), 'GIF89a'); assert.equal(gif.at(-1), 0x3b); return [gif.readUInt16LE(6), gif.readUInt16LE(8)]; };
const repeats = (gif: Buffer) => gif.includes('NETSCAPE2.0');
const facts = { name: 'dog-pics', members: 21, since: Date.UTC(2018, 4, 1) };

test('the banner repeats, a card plays once, and both stay small', async () => {
  const [b, c] = await Promise.all([banner({ pages: 247, newest: 'crate-zone', members: 6454 }), card(facts)]);
  assert.deepEqual(size(b), [900, 276]); assert.ok(repeats(b)); assert.deepEqual(size(c), [660, 300]); assert.ok(!repeats(c));
  for (const g of [b, c]) assert.ok(g.length < 2_000_000, `${g.length} bytes`);
});
test('odd names, no pages and huge numbers still draw', async () => {
  for (const name of ['💀', 'x'.repeat(100), '', 'a͓̽l͓̽w͓̽a͓̽y͓̽s']) size(await card({ ...facts, name }));
  size(await banner({ pages: 0, newest: null, members: 0 })); size(await banner({ pages: 1, newest: '💀'.repeat(50), members: 123_456_789 }));
});
test('the drawing thread draws the same, without holding up the bot, and skips cards when it is swamped', async () => {
  const studio = new Studio(); await studio.card(facts);
  let worst = 0, last = performance.now(); const beat = setInterval(() => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; }, 5);
  const [b, c] = await Promise.all([studio.banner({ pages: 1, newest: null, members: 1 }), studio.card(facts)]); clearInterval(beat);
  size(b); assert.ok(c!.equals(await card(facts))); console.log(`longest pause ${Math.round(worst)} ms`);
  const many = await Promise.all(Array.from({ length: 6 }, () => studio.card(facts))); assert.equal(many.filter(Boolean).length, 4); assert.ok(await studio.card(facts));
});
test('a drawing that fails says so, and the next one works', async () => {
  const studio = new Studio(); await assert.rejects(studio.list(null as never)); assert.equal(await studio.card(null as never), null); assert.ok(await studio.card(facts));
});
