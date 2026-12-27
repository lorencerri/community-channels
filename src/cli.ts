import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from './config.ts';
import { banner, card } from './animate.ts';
import { listing } from './listing.ts';
import { allPages, byMembers, listedPages, madeAt, managers, newestPage, pageCategories, pagesIn, sparePages, viewers } from './pages.ts';
import { render } from './render.ts';
import { readChannels, readMemberCount } from './rest.ts';
import { SettingsFile } from './settings.ts';

const [command, arg] = process.argv.slice(2), config = readConfig(), settings = new SettingsFile(join(config.dataDir, 'settings.json')).value;
if (!config.token) { console.log('No Discord token yet.'); process.exit(1); }
const channels = await readChannels(config.token, config.serverId);
if (command === 'check') {
  const pages = allPages(channels, settings);
  for (const c of pageCategories(channels, settings)) console.log(`${c.name}: ${pagesIn(channels, c).length} pages`);
  console.log(`${pages.length} pages, ${pages.filter((p) => managers(p).length).length} with a manager. ${channels.length} of Discord's 500 channels used. ${sparePages(channels, settings).length} unnamed pages could be reused if nobody posted in them.`);
} else if (command === 'preview') {
  mkdirSync(arg!, { recursive: true });
  (await render(listing(channels, settings))).forEach((png, i) => { writeFileSync(join(arg!, `${i}.png`), png); console.log(`${i}.png ${Math.round(png.length / 1024)} KB`); });
  const listed = listedPages(channels, settings), top = [...listed].sort(byMembers)[0];
  writeFileSync(join(arg!, 'banner.gif'), await banner({ pages: listed.length, newest: newestPage(channels, settings)?.name ?? null, members: await readMemberCount(config.token, config.serverId) }));
  if (top) writeFileSync(join(arg!, 'card.gif'), await card({ name: top.name, members: viewers(top), since: madeAt(top, settings) }));
} else { console.log('Commands: check, preview FOLDER'); process.exit(1); }
