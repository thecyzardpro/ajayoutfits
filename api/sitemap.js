const { SITE, getProducts, productUrl, esc } = require('../lib/ao-seo');

const IMAGE_KEY = /image|photo|picture|gallery|media|thumbnail|thumb/i;
const PLACEHOLDER_IMAGE = /^https?:\/\/(?:www\.)?placehold\.co(?:\/|$)/i;
const MAX_IMAGES_PER_PRODUCT = 10;

function addImageCandidate(output, value) {
  if (typeof value !== 'string') return;
  const url = value.trim();
  if (/^https?:\/\//i.test(url) && !PLACEHOLDER_IMAGE.test(url)) output.add(url);
}

// Accept the common Supabase shapes used by product uploads:
// image/image_url, images[], photos[], gallery[], and nested {url,src,path} objects.
function collectImageValue(output, value, depth = 0) {
  if (value == null || depth > 5) return;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if ((trimmed.startsWith('[') && trimmed.endsWith(']')) ||
        (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
      try {
        collectImageValue(output, JSON.parse(trimmed), depth + 1);
        return;
      } catch (_) {}
    }
    addImageCandidate(output, trimmed);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectImageValue(output, item, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const nested of Object.values(value)) collectImageValue(output, nested, depth + 1);
  }
}

function imageUrls(product) {
  const found = new Set();
  if (!product || typeof product !== 'object') return [];

  // Prefer the canonical fields first so the primary product image remains first.
  collectImageValue(found, product.image);
  collectImageValue(found, product.images);

  // Also catch alternate and nested image fields returned from Supabase row.data.
  for (const [key, value] of Object.entries(product)) {
    if (key === 'image' || key === 'images') continue;
    if (IMAGE_KEY.test(key)) collectImageValue(found, value);
  }

  return [...found].slice(0, MAX_IMAGES_PER_PRODUCT);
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
      const images = imageUrls(product)
        .map(url => `<image:image><image:loc>${esc(url)}</image:loc></image:image>`)
        .join('');
      // Keep every existing product URL; image metadata is additive only.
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

module.exports.imageUrls = imageUrls;
