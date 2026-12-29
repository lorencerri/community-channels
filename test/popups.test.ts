import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { ChannelType, Collection, OverwriteType, PermissionsBitField } from 'discord.js';
import { ASSETS } from '../src/draw.ts';
import { Live } from '../src/live.ts';
import { claimed, CLOSE, Popups } from '../src/popups.ts';
import type { Search } from '../src/search.ts';
import type { SettingsFile } from '../src/settings.ts';
import { category, NONE, page } from './make.ts';

const MINUTE = 60_000;
const setup = (roll = 0.99) => { const t = { now: 1e12, roll }; return { t, p: new Popups(() => t.roll, () => t.now) }; };
let n = 0; const says = (text: string) => setup().p.pick(`c${n++}`, text);

test('flagged words set off an ad and "help" brings Professor Helper, as whole words only', () => {
  for (const t of ['I need MONEY', 'claim it!', 'that costs $5', '$ 20 please', 'warranty.', '(data)', 'help me get credit']) assert.equal(says(t), 'ad', t);
  for (const t of ['help', 'Can someone HELP me?', 'help!!']) assert.equal(says(t), 'help', t);
  for (const t of ['our database', 'moneybags', 'that was helpful', 'helped', 'exclaimed', '$', 'hello there', '', 'https://example.com/data/help?money=1', '<:money:123> <@55>']) assert.equal(says(t), null, t);
});
test('one pop-up per channel every 10 minutes', () => {
  const { t, p } = setup(); assert.equal(p.pick('a', 'money'), 'ad'); assert.equal(p.pick('a', 'help'), null); assert.equal(p.pick('b', 'help'), 'help');
  t.now += 10 * MINUTE - 1; assert.equal(p.pick('a', 'help'), null); t.now += 1; assert.equal(p.pick('a', 'help'), 'help');
});
test('Professor Helper drops by about once in 200 messages', () => {
  const { t, p } = setup(0.0049); assert.equal(p.pick('a', 'hi'), 'surprise'); assert.equal(p.pick('a', 'hi'), null); t.roll = 0.005; assert.equal(p.pick('b', 'hi'), null);
});
test('pop-ups stay in community pages and the chat channel', () => {
  const { p } = setup(), ch = [category('c', 'the-cafe'), category('g', 'Hypnospace'), category('s', 'staff'), page('1', 'dogs', 'c'), page('2', 'hypnospace-chat', 'g'), page('3', 'moderator-only', 's'), page('4', 'announcements', 'g'), page('5', 'off', 'c')];
  assert.deepEqual(['1', '2', '3', '4', '5', 'c', '99'].filter((id) => p.allowedIn(id, ch, { ...NONE, hidden: ['5'] })), ['1', '2']);
});
test('every pop-up has a picture and a way to close it, and ads never repeat right away', () => {
  const p = new Popups(); let last = '';
  for (let i = 0; i < 60; i++) for (const kind of ['ad', 'help', 'surprise'] as const) {
    const x = p.make(kind, '**Bob** @everyone', 247); assert.ok(existsSync(join(ASSETS, x.file)), x.file); assert.equal(x.reply.buttons!.at(-1)!.id, CLOSE); assert.ok(!x.reply.text!.includes('**Bob**'));
    if (kind === 'ad') { assert.notEqual(x.file, last); last = x.file; assert.equal(x.seconds, 30); }
  }
  assert.match(claimed('bob').text!, /THANK YOU BOB.*DATABASE.*Just kidding/s); assert.equal(claimed('bob').hidden, true);
});

const sent: any[] = [], removed: string[] = [];
const message = (id: string, author: string, buttons: string[]) => ({ id, author: { id: author }, components: [{ components: buttons.map((customId) => ({ customId })) }], async delete() { removed.push(id); } });
const live = new Live({ serverId: '1', baseUrl: 'https://x.test', port: 0, dataDir: '', live: true, token: null }, { value: structuredClone(NONE), save() {} } as unknown as SettingsFile, {} as Search, { card: async () => null }, true);
const text = (id: string, name: string, parentId: string | null, type = ChannelType.GuildText) => ({
  id, name, type, parentId, rawPosition: 0, createdTimestamp: 1, topic: null, isThread: () => false, isTextBased: () => true, permissionOverwrites: { cache: new Collection([['v', { id: 'v', type: OverwriteType.Member, allow: new PermissionsBitField(1024n), deny: new PermissionsBitField(0n) }]]) },
  async send(body: any) { sent.push({ id, body }); return message(`m${sent.length}`, 'bot', body.components[0].toJSON().components.map((c: any) => c.custom_id)); },
});
live.client.user = { id: 'bot' } as never;
live.client.guilds.cache.set('1', { id: '1', available: true, channels: { cache: new Collection([['5', text('5', 'the-cafe', null, ChannelType.GuildCategory)], ['10', text('10', 'dogs', '5')], ['11', text('11', 'cats', '5')], ['12', text('12', 'moderator-only', null)]]) } } as never);
const say = async (channelId: string, content: string, more: object = {}) => { live.client.emit('messageCreate', { guildId: '1', channelId, content, author: { bot: false, displayName: 'Bob' }, member: null, system: false, webhookId: null, ...more } as never); await wait(5); };
const close = async (m: object) => { live.client.emit('interactionCreate', { customId: CLOSE, message: m, isAutocomplete: () => false, isChatInputCommand: () => false, isStringSelectMenu: () => false, isModalSubmit: () => false, isButton: () => true, deferUpdate: async () => {} } as never); await wait(5); };

test('a message in a page sets one off, and bots, other servers and other channels never do', async () => {
  await say('10', 'money', { author: { bot: true, displayName: 'x' } }); await say('10', 'money', { guildId: '2' }); await say('10', 'money', { webhookId: '7' }); await say('10', 'money', { system: true }); await say('12', 'money'); await say('404', 'money');
  assert.equal(sent.length, 0); await say('10', 'money'); assert.equal(sent.length, 1); assert.equal(sent[0].body.files.length, 1); await say('10', 'help'); assert.equal(sent.length, 1);
});
test('only the bot\'s own pop-ups can be deleted', async () => {
  await close(message('person', 'bob', [CLOSE])); await close(message('search', 'bot', ['find', 'random', 'make', 'game'])); await close(message('plain', 'bot', []));
  assert.deepEqual(removed, []); await close(message('popup', 'bot', [CLOSE])); assert.deepEqual(removed, ['popup']);
  // One call in the whole bot, right behind those checks.
  const code = ['actions', 'live', 'commands', 'making', 'popups', 'main', 'rest'].map((f) => readFileSync(join(import.meta.dirname, '..', 'src', `${f}.ts`), 'utf8')).join('\n');
  assert.equal(code.match(/(?:message|channel|text\([^)]*\)|guild)\.delete\(|bulkDelete|Routes\.\w+[^\n]*\.delete\(/g)?.length, 1);
});
test('pop-ups on screen are taken away when the bot stops', async () => { await say('11', 'help'); assert.equal(sent.length, 2); removed.length = 0; await live.close(); assert.deepEqual(removed.sort(), ['m1', 'm2']); });
