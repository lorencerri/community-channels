import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { ChannelType, Collection, OverwriteType, PermissionsBitField } from 'discord.js';
import { searchButtons } from '../src/definitions.ts';
import { Live } from '../src/live.ts';
import type { Search } from '../src/search.ts';
import type { SettingsFile } from '../src/settings.ts';
import { OWNER } from '../src/pages.ts';
import { NONE } from './make.ts';

const ROOM = 'x'.repeat(100), edits: string[] = [];
const channel = (id: string, name: string, type: ChannelType, parentId: string | null, allow = 1024n, who = 'v') => ({
  id, name, topic: null as string | null, async edit(change: { name?: string; topic?: string }) { edits.push(`${id} ${JSON.stringify(change)}`); return Object.assign(this, change); }, type, parentId, rawPosition: 0, createdTimestamp: 1.6e12, isThread: () => false, isTextBased: () => true,
  permissionOverwrites: {
    cache: new Collection([[who, { id: who, type: OverwriteType.Member, allow: new PermissionsBitField(allow), deny: new PermissionsBitField(0n) }]]),
    edit: async (user: string, change: object) => { edits.push(`${id} ${user} ${JSON.stringify(change)}`); },
  },
});
const live = new Live({ serverId: '1', baseUrl: 'https://x.test', port: 0, dataDir: '', live: true, token: null }, { value: structuredClone(NONE), save(c: object) { Object.assign((this as unknown as SettingsFile).value, c); } } as unknown as SettingsFile, {} as Search, { card: async () => Buffer.from('gif') });
live.client.guilds.cache.set('1', { id: '1', available: true, channels: { cache: new Collection([['5', channel('5', 'the-cafe', ChannelType.GuildCategory, null)], ['10', channel('10', 'dog-pics', ChannelType.GuildText, '5')], ['11', channel('11', ROOM, ChannelType.GuildText, '5')], ['12', channel('12', 'my-page', ChannelType.GuildText, '5', OWNER, 'owner')]]) } } as never);

/** Sends a pretend tap through the real handler and gives back what Discord would have been sent. */
async function tap(kind: 'button' | 'form' | 'menu', customId: string, more: object = {}, serverId = '1') {
  const sent: { how: string; body: any }[] = [], take = (how: string) => async (body: unknown) => { sent.push({ how, body: JSON.parse(JSON.stringify(body ?? {})) }); };
  live.client.emit('interactionCreate', {
    customId, guildId: serverId, channelId: '9', user: { id: 'me', displayName: 'Me' }, member: null, memberPermissions: null,
    isAutocomplete: () => false, isChatInputCommand: () => false, isButton: () => kind === 'button', isModalSubmit: () => kind === 'form', isStringSelectMenu: () => kind === 'menu',
    reply: take('reply'), update: take('update'), showModal: take('form'), ...more,
  } as never);
  await wait(10); assert.equal(sent.length, 1, `${customId} should answer once`);
  return sent[0]!;
}
const member = (days: number) => ({ member: { joinedTimestamp: Date.now() - days * 86_400_000 } }), as = (id: string) => ({ user: { id, displayName: id } });
const PRIVATELY = 64, buttonIds = (b: any) => b.components.flatMap((r: any) => r.components.map((c: any) => c.custom_id ?? c.url));

