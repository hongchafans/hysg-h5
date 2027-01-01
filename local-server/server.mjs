import {isEndpoint} from '../src/protocol/game.ts';

export const PLAYER = 1002;
const BODY_LIMIT = 16 * 1024 * 1024;

export function gameHandler(world, publicOrigin = null) {
  return async (request, response) => {
    function send(status, value) {
      response.writeHead(status, { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' });
      response.end(JSON.stringify(value));
    }
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      if (publicOrigin) {
        const {host, origin, 'sec-fetch-site': site} = request.headers;
        if (host !== publicOrigin.host || (site && site !== 'same-origin') ||
            ((origin || request.method === 'POST') && origin !== publicOrigin.origin)) {
          return send(403, { message:'Forbidden origin' });
        }
      } else if (request.headers.origin) {
        const origin = new URL(request.headers.origin);
        if (!['127.0.0.1', 'localhost'].includes(origin.hostname) || origin.host !== request.headers.host) {
          return send(403, { message:'Local game only' });
        }
      }
      if (request.method === 'GET' && url.pathname === '/local-game/health') {
        return send(200, { ready:true });
      }
      if (request.method === 'GET' && url.pathname === '/local-game/session') {
        if (url.searchParams.has('uid') && url.searchParams.get('uid') !== String(PLAYER)) {
          return send(404, { message:'Unknown local player' });
        }
        return send(200, await world.session(PLAYER));
      }
      if (request.method !== 'POST' || url.pathname !== '/local-game/request') {
        return send(404, { message:'Unknown game endpoint' });
      }
      if (!request.headers['content-type']?.startsWith('application/json')) {
        return send(415, { message:'JSON is required' });
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > (publicOrigin ? 65536 : BODY_LIMIT)) return send(413, { message:'Request too large' });
        chunks.push(chunk);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return send(400, { message:'Invalid JSON' }); }
      if (body?.uid !== PLAYER || typeof body.url !== 'string' || typeof body.requestId !== 'string') {
        return send(400, { message:'Invalid game request' });
      }
      if (!isEndpoint(body.url)) return send(404, { message:'Unknown game action' });
      const token = String(request.headers.authorization ?? '').replace(/^Bearer /i,'');
      const result = await world.request(PLAYER, token, body.url, body.values, body.requestId);
      send(200, result);
    } catch (error) {
      if (publicOrigin && !(error.status >= 400 && error.status < 500)) {
        console.error('Guest request failed', error.name, error.code);
        return send(500, { message:'服务器暂时无法处理请求' });
      }
      send(error.status ?? 500, { message:error.message, code:error.code });
    }
  };
}
