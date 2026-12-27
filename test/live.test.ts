import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { ChannelType, Collection, OverwriteType, PermissionsBitField } from 'discord.js';
import { Live, searchButtons } from '../src/live.ts';
import type { Search } from '../src/search.ts';
import type { SettingsFile } from '../src/settings.ts';
import { NONE } from './make.ts';

const ROOM = 'x'.repeat(100), edits: string[] = [];
const channel = (id: string, name: string, type: ChannelType, parentId: string | null) => ({
  id, name, type, parentId, rawPosition: 0, createdTimestamp: 1.6e12, isThread: () => false, isTextBased: () => true,
  permissionOverwrites: {
    cache: new Collection([['v', { id: 'v', type: OverwriteType.Member, allow: new PermissionsBitField(1024n), deny: new PermissionsBitField(0n) }]]),
    edit: async (user: string, change: object) => { edits.push(`${id} ${user} ${JSON.stringify(change)}`); },
  },
});
const live = new Live({ serverId: '1', baseUrl: 'https://x.test', port: 0, dataDir: '', live: true, token: null }, { value: NONE, save() {} } as unknown as SettingsFile, { empty: { hides: () => false } } as unknown as Search);
live.client.guilds.cache.set('1', { id: '1', available: true, channels: { cache: new Collection([['5', channel('5', 'the-cafe', ChannelType.GuildCategory, null)], ['10', channel('10', 'dog-pics', ChannelType.GuildText, '5')], ['11', channel('11', ROOM, ChannelType.GuildText, '5')]]) } } as never);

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
const PRIVATELY = 64, buttonIds = (b: any) => b.components.flatMap((r: any) => r.components.map((c: any) => c.custom_id ?? c.url));

test('the message has the three buttons', () => assert.deepEqual(searchButtons().toJSON().components.map((c) => 'custom_id' in c && c.custom_id), ['find', 'random', 'game']));
test('Find a page: form, then a private list, then joining', async () => {
  assert.equal((await tap('button', 'find')).how, 'form');
  const list = await tap('form', 'find', { fields: { getTextInputValue: () => '' } });
  assert.equal(list.body.flags, PRIVATELY); assert.deepEqual(list.body.components[0].components[0].options.map((o: any) => o.value), ['10', '11']);
  assert.ok(list.body.components[0].components[0].options.every((o: any) => o.label.length <= 100));
  assert.equal((await tap('form', 'find', { fields: { getTextInputValue: () => 'zzz' } })).body.components.length, 0);
  assert.match((await tap('menu', 'pick', { values: ['10'] })).body.content, /Successfully added/); assert.deepEqual(edits, ['10 me {"ViewChannel":true}']);
});
test('Random page: private, and Another one changes the same reply', async () => {
  const first = await tap('button', 'random'); assert.equal(first.how, 'reply'); assert.equal(first.body.flags, PRIVATELY);
  assert.match(buttonIds(first.body)[0], /^join_1[01]$/); assert.equal(buttonIds(first.body)[1], 'random_another');
  assert.equal((await tap('button', 'random_another')).how, 'update');
});
test('Get the game: private store links', async () => { const r = await tap('button', 'game'); assert.equal(r.body.flags, PRIVATELY); assert.equal(buttonIds(r.body).length, 3); });
test('old Join Page buttons work, and other servers are turned away', async () => {
  assert.match((await tap('button', 'join_10')).body.content, /Successfully added/);
  const before = edits.length; assert.match((await tap('button', 'join_10', {}, '2')).body.content, /only works in the Hypnospace server/); assert.equal(edits.length, before);
});
