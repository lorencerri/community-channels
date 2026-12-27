import { ChannelType, OverwriteType, type Client, type Guild, type GuildBasedChannel, type TextChannel } from 'discord.js';
import type { Actions } from './commands.ts';
import { toMessage } from './message.ts';
import { OWNER, SEND, VIEW, type Channel } from './pages.ts';
import { kindOf } from './rest.ts';

/** Everything the bot does on Discord. Nothing here deletes anything. */
const MODERATORS = 'moderator-only';
const toChannel = (c: GuildBasedChannel): Channel => ({
  id: c.id, name: c.name, kind: kindOf(c.type), parentId: c.parentId, position: 'rawPosition' in c ? c.rawPosition : 0, createdAt: c.createdTimestamp ?? 0, topic: 'topic' in c ? c.topic : null,
  overwrites: 'permissionOverwrites' in c ? c.permissionOverwrites.cache.map((o) => ({ id: o.id, member: o.type === OverwriteType.Member, allow: o.allow.bitfield, deny: o.deny.bitfield })) : [],
});

export class DiscordActions implements Actions {
  readonly #client: Client;
  readonly #serverId: string;
  readonly #baseUrl: string;
  constructor(client: Client, serverId: string, baseUrl: string) { this.#client = client; this.#serverId = serverId; this.#baseUrl = baseUrl; }

  get guild(): Guild {
    const g = this.#client.guilds.cache.get(this.#serverId);
    if (!g?.available) throw new Error('The Hypnospace server isn\'t available right now.');
    return g;
  }
  text(id: string): TextChannel {
    const c = this.guild.channels.cache.get(id);
    if (!c || !('permissionOverwrites' in c) || !c.isTextBased()) throw new Error(`Channel ${id} isn't there anymore.`);
    return c as TextChannel;
  }
  channels() { return [...this.guild.channels.cache.values()].filter((c) => !c.isThread()).map(toChannel); }
  async setViewer(page: string, user: string, on: boolean) { await this.text(page).permissionOverwrites.edit(user, { ViewChannel: on ? true : null }, { type: OverwriteType.Member }); }
  async makeManager(page: string, user: string) { await this.text(page).permissionOverwrites.edit(user, { ViewChannel: true, SendMessages: true, ManageMessages: true }, { type: OverwriteType.Member }); }
  async createPage(name: string, parent: string, owner: string) {
    return toChannel(await this.guild.channels.create({
      name, parent, type: ChannelType.GuildText,
      permissionOverwrites: [{ id: this.guild.id, type: OverwriteType.Role, deny: VIEW | SEND }, { id: owner, type: OverwriteType.Member, allow: OWNER }],
    }));
  }
  /** Name and owner change together, so a page can't end up with only one of them. Everyone already on it stays. */
  async takeOverPage(page: string, name: string, owner: string) {
    const c = this.text(page), others = c.permissionOverwrites.cache.filter((o) => o.id !== owner).map((o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }));
    return toChannel(await c.edit({ name, permissionOverwrites: [...others, { id: owner, type: OverwriteType.Member, allow: OWNER }] }));
  }
  async nobodyPosted(page: string) {
    const recent = await this.text(page).messages.fetch({ limit: 100, cache: false });
    return recent.size < 100 && recent.every((m) => m.author.bot);
  }
  async editPage(page: string, change: { name?: string; topic?: string }) { return toChannel(await this.text(page).edit(change)); }
  async createCategory(name: string, after: Channel | null) {
    const like = after ? this.guild.channels.cache.get(after.id) : undefined;
    // Discord puts the newer of two channels with one position second, so this lands right below the last one.
    return toChannel(await this.guild.channels.create({ name, type: ChannelType.GuildCategory, position: after?.position, permissionOverwrites: like && 'permissionOverwrites' in like ? like.permissionOverwrites.cache : undefined }));
  }
  async welcome(page: string, owner: string, reply: Parameters<Actions['welcome']>[2]) { await this.text(page).send({ ...toMessage(reply, this.#baseUrl), content: `<@${owner}>, over here!`, allowedMentions: { users: [owner] } }); }
  async tellModerators(reply: Parameters<Actions['tellModerators']>[0]) {
    // Only a channel that's closed to everyone else will do.
    const c = this.guild.channels.cache.find((x) => x.name === MODERATORS && x.type === ChannelType.GuildText && Boolean((x.permissionOverwrites.cache.get(this.guild.id)?.deny.bitfield ?? 0n) & VIEW));
    if (!c) throw new Error(`There is no private #${MODERATORS} channel.`);
    await this.text(c.id).send(toMessage(reply, this.#baseUrl));
  }
  async postSearch(channel: string) { return (await this.text(channel).send('> Getting the search results ready...')).id; }
  async isMine(channel: string, message: string) { try { return (await this.text(channel).messages.fetch(message)).author.id === this.#client.user!.id; } catch { return false; } }
}
