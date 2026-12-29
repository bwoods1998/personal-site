import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { openDatabase } from './lib/database.mjs';
import { createExchange } from './lib/exchange.mjs';
import { createApi, securityHeaders } from './lib/api.mjs';
import { retiredRoute } from './lib/retired.mjs';

export function createServer(api, { built = false, origin = 'http://localhost:4173' } = {}) {
  const root = new URL(built ? './dist/' : './', import.meta.url);
  return http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    const url = new URL(req.url, origin);
    if (url.origin !== origin) { res.writeHead(400); res.end(); return; }
    try {
      // The retired Portfolio Agent answers here exactly as it does on the Worker.
      const retired = retiredRoute(url.pathname);
      if (retired) { res.writeHead(retired.status, retired.headers); res.end(retired.body || undefined); return; }
      if (url.pathname.startsWith('/api/')) {
        const request = new Request(url, { method: req.method, headers: req.headers, ...(req.method === 'POST' ? { body: req, duplex: 'half' } : {}) });
        const response = await api(request, req.socket.remoteAddress || 'unknown');
        res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text()); return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
      if (url.pathname === '/admin') { res.writeHead(308, { Location: './admin/' }); res.end(); return; }
      if (url.pathname === '/kalshi' || url.pathname === '/geniuses') { res.writeHead(308, { Location: url.pathname + '/' }); res.end(); return; }
      const path = url.pathname;
      const pages = { '/': 'index.html', '/admin/': 'admin/index.html', '/kalshi/': 'kalshi/index.html', '/geniuses/': 'geniuses/index.html', '/capital/desk/': 'capital/desk/index.html', '/capital/committee/': 'capital/committee/index.html' };
      let filename = pages[path] || path.slice(1);
      const allowed = built
        ? /^(index\.html|sitemap\.xml|(?:admin|kalshi|geniuses|capital|capital\/desk|capital\/committee)\/index\.html|geniuses\/killer\.json|assets\/(?:(?:styles|desk|geniuses|no-js|capital)\.[a-f0-9]{12}\.css|(?:app|desk|desk-chart|geniuses|admin|chart|schema|capital)\.[a-f0-9]{12}\.js|favicon\.[a-f0-9]{12}\.svg))$/
        : /^(index\.html|sitemap\.xml|kalshi\/(?:index\.html|desk\.(?:css|js))|geniuses\/(?:index\.html|geniuses\.(?:css|js)|no-js\.css|killer\.json)|styles\.css|app\.js|chart\.js|desk-chart\.js|favicon\.svg|admin\/(index\.html|admin\.js)|capital\/(index\.html|capital\.(?:css|js)|schema\.js|(?:desk|committee)\/index\.html))$/;
      if (!allowed.test(filename) && !/^fonts\/(?:ibm-plex-(?:mono|sans-condensed)-latin-[56]00-normal\.woff2|IBM-Plex-LICENSE\.txt)$/.test(filename) && !['preview.png','kalshi/preview.png','geniuses/preview.png'].includes(filename)) { res.writeHead(404); res.end('Not found'); return; }
      const content = await readFile(new URL(filename, root));
      const type = filename.endsWith('.woff2') ? 'font/woff2' : filename.endsWith('.txt') ? 'text/plain' : filename.endsWith('.xml') ? 'application/xml' : filename.endsWith('.html') ? 'text/html' : filename.endsWith('.css') ? 'text/css' : filename.endsWith('.js') ? 'text/javascript' : filename.endsWith('.json') ? 'application/json' : filename.endsWith('.png') ? 'image/png' : 'image/svg+xml';
      res.writeHead(200, { ...securityHeaders, 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) { res.writeHead(error.code === 'ENOENT' ? 404 : 503); res.end('Unable to load. Please retry.'); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production') throw new Error('Use npm run deploy for persistent Cloudflare hosting. This server is local development only.');
  await import('./scripts/setup.mjs');
  const vars = Object.fromEntries((await readFile(new URL('./.dev.vars', import.meta.url), 'utf8')).trim().split('\n').map(line => line.split('=')));
  const database = await openDatabase({ filename: new URL('./.data/exchange.sqlite', import.meta.url).pathname });
  const api = createApi(await createExchange(database), { sessionSecret: vars.SESSION_SECRET, adminKey: vars.ADMIN_KEY });
  const port = Number(process.env.PORT || 4173), origin = `http://localhost:${port}`;
  const server = createServer(api, { built: process.argv.includes('--built'), origin });
  server.listen(port, '127.0.0.1', () => console.log(`Blake's site → ${origin}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(async () => { await database.close(); process.exit(0); }));
}
