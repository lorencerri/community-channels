import type { Channel } from './pages.ts';

/** The name pages got before 2022 until their maker chose one. */
export const isUnnamed = (p: Channel) => p.name.toLowerCase() === 'webpage';
const AGAIN = 60 * 60_000;

/** Knows which unnamed pages nobody has ever posted in, so the search results can leave them out. */
export class EmptyPages {
  readonly #used = new Set<string>();
  readonly #checked = new Map<string, number>();
  readonly #hasPosts: (pageId: string) => Promise<boolean>;
  readonly #now: () => number;
  constructor(hasPosts: (pageId: string) => Promise<boolean>, now: () => number = Date.now) { this.#hasPosts = hasPosts; this.#now = now; }
  /** Looks at each unnamed page at most once an hour, and never again once someone has posted. */
  async check(pages: Channel[]) {
    const due = pages.filter((p) => isUnnamed(p) && !this.#used.has(p.id) && this.#now() - (this.#checked.get(p.id) ?? -Infinity) >= AGAIN);
    await Promise.all(due.map(async (p) => {
      try {
        if (await this.#hasPosts(p.id)) { this.#used.add(p.id); this.#checked.delete(p.id); } else this.#checked.set(p.id, this.#now());
      } catch (e) { console.log(`Could not look for posts in page ${p.id}, so it stays as it was:`, (e as Error).message); }
    }));
  }
  /** False when unsure, so a page is never hidden by mistake. */
  hides(p: Channel) { return isUnnamed(p) && this.#checked.has(p.id); }
}
