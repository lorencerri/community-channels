import { Worker } from 'node:worker_threads';
import type { BannerFacts, CardFacts } from './animate.ts';
import type { Answer, Ask, Jobs } from './draw-thread.ts';
import type { Line } from './listing.ts';

/** Someone is waiting for a card, so it's better to answer without one than late. */
const MOST_CARDS = 4, CARD_WAIT = 6_000;
interface Waiting { ok: (v: Answer['drawn']) => void; no: (e: Error) => void }

/** Hands drawing to another thread. */
export class Studio {
  #worker: Worker | undefined;
  #next = 0;
  #cards = 0;
  readonly #waiting = new Map<number, Waiting>();

  #start(): Worker {
    const w = new Worker(new URL('./draw-thread.ts', import.meta.url));
    const stop = (e: Error) => {
      if (this.#worker !== w) return;
      this.#worker = undefined;
      for (const x of this.#waiting.values()) x.no(e);
      this.#waiting.clear();
    };
    w.on('message', ({ id, drawn, error }: Answer) => {
      const x = this.#waiting.get(id);
      this.#waiting.delete(id);
      if (!this.#waiting.size) w.unref();
      if (error) x?.no(new Error(error)); else x?.ok(drawn);
    });
    w.on('error', stop);
    w.on('exit', () => stop(new Error('The drawing thread stopped.')));
    return this.#worker = w;
  }
  #ask(kind: keyof Jobs, input: unknown): Promise<Answer['drawn']> {
    const w = this.#worker ?? this.#start(), id = this.#next++;
    w.ref();
    return new Promise((ok, no) => { this.#waiting.set(id, { ok, no }); w.postMessage({ id, kind, input } satisfies Ask); });
  }
  async banner(facts: BannerFacts): Promise<Buffer> { return Buffer.from(await this.#ask('banner', facts) as Uint8Array); }
  async list(lines: Line[]): Promise<Buffer[]> { return (await this.#ask('list', lines) as Uint8Array[]).map((x) => Buffer.from(x)); }
  /** A page's card, or null when it can't be ready in time. */
  async card(facts: CardFacts): Promise<Buffer | null> {
    if (this.#cards >= MOST_CARDS) return null;
    this.#cards++;
    let timer: NodeJS.Timeout | undefined;
    const drawn = this.#ask('card', facts).finally(() => { this.#cards--; });
    try {
      const late = new Promise<null>((ok) => { timer = setTimeout(() => ok(null), CARD_WAIT); }), first = await Promise.race([drawn, late]);
      if (!first) console.log('A page card took too long, so it was left out.');
      return first ? Buffer.from(first as Uint8Array) : null;
    } catch (e) { console.log('Could not draw a page card:', (e as Error).message); return null; } finally { clearTimeout(timer); drawn.catch(() => {}); }
  }
}
