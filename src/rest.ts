import { REST, Routes } from 'discord.js';
import { managers, MANAGE_CHANNEL, OWNER, type Channel, type Settings, allPages } from './pages.ts';

interface Raw { id: string; name?: string; type: number; parent_id?: string | null; position?: number; permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] }
export const createdAt = (id: string) => Number(BigInt(id) >> 22n) + 1420070400000;
export const kindOf = (type: number): Channel['kind'] => (type === 4 ? 'category' : type === 0 || type === 5 ? 'text' : 'other');

/** Reads the server without connecting, so the bot doesn't show as online. */
export async function readChannels(token: string, serverId: string): Promise<Channel[]> {
  const raw = await new REST({ timeout: 20_000 }).setToken(token).get(Routes.guildChannels(serverId)) as Raw[];
  return raw.map((c) => ({
    id: c.id, name: c.name ?? '', kind: kindOf(c.type), parentId: c.parent_id ?? null, position: c.position ?? 0, createdAt: createdAt(c.id),
    overwrites: (c.permission_overwrites ?? []).map((o) => ({ id: o.id, member: o.type === 1, allow: BigInt(o.allow), deny: BigInt(o.deny) })),
  }));
}
/** Whether a person, not a bot, has posted in a page. The words themselves aren't used. */
export const hasPosts = (token: string) => {
  const rest = new REST({ timeout: 20_000 }).setToken(token);
  return async (pageId: string) => ((await rest.get(Routes.channelMessages(pageId), { query: new URLSearchParams({ limit: '100' }) })) as { author: { bot?: boolean }; webhook_id?: string }[])
    .some((m) => !m.author.bot && !m.webhook_id);
};
/** Managers from before 2022, who can't rename their page or change its topic yet. */
export const olderManagers = (channels: Channel[], s: Settings) => allPages(channels, s).flatMap((page) =>
  page.overwrites.filter((o) => managers(page).includes(o.id) && !(o.allow & MANAGE_CHANNEL)).map((entry) => ({ page, entry })));
export async function upgrade(token: string, page: Channel, entry: Channel['overwrites'][number]) {
  await new REST({ timeout: 20_000 }).setToken(token).put(Routes.channelPermission(page.id, entry.id), { body: { type: 1, allow: String(entry.allow | OWNER), deny: String(entry.deny & ~OWNER) } });
}
