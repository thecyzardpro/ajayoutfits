const SUPABASE_URL = process.env.AO_SUPABASE_URL || 'https://dffhwmlojjosgspzwtzj.supabase.co';
const SUPABASE_ANON_KEY = process.env.AO_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRmZmh3bWxvampvc2dzcHp3dHpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMxMjEwNDksImV4cCI6MjEwODY5NzA0OX0.1xbvb65yv0QDxPLg_04wp_ayP8vGpkClf-c_ILXNzMc';
const SITE = 'https://ajayoutfits.vercel.app';
const BRAND_LOGO = 'https://dffhwmlojjosgspzwtzj.supabase.co/storage/v1/object/public/brand-assets/Ajay-Outfits-Hanger-Icon.png';
const RESERVED_IDS = new Set(['__ao_homepage_images__']);
const RESERVED_PREFIX = '__ao_brand_registry__:';

function esc(value='') { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])); }
function plain(value='', max=5000) { return String(value ?? '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,max); }
function validProductRow(row) {
  if (!row || !row.id || RESERVED_IDS.has(String(row.id)) || String(row.id).startsWith(RESERVED_PREFIX)) return false;
  if (row.data?._aoBrandRegistry === true || !row.data || typeof row.data !== 'object' || Array.isArray(row.data)) return false;
  const d = row.data;
  return !!(plain(d.name,180) && plain(d.brand,120));
}
function normalizeRow(row) {
  if (!validProductRow(row)) return null;
  return {...row.data, id: String(row.id), _rowUpdatedAt: row.updated_at || null};
}
async function supabaseRows({id, maxRows=20000}={}) {
  const rows=[];
  for (let offset=0; offset<maxRows; offset+=1000) {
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
  const rows=await supabaseRows({id, maxRows:1});
  return normalizeRow(rows[0]);
}
async function getProducts() {
  return (await supabaseRows()).map(normalizeRow).filter(Boolean);
}
function productUrl(id) { return `${SITE}/products/${encodeURIComponent(String(id))}`; }
function productTitle(p) {
  const name = plain(p.name, 100) || 'Fashion item';
  const brand = plain(p.brand, 60);
  const size = plain(Array.isArray(p.sizes) ? p.sizes.join(', ') : (p.size || ''), 24);
  const ref = String(p.id || '').replace(/[^a-z0-9]/gi, '').slice(-5).toUpperCase() || 'ITEM';
  const base = [name, brand, size ? 'Size ' + size : ''].filter(Boolean).join(' | ');
  const suffix = ' | AO-' + ref;
  return base.slice(0, Math.max(18, 60 - suffix.length)).trim() + suffix;
}
function productDescription(p) {
  const name = plain(p.name, 100) || 'Fashion item';
  const brand = plain(p.brand, 60) || 'Selected brand';
  const category = plain(p.category || 'Fashion', 35);
  const size = plain(Array.isArray(p.sizes) ? p.sizes.join(', ') : (p.size || ''), 18);
  const condition = plain(p.condition || 'New', 16);
  const ref = String(p.id || '').replace(/[^a-z0-9]/gi, '').slice(-5).toUpperCase();
  const raw = plain(p.desc || p.description || '', 220);
  const isPlaceholder = /^a new listing (?:in the ajay outfits catalogue|from .+)?\.?$/i.test(raw);
  const detail = raw && !isPlaceholder ? raw : 'Check photos and availability before ordering.';
  const lead = ('Shop ' + name + ' by ' + brand + ' at Ajay Outfits.').slice(0, 78);
  const attributes = [category, size ? 'Size ' + size : '', condition + ' condition'].filter(Boolean).join('. ').slice(0, 45);
  const suffix = ref ? ' Listing AO-' + ref + '.' : '';
  const detailBudget = Math.max(0, 155 - lead.length - attributes.length - suffix.length - 2);
  let clippedDetail = detail.slice(0, detailBudget).trim();
  if (clippedDetail.length < detail.length) clippedDetail = clippedDetail.replace(/\s+\S*$/, '').trim();
  return [lead, clippedDetail, attributes, suffix].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 160);
}
function productSchema(p) {
  const url=productUrl(p.id);
  const images=[...new Set([p.image,...(Array.isArray(p.images)?p.images:[])].map(value=>String(value||'').trim()).filter(value=>/^https?:\/\//i.test(value) && !/^https?:\/\/(?:www\.)?placehold\.co(?:\/|$)/i.test(value)))].slice(0,10);
  const trackedStock=Number(p.stock ?? 0), reservedStock=Number(p.reserved ?? 0);
  const stock=Number.isFinite(trackedStock)&&Number.isFinite(reservedStock)?Math.max(0,trackedStock-Math.max(0,reservedStock)):0;
  const price=Number(p.price || 0);
  const condition=String(p.condition||'New').toLowerCase()==='new' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition';
  const schema={"@context":"https://schema.org","@type":"Product","@id":`${url}#product`,name:plain(p.name,180),description:productDescription(p),sku:String(p.id),category:plain(p.category||'Fashion',100),brand:{"@type":"Brand",name:plain(p.brand,120)},offers:{"@type":"Offer",url,priceCurrency:"USD",price:price.toFixed(2),availability:stock>0?"https://schema.org/InStock":"https://schema.org/OutOfStock",itemCondition:condition,seller:{"@type":"Organization",name:plain(p.seller||'Ajay Outfits',120)}}};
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
  const desc=productDescription(p), url=productUrl(p.id), image=String(p.image||'').startsWith('http')?String(p.image):BRAND_LOGO;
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
module.exports={SITE,BRAND_LOGO,esc,plain,normalizeRow,supabaseRows,getProduct,getProducts,productUrl,productTitle,productDescription,productSchema,injectProductSeo,xmlUrl};
