import { listing } from './listing.ts';
import type { EmptyPages } from './empty.ts';
import { allPages, type Channel, type Settings } from './pages.ts';
import { fingerprint, render } from './render.ts';
import type { Web } from './web.ts';

/** Keeps the pictures, and the message that shows them, in step with the server. */
export class Search {
  #drawn = '';
  readonly #web: Web;
  readonly #base: string;
  readonly empty: EmptyPages;
  constructor(web: Web, base: string, serverId: string, empty: EmptyPages) { this.empty = empty; this.#web = web; this.#base = `${base}/gui/${serverId}`; }
  /** Draws again only when something on the pictures changed. Gives back the message text. */
  async draw(channels: Channel[], s: Settings): Promise<string> {
    await this.empty.check(allPages(channels, s));
    const lines = listing(channels, s, (p) => this.empty.hides(p)), mark = fingerprint(lines);
    if (mark !== this.#drawn) { this.#web.pictures = await render(lines); this.#drawn = mark; }
    // The mark is in the address so Discord fetches a changed picture again.
    return this.#web.pictures.map((_, i) => `${this.#base}/${i}.png?r=${mark}`).join(' ');
  }
}

/** Runs a job soon after it's asked for, never twice at once, and at most once per gap. */
export function calmly(job: () => Promise<void>, wait = 5_000, gap = 30_000): () => void {
  let timer: NodeJS.Timeout | undefined, running = false, again = false, last = 0;
  const go = async () => {
    timer = undefined; running = true; last = Date.now();
    try { await job(); } catch (e) { console.log('Could not update the search results:', (e as Error).message); }
    running = false;
    if (again) { again = false; ask(); }
  };
  const ask = () => {
    if (running) { again = true; return; }
    timer ??= setTimeout(() => void go(), Math.max(wait, last + gap - Date.now()));
  };
  return ask;
}
