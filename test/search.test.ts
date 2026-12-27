import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { FOR_MANAGERS } from '../src/commands.ts';
import { definitions } from '../src/definitions.ts';
import { calmly, Search } from '../src/search.ts';
import { Studio } from '../src/studio.ts';
import { Web } from '../src/web.ts';
import { category, NONE, page, viewer } from './make.ts';

test('the message text changes only when the pictures do, and leads with the banner', async () => {
  const web = new Web('1'), s = new Search(web, 'https://x.test', '1', new Studio()), a = [category('c', 'the-cafe'), page('p', 'one', 'c')];
  const first = await s.draw(a, NONE, 5), drawn = web.pictures, banner = web.banner;
  assert.match(first, /^https:\/\/x\.test\/gui\/1\/banner\.gif\?r=[0-9a-f]{8} https:\/\/x\.test\/gui\/1\/0\.png\?r=[0-9a-f]{8}$/);
  assert.equal(await s.draw(a, NONE, 5), first); assert.equal(web.pictures, drawn); assert.equal(web.banner, banner);
  assert.notEqual(await s.draw(a, NONE, 6), first); assert.equal(web.pictures, drawn); assert.notEqual(web.banner, banner);
  await s.draw([a[0]!, page('p', 'one', 'c', viewer('u'))], NONE, 6); assert.notEqual(web.pictures, drawn);
});
test('a banner that can\'t be drawn doesn\'t hold up the list', async () => {
  const web = new Web('1'), s = new Search(web, 'https://x.test', '1', { list: async () => [Buffer.from('p')], banner: async () => { throw new Error('test'); } });
  assert.match(await s.draw([], NONE, 1), /^https:\/\/x\.test\/gui\/1\/0\.png\?r=[0-9a-f]{8}$/);
});
test('many changes at once make one update, and one during an update makes one more', async () => {
  let runs = 0; const ask = calmly(async () => { runs++; await wait(30); }, 5, 10);
  for (let i = 0; i < 20; i++) ask();
  await wait(20); assert.equal(runs, 1); ask(); ask(); await wait(80); assert.equal(runs, 2);
});
test('a failed update does not stop later ones', async () => {
  let runs = 0; const ask = calmly(async () => { runs++; throw new Error('test'); }, 1, 1);
  ask(); await wait(15); ask(); await wait(15); assert.equal(runs, 2);
});
test('server commands start hidden from everyone else on Discord too', () => {
  const defs = definitions(); assert.deepEqual(defs.map((d) => d.name), ['join', 'leave', 'portal', 'create', 'edit', 'assign', 'categories', 'gui', 'info']);
  for (const d of defs) assert.equal(d.default_member_permissions, FOR_MANAGERS.has(d.name) ? '32' : undefined, d.name);
});
