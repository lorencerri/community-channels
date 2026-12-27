import type { BannerFacts } from './animate.ts';
import { listing } from './listing.ts';
import { listedPages, newestPage, type Channel, type Settings } from './pages.ts';
import { fingerprint } from './render.ts';
import type { Studio } from './studio.ts';
import type { Web } from './web.ts';

/** Keeps the banner, the pictures and the message that shows them in step with the server. */
export class Search {
  #drawn = '';
  #banner = '';
  readonly #web: Web;
  readonly #base: string;
  readonly #studio: Pick<Studio, 'banner' | 'list'>;
  constructor(web: Web, base: string, serverId: string, studio: Pick<Studio, 'banner' | 'list'>) { this.#web = web; this.#base = `${base}/gui/${serverId}`; this.#studio = studio; }
  /** Draws again only when something on the pictures changed. Gives back the message text. */
  async draw(channels: Channel[], s: Settings, members: number): Promise<string> {
    const lines = listing(channels, s), mark = fingerprint(lines);
    if (mark !== this.#drawn) { this.#web.pictures = await this.#studio.list(lines); this.#drawn = mark; }
    const facts: BannerFacts = { pages: listedPages(channels, s).length, newest: newestPage(channels, s)?.name ?? null, members }, sign = fingerprint(facts);
    // The list matters more, so a banner that can't be drawn is left as it was.
    if (sign !== this.#banner) try { this.#web.banner = await this.#studio.banner(facts); this.#banner = sign; } catch (e) { console.log('Could not draw the banner:', (e as Error).message); }
    // The mark is in the address so Discord fetches a changed picture again.
    return [...(this.#web.banner ? [`banner.gif?r=${this.#banner}`] : []), ...this.#web.pictures.map((_, i) => `${i}.png?r=${mark}`)].map((x) => `${this.#base}/${x}`).join(' ');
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
