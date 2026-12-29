import { allPages, categoryForNewPage, COMMUNITY, findPage, isUnnamed, managers, pageCategories, SERVER_ROOM, sparePages, viewers, type Channel } from './pages.ts';
import type { Actions, Store } from './commands.ts';
import { joinButton, link, no, plain, type Call, type Reply } from './reply.ts';

/** Making pages, changing their name or description, and taking them off the list. */
const DAYS_IN_SERVER = 7, DAY = 86_400_000;
/** Channels kept free for the people who run the server. */
const KEEP_FREE = 20;
const TWO_PAGES = new Set(['Editor', 'Creator']);
export interface EditForm { pageId: string; name: string; topic: string }

const asChannelName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-');
const badName = (name: string) => {
  if (!name || name.length > 100) return no('Please give a page name of up to 100 characters.');
  return asChannelName(name) === 'webpage' ? no('Pages called "webpage" aren\'t listed. Pick a name of your own!') : null;
};
/** Turns the two refusals people can do something about into an answer. Anything else is a real failure. */
function explain(e: unknown): Reply {
  const { code, message, timeToReset } = e as { code?: unknown; message?: string; timeToReset?: number };
  if (timeToReset) return no(`Discord only lets a page change twice every 10 minutes. You can try again <t:${Math.ceil((Date.now() + timeToReset) / 1000)}:R>.`);
  if (code === 50035 && /\bname\b/.test(message ?? '')) return no('Discord didn\'t accept that name. Please try a different one.');
  throw e;
}
const quietly = (what: string, work: Promise<unknown>) => work.catch((e: unknown) => console.log(`Could not ${what}:`, (e as Error).message));

