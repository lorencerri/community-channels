import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage, type Canvas, type Image, type SKRSContext2D } from '@napi-rs/canvas';

/** The game-style font and artwork, shared by everything the bot draws. */
export const ASSETS = join(import.meta.dirname, '..', 'assets');
interface Glyph { x: number; y: number; width: number; height: number; xoffset: number; yoffset: number; xadvance: number }
export type Align = 'left' | 'center' | 'right';

export function readFont(text: string): Map<string, Glyph> {
  const font = new Map<string, Glyph>();
  for (const line of text.split('\n')) {
    if (!line.startsWith('char ')) continue;
    const v = Object.fromEntries([...line.matchAll(/(\w+)=(-?\d+)/g)].map((m) => [m[1]!, Number(m[2])])) as unknown as Glyph & { id: number };
    font.set(String.fromCodePoint(v.id), v);
  }
  return font;
}
const FONT = readFont(readFileSync(join(ASSETS, 'hypnoverse.fnt'), 'utf8'));

/** Turns fancy letters into plain ones and leaves out what the font can't draw. A name with nothing left becomes "?". */
export function drawable(text: string): string {
  if (!text) return '';
  const kept = [...text.normalize('NFKD')].filter((c) => FONT.has(c) && c > '\x1f').join('');
  return /[^\s-]/.test(kept) ? kept.replace(/^-+|-+$/g, (m) => (text.startsWith(m) || text.endsWith(m) ? m : '')) : '?';
}
/** The font's own space is very narrow, so words are set apart with three. */
export const wide = (s: string) => s.replace(/ /g, '   ');
export const widthOf = (text: string) => [...text].reduce((w, c) => w + (FONT.get(c)?.xadvance ?? 0), 0);
/** Cuts text to fit, after dropping what can't be drawn. */
export function fit(text: string, max: number): string {
  let t = drawable(text);
  if (widthOf(t) <= max) return t;
  while (t && widthOf(`${t}...`) > max) t = t.slice(0, -1);
  return `${t}...`;
}

let art: Promise<{ first: Image; extra: Image; letters: Image }> | undefined;
export const loadArt = () => art ??= (async () => {
  const [first, extra, letters] = await Promise.all(['first.png', 'extra.png', 'hypnoverse.png'].map((f) => loadImage(readFileSync(join(ASSETS, f)))));
  return { first: first!, extra: extra!, letters: letters! };
})();
/** The font in another color. */
export function tint(letters: Image, color: string): Canvas {
  const c = createCanvas(letters.width, letters.height), ctx = c.getContext('2d');
  ctx.drawImage(letters, 0, 0); ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = color; ctx.fillRect(0, 0, letters.width, letters.height);
  return c;
}
/** Writes text the font can draw. Pass it through drawable or fit first. */
export function print(ctx: SKRSContext2D, letters: Image | Canvas, text: string, x: number, y: number) {
  for (const c of text) {
    const g = FONT.get(c);
    if (!g) continue;
    if (g.width) ctx.drawImage(letters, g.x, g.y, g.width, g.height, x + g.xoffset, y + g.yoffset, g.width, g.height);
    x += g.xadvance;
  }
}
