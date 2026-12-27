import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Commands, type Actions, type Call } from '../src/commands.ts';
import { allPages, canSee, managers, MANAGE_MESSAGES, OWNER, SEND, VIEW, type Channel, type Settings } from '../src/pages.ts';
import { category, fill, NONE, owner, page, viewer } from './make.ts';

let channels: Channel[], did: string[], settings: Settings, bot: Commands;
const entry = (pageId: string, userId: string) => {
  const p = channels.find((c) => c.id === pageId)!; let o = p.overwrites.find((x) => x.id === userId);
  if (!o) p.overwrites.push(o = { id: userId, member: true, allow: 0n, deny: 0n });
  return o;
};
const fake: Actions = {
  channels: () => channels, hides: (p) => p.id === '11',
  async setViewer(p, u, on) { did.push(`${on ? 'show' : 'hide'} ${p} ${u}`); const o = entry(p, u); if (on) { o.allow |= VIEW; o.deny &= ~VIEW; } else o.allow &= ~VIEW; },
  async makeManager(p, u) { did.push(`manager ${p} ${u}`); entry(p, u).allow |= OWNER; },
  async createPage(name, cat, u) { await new Promise((r) => setTimeout(r, 2)); const p = page(`new${channels.length}`, name, cat, owner(u)); channels.push(p); did.push(`page ${name} in ${cat}`); return p; },
  async createCategory(name) { const c = category(`cat${channels.length}`, name); channels.push(c); did.push(`category ${name}`); return c; },
  async welcome(p, u) { did.push(`welcome ${p} ${u}`); },
  async postSearch(ch) { did.push(`post ${ch}`); return '777'; },
  async isMine(_c, m) { return m === '555'; },
};
const call = (command: string, options: Call['options'] = {}, extra: Partial<Call['user']> & { sub?: string } = {}) =>
  bot.run({ command, sub: extra.sub, options, serverId: '1', channelId: '436', user: { id: 'me', name: 'Me', roles: extra.roles ?? [], serverManager: extra.serverManager ?? false } });
const editor = { roles: ['Editor'] }, boss = { serverManager: true };

beforeEach(() => {
  did = []; settings = structuredClone(NONE);
  channels = [category('c1', 'Hypnospace Community'), category('secret', '❓❓❓❓❓'), page('10', 'dog-pics', 'c1', viewer('a')), page('11', 'webpage', 'c1'), page('12', 'webpage', 'c1'), page('90', 'hidden-room', 'secret')];
  bot = new Commands(fake, { get value() { return settings; }, save(c) { settings = { ...settings, ...c }; } });
});

