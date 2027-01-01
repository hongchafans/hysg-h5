import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {guestHandler} from './guests.mjs';

// Bundle with esbuild. Only the reverse proxy serves the client files.
const read = file => JSON.parse(readFileSync(join(process.env.HYSG_WEB, 'bym-original', file), 'utf8'));
const handler = guestHandler({
  origin:process.env.HYSG_ORIGIN,
  directory:process.env.STATE_DIRECTORY,
  catalog:read('catalog.json'),
  data:read('offline-data.json')
});
const server = createServer({requestTimeout:15000, headersTimeout:10000}, handler);
server.listen(4174, '127.0.0.1');
process.on('SIGTERM', () => server.close());
