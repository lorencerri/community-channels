import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import type { Line } from './listing.ts';

export const ASSETS = join(import.meta.dirname, '..', 'assets');
const WIDTH = 1200, HEIGHT = 1920, MARGIN = 60, LINE = 40, FIRST_LINES = 41, EXTRA_LINES = 48;
interface Glyph { x: number; y: number; width: number; height: number; xoffset: number; yoffset: number; xadvance: number }

export function readFont(text: string): Map<string, Glyph> {
  const font = new Map<string, Glyph>();
  for (const line of text.split('\n')) {
    if (!line.startsWith('char ')) continue;
    const v = Object.fromEntries([...line.matchAll(/(\w+)=(-?\d+)/g)].map((m) => [m[1]!, Number(m[2])])) as unknown as Glyph & { id: number };
    font.set(String.fromCodePoint(v.id), v);
  }
  return font;
}
/** Turns fancy letters into plain ones and leaves out what the font can't draw. A name with nothing left becomes "?". */
export function drawable(text: string, font: Map<string, unknown>): string {
  if (!text) return '';
  const kept = [...text.normalize('NFKD')].filter((c) => font.has(c) && c > '\x1f').join('');
  return /[^\s-]/.test(kept) ? kept.replace(/^-+|-+$/g, (m) => (text.startsWith(m) || text.endsWith(m) ? m : '')) : '?';
}
/** Shortens after dropping what can't be drawn, so invisible marks don't use up the room. */
export const shorten = (name: string) => (name.length > 50 ? `${name.slice(0, 40)}...` : name);
/** How many full-height sheets a list of this many lines takes. */
export const sheetCount = (lines: number) => 1 + Math.ceil(Math.max(0, lines - FIRST_LINES) / EXTRA_LINES);
/** Changes only when the words on the pictures change. */
export const fingerprint = (lines: Line[]) => createHash('sha256').update(JSON.stringify(lines)).digest('hex').slice(0, 8);

let art: Promise<{ first: Image; extra: Image; letters: Image; font: Map<string, Glyph> }> | undefined;
const loadArt = () => art ??= (async () => {
  const [first, extra, letters] = await Promise.all(['first.png', 'extra.png', 'hypnoverse.png'].map((f) => loadImage(readFileSync(join(ASSETS, f)))));
  return { first: first!, extra: extra!, letters: letters!, font: readFont(readFileSync(join(ASSETS, 'hypnoverse.fnt'), 'utf8')) };
})();

/** Draws the search results as PNGs, two sheets side by side in each. */
export async function render(lines: Line[]): Promise<Buffer[]> {
  const { first, extra, letters, font } = await loadArt(), sheets = sheetCount(lines.length), out: Buffer[] = [];
  const measure = (t: string) => [...t].reduce((w, c) => w + font.get(c)!.xadvance, 0);
  const same = (s: string) => s;
  const print = (ctx: SKRSContext2D, raw: string, shorten: (s: string) => string, left: number, y: number, align: 'left' | 'center' | 'right') => {
    const t = shorten(drawable(raw, font));
    let x = left + (align === 'left' ? MARGIN : align === 'right' ? WIDTH - MARGIN - measure(t) : Math.floor((WIDTH - measure(t)) / 2));
    for (const c of t) {
      const g = font.get(c)!;
      if (g.width) ctx.drawImage(letters, g.x, g.y, g.width, g.height, x + g.xoffset, y + g.yoffset, g.width, g.height);
      x += g.xadvance;
    }
  };
  for (let s = 0; s < sheets; s += 2) {
    const count = Math.min(2, sheets - s), canvas = createCanvas(WIDTH * count, HEIGHT), ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    for (let k = 0; k < count; k++) {
      const n = s + k, left = k * WIDTH, start = n ? FIRST_LINES + (n - 1) * EXTRA_LINES : 0;
      ctx.drawImage(n ? extra : first, left, 0);
      let y = n ? 10 : 280;
      lines.slice(start, start + (n ? EXTRA_LINES : FIRST_LINES)).forEach((line, i) => {
        const [a, b, c] = typeof line === 'string' ? [line] : line;
        print(ctx, a!, b === undefined ? same : shorten, left, y, 'left');
        if (b !== undefined) print(ctx, b, same, left, y, c === undefined ? 'right' : 'center');
        if (c !== undefined) print(ctx, c, same, left, y, 'right');
        y += LINE + (!n && i % 6 === 0 ? 2 : 0);
      });
    }
    out.push(await canvas.encode('png'));
  }
  return out;
}
