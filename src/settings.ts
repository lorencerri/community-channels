import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { EMPTY, type Settings } from './pages.ts';

const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** What Discord can't remember for the bot: changes made with /categories and /gui, pages taken off the list, and when pages were made. A missing or broken file means the built-in rules apply. */
export class SettingsFile {
  value: Settings;
  readonly path: string;
  constructor(path: string) {
    this.path = path;
    let raw: Partial<Settings> = {};
    try { raw = (JSON.parse(readFileSync(path, 'utf8')) ?? {}) as Partial<Settings>; } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.log('The settings file could not be read, so the built-in rules apply:', (e as Error).message);
    }
    const s = raw.search;
    this.value = { ...EMPTY, added: ids(raw.added), removed: ids(raw.removed), active: typeof raw.active === 'string' ? raw.active : null,
      search: s && typeof s.channelId === 'string' && typeof s.messageId === 'string' ? { channelId: s.channelId, messageId: s.messageId } : null,
      hidden: ids(raw.hidden), made: Object.fromEntries(Object.entries(raw.made ?? {}).filter(([, at]) => typeof at === 'number')) };
  }
  save(change: Partial<Settings>) {
    this.value = { ...this.value, ...change };
    writeFileSync(`${this.path}.new`, JSON.stringify(this.value, null, 2));
    renameSync(`${this.path}.new`, this.path);
  }
}
