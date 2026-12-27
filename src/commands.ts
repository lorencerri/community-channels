import { allPages, canSee, categoryForNewPage, findPage, joinablePages, listedPages, madeAt, managers, pageCategories, pickWeighted, suggest, viewers, type Channel, type Settings } from './pages.ts';
import { Making } from './making.ts';
import { claimed } from './popups.ts';
import { joinButton, link, members, no, plain, type Call, type Reply } from './reply.ts';

/** What the commands may do on Discord. There is no way to delete anything here. */
export interface Actions {
  channels(): Channel[];
  /** Lets someone see a page, or stops letting them. Their other permissions there stay. */
  setViewer(pageId: string, userId: string, on: boolean): Promise<void>;
  makeManager(pageId: string, userId: string): Promise<void>;
  createPage(name: string, categoryId: string, ownerId: string): Promise<Channel>;
  /** Gives an unnamed, ownerless page a name and an owner. */
  takeOverPage(pageId: string, name: string, ownerId: string): Promise<Channel>;
  /** Whether no person ever posted in a page. */
  nobodyPosted(pageId: string): Promise<boolean>;
  editPage(pageId: string, change: { name?: string; topic?: string }): Promise<Channel>;
  createCategory(name: string, after: Channel | null): Promise<Channel>;
  /** Greets a new page's owner. The only message that pings anyone. */
  welcome(pageId: string, ownerId: string, reply: Reply): Promise<void>;
  tellModerators(reply: Reply): Promise<void>;
  /** Posts a new search results message and gives back its id. */
  postSearch(channelId: string): Promise<string>;
  /** Whether a message exists and is the bot's own, so it can be edited. */
  isMine(channelId: string, messageId: string): Promise<boolean>;
}
export interface Store { readonly value: Settings; save(change: Partial<Settings>): void }
/** Commands whose slow replies are only shown to the person who used them. */
export const PRIVATE = new Set(['leave', 'gui', 'categories', 'assign', 'button', 'find', 'random', 'game', 'make', 'edit', 'claim']);
/** Buttons that change the message they're on. */
export const IN_PLACE = new Set(['another', 'hide', 'show']);
export const FOR_MANAGERS = new Set(['gui', 'categories', 'assign']);
/** Where the developers sell the game. */
const STORES = [
  { label: 'Steam', url: 'https://store.steampowered.com/app/844590/' },
  { label: 'iPhone and iPad', url: 'https://apps.apple.com/app/id6742747659' },
  { label: 'Android', url: 'https://play.google.com/store/apps/details?id=com.tendershoot.hypnospaceoutlaw' },
];
export class Commands {
  readonly making: Making;
  readonly #do: Actions;
  readonly #store: Store;
  constructor(actions: Actions, store: Store) { this.#do = actions; this.#store = store; this.making = new Making(actions, store); }

  async run(c: Call): Promise<Reply> {
    if (FOR_MANAGERS.has(c.command) && !c.user.serverManager) return no('That command is for people who can manage the server.');
    switch (c.command) {
      case 'join': return this.#withPage(c.options.name, (p) => this.#join(p, c));
      case 'button': return this.#withPage(c.options.name, (p) => this.#button(p, c));
      case 'leave': return this.#withPage(c.options.name, (p) => this.#leave(p, c), true);
      case 'portal': return this.#withPage(c.options.name, (p) => this.#portal(p, c));
      case 'create': case 'make': return this.making.make(c);
      case 'edit': return this.making.edit(c);
      case 'hide': case 'show': return this.making.setListed(c, c.command === 'show');
      case 'assign': return this.#withPage(c.options.page, (p) => this.#assign(p, c.options.user!), true);
      case 'categories': return this.#categories(c);
      case 'gui': return this.#gui(c);
      case 'find': return this.#find(c.options.name ?? '');
      case 'random': case 'another': return this.#random(c);
      case 'game': return { title: 'Get Hypnospace Outlaw', body: 'Patrol the Hypnospace of 1999 for yourself.', links: STORES, hidden: true };
      case 'claim': return claimed(c.user.name);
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
    const pages = command === 'leave' ? allPages(channels, s).filter((p) => canSee(p, userId)) : command === 'edit' ? this.making.managedBy(userId) : command === 'assign' ? allPages(channels, s) : joinablePages(channels, s);
    return suggest(pages, typed);
  }

  async #withPage(query: string | undefined, use: (p: Channel) => Promise<Reply> | Reply, offListToo = false): Promise<Reply> {
    const found = findPage((offListToo ? allPages : joinablePages)(this.#do.channels(), this.#store.value), query ?? '');
    if (found === 'none') return no('Sorry, I couldn\'t find that page. Start typing its name and pick it from the list.');
    if (found === 'several') return no('More than one page has that name. Pick the one you want from the list that shows while you type.');
    return use(found);
  }
  #find(typed: string): Reply {
    const choices = suggest(listedPages(this.#do.channels(), this.#store.value), typed);
    if (!choices.length) return no(`No page has "${plain(typed.trim().slice(0, 100))}" in its name. Try fewer letters.`);
    return { text: typed.trim() ? '> Pick a page to join:' : '> These pages have the most members. Pick one to join:', choices, hidden: true };
  }
  #card(p: Channel, count = viewers(p)) { return { name: p.name, members: count, since: madeAt(p, this.#store.value) }; }
  #about(p: Channel, count = viewers(p)) { return `${members(count)} and was created <t:${Math.floor(madeAt(p, this.#store.value) / 1000)}:R>`; }
  /** A named page this person isn't on yet. Popular pages come up more often. */
  #random(c: Call): Reply {
    const pages = listedPages(this.#do.channels(), this.#store.value).filter((p) => !canSee(p, c.user.id));
    // "Another one" shows a different page, unless it was the last one.
    const others = pages.filter((p) => p.id !== c.options.name), p = pickWeighted(others.length ? others : pages, Math.random());
    if (!p) return { ...no('You\'re already on every page there is!'), replaces: true };
    return { title: `#${plain(p.name)}`, body: `This page has ${this.#about(p)}.`, picture: true, card: this.#card(p), buttons: [joinButton(p), { label: 'Another one', id: `random_another_${p.id}`, quiet: true }], hidden: true, replaces: true };
  }
  async #join(p: Channel, c: Call): Promise<Reply> {
    if (canSee(p, c.user.id)) return { text: `> You're already on ${link(p)}.`, hidden: true };
    const count = viewers(p) + 1;
    await this.#do.setViewer(p.id, c.user.id, true);
    return { title: 'Page Joined!', body: `You were added to <#${p.id}>! This page has ${this.#about(p, count)}.`, picture: true, card: this.#card(p, count), buttons: [joinButton(p, 'Follow')] };
  }
  async #button(p: Channel, c: Call): Promise<Reply> {
    if (canSee(p, c.user.id)) return no(`You're already on <#${p.id}>.`);
    const card = this.#card(p, viewers(p) + 1);
    await this.#do.setViewer(p.id, c.user.id, true);
    return { ...no(`Successfully added you to ${link(p)}`), card };
  }
  async #leave(p: Channel, c: Call): Promise<Reply> {
    if (!canSee(p, c.user.id)) return no('You\'re not on that page.');
    await this.#do.setViewer(p.id, c.user.id, false);
    return no(`Successfully removed you from **#${plain(p.name)}**`);
  }
  #portal(p: Channel, c: Call): Reply {
    return { title: 'A Portal Was Created!', body: `**#${plain(p.name)}** has ${this.#about(p)}.`, footer: `Portal created by ${c.user.name}.`, picture: true, card: this.#card(p), buttons: [joinButton(p)] };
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
    return { picture: true, body: 'Community Channels is an open-source Discord bot created by **@lorencerri** for the Hypnospace Discord server.\n\n`/join` a page, `/leave` it, or open a `/portal` to it for others. Everyone can `/create` their own.\n\n[Source code](https://github.com/lorencerri/community-channels)' };
  }
}
