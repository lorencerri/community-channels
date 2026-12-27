import { setImmediate as breathe } from 'node:timers/promises';
import { createCanvas, GifEncoder, type Canvas, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import { drawable, fit, loadArt, print, tint, wide, widthOf } from './draw.ts';

/** Draws the moving pictures: small windows in the style of the game's old computer. */
export interface BannerFacts { pages: number; newest: string | null; members: number }
export interface CardFacts { name: string; members: number; /** Milliseconds since 1970. */ since: number }

/** One art pixel is this many real ones, to match the font. */
const U = 3;
const INK = '#1c1a31', NIGHT = '#2f2f6b', BLUE = '#546dac', PALE = '#d8d6e8', SHADE = '#2a2744', CREAM = '#f4f0e6', GOLD = '#f0d878', RED = '#b8485a', TEAL = '#7fe0d0', GREEN = '#7fe08a', SKY = '#90b6f5', BRIGHT = '#6fa0ee';
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const tints = new Map<string, Canvas>();
function text(ctx: SKRSContext2D, letters: Image, t: string, x: number, y: number, color = CREAM, shadow: string | null = INK) {
  const inked = (c: string) => { let v = tints.get(c); if (!v) tints.set(c, v = tint(letters, c)); return v; };
  if (shadow) print(ctx, inked(shadow), t, x + U, y + U);
  print(ctx, inked(color), t, x, y);
}
const box = (ctx: SKRSContext2D, x: number, y: number, w: number, h: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(x * U, y * U, w * U, h * U); };
const bevel = (ctx: SKRSContext2D, x: number, y: number, w: number, h: number, face: string, light: string, dark: string) => {
  box(ctx, x, y, w, h, dark); box(ctx, x, y, w - 1, h - 1, light); box(ctx, x + 1, y + 1, w - 2, h - 2, face);
};
function blend(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, colors: string[]) {
  for (let j = 0; j < h; j++) {
    const v = (j / h) * (colors.length - 1), k = Math.min(colors.length - 2, Math.floor(v));
    box(ctx, x, y + j, w, 1, colors[k]!);
    ctx.fillStyle = colors[k + 1]!;
    for (let i = 0; i < w; i++) if ((v - k) * 16 > DITHER[(j % 4) * 4 + (i % 4)]! + 0.5) ctx.fillRect((x + i) * U, (y + j) * U, U, U);
  }
}
function globe(ctx: SKRSContext2D, cx: number, cy: number, r: number, turn: number) {
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const d = i * i + j * j;
    if (d > r * r) continue;
    const lon = Math.atan2(i, Math.sqrt(r * r - d)) + turn, lat = Math.asin(j / r), line = Math.abs(Math.sin(lon * 4)) < 0.17 || Math.abs(Math.sin(lat * 4)) < 0.15;
    box(ctx, cx + i, cy + j, 1, 1, d > (r - 1.2) ** 2 ? INK : line ? GOLD : i + j < -r * 0.5 ? BRIGHT : i + j > r * 0.6 ? '#2b3a80' : '#4668c0');
  }
}
/** The parts of a window that don't move. */
function still(w: number, h: number, letters: Image, title: string, paint: (ctx: SKRSContext2D) => void): Canvas {
  const c = createCanvas(w * U, h * U), ctx = c.getContext('2d');
  bevel(ctx, 0, 0, w, h, '#8f8da6', PALE, SHADE); blend(ctx, 3, 3, w - 6, 13, [BLUE, '#3a3f80']);
  text(ctx, letters, wide(fit(title, (w - 34) * U)), 15, 12);
  bevel(ctx, w - 26, 5, 9, 9, '#e0b04c', CREAM, SHADE); bevel(ctx, w - 15, 5, 9, 9, RED, CREAM, SHADE);
  paint(ctx);
  return c;
}
/** Draws frame by frame, letting the bot answer people in between. */
async function gif(w: number, h: number, frames: number, loop: boolean, draw: (ctx: SKRSContext2D, frame: number) => number): Promise<Buffer> {
  const encoder = new GifEncoder(w * U, h * U, { repeat: 0, quality: 10 });
  for (let f = 0; f < frames; f++) {
    const ctx = createCanvas(w * U, h * U).getContext('2d'), delay = draw(ctx, f);
    encoder.addFrame(new Uint8Array(ctx.getImageData(0, 0, w * U, h * U).data.buffer), w * U, h * U, { delay });
    await breathe();
  }
  const drawn = encoder.finish(), at = drawn.indexOf('NETSCAPE2.0');
  // The encoder always adds a 19 byte "play again" block. Without it, a GIF plays once.
  return loop || at < 0 ? drawn : Buffer.concat([drawn.subarray(0, at - 3), drawn.subarray(at + 16)]);
}

