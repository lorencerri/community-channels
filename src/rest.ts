import { ApplicationFlags, REST, Routes } from 'discord.js';
import type { Channel } from './pages.ts';

interface Raw { id: string; name?: string; type: number; topic?: string | null; parent_id?: string | null; position?: number; permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] }
export const createdAt = (id: string) => Number(BigInt(id) >> 22n) + 1420070400000;
export const kindOf = (type: number): Channel['kind'] => (type === 4 ? 'category' : type === 0 || type === 5 ? 'text' : 'other');

/** Reads the server without connecting, so the bot doesn't show as online. */
export async function readChannels(token: string, serverId: string): Promise<Channel[]> {
  const raw = await new REST({ timeout: 20_000 }).setToken(token).get(Routes.guildChannels(serverId)) as Raw[];
  return raw.map((c) => ({
    id: c.id, name: c.name ?? '', kind: kindOf(c.type), parentId: c.parent_id ?? null, position: c.position ?? 0, createdAt: createdAt(c.id), topic: c.topic ?? null,
    overwrites: (c.permission_overwrites ?? []).map((o) => ({ id: o.id, member: o.type === 1, allow: BigInt(o.allow), deny: BigInt(o.deny) })),
  }));
}
export async function readMemberCount(token: string, serverId: string): Promise<number> {
  return (await new REST({ timeout: 20_000 }).setToken(token).get(Routes.guild(serverId), { query: new URLSearchParams({ with_counts: 'true' }) }) as { approximate_member_count?: number }).approximate_member_count ?? 0;
}
/** Whether "Message Content Intent" is switched on for the bot in Discord's developer settings. */
export async function mayReadText(token: string): Promise<boolean> {
  const { flags = 0 } = await new REST({ timeout: 20_000 }).setToken(token).get(Routes.currentApplication()) as { flags?: number };
  return Boolean(flags & (ApplicationFlags.GatewayMessageContent | ApplicationFlags.GatewayMessageContentLimited));
}
