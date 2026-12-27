import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Client, EmbedBuilder, Events, GatewayIntentBits, InteractionContextType, LabelBuilder, MessageFlags, ModalBuilder, OverwriteType, PermissionFlagsBits, SlashCommandBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ChatInputCommandInteraction, type Guild, type GuildBasedChannel, type GuildMember, type Message, type ModalSubmitInteraction, type StringSelectMenuInteraction, type TextChannel,
} from 'discord.js';
import { Commands, FOR_MANAGERS, PRIVATE, type Actions, type Call, type Reply } from './commands.ts';
import type { Config } from './config.ts';
import { OWNER, SEND, VIEW, type Channel } from './pages.ts';
import { kindOf } from './rest.ts';
import { calmly, type Search } from './search.ts';
import type { SettingsFile } from './settings.ts';

type Used = ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction | StringSelectMenuInteraction;
const COLOR = 0x8087f6;
/** Shows another random page in the same reply instead of adding a new one. */
const ANOTHER = 'random_another';

/** The buttons under the search results. */
export const searchButtons = () => new ActionRowBuilder<ButtonBuilder>().addComponents(
  new ButtonBuilder().setCustomId('find').setLabel('Find a page').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId('random').setLabel('Random page').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('game').setLabel('Get the game').setStyle(ButtonStyle.Success),
);
const findForm = () => new ModalBuilder().setCustomId('find').setTitle('Find a page').addLabelComponents(
  new LabelBuilder().setLabel('Page name').setDescription('Part of the name is enough. Leave it empty for the biggest pages.')
    .setTextInputComponent(new TextInputBuilder().setCustomId('name').setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(false)));
const ids = (rows: readonly { components: readonly { customId?: string | null }[] }[]) => rows.flatMap((r) => r.components.map((c) => c.customId)).join();
const SLOW = 1_500;

export function definitions() {
  const base = (name: string, description: string) => {
    const c = new SlashCommandBuilder().setName(name).setDescription(description).setContexts(InteractionContextType.Guild);
    return FOR_MANAGERS.has(name) ? c.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild) : c;
  };
  const page = (c: SlashCommandBuilder, option: string, description: string) => c.addStringOption((o) => o.setName(option).setDescription(description).setRequired(true).setAutocomplete(true));
  const categories = base('categories', 'Choose which categories are listed and joinable');
  for (const [sub, text] of [['add', 'Add a category'], ['remove', 'Stop listing a category'], ['set', 'Choose the category new pages go in']] as const) {
    categories.addSubcommand((s) => s.setName(sub).setDescription(text).addStringOption((o) => o.setName('name').setDescription('The category').setRequired(true).setAutocomplete(true)));
  }
  categories.addSubcommand((s) => s.setName('list').setDescription('Show the listed categories'));
  return [
    page(base('join', 'Join a page'), 'name', 'The page to join'),
    page(base('leave', 'Leave a page'), 'name', 'The page to leave'),
    page(base('portal', 'Post a portal to a page, so others can join it'), 'name', 'The page'),
    base('create', 'Create a page').addStringOption((o) => o.setName('name').setDescription('The name of your page').setRequired(true).setMaxLength(100)),
    page(base('assign', 'Let someone manage a page'), 'page', 'The page').addUserOption((o) => o.setName('user').setDescription('Who should manage it').setRequired(true)),
    categories,
    base('gui', 'Post the search results here').addStringOption((o) => o.setName('message_url').setDescription('A link to one of my messages to use instead')),
    base('info', 'About this bot'),
  ].map((c) => c.toJSON());
}
const toChannel = (c: GuildBasedChannel): Channel => ({
  id: c.id, name: c.name, kind: kindOf(c.type), parentId: c.parentId, position: 'rawPosition' in c ? c.rawPosition : 0, createdAt: c.createdTimestamp ?? 0,
  overwrites: 'permissionOverwrites' in c ? c.permissionOverwrites.cache.map((o) => ({ id: o.id, member: o.type === OverwriteType.Member, allow: o.allow.bitfield, deny: o.deny.bitfield })) : [],
});