const STARS = Array.from({ length: 34 }, (_, i) => ({ x: (i * 67) % 292, y: 20 + ((i * 41) % 48), speed: 1 + (i % 3) }));
export async function banner(facts: BannerFacts): Promise<Buffer> {
  const { letters } = await loadArt(), W = 300, H = 92, F = 30;
  const news = wide(drawable(`*** Welcome to Hypnospace! *** ${facts.pages.toLocaleString('en-US')} pages to explore ${facts.newest ? `*** Newest page: ${fit(facts.newest, 600)} ` : ''}*** Make your own page today! `)), length = widthOf(news);
  const back = still(W, H, letters, 'Hypnospace Page Finder', (ctx) => { blend(ctx, 3, 17, 294, 55, [INK, NIGHT, BLUE, '#9a8fe0']); box(ctx, 3, 72, 294, 17, INK); });
  const count = String(facts.members).padStart(7, '0');
  return gif(W, H, F, true, (ctx, f) => {
    ctx.drawImage(back, 0, 0);
    // Each star crosses a whole number of times, so the loop has no jump.
    for (const s of STARS) box(ctx, 3 + Math.floor((s.x - (f / F) * 292 * s.speed + 292 * 4) % 292), s.y, s.speed === 3 ? 2 : 1, 1, s.speed === 1 ? '#8fa8e8' : CREAM);
    globe(ctx, 34, 44, 21, (f / F) * (Math.PI / 2));
    text(ctx, letters, 'Hypnospace', 200, 72, GOLD); text(ctx, letters, wide('Community Pages'), 200, 108);
    if (f % 10 < 6) { bevel(ctx, 226, 26, 40, 14, RED, '#f0a0a8', '#5a1f30'); text(ctx, letters, 'NEW!', 706, 86, GOLD); }
    bevel(ctx, 208, 46, 76, 17, INK, SHADE, PALE); text(ctx, letters, count, 208 * U + Math.floor((76 * U - widthOf(count)) / 2), 152, GREEN, '#1f4030');
    ctx.save(); ctx.beginPath(); ctx.rect(9, 216, 882, 51); ctx.clip();
    for (let x = 9 - Math.round((f / F) * length); x < 891; x += length) text(ctx, letters, news, x, 229, TEAL, null);
    ctx.restore();
    return 100;
  });
}

const STEPS = ['Dialing Hypnospace...', 'Finding page...', 'Loading page...'].map(wide);
/** Plays once and stops on the finished page. */
export async function card(facts: CardFacts): Promise<Buffer> {
  const { letters } = await loadArt(), W = 220, H = 100, LOAD = 18, name = fit(facts.name, 170 * U);
  const dialing = still(W, H, letters, 'Connecting', (ctx) => { blend(ctx, 3, 17, 214, 80, ['#5b5a65', '#494a5c']); bevel(ctx, 20, 78, 180, 12, INK, SHADE, PALE); });
  const loaded = still(W, H, letters, facts.name, (ctx) => {
    blend(ctx, 3, 17, 214, 80, [SKY, '#9aa5f4', '#b48fd8', '#e0a0b8']); bevel(ctx, 12, 26, 196, 24, INK, SHADE, PALE);
    text(ctx, letters, name, Math.floor((W * U - widthOf(name)) / 2), 100, GOLD);
    text(ctx, letters, wide(`${facts.members.toLocaleString('en-US')} ${facts.members === 1 ? 'member' : 'members'}`), 54, 186);
    text(ctx, letters, wide(`Since ${new Date(facts.since).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`), 54, 231);
  });
  return gif(W, H, LOAD + 6, false, (ctx, f) => {
    if (f < LOAD) {
      ctx.drawImage(dialing, 0, 0); globe(ctx, 110, 40, 16, f * 0.26); text(ctx, letters, STEPS[Math.floor(f / 6)]!, 60, 192);
      for (let k = 0; k <= f; k++) box(ctx, 22 + k * 10, 80, 8, 8, k % 2 ? BRIGHT : SKY);
      return 110;
    }
    ctx.drawImage(loaded, 0, 0);
    if (f % 2) for (const [x, y] of [[176, 62], [190, 76], [164, 82]] as const) { box(ctx, x, y - 3, 1, 7, '#fff'); box(ctx, x - 3, y, 7, 1, '#fff'); }
    // Apps that repeat it anyway still leave time to read the last frame.
    return f === LOAD + 5 ? 3_000 : 250;
  });
}
