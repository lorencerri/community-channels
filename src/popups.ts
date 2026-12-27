import { joinablePages, type Channel, type Settings } from './pages.ts';
import { plain, type Reply } from './reply.ts';

/** Fake ads and Professor Helper, who pop up while people chat. Both were in the 2018 bot. Decides when and what, without Discord. */
export type Kind = 'ad' | 'help' | 'surprise';
export interface Popup { reply: Reply; file: string; alt: string; seconds: number }

/** Besides the community pages, pop-ups only show up here. */
const CHAT = 'hypnospace-chat';
/** At most one pop-up per channel in this time. */
const QUIET = 10 * 60_000;
/** Professor Helper drops by unasked about once in this many messages. */
const SURPRISE = 200;
const WORDS = ['penis', 'enlarge', 'traffic', 'data', 'money', 'purchase', 'satisfied', 'apply', 'celebrity', 'claim', 'credit', 'offshore', 'valium', 'viagra', 'warranty', 'xanax', 'drugs'];
const whole = (words: string) => `(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`;
const FLAGGED = new RegExp(`${whole(WORDS.join('|'))}|\\$\\s?\\d`, 'iu'), ASKING = new RegExp(whole('help'), 'iu');
const ADS = [
  { file: 'ad-cruise.gif', alt: 'You are a winner! Click here to claim your free cruise!' },
  { file: 'ad-y2k.gif', alt: 'Year 2000 Survival Kit. Everything you need to keep you, your property, and your family safe!' },
  { file: 'ad-katie.gif', alt: 'Katie\'s Kuddly Kat Korner' },
];
export const CLOSE = 'popup_close';

export class Popups {
  readonly #last = new Map<string, number>();
  #ad = -1;
  readonly #random: () => number;
  readonly #now: () => number;
  constructor(random: () => number = Math.random, now: () => number = Date.now) { this.#random = random; this.#now = now; }

  allowedIn(channelId: string, channels: Channel[], s: Settings) {
    return channels.some((c) => c.id === channelId && c.kind === 'text' && c.name === CHAT) || joinablePages(channels, s).some((p) => p.id === channelId);
  }
  /** What a message sets off, if anything. Links, emoji and mentions don't count as words. */
  pick(channelId: string, message: string): Kind | null {
    if (this.#now() - (this.#last.get(channelId) ?? -QUIET) < QUIET) return null;
    const text = message.replace(/https?:\/\/\S+|<[^>\s]+>/g, ' ');
    const kind = FLAGGED.test(text) ? 'ad' : ASKING.test(text) ? 'help' : this.#random() < 1 / SURPRISE ? 'surprise' : null;
    if (kind) this.#last.set(channelId, this.#now());
    return kind;
  }
  make(kind: Kind, name: string, pages: number): Popup {
    if (kind === 'ad') {
      // Never the same ad twice in a row.
      const others = ADS.map((_, i) => i).filter((i) => i !== this.#ad);
      this.#ad = others[Math.floor(this.#random() * others.length)]!;
      return { ...ADS[this.#ad]!, seconds: 30, reply: { text: '**Advertisement**', buttons: [{ label: 'Claim now', id: 'popup_claim' }, { label: '✕', id: CLOSE, quiet: true }] } };
    }
    const surprises = [
      `Oh, hello ${plain(name)}! Don't mind me, just passing through. Have you seen all ${pages} pages yet?`,
      `Psst, ${plain(name)}! I know a page you might like. Try your luck!`,
      `Greetings, ${plain(name)}! Remember to stay hydrated while you surf the Hypnospace Highway.`,
    ];
    const text = kind === 'help' ? `Hello ${plain(name)}! What do you need help with?` : surprises[Math.floor(this.#random() * surprises.length)]!;
    return {
      file: 'professor.gif', alt: 'Professor Helper', seconds: 120,
      reply: { text: `**Professor Helper**\n${text}`, buttons: [{ label: 'Find a page', id: 'find' }, { label: 'Random page', id: 'random', quiet: true }, { label: 'Make a page', id: 'make', quiet: true }, { label: '🤐', id: CLOSE, quiet: true }] },
    };
  }
}
export const claimed = (name: string): Reply => ({ text: `**THANK YOU ${plain(name.toUpperCase())}, YOUR PERSONAL INFORMATION HAS BEEN ENTERED INTO OUR DATABASE.**\n-# Just kidding! Nothing was saved.`, hidden: true });
