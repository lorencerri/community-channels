import { isUnnamed } from './empty.ts';
import { allPages, canSee, categoryForNewPage, COMMUNITY, findPage, managers, pageCategories, suggest, viewers, type Channel, type Settings } from './pages.ts';

/** What the commands may do on Discord. There is no way to delete anything. */
export interface Actions {
  channels(): Channel[];
  /** Whether the search results leave this page out. It can still be joined with /join. */
  hides(page: Channel): boolean;
  /** Lets someone see a page, or stops letting them. Their other permissions there stay. */
  setViewer(pageId: string, userId: string, on: boolean): Promise<void>;
  makeManager(pageId: string, userId: string): Promise<void>;
  createPage(name: string, categoryId: string, ownerId: string): Promise<Channel>;
  createCategory(name: string, after: Channel | null): Promise<Channel>;
  /** Greets a new page's owner. The only message that pings anyone. */
  welcome(pageId: string, ownerId: string, reply: Reply): Promise<void>;
  /** Posts a new search results message and gives back its id. */
  postSearch(channelId: string): Promise<string>;
  /** Whether a message exists and is the bot's own, so it can be edited. */
  isMine(channelId: string, messageId: string): Promise<boolean>;
}
export interface Store { readonly value: Settings; save(change: Partial<Settings>): void }
export interface Call { command: string; sub?: string; options: Record<string, string | undefined>; user: { id: string; name: string; roles: string[]; serverManager: boolean }; serverId: string; channelId: string }
export interface Reply { text?: string; title?: string; body?: string; footer?: string; picture?: boolean; button?: { label: string; pageId: string }; another?: boolean; choices?: { name: string; value: string }[]; links?: { label: string; url: string }[]; hidden?: boolean; refresh?: boolean }

const PAGE_LIMIT = 2;
/** Commands whose slow replies are only shown to the person who used them. */
export const PRIVATE = new Set(['leave', 'gui', 'categories', 'assign', 'button', 'find', 'random', 'game']);
export const FOR_MANAGERS = new Set(['gui', 'categories', 'assign']);
/** Where the developers sell the game. */
const STORES = [
  { label: 'Steam', url: 'https://store.steampowered.com/app/844590/' },
  { label: 'iPhone and iPad', url: 'https://apps.apple.com/app/id6742747659' },
  { label: 'Android', url: 'https://play.google.com/store/apps/details?id=com.tendershoot.hypnospaceoutlaw' },
];
const no = (text: string): Reply => ({ text: `> ${text}`, hidden: true });
const members = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'member' : 'members'}`;
const made = (p: Channel) => `<t:${Math.floor(p.createdAt / 1000)}:R>`;
const plain = (s: string) => s.replace(/[\\*_`~|<>[\]()#@]/g, '\\$&');

