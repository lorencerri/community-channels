import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Commands, type Actions } from '../src/commands.ts';
import { allPages, MANAGE_CHANNEL, MANAGE_MESSAGES, managers, OWNER, SEND, viewers, type Channel, type Settings } from '../src/pages.ts';
import type { Call, Reply } from '../src/reply.ts';
import { category, closed, fill, NONE, oldOwner, owner, page, viewer } from './make.ts';

const DAY = 86_400_000;
let channels: Channel[], did: string[], told: Reply[], greeted: Reply[], settings: Settings, bot: Commands, posted: Set<string>, fake: Actions;
const later = () => new Promise((r) => setTimeout(r, 2));
type Extra = Partial<Call['user']> & { channelId?: string };
const ask = (command: string, options: Call['options'] = {}, x: Extra = {}): Call => ({ command, options, serverId: '1', channelId: x.channelId ?? '436', user: { id: x.id ?? 'me', name: 'Me', roles: x.roles ?? [], serverManager: x.serverManager ?? false, moderator: x.moderator ?? false, joinedAt: x.joinedAt === undefined ? Date.now() - 30 * DAY : x.joinedAt } });
const call = (...a: Parameters<typeof ask>) => bot.run(ask(...a));
const make = (name: string, x: Extra = {}) => call('make', { name }, x);

beforeEach(() => {
  did = []; told = []; greeted = []; posted = new Set(); settings = structuredClone(NONE);
  channels = [category('c1', 'Hypnospace Community'), page('10', 'dog-pics', 'c1', closed)];
  fake = {
    channels: () => channels, async setViewer() {}, async makeManager() {}, async postSearch() { return ''; }, async isMine() { return false; },
    async createPage(name, cat, u) { await later(); const p = page(`new${channels.length}`, name, cat, closed, owner(u)); channels.push(p); did.push(`page ${name} in ${cat}`); return p; },
    async createCategory(name) { const c = category(`cat${channels.length}`, name); channels.push(c); did.push(`category ${name}`); return c; },
    async takeOverPage(id, name, u) { await later(); const p = channels.find((c) => c.id === id)!; p.name = name; p.overwrites = [...p.overwrites.filter((o) => o.id !== u), owner(u)]; did.push(`reuse ${id} as ${name}`); return p; },
    async nobodyPosted(id) { did.push(`look ${id}`); return !posted.has(id); },
    async editPage(id, change) { did.push(`edit ${id} ${JSON.stringify(change)}`); return Object.assign(channels.find((c) => c.id === id)!, change); },
    async welcome(_p, u, r) { did.push(`welcome ${u}`); greeted.push(r); }, async tellModerators(r) { told.push(r); },
  };
  bot = new Commands(fake, { get value() { return settings; }, save(c) { settings = { ...settings, ...c }; } });
});
const work = () => did.filter((d) => !/^(welcome|look)/.test(d));

