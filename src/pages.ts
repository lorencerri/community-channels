/** Works out pages, viewers and managers from the server's channels. No Discord calls. */
export const VIEW = 1n << 10n, SEND = 1n << 11n, MANAGE_CHANNEL = 1n << 4n, MANAGE_MESSAGES = 1n << 13n;
export const OWNER = VIEW | SEND | MANAGE_CHANNEL | MANAGE_MESSAGES;
export const COMMUNITY = 'Hypnospace Community';
/** Discord's limit on channels in one category. */
export const CATEGORY_ROOM = 50;
const PAGE_CATEGORIES = new Set([COMMUNITY.toLowerCase(), 'the-cafe', 'goodtime-valley', 'hypnospace-central']);

export interface Overwrite { id: string; member: boolean; allow: bigint; deny: bigint }
export interface Channel { id: string; name: string; kind: 'category' | 'text' | 'other'; parentId: string | null; position: number; createdAt: number; overwrites: Overwrite[] }
export interface Settings { added: string[]; removed: string[]; active: string | null; search: { channelId: string; messageId: string } | null }

const byPosition = (a: Channel, b: Channel) => a.position - b.position || a.createdAt - b.createdAt;

/** Only these categories are ever listed or joinable. The server has hidden ones that must stay hidden. */
export function pageCategories(channels: Channel[], s: Settings): Channel[] {
  return channels.filter((c) => c.kind === 'category' && !s.removed.includes(c.id) && (s.added.includes(c.id) || PAGE_CATEGORIES.has(c.name.toLowerCase())))
    // Same order as the 2022 search results: by first letter, last first.
    .sort((a, b) => b.name.charCodeAt(0) - a.name.charCodeAt(0) || byPosition(a, b));
}
export const pagesIn = (channels: Channel[], category: Channel) => channels.filter((c) => c.kind === 'text' && c.parentId === category.id).sort(byPosition);
export const allPages = (channels: Channel[], s: Settings) => pageCategories(channels, s).flatMap((c) => pagesIn(channels, c));
/** Pages kept the name "webpage" until their maker chose one. */
export const isUnnamed = (p: Channel) => p.name.toLowerCase() === 'webpage';
/** What the search results show. Unnamed pages are left out, but /join still finds them. */
export const listedPages = (channels: Channel[], s: Settings) => allPages(channels, s).filter((p) => !isUnnamed(p));

export const viewers = (page: Channel) => page.overwrites.filter((o) => o.member && o.allow & VIEW).length;
/** Pages made before 2022 gave their maker Manage Messages. Later ones also gave Manage Channel. */
export const managers = (page: Channel) => page.overwrites.filter((o) => o.member && o.allow & (MANAGE_CHANNEL | MANAGE_MESSAGES)).map((o) => o.id);
export const canSee = (page: Channel, userId: string) => page.overwrites.some((o) => o.member && o.id === userId && Boolean(o.allow & VIEW));

/** Finds a page by id (what the suggestions send) or by a name someone typed out themselves. */
export function findPage(pages: Channel[], query: string): Channel | 'none' | 'several' {
  const q = query.trim(), byId = pages.find((p) => p.id === q);
  if (byId) return byId;
  const name = q.replace(/^#/, '').toLowerCase().replace(/\s+/g, '-'), hits = pages.filter((p) => p.name.toLowerCase() === name);
  return hits.length === 1 ? hits[0]! : hits.length ? 'several' : 'none';
}

/** Up to 25 suggestions. Names that start with the text come first, then the most popular. */
export function suggest(pages: Channel[], query: string): { name: string; value: string }[] {
  const q = query.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');
  return pages.filter((p) => p.name.toLowerCase().includes(q))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || viewers(b) - viewers(a))
    .slice(0, 25)
    .map((p) => { const n = viewers(p), tail = ` (${n} ${n === 1 ? 'member' : 'members'})`; return { name: p.name.slice(0, 100 - tail.length) + tail, value: p.id }; });
}

/** Where the next page goes, or null when every community category is full. */
export function categoryForNewPage(channels: Channel[], s: Settings): Channel | null {
  const room = (c: Channel) => channels.filter((x) => x.parentId === c.id).length < CATEGORY_ROOM, cats = pageCategories(channels, s);
  const chosen = cats.find((c) => c.id === s.active);
  if (chosen && room(chosen)) return chosen;
  return cats.filter((c) => c.name.toLowerCase() === COMMUNITY.toLowerCase() && room(c)).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}
