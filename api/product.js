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
    : `<div class="product-image-fallback" role="img" aria-label="Ajay Outfits product image unavailable"><img src="${esc(BRAND_LOGO)}" alt="Ajay Outfits hanger logo"></div>`;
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
  const currency = 'USD';
  const formattedPrice = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(price);
  const stockText = available ? `Available in stock: ${availableStock}` : 'Currently out of stock';
  const stockClass = available ? 'available' : 'unavailable';
  const safeDesc = plain(product.desc || product.description || description, 5000);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f8f8f6">
<title>${esc(name)} | ${esc(brand)} | Ajay Outfits</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" type="image/png" href="${esc(BRAND_LOGO)}">
<link rel="preconnect" href="https://dffhwmlojjosgspzwtzj.supabase.co" crossorigin>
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
:root{
  color-scheme:light;
  --ao-font:Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;
  --ao-display:"Iowan Old Style","Baskerville","Palatino Linotype",Georgia,serif;
  --bg:#f8f8f6;--panel:#fff;--ink:#17191d;--muted:#555c66;
  --line:#d9dce0;--soft:#f0f1f2;--accent:#626a74;
  --shadow:0 14px 42px rgba(20,24,30,.07);--focus:#555e69;
}
html[data-theme="light"]{color-scheme:light;--bg:#fff;--panel:#fff;--ink:#17191d;--muted:#555b67;--line:#e1e3e6;--soft:#f1f2f4;--accent:#626a74;--shadow:0 12px 36px rgba(20,24,30,.06);--focus:#555e69}
html[data-theme="dark"]{color-scheme:dark;--bg:#101114;--panel:#191b20;--ink:#f5f6f8;--muted:#c0c4cc;--line:#383c44;--soft:#24272d;--accent:#c3c8d0;--shadow:0 18px 55px rgba(0,0,0,.34);--focus:#c3c8d0}
*{box-sizing:border-box}
html{min-height:100%;font-family:var(--ao-font);text-rendering:optimizeLegibility;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{margin:0;min-height:100vh;background-color:var(--bg);background-image:radial-gradient(ellipse at 12% 8%,color-mix(in srgb,var(--accent) 8%,transparent),transparent 36%),radial-gradient(ellipse at 88% 32%,color-mix(in srgb,var(--ink) 3%,transparent),transparent 40%);background-attachment:fixed;color:var(--ink);font:15px/1.6 var(--ao-font);transition:background-color .2s,color .2s}
a{color:inherit;text-decoration:none}
button{font:inherit}
.shell{width:min(1440px,94%);margin-inline:auto}
.announcement{min-height:32px;display:flex;align-items:center;justify-content:center;padding:7px 14px;background:var(--ink);color:var(--bg);font-size:9px;font-weight:750;letter-spacing:.18em;text-align:center;text-transform:uppercase}
.site-header{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--bg) 94%,transparent);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-bottom:1px solid var(--line)}
.header-inner{min-height:76px;display:flex;align-items:center;justify-content:space-between;gap:20px}
.brandmark{display:inline-flex;align-items:center;gap:10px;min-width:0;color:var(--ink)}
.brandmark img{display:block;width:48px;height:48px;flex:0 0 48px;object-fit:contain;object-position:center}
.brand-wordmark{display:flex;flex-direction:column;gap:2px;min-width:0}
.brand-wordmark strong{font-family:var(--ao-display);font-size:20px;font-weight:650;line-height:1.05;letter-spacing:.025em}
.brand-wordmark small{font-size:9px;line-height:1.35;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.header-actions{display:flex;align-items:center;gap:12px}
.backlink{display:inline-flex;align-items:center;gap:8px;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;transition:color .18s}
.backlink:hover{color:var(--ink)}
.theme-button{width:40px;height:40px;display:grid;place-items:center;border:1px solid var(--line);border-radius:50%;background:var(--panel);color:var(--ink);cursor:pointer;font-size:16px;transition:background .18s,border-color .18s,transform .18s}
.theme-button:hover{transform:translateY(-1px);border-color:var(--accent)}
.theme-button:focus-visible,.backlink:focus-visible,.brandmark:focus-visible,.button:focus-visible{outline:2px solid var(--focus);outline-offset:4px}
.main{padding-bottom:24px}
.breadcrumbs{display:flex;align-items:center;flex-wrap:wrap;gap:9px;padding:28px 0 18px;color:var(--muted);font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
.breadcrumbs a{transition:color .18s}.breadcrumbs a:hover{color:var(--ink)}
.breadcrumbs .separator{opacity:.45}
.product-layout{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(320px,.92fr);gap:clamp(30px,6vw,88px);align-items:start;padding:8px 0 78px}
.gallery{position:relative;min-width:0;overflow:hidden;border:1px solid var(--line);border-radius:4px;background:var(--soft);box-shadow:var(--shadow)}
.gallery:after{content:"";position:absolute;inset:0;pointer-events:none;border:1px solid rgba(255,255,255,.12)}
.product-image{display:block;width:100%;height:auto;max-height:780px;min-height:420px;aspect-ratio:4/5;object-fit:contain;object-position:center;background:var(--soft)}
.product-image-fallback{min-height:420px;aspect-ratio:4/5;display:grid;place-items:center;padding:40px;background:var(--soft)}
.product-image-fallback img{width:min(42%,220px);height:auto;max-height:220px;object-fit:contain;opacity:.7}
.product-info{min-width:0;padding:clamp(8px,2vw,26px) 0}
.product-kicker{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.2em;text-transform:uppercase}
.product-kicker:before{content:"";width:24px;height:1px;background:var(--accent)}
h1{margin:17px 0 10px;font-family:var(--ao-display);font-size:clamp(38px,5vw,66px);font-weight:600;line-height:.99;letter-spacing:-.045em;text-wrap:balance;overflow-wrap:anywhere}
.product-category{color:var(--muted);font-size:12px;letter-spacing:.09em;text-transform:uppercase}
.price-block{display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;margin:30px 0 10px}
.price{font-size:clamp(25px,3vw,34px);font-weight:750;line-height:1.1;letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.price-note{color:var(--muted);font-size:10px;letter-spacing:.08em;text-transform:uppercase}
.stock{display:inline-flex;align-items:center;gap:9px;margin:12px 0 24px;font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.stock:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 0 4px color-mix(in srgb,currentColor 12%,transparent)}
.available{color:#27834c}.unavailable{color:#bd8745}
.description-wrap{border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:22px 0;margin:6px 0 24px}
.description-label{display:block;margin-bottom:9px;color:var(--muted);font-size:9px;font-weight:800;letter-spacing:.18em;text-transform:uppercase}
.description{margin:0;color:var(--muted);font-size:14px;line-height:1.85;white-space:pre-line;overflow-wrap:anywhere}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:28px}
.button{min-height:50px;display:inline-flex;align-items:center;justify-content:center;gap:10px;padding:13px 18px;border:1px solid var(--ink);background:var(--ink);color:var(--bg);font-size:9px;font-weight:850;letter-spacing:.13em;text-align:center;text-transform:uppercase;transition:transform .18s,opacity .18s,background .18s,color .18s}
.button:hover{transform:translateY(-2px);opacity:.88}
.button.secondary{background:transparent;color:var(--ink);border-color:var(--line)}
.service-notes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:28px}
.service-note{display:flex;align-items:flex-start;gap:10px;padding:13px 12px;border:1px solid var(--line);background:color-mix(in srgb,var(--panel) 72%,transparent)}
.service-note svg{width:17px;height:17px;flex:0 0 17px;stroke:var(--muted);fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.service-note span{display:block;color:var(--muted);font-size:10px;line-height:1.5}
.service-note strong{display:block;margin-bottom:2px;color:var(--ink);font-size:9px;letter-spacing:.08em;text-transform:uppercase}
.brand-promise{display:flex;align-items:center;gap:18px;margin:8px 0 50px;padding:22px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.brand-promise img{width:42px;height:42px;object-fit:contain;opacity:.82}
.brand-promise strong{display:block;font-family:var(--ao-display);font-size:20px;font-weight:600;letter-spacing:-.015em}
.brand-promise span{display:block;color:var(--muted);font-size:11px}
.site-footer{border-top:1px solid var(--line);background:color-mix(in srgb,var(--panel) 78%,transparent)}
.footer-inner{min-height:92px;display:flex;align-items:center;justify-content:space-between;gap:18px;padding:18px 0;color:var(--muted);font-size:10px}
.footer-inner a{font-weight:750;letter-spacing:.08em;text-transform:uppercase}
.footer-inner a:hover{color:var(--ink)}
@media(max-width:900px){.product-layout{gap:34px;grid-template-columns:minmax(0,1fr) minmax(280px,.9fr)}h1{font-size:clamp(34px,5vw,48px)}}
@media(max-width:680px){
  .shell{width:92%}.announcement{font-size:8px;letter-spacing:.13em}
  .header-inner{min-height:64px;gap:10px}.brandmark{gap:7px}.brandmark img{width:39px;height:39px;flex-basis:39px}
  .brand-wordmark strong{font-size:15px}.brand-wordmark small{font-size:7px;letter-spacing:.1em}
  .header-actions{gap:8px}.backlink{font-size:8px;letter-spacing:.07em}.theme-button{width:36px;height:36px}
  .breadcrumbs{padding:20px 0 14px;font-size:9px;gap:7px}
  .product-layout{grid-template-columns:1fr;gap:20px;padding:0 0 48px}
  .gallery{border-radius:3px}.product-image{min-height:0;max-height:620px;aspect-ratio:4/4.7}
  .product-image-fallback{min-height:0;aspect-ratio:4/4.7}
  .product-info{padding:8px 0 0}.product-kicker{font-size:9px}
  h1{font-size:clamp(34px,9vw,48px);margin:13px 0 8px}
  .price-block{margin:22px 0 8px}.price{font-size:29px}
  .description-wrap{padding:18px 0;margin-bottom:18px}
  .actions{grid-template-columns:1fr;gap:9px;margin-top:22px}.button{min-height:48px}
  .service-notes{gap:8px;margin-top:18px}.service-note{padding:11px 9px}
  .brand-promise{margin:0 0 32px;padding:18px 0}.brand-promise strong{font-size:18px}
  .footer-inner{min-height:76px;align-items:flex-start;flex-direction:column;justify-content:center;gap:8px}
}
@media(max-width:360px){.brand-wordmark small{display:none}.backlink{font-size:7px}.service-notes{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;transition:none!important}}
</style>
</head>
<body>
<div class="announcement">THE HOME FOR THE STYLISH YOU</div>
<header class="site-header">
  <div class="shell header-inner">
    <a class="brandmark" href="${SITE}/" aria-label="Ajay Outfits home">
      <img src="${esc(BRAND_LOGO)}" alt="Ajay Outfits hanger logo" width="48" height="48" decoding="async">
      <span class="brand-wordmark"><strong>AJAY OUTFITS</strong><small>The home for the stylish you</small></span>
    </a>
    <div class="header-actions">
      <a class="backlink" href="${SITE}/">Back to store <span aria-hidden="true">↗</span></a>
      <button class="theme-button" id="aoSeoThemeButton" type="button" aria-label="Change theme" title="Change theme">◐</button>
    </div>
  </div>
</header>
<main class="shell main">
  <nav class="breadcrumbs" aria-label="Breadcrumb">
    <a href="${SITE}/">Home</a><span class="separator" aria-hidden="true">/</span>
    <a href="${SITE}/#shop">${esc(category)}</a><span class="separator" aria-hidden="true">/</span>
    <span aria-current="page">${esc(name)}</span>
  </nav>
  <article class="product-layout" itemscope itemtype="https://schema.org/Product">
    <div class="gallery">${imageMarkup}</div>
    <div class="product-info">
      <div class="product-kicker">${esc(brand)}</div>
      <h1 itemprop="name">${esc(name)}</h1>
      <div class="product-category">${esc(category)}</div>
      <div class="price-block">
        <div class="price" itemprop="offers" itemscope itemtype="https://schema.org/Offer">
          <meta itemprop="priceCurrency" content="${currency}">
          <meta itemprop="price" content="${price.toFixed(2)}">${esc(formattedPrice)}
        </div>
        <span class="price-note">Store price · ${currency}</span>
      </div>
      <p class="stock ${stockClass}">${stockText}</p>
      <div class="description-wrap">
        <span class="description-label">Product details</span>
        <div class="description" itemprop="description">${esc(safeDesc)}</div>
      </div>
      <div class="actions">
        <a class="button" href="${esc(storeProductUrl)}">View product in store <span aria-hidden="true">↗</span></a>
        <a class="button secondary" href="${SITE}/#shop">Continue shopping</a>
      </div>
      <div class="service-notes">
        <div class="service-note">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z"/><circle cx="7" cy="19" r="1.5"/><circle cx="18" cy="19" r="1.5"/></svg>
          <span><strong>Shopping made simple</strong>Continue securely on the Ajay Outfits store.</span>
        </div>
        <div class="service-note">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 19 6v5c0 4.5-2.9 8-7 10-4.1-2-7-5.5-7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>
          <span><strong>Live catalogue</strong>Product details are served from the store catalogue.</span>
        </div>
      </div>
    </div>
  </article>
  <section class="brand-promise">
    <img src="${esc(BRAND_LOGO)}" alt="" width="42" height="42" loading="lazy">
    <div><strong>The home for the stylish you.</strong><span>Discover curated fashion at Ajay Outfits.</span></div>
  </section>
</main>
<footer class="site-footer">
  <div class="shell footer-inner"><span>© ${new Date().getUTCFullYear()} Ajay Outfits. All rights reserved.</span><a href="${SITE}/">Visit the official store ↗</a></div>
</footer>
<script>
(function(){
  var key="ajay_outfits:ao_theme",root=document.documentElement,button=document.getElementById("aoSeoThemeButton");
  function apply(mode){
    if(mode==="light"||mode==="dark")root.setAttribute("data-theme",mode);else root.removeAttribute("data-theme");
    if(button){button.textContent=mode==="dark"?"☼":mode==="light"?"◑":"◐";button.setAttribute("aria-label","Theme: "+(mode||"system default")+". Change theme");button.title="Theme: "+(mode||"system default")+". Click to change"}
    var meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute("content",mode==="dark"?"#101114":"#f8f8f6");
  }
  var mode="default";try{mode=localStorage.getItem(key)||"default"}catch(_){}
  if(!["default","light","dark"].includes(mode))mode="default";
  apply(mode);
  if(button)button.addEventListener("click",function(){mode=mode==="default"?"light":mode==="light"?"dark":"default";try{localStorage.setItem(key,mode)}catch(_){}apply(mode)});
})();
</script>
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
