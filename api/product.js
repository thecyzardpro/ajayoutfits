const {
  SITE,
  BRAND_LOGO,
  getProduct,
  productSchema,
  productDescription,
  productUrl,
  plain,
  esc
} = require('../lib/ao-seo');

function safeImage(value) {
  const url = String(value || '').trim();
  return /^https?:\/\//i.test(url) && !/^https?:\/\/(?:www\.)?placehold\.co(?:\/|$)/i.test(url) ? url : '';
}

function renderProductPage(product) {
  const name = plain(product.name, 180);
  const brand = plain(product.brand, 120);
  const category = plain(product.category || 'Fashion', 100);
  const description = productDescription(product);
  const url = productUrl(product.id);
  const storeProductUrl = `${SITE}/?product=${encodeURIComponent(String(product.id))}`;
  const price = Number(product.price || 0);
  const trackedStock = Number(product.stock ?? 0);
  const reservedStock = Number(product.reserved ?? 0);
  const availableStock = Number.isFinite(trackedStock) && Number.isFinite(reservedStock)
    ? Math.max(0, trackedStock - Math.max(0, reservedStock)) : 0;
  const available = availableStock > 0;
  const gallery = [...new Set([
    safeImage(product.image),
    ...(Array.isArray(product.images) ? product.images.map(safeImage) : [])
  ].filter(Boolean))];
  const image = gallery[0] || BRAND_LOGO;
  const imageMarkup = gallery.length
    ? `<img class="product-image" src="${esc(image)}" alt="${esc(name)} by ${esc(brand)}" fetchpriority="high" decoding="async">`
    : `<div class="product-image product-image-fallback" role="img" aria-label="Ajay Outfits product image unavailable"><img src="${esc(BRAND_LOGO)}" alt="Ajay Outfits"></div>`;
  const schema = productSchema(product);
  if (gallery.length) schema.image = gallery; else delete schema.image;
  schema.mainEntityOfPage = { '@type': 'WebPage', '@id': url };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
      { '@type': 'ListItem', position: 2, name: category, item: `${SITE}/#shop` },
      { '@type': 'ListItem', position: 3, name, item: url }
    ]
  };
  const jsonLd = JSON.stringify([schema, breadcrumb]).replace(/</g, '\\u003c');
  const currency = 'USD'; // Store prices and checkout orders use USD as the base currency.
  const formattedPrice = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(price);
  const stockText = available ? `Available in stock: ${availableStock}` : 'Currently out of stock';
  const stockClass = available ? 'available' : 'unavailable';
  const safeDesc = plain(product.desc || product.description || description, 5000);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#171815">
