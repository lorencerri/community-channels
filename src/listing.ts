import { wide } from './draw.ts';
import { byMembers, listedPages, pageCategories, viewers, type Channel, type Settings } from './pages.ts';

/** One line of the search results: plain text, a name and number, or a heading with three parts. */
export type Line = string | [string, string] | [string, string, string];
const SERVER = 'Hypnospace';

export function listing(channels: Channel[], s: Settings): Line[] {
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
    wide(`There are currently ${listedPages(channels, s).length} pages on the ${SERVER} highway.`),
    '',
  ];
  // Categories that share a name share one heading, with the most popular pages first.
  const listed = listedPages(channels, s), headings = new Map<string, Channel[]>();
  for (const category of pageCategories(channels, s)) headings.set(category.name, [...(headings.get(category.name) ?? []), ...listed.filter((p) => p.parentId === category.id)]);
  for (const [name, pages] of headings) {
    if (!pages.length) continue;
    lines.push('', [wide('Page Title'), `<-----     ${wide(name)}     ----->`, 'Members']);
    for (const p of pages.sort(byMembers)) lines.push([p.name, viewers(p).toLocaleString('en-US')]);
  }
  return lines;
}
