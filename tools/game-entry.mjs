// Only the game document is navigable.
// API and module requests have their own query strings.
export function gameRoute(raw, accept = '') {
  let url, path;
  try {
    url = new URL(raw, 'http://localhost');
    path = decodeURIComponent(url.pathname);
  } catch {
    return { status: 400 };
  }
  if (path === '/' || path === '/index.html') {
    if (path !== '/' || url.search) return { status: 302, location: '/' };
    return { status: 0 };
  }
  if (path.startsWith('/qa-local-game/')) return { status: 404 };
  if (path.startsWith('/local-game/')) return { status: 0 };
  if (/^\/(?:tests|tools|docs|local-server|reference|\.local-world|\.local-build|\.agents|\.codex)(?:\/|$)/i.test(path)
    || /\.x?html?(?:$|\/)/i.test(path) || accept.includes('text/html')) return { status: 404 };
  return { status: 0 };
}

function register(server) {
  server.middlewares.use((req, res, next) => {
    const result = gameRoute(req.url ?? '/', String(req.headers.accept ?? ''));
    if (!result.status) return next();
    res.statusCode = result.status;
    if (result.location) res.setHeader('Location', result.location);
    res.end();
  });
}

export function gameEntry() {
  return { name: 'game-entry', configureServer: register, configurePreviewServer: register };
}
