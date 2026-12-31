import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { gameHandler, PLAYER } from './server.mjs';

async function openWorld(root, inputs) {
  const output = path.join(root, '.local-build/local-world-runtime.mjs');
  const {metafile} = await build({
    absWorkingDir: root, metafile: true,
    stdin: {
      contents: "export {LocalPlayerWorld} from './local-server/world';export {initialHome} from './local-server/new-world';",
      resolveDir: root, loader: 'ts'
    },
    outfile: output, bundle: true, platform: 'node', format: 'esm', loader: { '.css': 'empty' }
  });
  // A Vite restart keeps Node's ESM cache. Reusing the output path alone
  // can silently run old action handlers against a newly built client.
  const runtime = pathToFileURL(output);
  runtime.searchParams.set('build', createHash('sha256').update(fs.readFileSync(output)).digest('hex'));
  const { LocalPlayerWorld, initialHome } = await import(runtime.href);
  inputs.clear();
  for (const file of Object.keys(metafile.inputs)) inputs.add(path.resolve(root, file));
  const data = JSON.parse(fs.readFileSync(path.join(root,'public/bym-original/offline-data.json'),'utf8'));
  const savePath = path.join(root, '.local-world/core-world-sanguo-v1.json');
  fs.mkdirSync(path.dirname(savePath), { recursive: true });
  const storage = {
    read: () => fs.existsSync(savePath) ? fs.readFileSync(savePath, 'utf8') : null,
    write(text) {
      const pending = savePath + '.pending';
      fs.writeFileSync(pending, text);
      fs.renameSync(pending, savePath);
    }
  };
  if (fs.existsSync(savePath)) fs.copyFileSync(savePath, savePath + '.bak');
  const now = () => Math.floor(Date.now()/1000);
  const save = initialHome(data, now());
  const seeds = [1001,PLAYER,1003].map(uid => ({
    uid, name: '城主 '+uid, token: randomBytes(24).toString('hex'), save
  }));
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'public/bym-original/catalog.json'),'utf8'));
  return new LocalPlayerWorld(catalog,storage,seeds,now,Math.random,[[1001,1003]]);
}

// Only the local development and preview servers install this middleware.
// Build and static file requests never initialize a world.
export function localGame() {
  const inputs = new Set();
  let handler;
  function register(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith('/local-game/')) return next();
      try {
        handler ??= openWorld(server.config.root, inputs).then(gameHandler);
        await (await handler)(req, res);
      } catch (error) {
        handler = undefined;
        next(error);
      }
    });
  }
  return {
    name: 'local-game', configureServer: register, configurePreviewServer: register,
    handleHotUpdate({file}) {
      // The server bundle is outside Vite's normal module graph.
      if (inputs.has(path.resolve(file))) handler = undefined;
    }
  };
}
