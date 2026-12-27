import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Config { serverId: string; baseUrl: string; port: number; dataDir: string; live: boolean; token: string | null }
/** Settings come from one folder: config.json, the discord-token file (or DISCORD_TOKEN), and a file named "live" once it's switched on. */
export function readConfig(dir = process.env.CONFIG_DIR ?? '/etc/hypnospace'): Config {
  const raw = JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')) as Omit<Config, 'live' | 'token'>;
  const read = (f: string) => { try { return readFileSync(join(dir, f), 'utf8').trim(); } catch { return null; } };
  return { ...raw, baseUrl: raw.baseUrl.replace(/\/$/, ''), token: read('discord-token') || process.env.DISCORD_TOKEN || null, live: read('live') !== null };
}
