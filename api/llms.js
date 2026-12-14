const {SITE,getProducts,productUrl,plain}=require('../lib/ao-seo');
module.exports=async function handler(req,res){
  if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return res.status(405).end('Method Not Allowed');}
  try{
    const products=await getProducts();
    const lines=['# Ajay Outfits','', '> The home for the stylish you.','', 'Ajay Outfits is an online fashion store serving customers in Tanzania. The catalogue is managed through the Ajay Outfits administration workspace.','', '## Store','', `- Homepage: ${SITE}/`, `- Product sitemap: ${SITE}/sitemap.xml`, '', '## Current catalogue','', ...products.map(p=>{const tracked=Number(p.stock??0),reserved=Number(p.reserved??0),available=Number.isFinite(tracked)&&Number.isFinite(reserved)?Math.max(0,tracked-Math.max(0,reserved)):0;return `- [${plain(p.name,140)} — ${plain(p.brand,100)}](${productUrl(p.id)}): ${plain(p.desc||p.description||p.category||'Fashion product',240)} Price: USD ${Number(p.price||0).toFixed(2)}. Stock: ${available>0?`Available (${available})`:'Out of stock'}.`;}), '', '## Catalogue freshness','', 'Product entries are generated from the live public catalogue in Supabase. Product additions, edits, stock changes and removals are reflected from the current database records.',''];
    res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('Cache-Control','no-store, max-age=0, must-revalidate');
    return req.method==='HEAD'?res.status(200).end():res.status(200).send(lines.join('\n'));
  }catch(error){console.error('[AO llms.txt]',error);res.setHeader('Cache-Control','no-store');return res.status(503).type('text/plain').send('Ajay Outfits catalogue information is temporarily unavailable.');}
};
