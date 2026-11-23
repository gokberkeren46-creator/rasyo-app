const { fetchBistQuote, setCorsAndJsonHeaders } = require('./_lib/marketProviders');

module.exports = async (req, res) => {
  setCorsAndJsonHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/api/bist-quote', 'http://localhost');
  const rawSymbol =
    (req.query && (req.query.symbol || req.query.code)) ??
    reqUrl.searchParams.get('symbol') ??
    reqUrl.searchParams.get('code') ??
    '';
  const rawForce = (req.query && req.query.force) ?? reqUrl.searchParams.get('force') ?? '0';
  const force = rawForce === '1' || rawForce === 'true';

  const result = await fetchBistQuote(rawSymbol, force);
  res.statusCode = result.statusCode;
  res.end(JSON.stringify(result.payload));
};
