import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { listing } from '../src/listing.ts';
import { allPages, categoryForNewPage, findPage, listedPages, managers, MANAGE_MESSAGES, newestPage, pickWeighted, sparePages, suggest, SEND, VIEW, viewers } from '../src/pages.ts';
import { SettingsFile } from '../src/settings.ts';
import { category, closed, fill, NONE, oldOwner, owner, page, viewer } from './make.ts';

const server = [
  category('c1', 'Hypnospace Community', 5), category('cafe', 'the-cafe', 3), category('secret', '❓❓❓❓❓', 1), category('general', 'Hypnospace', 0),
  page('10', 'dog-pics', 'c1', viewer('a'), viewer('b'), owner('o')), page('11', 'webpage', 'c1'), page('12', 'webpage', 'c1', viewer('a')),
  page('13', 'jas-software-reviews', 'cafe', viewer('a')), page('90', 'hidden-room', 'secret', viewer('a')), page('91', 'hypnospace-chat', 'general'), page('92', 'loose', null),
];

test('only pages in the page categories count, never the hidden ones', () => {
  assert.deepEqual(allPages(server, NONE).map((p) => p.id), ['13', '10', '11', '12']);
});
test('/categories changes add and remove categories', () => {
  assert.deepEqual(allPages(server, { ...NONE, added: ['general'], removed: ['c1'] }).map((p) => p.id), ['13', '91']);
});
test('viewers are members who can see a page, not everyone with an entry', () => {
  const p = page('1', 'x', 'c1', viewer('a'), { id: 'left', member: true, allow: 0n, deny: VIEW }, { id: 'blank', member: true, allow: 0n, deny: 0n }, { id: 'role', member: false, allow: VIEW, deny: 0n });
  assert.equal(viewers(p), 1);
});
test('people who made pages before 2022 are managers, people who can only post are not', () => {
  const p = page('1', 'x', 'c1', { id: 'old', member: true, allow: SEND | MANAGE_MESSAGES, deny: 0n }, { id: 'poster', member: true, allow: VIEW | SEND, deny: 0n }, owner('new'));
  assert.deepEqual(managers(p), ['old', 'new']);
});
test('a page is found by id or by a typed name, and shared names are not guessed', () => {
  const pages = allPages(server, NONE);
  assert.equal((findPage(pages, '11') as { id: string }).id, '11');
  assert.equal((findPage(pages, '#Dog Pics') as { id: string }).id, '10');
  assert.equal(findPage(pages, 'webpage'), 'several');
  assert.equal(findPage(pages, 'hidden-room'), 'none');
  assert.equal(findPage(pages, '90'), 'none');
});
test('suggestions stay within 25 and 100 characters, best match first', () => {
  const many = [...fill('c1', 60), page('z', 'l'.repeat(100), 'c1'), page('y', 'my-dog', 'c1', viewer('a'), viewer('b')), page('x', 'dog', 'c1')];
  assert.equal(suggest(many, '').length, 25);
  assert.ok(suggest(many, 'lll')[0]!.name.length <= 100);
  assert.deepEqual(suggest(many, 'dog').map((s) => s.name), ['dog (0 members)', 'my-dog (2 members)']);
});
test('new pages go in the newest community category with room', () => {
  const a = category('a', 'Hypnospace Community'), b = category('b', 'Hypnospace Community'), cafe = category('t', 'the-cafe');
  assert.equal(categoryForNewPage([a, b, cafe], NONE)?.id, 'b');
  assert.equal(categoryForNewPage([a, b, cafe, ...fill('b', 50)], NONE)?.id, 'a');
  assert.equal(categoryForNewPage([a, b, cafe, ...fill('a', 50), ...fill('b', 50)], NONE), null);
  assert.equal(categoryForNewPage([a, b, cafe], { ...NONE, active: 't' })?.id, 't');
  assert.equal(categoryForNewPage([a, b, cafe, ...fill('t', 50)], { ...NONE, active: 't' })?.id, 'b');
});
test('the search results have one heading per category name and leave hidden pages out', () => {
  const lines = listing([...server, category('c2', 'Hypnospace Community', 6), page('20', 'x'.repeat(60), 'c2'), category('c3', 'goodtime-valley')], NONE);
  assert.equal(lines.filter((l) => Array.isArray(l) && l.length === 3).length, 2);
  assert.ok(lines.includes('There   are   currently   3   pages   on   the   Hypnospace   highway.'));
  assert.ok(!JSON.stringify(lines).includes('hidden-room')); assert.ok(!JSON.stringify(lines).includes('webpage'));
  assert.ok(JSON.stringify(listing([category('c', 'the-cafe'), page('1', 'cdcollector98-webpage', 'c')], NONE)).includes('cdcollector98-webpage'), 'only the exact name is left out');
});
const crowd = (n: number) => Array.from({ length: n }, (_, i) => viewer(`v${i}`));
test('each heading lists the most popular pages first, across categories with one name', () => {
  const lines = listing([category('a', 'Hypnospace Community', 1), category('b', 'Hypnospace Community', 2), page('1', 'small', 'a', ...crowd(1)), page('2', 'empty', 'a'), page('3', 'huge', 'b', ...crowd(12)), page('4', 'also-small', 'b', ...crowd(1))], NONE);
  assert.deepEqual(lines.filter((l) => Array.isArray(l) && l.length === 2), [['huge', '12'], ['small', '1'], ['also-small', '1'], ['empty', '0']]);
});
test('a random pick favors pages with more members, and an empty page can still come up', () => {
  const pages = [page('e', 'empty', 'c'), page('s', 'small', 'c', ...crowd(1)), page('b', 'big', 'c', ...crowd(6))], hits: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) { const id = pickWeighted(pages, i / 1000)!.id; hits[id] = (hits[id] ?? 0) + 1; }
  assert.deepEqual(hits, { e: 100, s: 200, b: 700 }); assert.equal(pickWeighted([], 0.5), undefined); assert.equal(pickWeighted(pages, 0.9999999)!.id, 'b');
});
test('only unnamed pages with no owner, no description and no posters can be reused', () => {
  const list = [category('c', 'the-cafe'), page('ok', 'webpage', 'c', closed, viewer('a')), page('best', 'webpage', 'c', closed), page('open', 'webpage', 'c'), page('mine', 'webpage', 'c', closed, owner('o')), page('older', 'webpage', 'c', closed, oldOwner('o')),
    page('poster', 'webpage', 'c', closed, { id: 'p', member: true, allow: SEND, deny: 0n }), page('named', 'dogs', 'c', closed), { ...page('told', 'webpage', 'c', closed), topic: 'my stuff' }, page('off', 'webpage', 'c', closed)];
  assert.deepEqual(sparePages(list, { ...NONE, hidden: ['off'] }).map((p) => p.id), ['best', 'ok']);
});
test('the newest page counts from when it was made, not from when its channel was', () => {
  const list = [category('c', 'the-cafe'), page('1', 'reused', 'c'), page('2', 'newer-channel', 'c'), page('3', 'webpage', 'c')];
  assert.equal(newestPage(list, NONE)!.id, '2'); assert.equal(newestPage(list, { ...NONE, made: { 1: Date.now() } })!.id, '1'); assert.equal(newestPage([], NONE), null);
  assert.deepEqual(listedPages(list, { ...NONE, hidden: ['2'] }).map((p) => p.id), ['1']);
});
test('a missing or broken settings file falls back to the built-in rules', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cc-')), path = join(dir, 'settings.json');
  assert.deepEqual(new SettingsFile(path).value, NONE);
  new SettingsFile(path).save({ added: ['1'], hidden: ['2'], made: { 3: 4 } });
  assert.deepEqual(new SettingsFile(path).value, { ...NONE, added: ['1'], hidden: ['2'], made: { 3: 4 } });
  for (const bad of ['{oops', 'null', '{"added":"no","search":{"channelId":1},"hidden":5,"made":{"1":"x"}}']) { writeFileSync(path, bad); assert.deepEqual(new SettingsFile(path).value, NONE); }
});