test('everyone can make one page, and Editors can make two', async () => {
  const r = await make('one'); assert.match(r.text!, /Your page is ready: <#new2>/); assert.equal(r.hidden, true); assert.equal(r.refresh, true);
  const again = await make('two'); assert.match(again.text!, /already have a page: <#new2>/); assert.deepEqual(again.buttons!.map((b) => b.id), ['edit_new2']);
  assert.match((await make('two', { roles: ['Editor'] })).text!, /ready/); assert.match((await make('three', { roles: ['Editor'] })).text!, /already have 2 pages/);
  assert.match((await call('create', { name: 'mine' }, { id: 'bob' })).text!, /Created page/); assert.deepEqual(work(), ['page one in c1', 'page two in c1', 'page mine in c1']);
});
test('admins stop at two pages as well', async () => {
  const admin = { serverManager: true }; for (const n of ['one', 'two']) assert.match((await make(n, admin)).text!, /ready/);
  for (const c of ['make', 'create']) assert.match((await call(c, { name: 'three' }, admin)).text!, /already have 2 pages/); assert.equal(work().length, 2);
});
test('pages people already manage count, however old', async () => {
  for (const o of [{ id: 'me', member: true, allow: SEND | MANAGE_MESSAGES, deny: 0n }, oldOwner('me')]) { channels = [channels[0]!, page('9', 'old', 'c1', closed, o)]; assert.match((await make('x')).text!, /already have a page/); }
  assert.deepEqual(did, []);
});
test('new owners can post and remove messages, but not delete the channel', async () => { await make('one'); assert.equal(OWNER & MANAGE_CHANNEL, 0n); assert.equal(channels.at(-1)!.overwrites.find((o) => o.id === 'me')!.allow, OWNER); assert.deepEqual(managers(channels.at(-1)!), ['me']); });
test('two quick taps make one page, not two', async () => { const both = await Promise.all([make('a'), make('b')]); assert.deepEqual(work(), ['page a in c1']); assert.match(both[1]!.text!, /already have/); });
test('people need 7 days in the server, and people who run it do not', async () => {
  for (const joinedAt of [Date.now() - 7 * DAY + 60_000, null]) assert.match((await make('x', { joinedAt })).text!, /after 7 days/);
  assert.deepEqual(did, []); assert.match((await make('x', { joinedAt: Date.now() - 7 * DAY - 1 })).text!, /ready/); assert.match((await make('y', { joinedAt: null, serverManager: true })).text!, /ready/);
});
test('a new page reuses an empty one first, and the people on it stay', async () => {
  channels.push(page('20', 'webpage', 'c1', closed), page('21', 'webpage', 'c1', closed, viewer('a'))); posted.add('20');
  await make('one'); assert.deepEqual(did, ['look 20', 'look 21', 'reuse 21 as one', 'welcome me']);
  const p = channels.find((c) => c.id === '21')!; assert.equal(viewers(p), 2); assert.ok(settings.made['21']! > Date.now() - 5_000); assert.match(greeted[0]!.body!, /One person is already here/);
  did = []; await make('two', { id: 'bob' }); assert.deepEqual(did, ['page two in c1', 'welcome bob'], 'a page with posts is not checked twice');
});
test('two people at once never get the same empty page', async () => {
  channels.push(page('20', 'webpage', 'c1', closed)); await Promise.all([make('one'), make('two', { id: 'bob' })]);
  assert.deepEqual(work(), ['reuse 20 as one', 'page two in c1']);
});
test('a page that can\'t be checked is left alone', async () => { channels.push(page('20', 'webpage', 'c1', closed)); fake.nobodyPosted = async () => { throw new Error('test'); }; await make('one'); assert.deepEqual(work(), ['page one in c1']); });
test('twenty spaces stay free for the people who run the server', async () => {
  channels.push(...Array.from({ length: 480 - channels.length }, (_, i) => page(`f${i}`, 'x', null)));
  assert.match((await make('x')).text!, /no room/); assert.deepEqual(did, []);
  channels.push(page('20', 'webpage', 'c1', closed)); assert.match((await make('x')).text!, /ready/); assert.deepEqual(work(), ['reuse 20 as x']);
  assert.match((await make('y', { serverManager: true })).text!, /ready/); channels.push(...fill('zz', 500 - channels.length)); assert.match((await make('z', { id: 'admin', serverManager: true })).text!, /no room/);
});
test('two people with one space left in the category get one new category', async () => {
  channels.push(...fill('c1', 48)); await Promise.all([make('one'), make('two', { id: 'bob' })]);
  assert.deepEqual(work(), ['page one in c1', 'category Hypnospace Community', 'page two in cat51']); assert.ok(allPages(channels, settings).some((p) => p.name === 'two'));
});
test('bad names are explained, and other failures don\'t block the next person', async () => {
  for (const name of ['', '   ', 'x'.repeat(101)]) assert.match((await make(name)).text!, /up to 100/); assert.match((await make(' WebPage ')).text!, /name of your own/);
  const real = fake.createPage, fail = (e: object) => { fake.createPage = async () => { throw Object.assign(new Error('Discord said no'), e); }; };
  fail({ code: 50035, message: 'Invalid Form Body\nname[X]: not allowed' }); assert.match((await make('rude')).text!, /didn't accept that name/);
  fail({}); await assert.rejects(make('x')); fake.createPage = real; assert.match((await make('y')).text!, /ready/);
});
test('a failed greeting or notice still counts as made', async () => { fake.welcome = fake.tellModerators = async () => { throw new Error('test'); }; assert.match((await make('y')).text!, /ready/); });
test('moderators hear about new and renamed pages, and can take one off the list and put it back', async () => {
  await make('rude'); assert.match(told[0]!.body!, /rude.*<@me>/s); assert.deepEqual(told[0]!.buttons!.map((b) => b.id), ['hide_new2']);
  assert.match((await call('hide', { page: 'new2' })).text!, /Only moderators/); assert.deepEqual(settings.hidden, []);
  const mod = { id: 'mod', moderator: true }, off = await call('hide', { page: 'new2' }, mod); assert.equal(off.replaces, true); assert.deepEqual(off.buttons!.map((b) => b.id), ['show_new2']); assert.deepEqual(settings.hidden, ['new2']);
  await call('hide', { page: 'new2' }, mod); assert.deepEqual(settings.hidden, ['new2']);
  await call('edit', { page: 'new2', name: 'nicer', topic: '' }); assert.match(told[1]!.title!, /renamed from #rude/); assert.deepEqual(settings.hidden, ['new2'], 'renaming doesn\'t put it back');
  await call('show', { page: 'new2' }, mod); assert.deepEqual(settings.hidden, []); assert.match((await call('hide', { page: '999' }, mod)).text!, /isn't there/);
});
test('/edit finds the right page', () => {
  const form = (o: Call['options'] = {}, x: Extra = {}) => bot.making.editForm(ask('edit', o, x));
  assert.match((form() as Reply).text!, /don't have a page/);
  channels.push(page('a', 'mine', 'c1', owner('me')), { ...page('b', 'also-mine', 'c1', oldOwner('me')), topic: 'hi' });
  assert.match((form() as Reply).text!, /more than one/); assert.deepEqual(form({}, { channelId: 'b' }), { pageId: 'b', name: 'also-mine', topic: 'hi' }); assert.deepEqual(form({ page: 'a' }), { pageId: 'a', name: 'mine', topic: '' });
  assert.match((form({ page: '10' }) as Reply).text!, /Only the page's owner/); assert.ok('pageId' in form({ page: '10' }, { serverManager: true })); assert.deepEqual(bot.suggest('edit', undefined, '', 'me').map((s) => s.value).sort(), ['a', 'b']);
});
test('/edit sends only what changed, and explains Discord\'s rename limit', async () => {
  channels.push({ ...page('a', 'mine', 'c1', owner('me')), topic: 'hi' }); const edit = (name: string, topic: string, x: Extra = {}) => call('edit', { page: 'a', name, topic }, x);
  assert.match((await edit('Mine', 'hi ')).text!, /Nothing changed/); assert.match((await edit('new', 'hi', { id: 'bob' })).text!, /Only the page's owner/); assert.match((await edit('webpage', 'hi')).text!, /name of your own/); assert.deepEqual(did, []);
  await edit('mine', 'bye'); await edit('new', 'bye'); assert.deepEqual(did, ['edit a {"topic":"bye"}', 'edit a {"name":"new"}']); assert.equal(told.length, 1);
  fake.editPage = async () => { throw Object.assign(new Error('limit'), { timeToReset: 60_000 }); }; assert.match((await edit('newer', 'bye')).text!, /twice every 10 minutes.*<t:\d+:R>/);
});
