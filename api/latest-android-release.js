const { setCorsAndJsonHeaders } = require('./_lib/marketProviders');

const REPO_OWNER = 'gokberkeren46-creator';
const REPO_NAME = 'rasyo-app';
const RELEASES_PAGE_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest`;

module.exports = async function handler(req, res) {
  setCorsAndJsonHeaders(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'HesapKitap-App-Updater',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const resp = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
      { headers }
    );

    if (!resp.ok) {
      return res.status(200).json({
        ok: false,
        releaseUrl: RELEASES_PAGE_URL,
        error:
          resp.status === 404
            ? 'Henüz yayınlanmış GitHub Release bulunamadı veya depo gizli.'
            : `GitHub API yanıtı: ${resp.status}`,
      });
    }

    const data = await resp.json();
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apkAsset = assets.find(
      (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')
    );

    return res.status(200).json({
      ok: true,
      tagName: data.tag_name || '',
      latestVersion: String(data.tag_name || '').replace(/^v\.?/i, ''),
      releaseUrl: data.html_url || RELEASES_PAGE_URL,
      apkUrl: apkAsset?.browser_download_url || data.html_url || RELEASES_PAGE_URL,
      apkName: apkAsset?.name || null,
      publishedAt: data.published_at || null,
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      releaseUrl: RELEASES_PAGE_URL,
      error: err instanceof Error ? err.message : 'Güncelleme kontrolü başarısız.',
    });
  }
};