<title>${esc(name)} | ${esc(brand)} | Ajay Outfits</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="Ajay Outfits">
<meta property="og:title" content="${esc(name)} | ${esc(brand)} | Ajay Outfits">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="product">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
<meta property="product:price:amount" content="${price.toFixed(2)}">
<meta property="product:price:currency" content="${currency}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(name)} | Ajay Outfits">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<script type="application/ld+json">${jsonLd}</script>
<style>
:root{color-scheme:light dark;--page:#f5f4f0;--surface:#fff;--ink:#171815;--muted:#6e7069;--line:#deded6;--accent:#171815;--accent-ink:#fff;--soft:#ecece5;--shadow:0 18px 60px #14150f12}
html[data-theme=dark]{color-scheme:dark;--page:#11120f;--surface:#1b1c18;--ink:#f4f4ef;--muted:#b1b2aa;--line:#393a34;--accent:#f4f4ef;--accent-ink:#171815;--soft:#292a25;--shadow:0 18px 60px #0005}html[data-theme=light]{color-scheme:light;--page:#f5f4f0;--surface:#fff;--ink:#171815;--muted:#6e7069;--line:#deded6;--accent:#171815;--accent-ink:#fff;--soft:#ecece5;--shadow:0 18px 60px #14150f12}
*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.55}a{color:inherit}.shell{width:min(1120px,calc(100% - 40px));margin:auto}.topbar{border-bottom:1px solid var(--line);background:var(--surface)}.topbar-inner{min-height:76px;display:flex;align-items:center;justify-content:space-between;gap:20px}.brandmark{font-size:15px;font-weight:850;letter-spacing:.12em;text-decoration:none}.brandmark span{font-weight:500;letter-spacing:.04em;color:var(--muted)}.top-actions{display:flex;align-items:center;gap:18px}.backlink{font-size:13px;font-weight:700;text-decoration:none;color:var(--muted)}.backlink:hover{color:var(--ink)}.theme-button{width:38px;height:38px;border:1px solid var(--line);border-radius:50%;background:transparent;color:var(--ink);display:grid;place-items:center;font:inherit;font-size:16px;cursor:pointer}.theme-button:focus-visible,.backlink:focus-visible,.brandmark:focus-visible{outline:2px solid var(--ink);outline-offset:3px}.crumbs{padding:24px 0 12px;color:var(--muted);font-size:12px}.crumbs a{text-decoration:none}.product{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(300px,.95fr);gap:clamp(28px,6vw,76px);align-items:start;padding:12px 0 72px}.visual{background:var(--soft);border:1px solid var(--line);border-radius:20px;overflow:hidden;min-height:360px;display:grid;place-items:center}.product-image{display:block;width:100%;height:auto;max-height:720px;object-fit:contain;aspect-ratio:4/5}.product-image-fallback{padding:40px}.product-image-fallback img{width:min(45%,220px);height:auto;opacity:.8}.info{padding:clamp(8px,2vw,24px) 0}.eyebrow{font-size:11px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}h1{font-size:clamp(30px,4.5vw,52px);line-height:1.08;letter-spacing:-.045em;margin:14px 0 10px}.category{color:var(--muted);font-size:14px}.price{font-size:25px;font-weight:800;letter-spacing:-.025em;margin:25px 0 8px}.stock{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:750;margin:0 0 24px}.stock:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}.available{color:#27834c}.unavailable{color:#b77935}.description{font-size:15px;color:var(--muted);white-space:pre-line;border-top:1px solid var(--line);padding-top:22px;margin-top:10px}.actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}.button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-size:13px;font-weight:800;text-decoration:none;border:1px solid var(--accent)}.button.secondary{background:transparent;color:var(--ink);border-color:var(--line)}.trust{border-top:1px solid var(--line);padding:24px 0 38px;color:var(--muted);font-size:12px}.footer{border-top:1px solid var(--line);padding:22px 0;color:var(--muted);font-size:11px}.footer a{text-decoration:none}
@media(max-width:760px){.shell{width:min(100% - 28px,560px)}.topbar-inner{min-height:64px}.product{grid-template-columns:1fr;gap:20px;padding-bottom:48px}.visual{min-height:0;border-radius:15px}.product-image{max-height:560px}.info{padding:8px 0}h1{font-size:clamp(29px,9vw,42px)}.price{margin-top:18px}.actions{display:grid;grid-template-columns:1fr}.button{width:100%}}
</style>
</head>
<body>
<header class="topbar"><div class="shell topbar-inner"><a class="brandmark" href="${SITE}/">AJAY <span>OUTFITS</span></a><div class="top-actions"><a class="backlink" href="${SITE}/">Back to the store <span aria-hidden="true">↗</span></a><button class="theme-button" id="aoSeoThemeButton" type="button" aria-label="Change theme" title="Change theme">◐</button></div></div></header>
<main class="shell">
<nav class="crumbs" aria-label="Breadcrumb"><a href="${SITE}/">Home</a> / <a href="${SITE}/#shop">${esc(category)}</a> / <span>${esc(name)}</span></nav>
<article class="product" itemscope itemtype="https://schema.org/Product">
<div class="visual">${imageMarkup}</div>
<div class="info"><div class="eyebrow">${esc(brand)}</div><h1 itemprop="name">${esc(name)}</h1><div class="category">${esc(category)}</div>
<div class="price" itemprop="offers" itemscope itemtype="https://schema.org/Offer"><meta itemprop="priceCurrency" content="${currency}"><meta itemprop="price" content="${price.toFixed(2)}">${esc(formattedPrice)}</div>
<p class="stock ${stockClass}">${stockText}</p>
<div class="description" itemprop="description">${esc(safeDesc)}</div>
<div class="actions"><a class="button" href="${esc(storeProductUrl)}">View product in store</a><a class="button secondary" href="${SITE}/#shop">Continue shopping</a></div>
</div></article>
<section class="trust"><strong>The home for the stylish you.</strong><br>Discover curated fashion at Ajay Outfits.</section>
</main>
<footer class="footer"><div class="shell">© ${new Date().getUTCFullYear()} Ajay Outfits. <a href="${SITE}/">Visit the store</a>.</div></footer>
<script>(function(){var key="ajay_outfits:ao_theme",root=document.documentElement,button=document.getElementById("aoSeoThemeButton");function apply(mode){if(mode==="light"||mode==="dark")root.setAttribute("data-theme",mode);else root.removeAttribute("data-theme");if(button){button.textContent=mode==="dark"?"☼":mode==="light"?"◑":"◐";button.setAttribute("aria-label","Theme: "+(mode||"default")+". Change theme");button.title="Theme: "+(mode||"default")+". Click to change"}}var mode="default";try{mode=localStorage.getItem(key)||"default"}catch(_){}if(!["default","light","dark"].includes(mode))mode="default";apply(mode);if(button)button.addEventListener("click",function(){var next=mode==="default"?"light":mode==="light"?"dark":"default";mode=next;try{localStorage.setItem(key,mode)}catch(_){}apply(mode)})})();</script>
</body></html>`;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end('Method Not Allowed');
  }
  const id = String(req.query?.id || '').trim();
  if (!id || id.length > 180) return res.status(400).send('Invalid product URL');
  try {
    const product = await getProduct(id);
    if (!product) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      return res.status(404).send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><title>Product not found | Ajay Outfits</title></head><body><main><h1>Product not found</h1><p>This product may have been removed from Ajay Outfits.</p><a href="/">Return to Ajay Outfits</a></main></body></html>');
    }
    const html = renderProductPage(product);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, max-age=0, must-revalidate');
    res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(html);
  } catch (error) {
    console.error('[AO SEO product page]', error);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '60');
    return res.status(503).send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Ajay Outfits</title></head><body><main><h1>Ajay Outfits</h1><p>Product details are temporarily unavailable. Please try again.</p><a href="/">Visit the store</a></main></body></html>');
  }
};

// Exported for deterministic offline smoke tests; Vercel invokes the default handler above.
module.exports.renderProductPage = renderProductPage;
