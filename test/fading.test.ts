import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { ChannelType, Collection, MessageFlagsBitField, OverwriteType, PermissionsBitField } from 'discord.js';
import { Live } from '../src/live.ts';
import type { Search } from '../src/search.ts';
import type { SettingsFile } from '../src/settings.ts';
import { NONE } from './make.ts';

mock.timers.enable({ apis: ['setTimeout'] });
const MINUTE = 60_000, PRIVATE = 64, removed: string[] = [];
const channel = (id: string, name: string, type: ChannelType, parentId: string | null) => ({ id, name, type, parentId, topic: null, rawPosition: 0, createdTimestamp: 1, isThread: () => false, isTextBased: () => true,
  permissionOverwrites: { cache: new Collection([['v', { id: 'v', type: OverwriteType.Member, allow: new PermissionsBitField(1024n), deny: new PermissionsBitField(0n) }]]), async edit() {} } });
const live = new Live({ serverId: '1', baseUrl: 'https://x.test', port: 0, dataDir: '', live: true, token: null }, { value: structuredClone(NONE), save(c: object) { Object.assign((this as unknown as SettingsFile).value, c); } } as unknown as SettingsFile, { draw: async () => '' } as unknown as Search, { card: async () => null });
live.client.guilds.cache.set('1', { id: '1', available: true, channels: { cache: new Collection([['5', channel('5', 'the-cafe', ChannelType.GuildCategory, null)], ['10', channel('10', 'dogs', ChannelType.GuildText, '5')], ['11', channel('11', 'cats', ChannelType.GuildText, '5')]]) } } as never);
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };
const msg = (id: string, flags: number) => ({ id, flags: new MessageFlagsBitField(flags) });

/** Uses a command or taps a button on `on`, and gives back the id of the message that shows the answer. */
let n = 0;
async function use(kind: 'command' | 'button', name: string, more: object = {}, on = msg('search', 0)) {
  let shown = on.id;
  live.client.emit('interactionCreate', {
    customId: name, commandName: name, guildId: '1', channelId: '9', message: on, user: { id: 'me', displayName: 'Me' }, member: null, memberPermissions: null, options: { data: [{ name: 'name', value: '10' }], getSubcommand: () => null },
    isAutocomplete: () => false, isChatInputCommand: () => kind === 'command', isButton: () => kind === 'button', isModalSubmit: () => false, isStringSelectMenu: () => false,
    async reply(b: { flags?: number }) { shown = `r${++n}`; return { resource: { message: msg(shown, b.flags ?? 0) } }; }, async update() {}, async deleteReply(id: string) { removed.push(id === '@original' ? shown : id); }, ...more,
  } as never);
  await flush(); return shown;
}
const after = async (ms: number) => { mock.timers.tick(ms); await flush(); return removed.splice(0); };

test('a private reply goes away after 3 minutes', async () => {
  const id = await use('button', 'join_10'); assert.deepEqual(await after(3 * MINUTE - 1), []); assert.deepEqual(await after(1), [id]); assert.deepEqual(await after(30 * MINUTE), []);
});
test('Another one starts the time over', async () => {
  const id = await use('button', 'random'); assert.deepEqual(await after(2 * MINUTE), []);
  assert.equal(await use('button', 'random_another_10', {}, msg(id, PRIVATE)), id); assert.deepEqual(await after(2 * MINUTE), []); assert.deepEqual(await after(MINUTE), [id]);
});
test('a private reason for not getting a form goes away too', async () => { const id = await use('button', 'make'); assert.deepEqual(await after(3 * MINUTE), [id]); });
test('messages everyone can see stay', async () => {
  await use('command', 'join'); await use('command', 'portal');
  await use('button', 'hide_10', { memberPermissions: new PermissionsBitField(PermissionsBitField.Flags.ManageMessages) }, msg('notice', 0));
  assert.deepEqual(await after(60 * MINUTE), []);
});
test('a reply that was already dismissed is fine', async () => {
  const said: string[] = [], log = mock.method(console, 'log', (...a: unknown[]) => { said.push(a.join(' ')); });
  await use('button', 'game', { deleteReply: async () => { throw Object.assign(new Error('Unknown Message'), { code: 10008 }); } }); await after(3 * MINUTE);
  log.mock.restore(); assert.ok(!said.some((x) => x.includes('Could not')));
});