test('/join lets you see a page and offers it to others', async () => {
  const r = await call('join', { name: '10' });
  assert.deepEqual(did, ['show 10 me']); assert.equal(r.hidden, undefined); assert.match(r.body!, /2 members/); assert.deepEqual(r.button, { label: 'Follow', pageId: '10' });
  assert.match((await call('join', { name: 'dog-pics' })).text!, /already on/); assert.equal(did.length, 1);
});
test('nothing can be used to get into a hidden channel', async () => {
  for (const [cmd, opt] of [['join', 'name'], ['button', 'name'], ['portal', 'name'], ['leave', 'name']] as const) for (const q of ['90', 'hidden-room']) assert.match((await call(cmd, { [opt]: q })).text!, /couldn't find/);
  await call('assign', { page: '90', user: 'me' }, boss);
  assert.deepEqual(did, []); assert.deepEqual(bot.suggest('join', undefined, 'hidden', 'me'), []);
});
test('a name shared by several pages is not guessed', async () => { assert.match((await call('join', { name: 'webpage' })).text!, /More than one/); assert.deepEqual(did, []); });
test('someone who left before can join again', async () => {
  channels[2]!.overwrites.push({ id: 'me', member: true, allow: 0n, deny: VIEW });
  await call('button', { name: '10' }); assert.ok(canSee(channels[2]!, 'me')); assert.equal(entry('10', 'me').deny, 0n);
});
test('/leave takes you off, and a manager stays its manager', async () => {
  assert.match((await call('leave', { name: '10' })).text!, /not on that page/);
  channels[2]!.overwrites.push(owner('me'));
  assert.deepEqual(bot.suggest('leave', undefined, '', 'me').map((s) => s.value), ['10']);
  await call('leave', { name: '10' }); assert.ok(!canSee(channels[2]!, 'me')); assert.deepEqual(managers(channels[2]!), ['me']);
});
test('/create needs the role and stops at two pages, counting old ones', async () => {
  assert.match((await call('create', { name: 'x' })).text!, /Editor or Creator/);
  channels[2]!.overwrites.push({ id: 'me', member: true, allow: SEND | MANAGE_MESSAGES, deny: 0n });
  assert.equal((await call('create', { name: 'one' }, editor)).refresh, true);
  assert.match((await call('create', { name: 'two' }, editor)).text!, /already managing 2/);
  assert.deepEqual(did, ['page one in c1', 'welcome new6 me']);
  await call('create', { name: 'three' }, { ...editor, ...boss }); assert.equal(did.length, 4);
});
test('two people creating at once with one space left get one new category', async () => {
  channels.push(...fill('c1', 46));
  await Promise.all([call('create', { name: 'one' }, editor), call('create', { name: 'two' }, editor)]);
  assert.deepEqual(did.filter((d) => !d.startsWith('welcome')), ['page one in c1', 'category Hypnospace Community', 'page two in cat53']);
  assert.ok(allPages(channels, settings).some((p) => p.name === 'two'));
});
test('a failed create does not block the next one, and a failed greeting still counts as created', async () => {
  const { createPage, welcome } = fake;
  fake.createPage = async () => { throw new Error('Discord said no'); }; await assert.rejects(call('create', { name: 'x' }, editor)); fake.createPage = createPage;
  fake.welcome = async () => { throw new Error('nope'); }; assert.match((await call('create', { name: 'y' }, editor)).text!, /Created page/); fake.welcome = welcome;
});
test('server commands are refused to everyone else', async () => {
  for (const c of ['assign', 'gui', 'categories']) assert.match((await call(c, { page: '10', user: 'me', name: 'secret' }, { sub: 'add', roles: ['Editor'] })).text!, /manage the server/);
  assert.deepEqual(did, []); assert.deepEqual(settings, NONE);
});
test('/assign makes someone a manager', async () => { await call('assign', { page: '11', user: 'bob' }, boss); assert.deepEqual(managers(channels[3]!), ['bob']); });
test('/categories lists, adds, removes and sets', async () => {
  const cat = (sub: string, name?: string) => call('categories', { name }, { ...boss, sub });
  assert.match((await cat('list')).body!, /Hypnospace Community: 3 of 50 \(new pages go here\)/);
  assert.match((await cat('set', 'secret')).text!, /hasn't been added/); assert.match((await cat('add', 'junk')).text!, /Pick a category/);
  channels.push(category('c9', 'extras'));
  assert.deepEqual(bot.suggest('categories', 'add', 'ext', 'me').map((s) => s.value), ['c9']);
  await cat('add', 'c9'); await cat('set', 'c9'); assert.equal(settings.active, 'c9');
  await cat('remove', 'c9'); assert.deepEqual(settings, { ...NONE, removed: ['c9'] });
  assert.equal(channels.length, 7);
});
test('/gui posts a message or takes over one of the bot\'s own', async () => {
  await call('gui', {}, boss); assert.deepEqual(settings.search, { channelId: '436', messageId: '777' });
  const take = (u: string) => call('gui', { message_url: u }, boss);
  await take('https://ptb.discord.com/channels/1/2/555'); assert.deepEqual(settings.search, { channelId: '2', messageId: '555' });
  for (const bad of ['https://discord.com/channels/9/2/555', 'hello', 'https://evil.com/channels/1/2/555']) assert.match((await take(bad)).text!, /isn't a link/);
  assert.match((await take('https://discord.com/channels/1/2/3')).text!, /my own messages/); assert.equal(settings.search!.messageId, '555');
});
test('Find a page offers matches to pick from, and never a hidden page', async () => {
  const r = await call('find', { name: 'DOG' }); assert.deepEqual(r.choices, [{ name: 'dog-pics (1 member)', value: '10' }]); assert.equal(r.hidden, true);
  assert.deepEqual((await call('find', { name: '  ' })).choices!.map((c) => c.value), ['10', '12']);
  assert.ok(bot.suggest('join', undefined, 'web', 'me').some((s) => s.value === '11'), 'a page left out of the search can still be joined by name');
  for (const q of ['hidden', '90', 'zzz', '@everyone']) { const none = await call('find', { name: q }); assert.equal(none.choices, undefined); assert.match(none.text!, /Try fewer letters/); }
  await call('button', { name: '10' }); assert.deepEqual(did, ['show 10 me']);
});
test('Random page skips unnamed pages, hidden pages and ones you are on', async () => {
  channels.push(page('13', 'the-bar', 'c1'));
  const seen = new Set<string>(); for (let i = 0; i < 200; i++) { const r = await call('random'); assert.equal(r.hidden, true); seen.add(r.button!.pageId); }
  assert.deepEqual([...seen].sort(), ['10', '13']); assert.deepEqual(did, []);
  await call('button', { name: '10' }); for (let i = 0; i < 20; i++) assert.equal((await call('random')).button!.pageId, '13');
  await call('button', { name: '13' }); assert.match((await call('random')).text!, /every page/);
});
test('Get the game shows the stores to that person only', async () => { const r = await call('game'); assert.equal(r.hidden, true); assert.equal(r.links!.length, 3); assert.ok(r.links!.every((l) => l.url.startsWith('https://'))); });
test('retired commands say so', async () => { assert.match((await call('theme')).text!, /isn't part of/); });
