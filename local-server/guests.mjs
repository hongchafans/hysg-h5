import {createHash, randomBytes} from 'node:crypto';
import {existsSync, readFileSync, readdirSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gameHandler, PLAYER} from './server.mjs';
import {initialHome} from './new-world.ts';
import {LocalPlayerWorld} from './world.ts';

const randomId = () => randomBytes(32).toString('hex');
const now = () => Math.floor(Date.now()/1000);
const fail = (message, status) => { throw Object.assign(new Error(message), {status}); };

// One process owns this directory. Only the digest of a server-issued cookie
// selects a world. Player IDs, neighbours and battle rules stay local to it.
export function guestHandler({origin, directory, data, catalog}) {
  const site = new URL(origin);
  const secure = site.protocol === 'https:';
  const cookie = secure ? '__Host-hysg' : 'hysg';
  const known = new Set(readdirSync(directory).filter(name => /^[a-f0-9]{64}\.json$/.test(name)));
  const filename = id => createHash('sha256').update(id).digest('hex') + '.json';
  const worlds = new Map();

  function open(name) {
    const path = join(directory, name);
    const storage = {
      read: () => known.has(name) ? readFileSync(path, 'utf8') : null,
      write(text) {
        if (Buffer.byteLength(text) > 4*1024*1024) fail('试玩存档已满', 413);
        writeFileSync(path+'.pending', text, {mode:0o600, flush:true});
        renameSync(path+'.pending', path);
        known.add(name);
      }
    };
    const seeds = [];
    if (!known.has(name)) {
      if (known.size >= 4096 || existsSync(path)) fail('试玩名额已满', 429);
      const save = initialHome(data, now());
      for (const uid of [1001, PLAYER, 1003]) {
        seeds.push({uid, name:'城主 '+uid, token:randomId(), save});
      }
    }
    return new LocalPlayerWorld(catalog, storage, seeds, now, Math.random, [[1001,1003]]);
  }

  // The original rules use a shared clock. Serialize only parsed actions, never
  // socket reads. This also keeps eviction from racing an in-flight commit.
  let pending = Promise.resolve();
  function run(name, action) {
    const result = pending.then(() => {
      const world = worlds.get(name) ?? open(name);
      worlds.delete(name);
      worlds.set(name, world);
      if (worlds.size > 64) worlds.delete(worlds.keys().next().value);
      return action(world);
    });
    pending = result.catch(() => {});
    return result;
  }

  return (req, res) => {
    const value = (req.headers.cookie ?? '').split(';').map(v => v.trim())
      .find(v => v.startsWith(cookie+'='))?.slice(cookie.length+1);
    const name = value && /^[a-f0-9]{64}$/.test(value) ? filename(value) : null;
    const returning = name && known.has(name);
    return gameHandler({
      async session(uid) {
        const id = returning ? value : randomId();
        const session = await run(filename(id), world => world.session(uid));
        res.setHeader('Set-Cookie', cookie+'='+id+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000'+
          (secure ? '; Secure' : ''));
        return session;
      },
      request(...args) {
        if (!returning) fail('请允许站点 Cookie 并刷新页面', 401);
        return run(name, world => world.request(...args));
      }
    }, site)(req, res);
  };
}
