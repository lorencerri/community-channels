import { join } from 'node:path';
import { readConfig } from './config.ts';
import { EmptyPages } from './empty.ts';
import { Live } from './live.ts';
import { hasPosts, readChannels } from './rest.ts';
import { Search } from './search.ts';
import { SettingsFile } from './settings.ts';
import { Web } from './web.ts';

const config = readConfig(), settings = new SettingsFile(join(config.dataDir, 'settings.json'));
const web = new Web(config.serverId), search = new Search(web, config.baseUrl, config.serverId, new EmptyPages(hasPosts(config.token ?? '')));
process.on('unhandledRejection', (e) => console.log('Something failed:', (e as Error)?.message ?? e));
await web.listen(config.port);
console.log(`Serving pictures on port ${config.port}.`);

if (!config.token) console.log('No Discord token yet.');
else if (config.live) {
  const live = new Live(config, settings, search);
  // If Discord can't be reached, systemd starts this again.
  await live.connect(config.token).catch((e: Error) => { console.log('Could not connect to Discord:', e.message); process.exit(1); });
} else {
  console.log('Switched off: this only reads the server to draw the pictures. Nothing on Discord changes.');
  await search.draw(await readChannels(config.token, config.serverId), settings.value);
  console.log(`Drew ${web.pictures.length} pictures.`);
}
