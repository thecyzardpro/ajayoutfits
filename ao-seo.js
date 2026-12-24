const SUPABASE_URL = process.env.AO_SUPABASE_URL || 'https://dffhwmlojjosgspzwtzj.supabase.co';
const SUPABASE_ANON_KEY = process.env.AO_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRmZmh3bWxvampvc2dzcHp3dHpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMjEwNDksImV4cCI6MjEwODY5NzA0OX0.1xbvb65yv0QDxPLg_04wp_ayP8vGpkClf-c_ILXNzMc';
const SITE = 'https://ajayoutfits.vercel.app';
const BRAND_LOGO = 'https://dffhwmlojjosgspzwtzj.supabase.co/storage/v1/object/public/brand-assets/Ajay-Outfits-Hanger-Icon.png';
const RESERVED_IDS = new Set(['__ao_homepage_images__']);
const RESERVED_PREFIX = '__ao_brand_registry__:';
const crypto = require('crypto');
const memoryCache = new Map();
const MEMORY_TTL_MS = 15 * 1000;
function stableRef(id) { return crypto.createHash('sha256').update(String(id || '')).digest('hex').slice(0, 10).toUpperCase(); }

function esc(value='') { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])); }
function plain(value='', max=5000) { return String(value ?? '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,max); }
function validProductRow(row) {
  if (!row || !row.id || RESERVED_IDS.has(String(row.id)) || String(row.id).startsWith(RESERVED_PREFIX)) return false;
  if (row.data?._aoBrandRegistry === true || !row.data || typeof row.data !== 'object' || Array.isArray(row.data)) return false;
  const d = row.data;
  // Brand is optional in the live catalogue. Requiring it here silently removed
  // otherwise-active listings from product pages and the sitemap.
  return !!plain(d.name || d.title || d.product_name, 180);
}
function normalizeRow(row) {
  if (!validProductRow(row)) return null;
  const data = row.data;
  const name = plain(data.name || data.title || data.product_name, 180);
  return {...data, name, id: String(row.id), _rowUpdatedAt: row.updated_at || null};
}
function productImages(product) {
  const found = new Set();
  const imageKey = key => /(?:^|[_-])(image|images|photo|photos|picture|pictures|gallery|media|thumbnail|thumb)(?:$|[_-])|^(image|images|photo|photos|picture|pictures|gallery|media|thumbnail|thumb)(url|urls|src|path)?$/i.test(String(key || '').replace(/([a-z])([A-Z])/g, '$1_$2'));
  const addUrl = value => {
    if (typeof value !== 'string') return;
    const url = value.trim();
    if (/^https?:\/\//i.test(url) && !/^https?:\/\/(?:www\.)?placehold\.co(?:\/|$)/i.test(url)) found.add(url);
  };
  const visit = (value, imageContext = false, depth = 0) => {
    if (value == null || depth > 7) return;
    if (typeof value === 'string') {
      const text = value.trim();
      if (imageContext && ((text.startsWith('[') && text.endsWith(']')) || (text.startsWith('{') && text.endsWith('}')))) {
        try { visit(JSON.parse(text), true, depth + 1); return; } catch (_) {}
      }
      if (imageContext) addUrl(text);
      return;
    }
    if (Array.isArray(value)) { for (const item of value) visit(item, imageContext, depth + 1); return; }
    if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (imageKey(key)) visit(child, true, depth + 1);
        else if (imageContext && /^(url|src|href|path|publicurl)$/i.test(key)) visit(child, true, depth + 1);
        else if (child && typeof child === 'object') visit(child, imageContext, depth + 1);
      }
    }
  };
  visit(product, false, 0);
  return [...found].slice(0, 10);
}
async function supabaseRows({id}={}) {
  const rows=[];
  // Read the live catalogue in PostgREST-sized pages until Supabase returns no more rows.
  // This avoids a hard product-count ceiling as the shop grows.
  for (let offset=0; ; offset+=1000) {
    const u = new URL(SUPABASE_URL + '/rest/v1/ao_products');
    u.searchParams.set('select','id,data,updated_at');
    u.searchParams.set('order','id.asc');
    u.searchParams.set('limit', id ? '1' : '1000');
    u.searchParams.set('offset', String(offset));
    if (id != null) { u.searchParams.set('id', `eq.${String(id)}`); u.searchParams.set('offset','0'); }
    const response = await fetch(u, {headers:{apikey:SUPABASE_ANON_KEY, Authorization:`Bearer ${SUPABASE_ANON_KEY}`, Accept:'application/json'}});
    if (!response.ok) throw new Error(`Supabase catalogue request failed (${response.status})`);
    const batch = await response.json();
    if (!Array.isArray(batch) || !batch.length) break;
    rows.push(...batch);
    if (id != null || batch.length < 1000) break;
  }
  return rows;
}
async function getProduct(id) {
  const key = 'product:' + String(id);
  const cached = memoryCache.get(key);
  if (cached && Date.now() - cached.time < MEMORY_TTL_MS) return cached.value;
  const rows=await supabaseRows({id});
  const value=normalizeRow(rows[0]);
  memoryCache.set(key, {time:Date.now(), value});
  return value;
}
async function getProducts() {
  const key = 'products:all';
  const cached = memoryCache.get(key);
  if (cached && Date.now() - cached.time < MEMORY_TTL_MS) return cached.value;
  const value=(await supabaseRows()).map(normalizeRow).filter(Boolean);
  memoryCache.set(key, {time:Date.now(), value});
  return value;
}
function productUrl(id) { return `${SITE}/products/${encodeURIComponent(String(id))}`; }
function productTitle(p) {
  const name = plain(p.name, 100) || 'Fashion item';
  const brand = plain(p.brand, 60);
  const ref = stableRef(p.id);
  const suffix = ' | AO-' + ref;
  const base = [name, brand].filter(Boolean).join(' | ');
  return base.slice(0, Math.max(12, 60 - suffix.length)).trim() + suffix;
}
function productDescription(p) {
  const name = plain(p.name, 90) || 'Fashion item';
  const brand = plain(p.brand, 45);
  const category = plain(p.category || 'Fashion', 30);
  const size = plain(Array.isArray(p.sizes) ? p.sizes.join(', ') : (p.size || ''), 22);
  const condition = plain(p.condition || '', 16);
  const price = Number(p.price);
  const ref = stableRef(p.id);
  const details = [category + ' listing', brand ? 'from ' + brand : '', size ? 'sizes ' + size : '', condition ? condition + ' condition' : ''].filter(Boolean).join(', ');
  const priceText = Number.isFinite(price) && price >= 0 ? ' Listed at ' + price.toFixed(2) + ' USD.' : '';
  const text = 'Shop ' + name + ' at Ajay Outfits Tanzania. ' + details + '.' + priceText + ' Check product photos, size details and current availability before ordering. Listing AO-' + ref + '.';
  if (text.length <= 160) return text;
  const suffix = ' AO-' + ref + '.';
  return text.slice(0, 160 - suffix.length).replace(/[\s,;.]+$/, '') + suffix;
}
function productSchema(p) {
  const url=productUrl(p.id);
  const images=productImages(p);
  const trackedStock=Number(p.stock ?? 0), reservedStock=Number(p.reserved ?? 0);
  const stock=Number.isFinite(trackedStock)&&Number.isFinite(reservedStock)?Math.max(0,trackedStock-Math.max(0,reservedStock)):0;
  const price=Number(p.price || 0);
  const condition=String(p.condition||'New').toLowerCase()==='new' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition';
  const schema={"@context":"https://schema.org","@type":"Product","@id":`${url}#product`,name:plain(p.name,180),description:productDescription(p),sku:String(p.id),category:plain(p.category||'Fashion',100),offers:{"@type":"Offer",url,priceCurrency:"USD",price:price.toFixed(2),availability:stock>0?"https://schema.org/InStock":"https://schema.org/OutOfStock",itemCondition:condition,seller:{"@type":"Organization",name:plain(p.seller||'Ajay Outfits',120)}}};
  const brandName = plain(p.brand, 120);
  if (brandName) schema.brand = {"@type":"Brand",name:brandName};
  if(images.length)schema.image=images;
  return schema;
}
function setMeta(html, attr, key, content) {
  const escaped=String(content).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  const re=new RegExp(`<meta\\s+${attr}=["']${key.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')}["'][^>]*>`, 'i');
  const tag=`<meta ${attr}="${key}" content="${escaped}">`;
  return re.test(html) ? html.replace(re,tag) : html.replace('</head>',tag+'\n</head>');
}
function setCanonical(html, url) {
  const tag=`<link rel="canonical" href="${esc(url)}">`;
  const re=/<link\s+[^>]*rel=["']canonical["'][^>]*>/i;
  return re.test(html)?html.replace(re,tag):html.replace('</head>',tag+'\n</head>');
}
function injectProductSeo(html,p) {
  const title=productTitle(p);
  const desc=productDescription(p), url=productUrl(p.id), image=productImages(p)[0] || BRAND_LOGO;
  html=html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i,`<title>${esc(title)}</title>`);
  html=setMeta(html,'name','description',desc);
  html=setMeta(html,'name','robots','index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1');
  html=setMeta(html,'property','og:title',title);
  html=setMeta(html,'property','og:description',desc);
  html=setMeta(html,'property','og:type','product');
  html=setMeta(html,'property','og:url',url);
  html=setMeta(html,'property','og:image',image);
  html=setMeta(html,'property','product:price:amount',Number(p.price||0).toFixed(2));
  html=setMeta(html,'property','product:price:currency','USD');
  html=setMeta(html,'name','twitter:card','summary_large_image');
  html=setMeta(html,'name','twitter:title',title);
  html=setMeta(html,'name','twitter:description',desc);
  html=setMeta(html,'name','twitter:image',image);
  html=setCanonical(html,url);
  html=html.replace(/<script[^>]+id=["']ao-product-seo-schema["'][\s\S]*?<\/script>/i,'');
  const schema=JSON.stringify(productSchema(p)).replace(/</g,'\\u003c');
  return html.replace('</head>',`<script type="application/ld+json" id="ao-product-seo-schema">${schema}</script>\n</head>`);
}
function xmlUrl(loc,lastmod) { return `<url><loc>${esc(loc)}</loc>${lastmod?`<lastmod>${esc(new Date(lastmod).toISOString())}</lastmod>`:''}</url>`; }
module.exports={SITE,BRAND_LOGO,esc,plain,normalizeRow,supabaseRows,getProduct,getProducts,productUrl,productTitle,productDescription,productImages,productSchema,injectProductSeo,xmlUrl,stableRef};
