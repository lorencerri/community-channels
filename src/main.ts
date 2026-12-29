import { join } from 'node:path';
import { readConfig } from './config.ts';
import { Live } from './live.ts';
import { mayReadText, readChannels, readMemberCount } from './rest.ts';
import { Search } from './search.ts';
import { SettingsFile } from './settings.ts';
import { Studio } from './studio.ts';
import { Web } from './web.ts';

const config = readConfig(), settings = new SettingsFile(join(config.dataDir, 'settings.json'));
const web = new Web(config.serverId), studio = new Studio(), search = new Search(web, config.baseUrl, config.serverId, studio);
process.on('unhandledRejection', (e) => console.log('Something failed:', (e as Error)?.message ?? e));
await web.listen(config.port);
console.log(`Serving pictures on port ${config.port}.`);

if (!config.token) console.log('No Discord token yet.');
else if (config.live) {
  const token = config.token, readsText = await mayReadText(token).catch(() => false), live = new Live(config, settings, search, studio, readsText);
  // systemd starts the bot again after it stops by itself.
  const stop = async () => { await Promise.race([live.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 5_000))]); process.exit(0); };
  process.on('SIGTERM', () => void stop());
  if (!readsText) {
    console.log('Fake ads and answers to "help" are waiting for Message Content Intent to be switched on in Discord\'s developer settings.');
    setInterval(async () => { if (await mayReadText(token).catch(() => false)) { console.log('Message Content Intent is on. Starting again to use it.'); await stop(); } }, 60_000).unref();
  }
  // If Discord can't be reached, systemd starts this again.
  await live.connect(token).catch((e: Error) => { console.log('Could not connect to Discord:', e.message); process.exit(1); });
} else {
  console.log('Switched off: this only reads the server to draw the pictures. Nothing on Discord changes.');
  await search.draw(await readChannels(config.token, config.serverId), settings.value, await readMemberCount(config.token, config.serverId));
  console.log(`Drew ${web.pictures.length} pictures${web.banner ? ' and the banner' : ''}.`);
}