export class Making {
  readonly #do: Actions;
  readonly #store: Store;
  #queue: Promise<unknown> = Promise.resolve();
  /** Unnamed pages that turned out to have posts, so they aren't checked again. */
  readonly #used = new Set<string>();
  constructor(actions: Actions, store: Store) { this.#do = actions; this.#store = store; }

  /** One at a time, so two people can't both take the last space or the same empty page, and nobody gets past their limit. */
  #inTurn(work: () => Promise<Reply>): Promise<Reply> {
    const next = this.#queue.then(work, work);
    this.#queue = next.catch(() => {});
    return next;
  }
  #spare() { return sparePages(this.#do.channels(), this.#store.value).filter((p) => !this.#used.has(p.id)); }
  #hasRoom() { return this.#do.channels().length < SERVER_ROOM - KEEP_FREE; }
  managedBy(userId: string) { return allPages(this.#do.channels(), this.#store.value).filter((p) => managers(p).includes(userId)); }

  /** Why someone can't make a page, or null when they can. Checked before asking for a name, and again when making it. */
  refusal({ user }: Call): Reply | null {
    const mine = this.managedBy(user.id), limit = user.serverManager || user.roles.some((r) => TWO_PAGES.has(r)) ? 2 : 1;
    if (mine.length >= limit) {
      return { ...no(`You already have ${mine.length === 1 ? 'a page' : `${mine.length} pages`}: ${mine.slice(0, 10).map(link).join(', ')}`), buttons: mine.slice(0, 5).map((p) => ({ label: `Edit ${p.name}`.slice(0, 80), id: `edit_${p.id}`, quiet: true })) };
    }
    // The people who run the server don't have to wait, and the last spaces are kept for them.
    if (user.serverManager) return null;
    const ready = (user.joinedAt ?? Date.now()) + DAYS_IN_SERVER * DAY;
    if (ready > Date.now()) return no(`You can make a page after ${DAYS_IN_SERVER} days in the server. For you that's <t:${Math.ceil(ready / 1000)}:R>.`);
    return this.#hasRoom() || this.#spare().length ? null : no('There\'s no room for new pages right now, sorry!');
  }
  make(c: Call): Promise<Reply> { return this.#inTurn(() => this.#make(c).catch(explain)); }

  async #make(c: Call): Promise<Reply> {
    const name = (c.options.name ?? '').trim(), refused = badName(name) ?? this.refusal(c);
    if (refused) return refused;
    const page = await this.#takeOver(name, c.user.id) ?? await this.#add(name, c);
    if (!page) return no('There\'s no room for new pages right now, sorry!');
    // The page exists by now, so nothing after this may look like a failed page.
    const s = this.#store.value;
    try { this.#store.save({ made: { ...s.made, [page.id]: Date.now() } }); } catch (e) { console.log('Could not note when the page was made:', (e as Error).message); }
    const already = viewers(page) - 1;
    await Promise.all([
      quietly('post the welcome message', this.#do.welcome(page.id, c.user.id, {
        title: `Hello ${c.user.name}!`, picture: true, footer: 'And remember, Merchantsoft is always watching!', buttons: [{ label: 'Edit page', id: `edit_${page.id}` }],
        body: `I'm **Professor Helper**, let me introduce you to your new page in the wonderful world of **Hypnospace**!\n\n${already > 0 ? `${already === 1 ? 'One person is' : `${already} people are`} already here, and others can join` : 'Currently, you\'re the only person here. Others can join'} with \`/join ${page.name}\`, or through a \`/portal\` in another channel!\n\nOnly you can post here, and you can remove messages. To change the page's name or description, use the button below or \`/edit\`.\n\nEnjoy!\n- Professor Helper`,
      })),
      quietly('tell the moderators', this.#do.tellModerators(this.#notice(page, 'New page', c.user.id))),
    ]);
    if (c.command === 'make') return { ...no(`Your page is ready: ${link(page)}`), refresh: true };
    return { text: `> Created page **#${plain(page.name)}**`, buttons: [joinButton(page)], refresh: true };
  }
  /** Gives someone an unnamed page nobody ever used. */
  async #takeOver(name: string, owner: string): Promise<Channel | null> {
    for (const p of this.#spare()) {
      let unused = false;
      try { unused = await this.#do.nobodyPosted(p.id); if (!unused) this.#used.add(p.id); } catch (e) { console.log(`Could not check whether #${p.name} is empty:`, (e as Error).message); }
      if (unused) return this.#do.takeOverPage(p.id, name, owner);
    }
    return null;
  }
  async #add(name: string, c: Call): Promise<Channel | null> {
    if (!c.user.serverManager && !this.#hasRoom()) return null;
    const channels = this.#do.channels(), s = this.#store.value;
    if (channels.length >= SERVER_ROOM) return null;
    let category = categoryForNewPage(channels, s);
    if (!category) {
      const last = pageCategories(channels, s).filter((x) => x.name.toLowerCase() === COMMUNITY.toLowerCase()).at(-1) ?? null;
      category = await this.#do.createCategory(COMMUNITY, last);
    }
    return this.#do.createPage(name, category.id, c.user.id);
  }

  #mayEdit(p: Channel, { user }: Call) { return user.serverManager || managers(p).includes(user.id); }
  /** The page to show in the edit form: the one named, the one they're in, or the only one they have. */
  editForm(c: Call): EditForm | Reply {
    const pages = allPages(this.#do.channels(), this.#store.value), mine = this.managedBy(c.user.id), may = (p: Channel) => this.#mayEdit(p, c);
    let page: Channel | undefined;
    if (c.options.page) {
      const found = findPage(pages, c.options.page);
      if (typeof found === 'string') return no('Sorry, I couldn\'t find that page. Pick it from the list that shows while you type.');
      if (!may(found)) return no('Only the page\'s owner can change it.');
      page = found;
    } else page = pages.find((p) => p.id === c.channelId && may(p)) ?? (mine.length === 1 ? mine[0] : undefined);
    if (page) return { pageId: page.id, name: page.name, topic: page.topic ?? '' };
    return mine.length ? no('You have more than one page. Pick one with the `page` option.') : no('You don\'t have a page yet. Use `/create` to make one!');
  }
  async edit(c: Call): Promise<Reply> {
    const page = allPages(this.#do.channels(), this.#store.value).find((p) => p.id === c.options.page);
    if (!page) return no('That page isn\'t there anymore.');
    if (!this.#mayEdit(page, c)) return no('Only the page\'s owner can change it.');
    const name = (c.options.name ?? '').trim(), topic = (c.options.topic ?? '').trim(), renamed = asChannelName(name) !== page.name, described = topic !== (page.topic ?? '').trim();
    if (!renamed && !described) return no('Nothing changed.');
    const refused = renamed ? badName(name) : null;
    if (refused) return refused;
    const before = page.name;
    let now: Channel;
    try { now = await this.#do.editPage(page.id, { ...(renamed && { name }), ...(described && { topic }) }); } catch (e) { return explain(e); }
    if (renamed) await quietly('tell the moderators', this.#do.tellModerators(this.#notice(now, `Page renamed from #${plain(before)}`, c.user.id)));
    return { ...no(`Saved! ${link(now)} is up to date.`), refresh: true };
  }

  /** What moderators see about a page, with a button that takes it off the list or puts it back. */
  #notice(page: Channel, title: string, by: string, listed = true): Reply {
    return {
      title, body: `**#${plain(page.name)}** (${link(page)})\nBy <@${by}>`,
      buttons: [listed ? { label: 'Take off the list', id: `hide_${page.id}`, quiet: true } : { label: 'Put back on the list', id: `show_${page.id}` }],
    };
  }
  setListed(c: Call, listed: boolean): Reply {
    if (!c.user.moderator) return no('Only moderators can do that.');
    const page = allPages(this.#do.channels(), this.#store.value).find((p) => p.id === c.options.page);
    if (!page) return no('That page isn\'t there anymore.');
    const others = this.#store.value.hidden.filter((id) => id !== page.id);
    this.#store.save({ hidden: listed ? others : [...others, page.id] });
    const title = listed ? 'Back on the list' : 'Taken off the list';
    return { ...this.#notice(page, title, c.user.id, listed), ...(!listed && { footer: 'Nobody new can find or join it. The channel and the people on it stay.' }), replaces: true, refresh: true };
  }
}
