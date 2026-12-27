import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from './config.ts';
import { EmptyPages } from './empty.ts';
import { listing } from './listing.ts';
import { allPages, managers, pageCategories, pagesIn } from './pages.ts';
import { render } from './render.ts';
import { hasPosts, olderManagers, readChannels, upgrade } from './rest.ts';
import { SettingsFile } from './settings.ts';

const [command, arg] = process.argv.slice(2), config = readConfig(), settings = new SettingsFile(join(config.dataDir, 'settings.json')).value;
if (!config.token) { console.log('No Discord token yet.'); process.exit(1); }
const channels = await readChannels(config.token, config.serverId);
if (command === 'check') {
  const pages = allPages(channels, settings);
  for (const c of pageCategories(channels, settings)) console.log(`${c.name}: ${pagesIn(channels, c).length} pages`);
  console.log(`${pages.length} pages, ${pages.filter((p) => managers(p).length).length} with a manager. ${channels.length} of Discord's 500 channels used.`);
} else if (command === 'preview') {
  const empty = new EmptyPages(hasPosts(config.token)); await empty.check(allPages(channels, settings));
  mkdirSync(arg!, { recursive: true });
  (await render(listing(channels, settings, (p) => empty.hides(p)))).forEach((png, i) => { writeFileSync(join(arg!, `${i}.png`), png); console.log(`${i}.png ${Math.round(png.length / 1024)} KB`); });
} else if (command === 'upgrade-owners') {
  const todo = olderManagers(channels, settings), go = arg === '--do';
  if (go && !config.live) { console.log('The bot is switched off, so nothing was changed.'); process.exit(1); }
  for (const { page, entry } of todo) { if (go) await upgrade(config.token, page, entry); console.log(`${go ? 'Updated' : 'Would update'} #${page.name} for ${entry.id}`); }
  console.log(go ? `${todo.length} updated.` : `${todo.length} to update. Nothing was changed. Add --do to change them.`);
} else { console.log('Commands: check, preview FOLDER, upgrade-owners [--do]'); process.exit(1); }
