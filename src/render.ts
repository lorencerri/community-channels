import { createHash } from 'node:crypto';
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { drawable, loadArt, print, widthOf, type Align } from './draw.ts';
import type { Line } from './listing.ts';

const WIDTH = 1200, HEIGHT = 1920, MARGIN = 60, LINE = 40, FIRST_LINES = 41, EXTRA_LINES = 48;
/** Discord shows at most 5 linked pictures in a message, and the banner is one of them. */
const MOST_PICTURES = 4;

/** Shortens after dropping what can't be drawn, so invisible marks don't use up the room. */
export const shorten = (name: string) => (name.length > 50 ? `${name.slice(0, 40)}...` : name);
/** How many full-height sheets a list of this many lines takes, and how many go side by side in a picture. */
export const sheetCount = (lines: number) => 1 + Math.ceil(Math.max(0, lines - FIRST_LINES) / EXTRA_LINES);
export const sheetsAcross = (sheets: number) => Math.max(2, Math.ceil(sheets / MOST_PICTURES));
/** Changes only when what's drawn changes. */
export const fingerprint = (what: unknown) => createHash('sha256').update(JSON.stringify(what)).digest('hex').slice(0, 8);

/** Draws the search results as PNGs. */
export async function render(lines: Line[]): Promise<Buffer[]> {
  const { first, extra, letters } = await loadArt(), sheets = sheetCount(lines.length), across = sheetsAcross(sheets), out: Buffer[] = [];
  const put = (ctx: SKRSContext2D, t: string, left: number, y: number, align: Align) =>
    print(ctx, letters, t, left + (align === 'left' ? MARGIN : align === 'right' ? WIDTH - MARGIN - widthOf(t) : Math.floor((WIDTH - widthOf(t)) / 2)), y);
  for (let s = 0; s < sheets; s += across) {
    const count = Math.min(across, sheets - s), canvas = createCanvas(WIDTH * count, HEIGHT), ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    for (let k = 0; k < count; k++) {
      const n = s + k, left = k * WIDTH, start = n ? FIRST_LINES + (n - 1) * EXTRA_LINES : 0;
      ctx.drawImage(n ? extra : first, left, 0);
      let y = n ? 10 : 280;
      lines.slice(start, start + (n ? EXTRA_LINES : FIRST_LINES)).forEach((line, i) => {
        if (typeof line === 'string') put(ctx, drawable(line), left, y, 'left');
        else if (line.length === 2) { put(ctx, shorten(drawable(line[0])), left, y, 'left'); put(ctx, line[1], left, y, 'right'); }
        else { put(ctx, line[0], left, y, 'left'); put(ctx, drawable(line[1]), left, y, 'center'); put(ctx, line[2], left, y, 'right'); }
        y += LINE + (!n && i % 6 === 0 ? 2 : 0);
      });
    }
    out.push(await canvas.encode('png'));
  }
  return out;
}
