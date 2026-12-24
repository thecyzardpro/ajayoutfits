const {
  SITE,
  getProduct,
  productSchema,
  productTitle,
  productDescription,
  productUrl,
  plain,
  esc,
  stableRef,
  productImages
} = require('../lib/ao-seo');

// Use the root favicon as the product-page brand logo, preserving the existing presentation.
const BRAND_LOGO = '/favicon.png';
const BRAND_FAVICON = '/favicon.png';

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
  const gallery = productImages(product).map(safeImage).filter(Boolean);
  const image = gallery[0] || BRAND_LOGO;
  const imageMarkup = gallery.length
    ? `<img class="product-image" src="${esc(image)}" alt="${esc(name)} by ${esc(brand)}" fetchpriority="high" decoding="async">`
    : `<div class="product-image-fallback" role="img" aria-label="Ajay Outfits hanger logo"><img src="${esc(BRAND_LOGO)}" alt="Ajay Outfits hanger logo" decoding="async"></div>`;
  // Emit one authoritative Product JSON-LD node only when the listing has
  // the real data Google requires for a product rich result. This prevents
  // incomplete future uploads from creating invalid Product/Offer items.
  const rawPrice = product.price;
  const hasValidPrice = rawPrice !== null && rawPrice !== undefined &&
    String(rawPrice).trim() !== '' && Number.isFinite(Number(rawPrice)) && Number(rawPrice) >= 0;
  const schema = productSchema(product);
  if (hasValidPrice && gallery.length) {
    schema.image = gallery;
    schema.offers = {
      '@type': 'Offer',
      url,
      priceCurrency: 'USD',
      price: Number(rawPrice).toFixed(2),
      availability: available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: 'Ajay Outfits' }
    };
    schema.mainEntityOfPage = { '@type': 'WebPage', '@id': url };
  } else {
    // No Product node is published until a real price and product photo exist.
    // BreadcrumbList remains valid and the visible product page is unaffected.
    delete schema['@type'];
  }
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
      { '@type': 'ListItem', position: 2, name: category, item: `${SITE}/#shop` },
      { '@type': 'ListItem', position: 3, name, item: url }
    ]
  };
  const jsonLd = JSON.stringify([...(hasValidPrice && gallery.length ? [schema] : []), breadcrumb]).replace(/</g, '\\u003c');
  const currency = 'USD';
  const formattedPrice = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(price);
  const stockText = available ? `Available in stock: ${availableStock}` : 'Currently out of stock';
  const stockClass = available ? 'available' : 'unavailable';
  const rawDescription = plain(product.desc || product.description || '', 5000);
  const genericDescription = /^a new listing (?:in the ajay outfits catalogue|from .+)?\.?$/i.test(rawDescription);
  const safeDesc = rawDescription && !genericDescription ? rawDescription : description;
  const sellerName = plain(product.seller || product.sellerShopName || 'Ajay Outfits', 100);
  const productSize = plain(Array.isArray(product.sizes) ? product.sizes.join(', ') : (product.size || 'Not specified'), 100);
  const productCondition = plain(product.condition || 'Not specified', 60);
  const listingRef = stableRef(product.id);
  const listingFacts = [
    ['Brand', brand], ['Category', category], ['Size', productSize],
    ['Condition', productCondition], ['Seller', sellerName],
    ['Availability', stockText], ['Listing reference', 'AO-' + listingRef]
  ];

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f8f8f6">
<title>${esc(productTitle(product))}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" type="image/png" sizes="512x512" href="${BRAND_FAVICON}">
<link rel="apple-touch-icon" sizes="180x180" href="${BRAND_FAVICON}">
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
.brandmark img{display:block;width:48px;height:48px;flex:0 0 48px;object-fit:contain;object-position:center;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;filter:none!important;mix-blend-mode:normal}
.brand-wordmark{display:flex;flex-direction:column;gap:2px;min-width:0}
.brand-wordmark strong{font-family:var(--ao-display);font-size:20px;font-weight:650;line-height:1.05;letter-spacing:.025em}
.brand-wordmark small{font-size:9px;line-height:1.35;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.header-actions{display:flex;align-items:center;gap:16px}
.currency-switch{display:flex;align-items:center;gap:7px;color:var(--muted);font-size:10px;font-weight:750;letter-spacing:.06em}
.currency-switch select{appearance:none;-webkit-appearance:none;border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;color:var(--ink);font:inherit;font-size:10px;font-weight:850;letter-spacing:.04em;padding:5px 17px 5px 2px;cursor:pointer;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 7px) 50%,calc(100% - 3px) 50%;background-size:4px 4px;background-repeat:no-repeat}
.currency-switch select option{background:var(--bg);color:var(--ink)}
.currency-icon{display:inline-flex;align-items:center}.currency-icon svg{display:block}.currency-rate{font-size:9px;color:var(--muted);letter-spacing:0}
.backlink{display:inline-flex;align-items:center;gap:8px;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;transition:color .18s}
.backlink:hover{color:var(--ink)}
.theme-button{width:28px;height:32px;display:grid;place-items:center;padding:0;border:0;border-radius:0;background:transparent;color:var(--ink);cursor:pointer;transition:opacity .18s}
.theme-button:hover{opacity:.68}
.theme-glyph{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
.theme-button:focus-visible,.backlink:focus-visible,.brandmark:focus-visible,.button:focus-visible{outline:2px solid var(--focus);outline-offset:4px}
.main{padding-bottom:24px}
.breadcrumbs{display:flex;align-items:center;flex-wrap:wrap;gap:9px;padding:28px 0 18px;color:var(--muted);font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
.breadcrumbs a{transition:color .18s}.breadcrumbs a:hover{color:var(--ink)}
.breadcrumbs .separator{opacity:.45}
.product-layout{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(320px,.92fr);gap:clamp(30px,6vw,88px);align-items:start;padding:8px 0 78px}
.gallery{position:relative;min-width:0;overflow:hidden;border:1px solid var(--line);border-radius:4px;background:var(--soft);box-shadow:var(--shadow)}
.gallery:after{content:"";position:absolute;inset:0;pointer-events:none;border:1px solid rgba(255,255,255,.12)}
.product-image{display:block;width:100%;height:auto;max-height:780px;min-height:420px;aspect-ratio:4/5;object-fit:contain;object-position:center;background:var(--soft)}
.gallery.logo-only-gallery{overflow:visible;border:0;border-radius:0;background:transparent;box-shadow:none}
.gallery.logo-only-gallery:after{display:none}
.product-image-fallback{min-height:0;aspect-ratio:4/5;display:grid;place-items:center;padding:0;background:transparent!important;border:0;box-shadow:none}
.product-image-fallback img{display:block;width:48px;height:48px;max-height:none;object-fit:contain;opacity:1;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;filter:none!important;mix-blend-mode:normal}
.product-info{min-width:0;padding:clamp(8px,2vw,26px) 0}
.product-kicker{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.2em;text-transform:uppercase}
.product-kicker:before{content:none;display:none}
h1{margin:17px 0 10px;font-family:var(--ao-display);font-size:clamp(38px,5vw,66px);font-weight:600;line-height:.99;letter-spacing:-.045em;text-wrap:balance;overflow-wrap:anywhere}
.product-category{color:var(--muted);font-size:12px;letter-spacing:.09em;text-transform:uppercase}
.price-block{display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;margin:30px 0 10px}
.price{font-size:clamp(25px,3vw,34px);font-weight:750;line-height:1.1;letter-spacing:-.045em;font-variant-numeric:tabular-nums}
.price-note{color:var(--muted);font-size:10px;letter-spacing:.08em;text-transform:uppercase}
.stock{display:block;margin:12px 0 24px;color:var(--muted);font-size:10px;font-weight:750;letter-spacing:.1em;text-transform:uppercase}
.stock:before{content:none!important;display:none!important}
.available,.unavailable{color:var(--muted)}
.description-wrap{border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:22px 0;margin:6px 0 24px}
.description-label{display:block;margin-bottom:9px;color:var(--muted);font-size:9px;font-weight:800;letter-spacing:.18em;text-transform:uppercase}
.description{margin:0;color:var(--muted);font-size:14px;line-height:1.85;white-space:pre-line;overflow-wrap:anywhere}
.listing-details{margin:24px 0 8px;padding:20px 0;border-top:1px solid var(--line)}
.listing-details h2{margin:0 0 14px;font-size:17px;line-height:1.25;letter-spacing:-.025em}
.listing-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 22px;margin:0}
.listing-facts>div{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--line);min-width:0}
.listing-facts dt{color:var(--muted);font-size:11px}
.listing-facts dd{margin:0;text-align:right;font-size:11px;font-weight:700;overflow-wrap:anywhere}
.listing-note{margin:15px 0 0;color:var(--muted);font-size:12px;line-height:1.75}
@media(max-width:520px){.listing-facts{grid-template-columns:1fr}}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:28px}
.button{min-height:50px;display:inline-flex;align-items:center;justify-content:center;gap:10px;padding:13px 18px;border:1px solid var(--ink);background:var(--ink);color:var(--bg);font-size:9px;font-weight:850;letter-spacing:.13em;text-align:center;text-transform:uppercase;transition:transform .18s,opacity .18s,background .18s,color .18s}
.button:hover{transform:translateY(-2px);opacity:.88}
.button.secondary{background:transparent;color:var(--ink);border-color:var(--line)}
.service-notes{display:none!important}
.service-note{display:flex;align-items:flex-start;gap:10px;padding:13px 12px;border:1px solid var(--line);background:color-mix(in srgb,var(--panel) 72%,transparent)}
.service-note svg{width:17px;height:17px;flex:0 0 17px;stroke:var(--muted);fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.service-note span{display:block;color:var(--muted);font-size:10px;line-height:1.5}
.service-note strong{display:block;margin-bottom:2px;color:var(--ink);font-size:9px;letter-spacing:.08em;text-transform:uppercase}
.brand-promise{display:flex;align-items:center;gap:18px;margin:8px 0 50px;padding:22px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.brand-promise img{display:block;width:42px;height:42px;object-fit:contain;opacity:1;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;filter:none!important;mix-blend-mode:normal}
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
  .header-actions{gap:10px}.backlink{font-size:8px;letter-spacing:.07em}.theme-button{width:24px;height:30px}.currency-switch{gap:4px;font-size:9px}.currency-switch select{font-size:9px;min-width:54px;padding-right:14px}.currency-rate{display:none}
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
<header class="site-header">
  <div class="shell header-inner">
    <a class="brandmark" href="${SITE}/" aria-label="Ajay Outfits home">
      <img src="${esc(BRAND_LOGO)}" alt="Ajay Outfits hanger logo" width="48" height="48" decoding="async">
      <span class="brand-wordmark"><strong>AJAY OUTFITS</strong><small>The home for the stylish you</small></span>
    </a>
    <div class="header-actions">
      <a class="backlink" href="${SITE}/">Back to store</a>
      <label class="currency-switch" aria-label="Display currency"><span class="currency-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M12 3c2.3 2.4 3.4 5.4 3.4 9s-1.1 6.6-3.4 9c-2.3-2.4-3.4-5.4-3.4-9S9.7 3 12 3Z"/></svg></span><span>Currency</span><select id="aoSeoCurrencySelect" aria-label="Choose currency"><option value="USD">USD $</option><option value="TZS">TZS TSh</option></select><span class="currency-rate" id="aoSeoCurrencyRate" aria-live="polite"></span></label>
      <button class="theme-button" id="aoSeoThemeButton" type="button" aria-label="Change theme" title="Change theme"><svg class="theme-glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="17" height="12" rx="2"></rect><path d="M8 20h8M12 16v4"></path></svg></button>
    </div>
  </div>
</header>
<main class="shell main">
  <nav class="breadcrumbs" aria-label="Breadcrumb">
    <a href="${SITE}/">Home</a><span class="separator" aria-hidden="true">/</span>
    <a href="${SITE}/#shop">${esc(category)}</a><span class="separator" aria-hidden="true">/</span>
    <span aria-current="page">${esc(name)}</span>
  </nav>
  <article class="product-layout">
    <div class="gallery${gallery.length ? '' : ' logo-only-gallery'}">${imageMarkup}</div>
    <div class="product-info">
      <div class="product-kicker">${esc(brand)}</div>
      <h1>${esc(name)}</h1>
      <div class="product-category">${esc(category)}</div>
      <div class="price-block">
        <div class="price">
          ${esc(formattedPrice)}
        </div>
        <span class="price-note" id="aoSeoPriceNote">Store price · USD</span>
      </div>
      <p class="stock ${stockClass}">${stockText}</p>
      <div class="description-wrap">
        <span class="description-label">Product details</span>
        <div class="description">${esc(safeDesc)}</div>
      </div>
      <section class="listing-details" aria-labelledby="listing-details-title">
        <h2 id="listing-details-title">Listing information</h2>
        <dl class="listing-facts">${listingFacts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
        <p class="listing-note">Review the product photos, size, condition and current availability before ordering. Choose “View product in store” to open this exact listing and continue shopping.</p>
      </section>
      <section class="listing-details" aria-labelledby="buyer-guide-title">
        <h2 id="buyer-guide-title">Before you order</h2>
        <p>Check the photos and the listed ${esc(category.toLowerCase())} details for <strong>${esc(name)}</strong>. Confirm the size and condition shown above, then review the current stock status and displayed price.</p>
        <p>This page identifies one specific catalogue entry. Use reference <strong>AO-${listingRef}</strong> if you need to ask Ajay Outfits about this exact item. You can return to the official store to browse other available fashion, footwear and accessories.</p>
      </section>
      <div class="actions">
        <a class="button" href="${esc(storeProductUrl)}">View product in store</a>
        <a class="button secondary" href="${SITE}/#shop">Continue shopping</a>
      </div>
    </div>
  </article>
  <section class="brand-promise">
    <img src="${esc(BRAND_LOGO)}" alt="" width="42" height="42" loading="lazy">
    <div><strong>The home for the stylish you.</strong><span>Discover curated fashion at Ajay Outfits.</span></div>
  </section>
</main>
<footer class="site-footer">
  <div class="shell footer-inner"><span>© ${new Date().getUTCFullYear()} Ajay Outfits. All rights reserved.</span><a href="${SITE}/">Visit the official store</a></div>
</footer>
<script>
(function(){
  'use strict';
  var root=document.documentElement,themeButton=document.getElementById('aoSeoThemeButton');
  var themeIcons={default:'<rect x="3.5" y="4" width="17" height="12" rx="2"></rect><path d="M8 20h8M12 16v4"></path>',light:'<circle cx="12" cy="12" r="3.7"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l-1.42 1.42M17.65 6.35l1.42-1.42"></path>',dark:'<path d="M20.2 15.2A8.5 8.5 0 0 1 8.8 3.8 8.6 8.6 0 1 0 20.2 15.2Z"></path>'};
  function applyTheme(mode){mode=['default','light','dark'].includes(mode)?mode:'default';if(mode==='default')root.removeAttribute('data-theme');else root.setAttribute('data-theme',mode);try{localStorage.setItem('ao_theme',mode)}catch(_){}if(themeButton){themeButton.innerHTML='<svg class="theme-glyph" viewBox="0 0 24 24" aria-hidden="true">'+themeIcons[mode]+'</svg>';var label=mode==='default'?'Ajay Outfits default':mode==='light'?'Light theme':'Dark theme';themeButton.setAttribute('aria-label','Theme: '+label);themeButton.title='Theme: '+label+' click to change';themeButton.setAttribute('aria-pressed',String(mode!=='default'));}var meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute('content',mode==='dark'?'#101114':'#f8f8f6');}
  var mode='default';try{mode=localStorage.getItem('ao_theme')||'default'}catch(_){}applyTheme(mode);
  if(themeButton)themeButton.addEventListener('click',function(){var current;try{current=localStorage.getItem('ao_theme')||'default'}catch(_){current=mode}applyTheme(current==='default'?'light':current==='light'?'dark':'default')});
  var C='ao_display_currency_v1',R='ao_usd_tzs_rate_v1',T='ao_usd_tzs_rate_time_v1';
  var state={currency:'USD',rate:0,updatedAt:0};
  try{state.currency=localStorage.getItem(C)==='TZS'?'TZS':'USD';state.rate=Number(localStorage.getItem(R))||0;state.updatedAt=Number(localStorage.getItem(T))||0}catch(_){}
  if(!(state.rate>0))state.currency='USD';
  var select=document.getElementById('aoSeoCurrencySelect'),priceEl=document.querySelector('.price'),note=document.getElementById('aoSeoPriceNote'),rateEl=document.getElementById('aoSeoCurrencyRate');
  var usd=${JSON.stringify(price)};
  function format(){var value=state.currency==='TZS'?usd*state.rate:usd;if(state.currency==='TZS'&&!(state.rate>0)){priceEl.textContent=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(usd);note.textContent='Store price · USD';return;}priceEl.textContent=state.currency==='TZS'?new Intl.NumberFormat('en-TZ',{style:'currency',currency:'TZS',maximumFractionDigits:0}).format(value).replace('TZS','TSh'):new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(value);note.textContent='Store price · '+state.currency;if(rateEl)rateEl.textContent=state.rate>0?(state.currency==='TZS'?'1 USD ≈ TSh '+new Intl.NumberFormat('en-US',{maximumFractionDigits:1}).format(state.rate):'Live rate'):'Rate unavailable';}
  function setCurrency(value){state.currency=value==='TZS'&&state.rate>0?'TZS':'USD';try{localStorage.setItem(C,state.currency)}catch(_){}if(select)select.value=state.currency;format();}
  if(select){select.value=state.currency==='TZS'&&state.rate>0?'TZS':'USD';select.addEventListener('change',function(){setCurrency(select.value)});}format();
  async function loadRate(){try{var response=await fetch('https://open.er-api.com/v6/latest/USD',{cache:'no-store'});if(!response.ok)throw new Error('rate request failed');var data=await response.json(),rate=Number(data&&data.rates&&data.rates.TZS);if(data.result!=='success'||!(rate>0)||!Number.isFinite(rate))throw new Error('invalid rate');state.rate=rate;state.updatedAt=Date.now();try{localStorage.setItem(R,String(rate));localStorage.setItem(T,String(state.updatedAt))}catch(_){}if(select)select.querySelector('option[value="TZS"]').disabled=false;format();}catch(_){if(select)select.querySelector('option[value="TZS"]').disabled=!(state.rate>0);if(!(state.rate>0))setCurrency('USD');format();}}
  if(select&&state.rate<=0)select.querySelector('option[value="TZS"]').disabled=true;loadRate();window.setInterval(loadRate,15*60*1000);
  window.addEventListener('storage',function(e){if(e.key===C){state.currency=e.newValue==='TZS'?'TZS':'USD';if(select)select.value=state.currency;format()}if(e.key===R||e.key===T){try{state.rate=Number(localStorage.getItem(R))||state.rate;state.updatedAt=Number(localStorage.getItem(T))||state.updatedAt}catch(_){}if(select)select.querySelector('option[value="TZS"]').disabled=!(state.rate>0);format()}if(e.key==='ao_theme')applyTheme(e.newValue||'default');});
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
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('CDN-Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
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