export class Commands {
  readonly #do: Actions;
  readonly #store: Store;
  #creating: Promise<unknown> = Promise.resolve();
  constructor(actions: Actions, store: Store) { this.#do = actions; this.#store = store; }

  async run(c: Call): Promise<Reply> {
    if (FOR_MANAGERS.has(c.command) && !c.user.serverManager) return no('That command is for people who can manage the server.');
    switch (c.command) {
      case 'join': return this.#withPage(c.options.name, (p) => this.#join(p, c));
      case 'button': return this.#withPage(c.options.name, (p) => this.#button(p, c));
      case 'leave': return this.#withPage(c.options.name, (p) => this.#leave(p, c));
      case 'portal': return this.#withPage(c.options.name, (p) => this.#portal(p, c));
      case 'create': return this.#inTurn(() => this.#create(c));
      case 'assign': return this.#withPage(c.options.page, (p) => this.#assign(p, c.options.user!));
      case 'categories': return this.#categories(c);
      case 'gui': return this.#gui(c);
      case 'find': return this.#find(c.options.name ?? '');
      case 'random': return this.#random(c);
      case 'game': return { title: 'Get Hypnospace Outlaw', body: 'Patrol the Hypnospace of 1999 for yourself.', links: STORES, hidden: true };
      case 'info': return this.#info();
      default: return no('That command isn\'t part of this bot anymore.');
    }
  }
  suggest(command: string, sub: string | undefined, typed: string, userId: string): { name: string; value: string }[] {
    const channels = this.#do.channels(), s = this.#store.value;
    if (command === 'categories') {
      const listed = pageCategories(channels, s), pool = sub === 'add' ? channels.filter((c) => c.kind === 'category' && !listed.includes(c)) : listed;
      return pool.filter((c) => c.name.toLowerCase().includes(typed.trim().toLowerCase())).slice(0, 25)
        .map((c) => { const n = channels.filter((x) => x.parentId === c.id).length; return { name: `${c.name.slice(0, 70)} (${n} ${n === 1 ? 'channel' : 'channels'})`, value: c.id }; });
    }
    const pages = allPages(channels, s);
    return suggest(command === 'leave' ? pages.filter((p) => canSee(p, userId)) : pages, typed);
  }

  /** One at a time, so two people can't both take the last space in a category or go past their limit. */
  #inTurn(work: () => Promise<Reply>): Promise<Reply> {
    const next = this.#creating.then(work, work);
    this.#creating = next.catch(() => {});
    return next;
  }
  async #withPage(query: string | undefined, use: (p: Channel) => Promise<Reply> | Reply): Promise<Reply> {
    const found = findPage(allPages(this.#do.channels(), this.#store.value), query ?? '');
    if (found === 'none') return no('Sorry, I couldn\'t find that page. Start typing its name and pick it from the list.');
    if (found === 'several') return no('More than one page has that name. Pick the one you want from the list that shows while you type.');
    return use(found);
  }
  #find(typed: string): Reply {
    const choices = suggest(allPages(this.#do.channels(), this.#store.value).filter((p) => !this.#do.hides(p)), typed);
    if (!choices.length) return no(`No page has "${plain(typed.trim().slice(0, 100))}" in its name. Try fewer letters.`);
    return { text: typed.trim() ? '> Pick a page to join:' : '> These pages have the most members. Pick one to join:', choices, hidden: true };
  }
  /** A named page this person isn't on yet. */
  #random(c: Call): Reply {
    const pages = allPages(this.#do.channels(), this.#store.value).filter((p) => !isUnnamed(p) && !canSee(p, c.user.id));
    const p = pages[Math.floor(Math.random() * pages.length)];
    if (!p) return no('You\'re already on every page there is!');
    return { title: `#${plain(p.name)}`, body: `This page has ${members(viewers(p))} and was created ${made(p)}.`, picture: true, button: { label: 'Join Page', pageId: p.id }, another: true, hidden: true };
  }
  async #join(p: Channel, c: Call): Promise<Reply> {
    const button = { label: 'Follow', pageId: p.id };
    if (canSee(p, c.user.id)) return { text: `> You're already on <#${p.id}>.`, hidden: true };
    const count = viewers(p) + 1;
    await this.#do.setViewer(p.id, c.user.id, true);
    return { title: 'Page Joined!', body: `You were added to <#${p.id}>! This page has ${members(count)} and was created ${made(p)}.`, picture: true, button };
  }
  async #button(p: Channel, c: Call): Promise<Reply> {
    if (canSee(p, c.user.id)) return no(`You're already on <#${p.id}>.`);
    await this.#do.setViewer(p.id, c.user.id, true);
    return no(`Successfully added you to <#${p.id}>`);
  }
  async #leave(p: Channel, c: Call): Promise<Reply> {
    if (!canSee(p, c.user.id)) return no('You\'re not on that page.');
    await this.#do.setViewer(p.id, c.user.id, false);
    return no(`Successfully removed you from **#${plain(p.name)}**`);
  }
  #portal(p: Channel, c: Call): Reply {
    return { title: 'A Portal Was Created!', body: `**#${plain(p.name)}** has ${members(viewers(p))} and was created ${made(p)}.`, footer: `Portal created by ${c.user.name}.`, picture: true, button: { label: 'Join Page', pageId: p.id } };
  }
  async #create(c: Call): Promise<Reply> {
    const name = (c.options.name ?? '').trim();
    if (!name || name.length > 100) return no('Please give a page name of up to 100 characters.');
    if (!c.user.serverManager && !c.user.roles.some((r) => r === 'Editor' || r === 'Creator')) return no('Sorry, you need the Editor or Creator role to create pages.');
    const channels = this.#do.channels(), s = this.#store.value;
    const mine = allPages(channels, s).filter((p) => managers(p).includes(c.user.id));
    if (mine.length >= PAGE_LIMIT && !c.user.serverManager) return no(`Sorry, you're already managing ${mine.length} pages: ${mine.slice(0, 10).map((p) => `<#${p.id}>`).join(', ')}`);
    let category = categoryForNewPage(channels, s);
    if (!category) {
      const last = pageCategories(channels, s).filter((x) => x.name.toLowerCase() === COMMUNITY.toLowerCase()).at(-1) ?? null;
      category = await this.#do.createCategory(COMMUNITY, last);
    }
    const page = await this.#do.createPage(name, category.id, c.user.id);
    const reply: Reply = { text: `> Created page **#${plain(page.name)}**`, button: { label: 'Join Page', pageId: page.id }, refresh: true };
    // The page exists by now, so a failed greeting shouldn't look like a failed page.
    await this.#do.welcome(page.id, c.user.id, {
      title: `Hello ${c.user.name}!`, picture: true, footer: 'And remember, Merchantsoft is always watching!',
      body: `I'm **Professor Helper**, let me introduce you to your new page in the wonderful world of **Hypnospace**!\n\nCurrently, you're the only person here. Others can join you with \`/join ${page.name}\`, or through a \`/portal\` in another channel!\n\nLastly, while you have full permissions to manage this page and send messages, others can only view it.\n\nEnjoy!\n- Professor Helper`,
    }).catch((e: unknown) => console.log('Could not post the welcome message:', (e as Error).message));
    return reply;
  }
  async #assign(p: Channel, userId: string): Promise<Reply> {
    await this.#do.makeManager(p.id, userId);
    const others = managers(p).filter((id) => id !== userId);
    return { ...no(`<@${userId}> can now manage <#${p.id}>.${others.length ? ` So can ${others.map((id) => `<@${id}>`).join(', ')}.` : ''}`), refresh: true };
  }
  #categories(c: Call): Reply {
    const channels = this.#do.channels(), s = this.#store.value, listed = pageCategories(channels, s), next = categoryForNewPage(channels, s);
    if (c.sub === 'list') {
      const rows = listed.map((x) => `${plain(x.name)}: ${channels.filter((y) => y.parentId === x.id).length} of 50${x.id === next?.id ? ' (new pages go here)' : ''}`);
      return { title: 'Categories', body: rows.join('\n') || 'No categories set.', hidden: true };
    }
    const id = c.options.name ?? '', target = channels.find((x) => x.id === id && x.kind === 'category'), on = listed.some((x) => x.id === id);
    if (!target) return no('Pick a category from the list that shows while you type.');
    const name = `**${plain(target.name)}**`;
    if (c.sub === 'add') {
      if (on) return no(`${name} is already added.`);
      this.#store.save({ added: [...s.added, id], removed: s.removed.filter((x) => x !== id) });
      return { ...no(`${name} is added. Its channels are now listed, and anyone can join them.`), refresh: true };
    }
    if (!on) return no(`${name} hasn't been added yet.`);
    if (c.sub === 'remove') {
      this.#store.save({ added: s.added.filter((x) => x !== id), removed: [...new Set([...s.removed, id])], active: s.active === id ? null : s.active });
      return { ...no(`${name} is no longer listed. The category and its channels are still there.`), refresh: true };
    }
    this.#store.save({ active: id });
    return no(`New pages now go in ${name} until it's full.`);
  }
  async #gui(c: Call): Promise<Reply> {
    const url = c.options.message_url;
    if (!url) {
      this.#store.save({ search: { channelId: c.channelId, messageId: await this.#do.postSearch(c.channelId) } });
      return { ...no('Posted the search results here. This is the message I\'ll keep up to date.'), refresh: true };
    }
    const m = url.trim().match(/^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)$/);
    if (!m || m[1] !== c.serverId) return no('That isn\'t a link to a message in this server.');
    if (!(await this.#do.isMine(m[2]!, m[3]!))) return no('I can only take over one of my own messages.');
    this.#store.save({ search: { channelId: m[2]!, messageId: m[3]! } });
    return { ...no('I\'ll keep that message up to date.'), refresh: true };
  }
  #info(): Reply {
    return { picture: true, body: 'Community Channels is an open-source Discord bot created by **@lorencerri** for the Hypnospace Discord server.\n\n`/join` a page, `/leave` it, or open a `/portal` to it for others. Editors can `/create` their own.\n\n[Source code](https://github.com/lorencerri/community-channels)' };
  }
}
