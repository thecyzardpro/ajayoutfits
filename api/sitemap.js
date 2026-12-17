const { SITE, getProducts, productUrl, esc } = require('../lib/ao-seo');

function imageUrls(product) {
  const values = [product.image, ...(Array.isArray(product.images) ? product.images : [])];
  return [...new Set(values.map(value => String(value || '').trim()).filter(value => /^https?:\/\//i.test(value) && !/^https?:\/\/(?:www\.)?placehold\.co(?:\/|$)/i.test(value)))].slice(0, 10);
}

function safeLastmod(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end('Method Not Allowed');
  }
  try {
    const products = await getProducts();
    const entries = [`<url><loc>${esc(`${SITE}/`)}</loc></url>`];
    for (const product of products) {
      const lastmod = safeLastmod(product._rowUpdatedAt);
      const images = imageUrls(product).map(url => `<image:image><image:loc>${esc(url)}</image:loc></image:image>`).join('');
      entries.push(`<url><loc>${esc(productUrl(product.id))}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}${images}</url>`);
    }
    const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${entries.join('')}</urlset>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600');
    res.setHeader('CDN-Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(body);
  } catch (error) {
    console.error('[AO SEO sitemap]', error);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).type('text/plain').send('Sitemap temporarily unavailable.');
  }
};