test('the message has the four buttons', () => assert.deepEqual(searchButtons().toJSON().components.map((c) => 'custom_id' in c && c.custom_id), ['find', 'random', 'make', 'game']));
test('Find a page: form, then a private list, then joining', async () => {
  assert.equal((await tap('button', 'find')).how, 'form');
  const list = await tap('form', 'find', { fields: { getTextInputValue: () => '' } });
  assert.equal(list.body.flags, PRIVATELY); assert.deepEqual(list.body.components[0].components[0].options.map((o: any) => o.value), ['10', '11', '12']);
  assert.ok(list.body.components[0].components[0].options.every((o: any) => o.label.length <= 100));
  assert.equal((await tap('form', 'find', { fields: { getTextInputValue: () => 'zzz' } })).body.components.length, 0);
  assert.match((await tap('menu', 'pick', { values: ['10'] })).body.content, /Successfully added/); assert.deepEqual(edits, ['10 me {"ViewChannel":true}']);
});
test('Random page: private, and Another one changes the same reply', async () => {
  const first = await tap('button', 'random'); assert.equal(first.how, 'reply'); assert.equal(first.body.flags, PRIVATELY);
  assert.match(buttonIds(first.body)[0], /^join_1[012]$/); assert.match(buttonIds(first.body)[1], /^random_another_1[012]$/); assert.equal(first.body.embeds[0].image.url, 'attachment://page.gif'); assert.equal(first.body.files.length, 1);
  for (const id of ['random_another', 'random_another_10']) { const next = await tap('button', id); assert.equal(next.how, 'update'); assert.deepEqual(next.body.attachments, []); assert.equal(next.body.files.length, 1); }
});
test('Get the game: private store links', async () => { const r = await tap('button', 'game'); assert.equal(r.body.flags, PRIVATELY); assert.equal(buttonIds(r.body).length, 3); });
test('old Join Page buttons work, and other servers are turned away', async () => {
  assert.match((await tap('button', 'join_10')).body.content, /Successfully added/);
  const before = edits.length; assert.match((await tap('button', 'join_10', {}, '2')).body.content, /only works in the Hypnospace server/); assert.equal(edits.length, before);
});
test('Make a page: a form for people who can, and a private reason for people who can\'t', async () => {
  const form = await tap('button', 'make', member(30)); assert.equal(form.how, 'form'); assert.equal(form.body.custom_id, 'make');
  const early = await tap('button', 'make', member(2)); assert.equal(early.body.flags, PRIVATELY); assert.match(early.body.content, /after 7 days/);
  const has = await tap('button', 'make', { ...member(30), ...as('owner') }); assert.match(has.body.content, /already have a page: <#12>/); assert.deepEqual(buttonIds(has.body), ['edit_12']);
  assert.match((await tap('button', 'make', member(30), '2')).body.content, /only works in the Hypnospace server/);
});
test('Edit page: the owner gets a filled in form, and saving changes only what they changed', async () => {
  const form = await tap('button', 'edit_12', as('owner')); assert.equal(form.how, 'form'); assert.equal(form.body.custom_id, 'edit_12'); assert.equal(form.body.components[0].component.value, 'my-page');
  assert.match((await tap('button', 'edit_12')).body.content, /Only the page's owner/); assert.match((await tap('button', 'edit_999', as('owner'))).body.content, /couldn't find/);
  edits.length = 0; const save = (name: string, topic: string, who = 'owner') => tap('form', 'edit_12', { ...as(who), fields: { getTextInputValue: (id: string) => (id === 'name' ? name : topic) } });
  assert.match((await save('x', '', 'me')).body.content, /Only the page's owner/); assert.match((await save('My Page', '')).body.content, /Nothing changed/); assert.deepEqual(edits, []);
  assert.match((await save('my-page', 'hello')).body.content, /Saved/); assert.deepEqual(edits, ['12 {"topic":"hello"}']);
});
test('taking a page off the list: moderators change the notice, everyone else is refused privately', async () => {
  const no = await tap('button', 'hide_10'); assert.equal(no.how, 'reply'); assert.equal(no.body.flags, PRIVATELY);
  const mod = { memberPermissions: new PermissionsBitField(PermissionsBitField.Flags.ManageMessages) }, off = await tap('button', 'hide_10', mod);
  assert.equal(off.how, 'update'); assert.deepEqual(buttonIds(off.body), ['show_10']); assert.match((await tap('button', 'join_10')).body.content, /couldn't find/);
  assert.deepEqual(buttonIds((await tap('button', 'show_10', mod)).body), ['hide_10']);
});
