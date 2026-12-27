import { allPages, pageCategories, pagesIn, viewers, type Channel, type Settings } from './pages.ts';

/** One line of the search results: plain text, a name and number, or a heading with three parts. */
export type Line = string | [string, string] | [string, string, string];
const SERVER = 'Hypnospace';
/** The font's own space is very narrow, so words are set apart with three. */
const wide = (s: string) => s.replace(/ /g, '   ');

export function listing(channels: Channel[], s: Settings, hides: (p: Channel) => boolean = () => false): Line[] {
  const lines: Line[] = [
    wide(`Welcome to ${SERVER}!`),
    wide(`Here's all you need to surf the ${SERVER} Highway:`),
    '',
    wide('Want to join a page? Use the command:'),
    wide('/join <channel name>'),
    '',
    wide('To leave, use the command:'),
    wide('/leave <channel name>'),
    '',
    wide(`There are currently ${allPages(channels, s).filter((p) => !hides(p)).length} pages on the ${SERVER} highway.`),
    '',
  ];
  let heading = '';
  for (const category of pageCategories(channels, s)) {
    const pages = pagesIn(channels, category).filter((p) => !hides(p));
    if (!pages.length) continue;
    if (category.name !== heading) lines.push('', [wide('Page Title'), `<-----     ${wide(category.name)}     ----->`, 'Members']);
    heading = category.name;
    for (const p of pages) lines.push([p.name, viewers(p).toLocaleString('en-US')]);
  }
  return lines;
}
