import { defineConfig } from 'vite';
import { gameEntry } from './tools/game-entry.mjs';
import { localGame } from './local-server/run.mjs';

export default defineConfig({
  appType: 'mpa',
  plugins: [gameEntry(), localGame()],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true, cors: false,
    watch: { ignored: ['**/.local-world/**','**/.local-build/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/.local-world/**', '**/.local-build/**'] }
  },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, cors: false },
  build: { target: 'es2022', rollupOptions: { input: 'index.html' } }
});
