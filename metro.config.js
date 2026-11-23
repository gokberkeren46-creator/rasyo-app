const { getDefaultConfig } = require('expo/metro-config');
const {
  setCorsAndJsonHeaders,
  fetchGoogleFinanceRates,
  fetchTefasQuote,
  fetchBistQuote,
} = require('./api/_lib/marketProviders');

const config = getDefaultConfig(__dirname);

config.server = config.server || {};
const originalEnhanceMiddleware = config.server.enhanceMiddleware;

config.server.enhanceMiddleware = (metroMiddleware, server) => {
  const middleware = originalEnhanceMiddleware
    ? originalEnhanceMiddleware(metroMiddleware, server)
    : metroMiddleware;

  return async (req, res, next) => {
    const pathname = (req.url || '').split('?')[0];

    if (pathname === '/api/tefas-quote') {
      const reqUrl = new URL(req.url || '/api/tefas-quote', 'http://localhost');
      const code = reqUrl.searchParams.get('code') || '';
      const kind = reqUrl.searchParams.get('kind') || 'AUTO';
      const force =
        reqUrl.searchParams.get('force') === '1' || reqUrl.searchParams.get('force') === 'true';
      const result = await fetchTefasQuote(code, kind, force);
      setCorsAndJsonHeaders(res);
      res.statusCode = result.statusCode;
      res.end(JSON.stringify(result.payload));
      return;
    }

    if (pathname === '/api/bist-quote') {
      const reqUrl = new URL(req.url || '/api/bist-quote', 'http://localhost');
      const symbol = reqUrl.searchParams.get('symbol') || reqUrl.searchParams.get('code') || '';
      const force =
        reqUrl.searchParams.get('force') === '1' || reqUrl.searchParams.get('force') === 'true';
      const result = await fetchBistQuote(symbol, force);
      setCorsAndJsonHeaders(res);
      res.statusCode = result.statusCode;
      res.end(JSON.stringify(result.payload));
      return;
    }

    if (pathname === '/api/google-finance-rates') {
      const result = await fetchGoogleFinanceRates();
      setCorsAndJsonHeaders(res);
      res.statusCode = result.statusCode;
      res.end(JSON.stringify(result.payload));
      return;
    }

    return middleware(req, res, next);
  };
};

module.exports = config;
