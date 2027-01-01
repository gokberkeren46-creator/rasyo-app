const fs = require('fs');
const http = require('http');
const path = require('path');

const HOST = '0.0.0.0';
const PORT = Number(process.env.PORT) || 8080;
const ROOT_DIR = process.cwd();
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const API_ROUTES = {
  '/api/google-finance-rates': require('./api/google-finance-rates'),
  '/api/tefas-quote': require('./api/tefas-quote'),
  '/api/bist-quote': require('./api/bist-quote'),
  '/api/latest-android-release': require('./api/latest-android-release'),
  '/api/daily-snapshot': require('./api/daily-snapshot'),
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

function decorateReqRes(req, res, parsedUrl) {
  const query = {};
  for (const [k, v] of parsedUrl.searchParams.entries()) {
    query[k] = v;
  }
  req.query = query;

  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify(payload));
    return res;
  };
}

function resolveSafeFile(baseDir, urlPathname) {
  const decoded = decodeURIComponent(urlPathname);
  const candidate = path.normalize(path.join(baseDir, decoded));
  if (!candidate.startsWith(baseDir)) {
    return null;
  }
  try {
    const stat = fs.statSync(candidate);
    if (stat.isFile()) return candidate;
  } catch {
    // Not found
  }
  return null;
}

function sendFile(res, filePath, urlPathname) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (urlPathname.startsWith('/_expo/static/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (ext === '.html' || urlPathname === '/sw.js' || urlPathname === '/manifest.json') {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=3600');
  }

  res.statusCode = 200;
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/healthz') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true, app: 'Hesap & Kitap', version: '3.0.0' }));
      return;
    }

    const apiHandler = API_ROUTES[pathname];
    if (apiHandler) {
      decorateReqRes(req, res, parsedUrl);
      await apiHandler(req, res);
      return;
    }

    if (pathname.startsWith('/api/')) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: 'API endpoint bulunamadı.' }));
      return;
    }

    const requestedPath = pathname === '/' ? '/index.html' : parsedUrl.pathname;
    const distFile = resolveSafeFile(DIST_DIR, requestedPath);
    if (distFile) {
      sendFile(res, distFile, requestedPath);
      return;
    }

    const publicFile = resolveSafeFile(PUBLIC_DIR, requestedPath);
    if (publicFile) {
      sendFile(res, publicFile, requestedPath);
      return;
    }

    // SPA fallback to dist/index.html
    const indexHtml = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexHtml)) {
      sendFile(res, indexHtml, '/index.html');
      return;
    }

    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Hesap & Kitap Web paketi (dist/) bulunamadı. Lütfen önce "npm run build:web" çalıştırın.');
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Sunucu hatası',
      })
    );
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Hesap & Kitap Cloud Run server listening on http://${HOST}:${PORT}`);
});
