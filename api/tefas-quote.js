const { fetchTefasQuote, setCorsAndJsonHeaders } = require('./_lib/marketProviders');

module.exports = async (req, res) => {
  setCorsAndJsonHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/api/tefas-quote', 'http://localhost');
  const rawCode = (req.query && req.query.code) ?? reqUrl.searchParams.get('code') ?? '';
  const rawKind = (req.query && req.query.kind) ?? reqUrl.searchParams.get('kind') ?? 'AUTO';
  const rawForce = (req.query && req.query.force) ?? reqUrl.searchParams.get('force') ?? '0';
  const force = rawForce === '1' || rawForce === 'true';

  const result = await fetchTefasQuote(rawCode, rawKind, force);
  res.statusCode = result.statusCode;
  res.end(JSON.stringify(result.payload));
};
