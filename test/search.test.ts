import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { FOR_MANAGERS } from '../src/commands.ts';
import { EmptyPages } from '../src/empty.ts';
import { listing } from '../src/listing.ts';
import { definitions } from '../src/live.ts';
import { MANAGE_MESSAGES, SEND, VIEW } from '../src/pages.ts';
import { olderManagers } from '../src/rest.ts';
import { calmly, Search } from '../src/search.ts';
import { Web } from '../src/web.ts';
import { category, NONE, owner, page, viewer } from './make.ts';

test('the message text changes only when the pictures do', async () => {
  const web = new Web('1'), s = new Search(web, 'https://x.test', '1', new EmptyPages(async () => true)), a = [category('c', 'the-cafe'), page('p', 'one', 'c')];
  const first = await s.draw(a, NONE), drawn = web.pictures;
  assert.match(first, /^https:\/\/x\.test\/gui\/1\/0\.png\?r=[0-9a-f]{8}$/);
  assert.equal(await s.draw(a, NONE), first); assert.equal(web.pictures, drawn);
  assert.notEqual(await s.draw([a[0]!, page('p', 'one', 'c', viewer('u'))], NONE), first); assert.notEqual(web.pictures, drawn);
});
test('only unnamed pages nobody posted in are left out, and they come back', async () => {
  let time = 0; const asked: string[] = [], used = new Set(['posts']), e = new EmptyPages(async (id) => { asked.push(id); if (id === 'broken') throw new Error('no'); return used.has(id); }, () => time);
  const c = category('c', 'the-cafe'), pages = [page('empty', 'webpage', 'c'), page('posts', 'webpage', 'c'), page('broken', 'webpage', 'c'), page('named', 'quiet-page', 'c')];
  const left = () => pages.filter((p) => e.hides(p)).map((p) => p.id);
  assert.deepEqual(left(), []); await e.check(pages); assert.deepEqual(left(), ['empty']); assert.deepEqual(asked, ['empty', 'posts', 'broken']);
  const lines = JSON.stringify(listing([c, ...pages], NONE, (p) => e.hides(p))); assert.match(lines, /currently {3}3 {3}pages/); assert.match(lines, /quiet-page/);
  asked.length = 0; await e.check(pages); assert.deepEqual(asked, ['broken']);
  assert.equal(e.hides({ ...pages[0]!, name: 'my-new-name' }), false);
  used.add('empty'); time = 3_600_000; asked.length = 0; await e.check(pages); assert.deepEqual(left(), []); assert.ok(!asked.includes('posts'));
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
test('only managers from before 2022 on real pages need upgrading', () => {
  const old = { id: 'old', member: true, allow: VIEW | SEND | MANAGE_MESSAGES, deny: 0n };
  const list = olderManagers([category('c', 'the-cafe'), category('s', 'secret'), page('1', 'a', 'c', old, viewer('v')), page('2', 'b', 'c', owner('new')), page('3', 'c', 's', old)], NONE);
  assert.deepEqual(list.map((x) => [x.page.id, x.entry.id]), [['1', 'old']]);
});
test('server commands start hidden from everyone else on Discord too', () => {
  const defs = definitions(); assert.deepEqual(defs.map((d) => d.name), ['join', 'leave', 'portal', 'create', 'assign', 'categories', 'gui', 'info']);
  for (const d of defs) assert.equal(d.default_member_permissions, FOR_MANAGERS.has(d.name) ? '32' : undefined, d.name);
});
