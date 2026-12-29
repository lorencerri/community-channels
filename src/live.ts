import {
  ChannelType, Client, Events, GatewayIntentBits, MessageFlags, Options, PermissionFlagsBits,
  type AutocompleteInteraction, type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember, type Interaction, type Message, type ModalSubmitInteraction, type StringSelectMenuInteraction, type TextChannel,
} from 'discord.js';
import { DiscordActions } from './actions.ts';
import { Commands, IN_PLACE, PRIVATE } from './commands.ts';
import type { Config } from './config.ts';
import { definitions, editForm, findForm, makeForm, searchButtons } from './definitions.ts';
import { toMessage } from './message.ts';
import { listedPages } from './pages.ts';
import { CLOSE, Popups } from './popups.ts';
import { no, type Call, type Reply } from './reply.ts';
import { calmly, type Search } from './search.ts';
import type { SettingsFile } from './settings.ts';
import type { Studio } from './studio.ts';

type Used = ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction | StringSelectMenuInteraction;
type Opener = ChatInputCommandInteraction | ButtonInteraction;
/** Discord gives 3 seconds to respond, so a command slower than this says it's working on it. */
const SLOW = 1_500, DAY = 86_400_000;
/** How long a private reply stays. Discord only lets the bot remove one within 15 minutes. */
const FADE = 3 * 60_000;
/** What the part of a button's id before the page id does. */
const BUTTONS: Record<string, string> = { join: 'button', random: 'random', random_another: 'another', game: 'game', hide: 'hide', show: 'show', popup_claim: 'claim' };
const OPENS = new Set(['find', 'make', 'edit']);
const ONLY_HERE = no('This bot only works in the Hypnospace server.');
/** "random_another_123" is the button "random_another" for page 123. */
const parts = (customId: string) => { const m = customId.match(/^(.*?)(?:_(\d+))?$/)!; return { name: m[1]!, page: m[2] }; };
const customIds = (rows: readonly { components: readonly { customId?: string | null }[] }[]) => rows.flatMap((r) => r.components.map((c) => c.customId)).join();
const SEARCH_BUTTONS = searchButtons().toJSON().components.map((c) => ('custom_id' in c ? c.custom_id : '')).join();

