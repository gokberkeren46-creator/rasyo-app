const { fetchGoogleFinanceRates, setCorsAndJsonHeaders } = require('./_lib/marketProviders');

module.exports = async (req, res) => {
  setCorsAndJsonHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const result = await fetchGoogleFinanceRates();
  res.statusCode = result.statusCode;
  res.end(JSON.stringify(result.payload));
};