export class Live {
  readonly client = new Client({ intents: [GatewayIntentBits.Guilds], allowedMentions: { parse: [] } });
  readonly #config: Config;
  readonly #settings: SettingsFile;
  readonly #search: Search;
  readonly #commands: Commands;
  readonly refresh = calmly(() => this.#updateSearch());

  constructor(config: Config, settings: SettingsFile, search: Search) {
    this.#config = config; this.#settings = settings; this.#search = search;
    this.#commands = new Commands(this.#actions(), settings);
    this.client.on(Events.ClientReady, () => void this.#ready());
    this.client.on(Events.Error, (e) => console.log('Discord error:', e.message));
    for (const e of [Events.ChannelCreate, Events.ChannelDelete] as const) this.client.on(e, (c) => { if (!c.isDMBased() && c.guildId === config.serverId) this.refresh(); });
    this.client.on(Events.ChannelUpdate, (_, c) => { if (!c.isDMBased() && c.guildId === config.serverId) this.refresh(); });
    this.client.on(Events.InteractionCreate, (i) => {
      if (i.isAutocomplete()) {
        const list = i.guildId === config.serverId && this.client.isReady() ? this.#commands.suggest(i.commandName, i.options.getSubcommand(false) ?? undefined, i.options.getFocused(), i.user.id) : [];
        i.respond(list).catch((e: Error) => console.log(`Could not send suggestions for /${i.commandName}:`, e.message));
      } else if (i.isChatInputCommand()) void this.#answer(i, i.commandName);
      else if (i.isButton()) {
        if (i.customId.startsWith('join_')) void this.#answer(i, 'button');
        else if (i.customId === 'random' || i.customId === ANOTHER) void this.#answer(i, 'random');
        else if (i.customId === 'game') void this.#answer(i, 'game');
        else if (i.customId === 'find') i.showModal(findForm()).catch((e: Error) => console.log('Could not open the search form:', e.message));
      } else if (i.isModalSubmit() && i.customId === 'find') void this.#answer(i, 'find');
      else if (i.isStringSelectMenu() && i.customId === 'pick') void this.#answer(i, 'button');
    });
  }
  async connect(token: string) { await this.client.login(token); }
  get #guild(): Guild {
    const g = this.client.guilds.cache.get(this.#config.serverId);
    if (!g?.available) throw new Error('The Hypnospace server isn\'t available right now.');
    return g;
  }
  async #ready() {
    console.log(`Online as ${this.client.user!.username}.`);
    try { await this.client.application!.commands.set(definitions()); console.log('Commands are up to date.'); } catch (e) { console.log('Could not update the commands:', (e as Error).message); }
    this.refresh();
    // Posts don't tell the bot anything, so this is how a page someone starts using comes back to the list.
    setInterval(this.refresh, 60 * 60_000);
  }

  async #answer(i: Used, command: string) {
    const inPlace = i.isButton() && i.customId === ANOTHER;
    // Discord gives 3 seconds to respond, so a slow command says it's working on it.
    let waiting: Promise<unknown> | undefined;
    const timer = setTimeout(() => { waiting = (inPlace ? i.deferUpdate() : i.deferReply({ flags: PRIVATE.has(command) ? MessageFlags.Ephemeral : undefined })).catch(() => {}); }, SLOW);
    let reply: Reply;
    try {
      reply = i.guildId === this.#config.serverId ? await this.#commands.run(this.#call(i, command)) : { text: '> This bot only works in the Hypnospace server.', hidden: true };
    } catch (e) {
      console.log(`/${command} failed:`, (e as Error).message);
      reply = { text: '> Sorry, that didn\'t work. Try again in a minute.', hidden: true };
    }
    clearTimeout(timer);
    console.log(`/${command} ${reply.hidden && !reply.refresh ? 'answered privately' : 'done'}`);
    try {
      if (waiting) { await waiting; await i.editReply(this.#message(reply)); }
      else if (inPlace) await i.update(this.#message(reply));
      else await i.reply({ ...this.#message(reply), flags: reply.hidden ? MessageFlags.Ephemeral : undefined });
    } catch (e) { console.log(`Could not answer /${command}:`, (e as Error).message); }
    if (reply.refresh) this.refresh();
  }
  #call(i: Used, command: string): Call {
    const options: Call['options'] = {};
    if (i.isButton()) options.name = i.customId.slice('join_'.length);
    else if (i.isStringSelectMenu()) options.name = i.values[0];
    else if (i.isModalSubmit()) options.name = i.fields.getTextInputValue('name');
    else for (const o of i.options.data.flatMap((x) => x.options ?? [x])) if (o.value !== undefined) options[o.name] = String(o.value);
    const roles = (i.member as GuildMember | null)?.roles;
    return {
      command, sub: i.isChatInputCommand() ? i.options.getSubcommand(false) ?? undefined : undefined, options, serverId: i.guildId!, channelId: i.channelId ?? '',
      user: { id: i.user.id, name: i.user.displayName, roles: roles && 'cache' in roles ? roles.cache.map((r) => r.name) : [], serverManager: i.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false },
    };
  }
  #message(r: Reply) {
    const embed = new EmbedBuilder().setColor(COLOR);
    if (r.title) embed.setTitle(r.title);
    if (r.body) embed.setDescription(r.body);
    if (r.footer) embed.setFooter({ text: r.footer });
    if (r.picture) embed.setThumbnail(`${this.#config.baseUrl}/professor.gif`);
    const row = new ActionRowBuilder<ButtonBuilder>();
    if (r.button) row.addComponents(new ButtonBuilder().setLabel(r.button.label).setCustomId(`join_${r.button.pageId}`).setStyle(ButtonStyle.Primary));
    if (r.another) row.addComponents(new ButtonBuilder().setLabel('Another one').setCustomId(ANOTHER).setStyle(ButtonStyle.Secondary));
    for (const l of r.links ?? []) row.addComponents(new ButtonBuilder().setLabel(l.label).setURL(l.url).setStyle(ButtonStyle.Link));
    const menu = new ActionRowBuilder<StringSelectMenuBuilder>();
    if (r.choices) menu.addComponents(new StringSelectMenuBuilder().setCustomId('pick').setPlaceholder('Choose a page').addOptions(r.choices.map((c) => ({ label: c.name, value: c.value }))));
    return { content: r.text ?? '', embeds: r.title || r.body ? [embed] : [], components: [...(row.components.length ? [row] : []), ...(r.choices ? [menu] : [])] };
  }

  #text(id: string): TextChannel {
    const c = this.#guild.channels.cache.get(id);
    if (!c || !('permissionOverwrites' in c) || !c.isTextBased()) throw new Error(`Channel ${id} isn't there anymore.`);
    return c as TextChannel;
  }
  #actions(): Actions {
    return {
      hides: (page) => this.#search.empty.hides(page),
      channels: () => [...this.#guild.channels.cache.values()].filter((c) => !c.isThread()).map(toChannel),
      setViewer: async (page, user, on) => { await this.#text(page).permissionOverwrites.edit(user, { ViewChannel: on ? true : null }, { type: OverwriteType.Member }); },
      makeManager: async (page, user) => { await this.#text(page).permissionOverwrites.edit(user, { ViewChannel: true, SendMessages: true, ManageChannels: true, ManageMessages: true }, { type: OverwriteType.Member }); },
      createPage: async (name, parent, owner) => toChannel(await this.#guild.channels.create({
        name, parent, type: ChannelType.GuildText,
        permissionOverwrites: [{ id: this.#guild.id, type: OverwriteType.Role, deny: VIEW | SEND }, { id: owner, type: OverwriteType.Member, allow: OWNER }],
      })),
      createCategory: async (name, after) => {
        const like = after ? this.#guild.channels.cache.get(after.id) : undefined;
        // Discord puts the newer of two channels with one position second, so this lands right below the last one.
        return toChannel(await this.#guild.channels.create({ name, type: ChannelType.GuildCategory, position: after?.position, permissionOverwrites: like && 'permissionOverwrites' in like ? like.permissionOverwrites.cache : undefined }));
      },
      welcome: async (page, owner, reply) => { await this.#text(page).send({ ...this.#message(reply), content: `<@${owner}>, over here!`, allowedMentions: { users: [owner] } }); },
      postSearch: async (channel) => (await this.#text(channel).send('> Getting the search results ready...')).id,
      isMine: async (channel, message) => { try { return (await this.#text(channel).messages.fetch(message)).author.id === this.client.user!.id; } catch { return false; } },
    };
  }

  /** The message chosen with /gui, or the newest search message of the bot's own in #search-engine. */
  async #searchMessage(): Promise<Message | undefined> {
    const saved = this.#settings.value.search;
    if (saved) try { return await this.#text(saved.channelId).messages.fetch(saved.messageId); } catch (e) { console.log('The chosen search message can\'t be read, looking for another:', (e as Error).message); }
    const channel = this.#guild.channels.cache.find((c) => c.name === 'search-engine' && c.type === ChannelType.GuildText) as TextChannel | undefined;
    return (await channel?.messages.fetch({ limit: 100 }))?.find((m) => m.author.id === this.client.user!.id && m.content.includes(`/gui/${this.#config.serverId}/`));
  }
  async #updateSearch() {
    const text = await this.#search.draw(this.#actions().channels(), this.#settings.value), message = await this.#searchMessage();
    if (!message) return console.log('There is no search message to update. Use /gui to post one.');
    const buttons = searchButtons(), shown = ids(message.components as unknown as Parameters<typeof ids>[0]);
    if (message.content !== text || shown !== 'find,random,game') { await message.edit({ content: text, components: [buttons] }); console.log('Updated the search results.'); }
  }
}