/** The connection to Discord: who used what, and what they get back. */
export class Live {
  readonly client: Client;
  readonly #popups = new Popups();
  readonly #config: Config;
  readonly #settings: SettingsFile;
  readonly #search: Search;
  readonly #studio: Pick<Studio, 'card'>;
  readonly #actions: DiscordActions;
  readonly #commands: Commands;
  /** Private replies on screen, with the timer that takes each away. */
  readonly #fading = new Map<string, NodeJS.Timeout>();
  readonly refresh = calmly(() => this.#updateSearch());

  constructor(config: Config, settings: SettingsFile, search: Search, studio: Pick<Studio, 'card'>, readsText = false) {
    this.client = new Client({
      // Asking for message text without the switch in Discord's settings would keep the bot from connecting at all.
      intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, ...(readsText ? [GatewayIntentBits.MessageContent] : [])], allowedMentions: { parse: [] },
      // Messages are looked at once and never kept.
      makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 0 }),
      // Discord allows two renames in 10 minutes. Say so, instead of leaving someone waiting for the third.
      rest: { rejectOnRateLimit: (d) => d.method === 'PATCH' && d.route === '/channels/:id' && d.timeToReset > 5_000 },
    });
    this.#config = config; this.#settings = settings; this.#search = search; this.#studio = studio;
    this.#actions = new DiscordActions(this.client, config.serverId, config.baseUrl);
    this.#commands = new Commands(this.#actions, settings);
    this.client.on(Events.ClientReady, () => void this.#ready());
    this.client.on(Events.Error, (e) => console.log('Discord error:', e.message));
    for (const e of [Events.ChannelCreate, Events.ChannelDelete] as const) this.client.on(e, (c) => { if (!c.isDMBased() && c.guildId === config.serverId) this.refresh(); });
    this.client.on(Events.ChannelUpdate, (_, c) => { if (!c.isDMBased() && c.guildId === config.serverId) this.refresh(); });
    this.client.on(Events.InteractionCreate, (i) => this.#route(i));
    this.client.on(Events.MessageCreate, (m) => void this.#overhear(m));
  }
  async connect(token: string) { await this.client.login(token); }
  /** Takes pop-ups off the screen before the bot stops, so none are left behind. */
  async close() { await this.#actions.closeAll(); await this.client.destroy(); }
  async #ready() {
    console.log(`Online as ${this.client.user!.username}.`);
    try { await this.client.application!.commands.set(definitions()); console.log('Commands are up to date.'); } catch (e) { console.log('Could not update the commands:', (e as Error).message); }
    this.refresh();
    // Keeps the member count on the banner fresh when no page changes for a while.
    setInterval(() => this.refresh(), DAY).unref();
  }

  #route(i: Interaction) {
    if (i.isAutocomplete()) return this.#suggest(i);
    if (i.isChatInputCommand()) return void (OPENS.has(i.commandName) ? this.#open(i, i.commandName) : this.#answer(i, i.commandName));
    if (i.isStringSelectMenu()) return void (i.customId === 'pick' && this.#answer(i, 'button'));
    if (i.isModalSubmit()) { const { name } = parts(i.customId); return void (OPENS.has(name) && this.#answer(i, name)); }
    if (!i.isButton()) return;
    if (i.customId === CLOSE) return void this.#closePopup(i);
    const { name } = parts(i.customId), command = BUTTONS[name];
    if (OPENS.has(name)) void this.#open(i, name); else if (command) void this.#answer(i, command);
  }
  /** Now and then, what someone says sets off a pop-up. */
  async #overhear(m: Message) {
    if (m.guildId !== this.#config.serverId || m.author.bot || m.system || m.webhookId) return;
    try {
      const channels = this.#actions.channels(), s = this.#settings.value;
      if (!this.#popups.allowedIn(m.channelId, channels, s)) return;
      const kind = this.#popups.pick(m.channelId, m.content);
      if (!kind) return;
      await this.#actions.popUp(m.channelId, this.#popups.make(kind, m.member?.displayName ?? m.author.displayName, listedPages(channels, s).length));
      console.log(`Pop-up shown: ${kind}`);
    } catch (e) { console.log('Could not show a pop-up:', (e as Error).message); }
  }
  async #closePopup(i: ButtonInteraction) {
    try { await i.deferUpdate(); await this.#actions.closePopup(i.message); } catch (e) { console.log('Could not close a pop-up:', (e as Error).message); }
  }
  #suggest(i: AutocompleteInteraction) {
    const list = i.guildId === this.#config.serverId && this.client.isReady() ? this.#commands.suggest(i.commandName, i.options.getSubcommand(false) ?? undefined, i.options.getFocused(), i.user.id) : [];
    i.respond(list).catch((e: Error) => console.log(`Could not send suggestions for /${i.commandName}:`, e.message));
  }
  /** Shows a form, or says why it can't. */
  async #open(i: Opener, command: string) {
    try {
      if (i.guildId !== this.#config.serverId) return void await i.reply({ ...toMessage(ONLY_HERE, this.#config.baseUrl), flags: MessageFlags.Ephemeral });
      const form = command === 'find' ? findForm() : this.#form(this.#call(i, command));
      if ('data' in form) await i.showModal(form);
      else this.#fade(i, (await i.reply({ ...toMessage(form, this.#config.baseUrl), flags: MessageFlags.Ephemeral, withResponse: true }))?.resource?.message);
      console.log(`/${command} ${'data' in form ? 'opened a form' : 'answered privately'}`);
    } catch (e) { console.log(`Could not open the ${command} form:`, (e as Error).message); }
  }
  #form(c: Call) {
    if (c.command === 'make') return this.#commands.making.refusal(c) ?? makeForm();
    const page = this.#commands.making.editForm(c);
    return 'pageId' in page ? editForm(page) : page;
  }

  async #answer(i: Used, command: string) {
    const inPlace = IN_PLACE.has(command) && i.isButton(), base = this.#config.baseUrl;
    let waiting: Promise<unknown> | undefined;
    const timer = setTimeout(() => { waiting = (inPlace ? i.deferUpdate() : i.deferReply({ flags: PRIVATE.has(command) ? MessageFlags.Ephemeral : undefined })).catch(() => {}); }, SLOW);
    let reply: Reply;
    try {
      reply = i.guildId === this.#config.serverId ? await this.#commands.run(this.#call(i, command)) : ONLY_HERE;
    } catch (e) {
      console.log(`/${command} failed:`, (e as Error).message);
      reply = no('Sorry, that didn\'t work. Try again in a minute.');
    }
    const message = toMessage(reply, base, reply.card ? await this.#studio.card(reply.card) : null);
    clearTimeout(timer);
    console.log(`/${command} ${reply.hidden && !reply.refresh ? 'answered privately' : 'done'}`);
    try {
      // An older card has to be let go of, or it would stay next to the new one.
      if (inPlace && reply.replaces) { if (waiting) { await waiting; await i.editReply({ ...message, attachments: [] }); } else await i.update({ ...message, attachments: [] }); this.#fade(i, i.message); }
      else if (waiting) { await waiting; if (inPlace) { const extra = await i.followUp({ ...message, flags: MessageFlags.Ephemeral }); this.#fade(i, extra, extra.id); } else this.#fade(i, await i.editReply(message)); }
      else this.#fade(i, (await i.reply({ ...message, flags: reply.hidden ? MessageFlags.Ephemeral : undefined, withResponse: true }))?.resource?.message);
    } catch (e) { console.log(`Could not answer /${command}:`, (e as Error).message); }
    if (reply.refresh) this.refresh();
  }
  /** Takes a private reply away after a while. Messages everyone can see always stay. Changing a reply starts its time over. */
  #fade(i: Used, message: Pick<Message, 'id' | 'flags'> | null | undefined, which = '@original') {
    if (!message?.flags?.has(MessageFlags.Ephemeral)) return;
    clearTimeout(this.#fading.get(message.id));
    this.#fading.set(message.id, setTimeout(() => {
      this.#fading.delete(message.id);
      // It's often gone already, because the person dismissed it or restarted Discord.
      i.deleteReply(which).catch((e: Error & { code?: unknown }) => { if (e.code !== 10008) console.log('Could not take a private reply away:', e.message); });
    }, FADE).unref());
  }
  #call(i: Used, command: string): Call {
    const options: Call['options'] = {};
    if (i.isChatInputCommand()) for (const o of i.options.data.flatMap((x) => x.options ?? [x])) { if (o.value !== undefined) options[o.name] = String(o.value); }
    else if (i.isStringSelectMenu()) options.name = i.values[0];
    else if (i.isButton()) options.name = options.page = parts(i.customId).page;
    else {
      options.page = parts(i.customId).page; options.name = i.fields.getTextInputValue('name');
      if (command === 'edit') options.topic = i.fields.getTextInputValue('topic');
    }
    const member = i.member as GuildMember | null, roles = member?.roles, can = (p: bigint) => i.memberPermissions?.has(p) ?? false, serverManager = can(PermissionFlagsBits.ManageGuild);
    return {
      command, sub: i.isChatInputCommand() ? i.options.getSubcommand(false) ?? undefined : undefined, options, serverId: i.guildId!, channelId: i.channelId ?? '',
      user: {
        id: i.user.id, name: i.user.displayName, roles: roles && 'cache' in roles ? roles.cache.map((r) => r.name) : [],
        serverManager, moderator: serverManager || can(PermissionFlagsBits.ManageMessages), joinedAt: member && 'joinedTimestamp' in member ? member.joinedTimestamp : null,
      },
    };
  }

  /** The message chosen with /gui, or the newest search message of the bot's own in #search-engine. */
  async #searchMessage(): Promise<Message | undefined> {
    const saved = this.#settings.value.search;
    if (saved) try { return await this.#actions.text(saved.channelId).messages.fetch(saved.messageId); } catch (e) { console.log('The chosen search message can\'t be read, looking for another:', (e as Error).message); }
    const channel = this.#actions.guild.channels.cache.find((c) => c.name === 'search-engine' && c.type === ChannelType.GuildText) as TextChannel | undefined;
    return (await channel?.messages.fetch({ limit: 100 }))?.find((m) => m.author.id === this.client.user!.id && m.content.includes(`/gui/${this.#config.serverId}/`));
  }
  async #memberCount(): Promise<number> {
    const guild = this.#actions.guild;
    try { return (await this.client.guilds.fetch({ guild: guild.id, withCounts: true, force: true })).approximateMemberCount ?? guild.memberCount; } catch { return guild.memberCount; }
  }
  async #updateSearch() {
    const text = await this.#search.draw(this.#actions.channels(), this.#settings.value, await this.#memberCount()), message = await this.#searchMessage();
    if (!message) return console.log('There is no search message to update. Use /gui to post one.');
    const shown = customIds(message.components as unknown as Parameters<typeof customIds>[0]);
    if (message.content !== text || shown !== SEARCH_BUTTONS) { await message.edit({ content: text, components: [searchButtons()] }); console.log('Updated the search results.'); }
  }
}
