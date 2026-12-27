import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { ASSETS } from './draw.ts';

/** Serves the search pictures. Reading only: nothing here can change the bot or Discord. */
export class Web {
  pictures: Buffer[] = [];
  banner: Buffer | undefined;
  readonly server: Server;
  constructor(serverId: string) {
    const professor = readFileSync(join(ASSETS, 'professor.gif'));
    this.server = createServer((req, res) => {
      const send = (status: number, type: string, body: Buffer | string, cache = 'no-store') => {
        res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(body), 'cache-control': cache, 'x-content-type-options': 'nosniff' });
        res.end(req.method === 'HEAD' ? undefined : body);
      };
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain; charset=utf-8', 'Only GET works here.');
      const path = (req.url ?? '/').split('?')[0]!, m = path.match(/^\/gui\/(\d{1,20})\/(\d{1,2})(?:\.png)?$/);
      const picture = m && m[1] === serverId ? this.pictures[Number(m[2])] : undefined;
      if (picture) return send(200, 'image/png', picture, 'public, max-age=300');
      if (this.banner && path === `/gui/${serverId}/banner.gif`) return send(200, 'image/gif', this.banner, 'public, max-age=300');
      if (path === '/professor.gif') return send(200, 'image/gif', professor, 'public, max-age=86400');
      if (path === '/') return send(200, 'text/plain; charset=utf-8', 'Community Channels!');
      send(404, 'text/plain; charset=utf-8', 'Not found');
    });
  }
  listen(port: number) { return new Promise<void>((ok, no) => { this.server.once('error', no); this.server.listen(port, '127.0.0.1', () => ok()); }); }
}
