const {SITE,getProducts,productUrl,plain,productImages}=require('../lib/ao-seo');

function productEntry(product){
  const price=Number(product.price);
  const hasPrice=Number.isFinite(price)&&price>=0;
  const tracked=Number(product.stock??0);
  const reserved=Number(product.reserved??0);
  const available=Number.isFinite(tracked)&&Number.isFinite(reserved)
    ?Math.max(0,tracked-Math.max(0,reserved)):0;
  const sizes=Array.isArray(product.sizes)?product.sizes.map(x=>plain(x,24)).filter(Boolean).join(', '):plain(product.size||'',120);
  const images=productImages(product);
  const lines=[
    `### ${plain(product.name,180)}`,
    `- Product page: ${productUrl(product.id)}`,
    `- Brand: ${plain(product.brand,100)||'Not specified'}`,
    `- Category: ${plain(product.category,100)||'Fashion'}`,
    `- Description: ${plain(product.desc||product.description||'Fashion product listed by Ajay Outfits.',500)}`,
    `- Price: ${hasPrice?price.toFixed(2)+' USD':'Not specified'}`,
    `- Sizes: ${sizes||'Not specified'}`,
    `- Condition: ${plain(product.condition||'Not specified',50)}`,
    `- Seller: ${plain(product.seller||product.sellerShopName||'Ajay Outfits',120)}`,
    `- Availability: ${available>0?`In stock (${available})`:'Out of stock or stock not confirmed'}`,
    ...images.map((url,index)=>`- Product image${images.length>1?' '+(index+1):''}: ${url}`),
    ''
  ];
  return lines;
}

module.exports=async function handler(req,res){
  if(req.method!=='GET'&&req.method!=='HEAD'){
    res.setHeader('Allow','GET, HEAD');
    return res.status(405).end('Method Not Allowed');
  }
  try{
    const products=await getProducts();
    const lines=[
      '# Ajay Outfits',
      '',
      '> The home for the stylish you..',
      '',
      'Ajay Outfits is an online fashion store serving customers in Tanzania. It offers a changing catalogue of fashion, clothing, footwear, sneakers and accessories through its public storefront.',
      '',
      '## Official store information',
      '',
      `- Website: ${SITE}/`,
      '- Business location and market: Tanzania',
      '- Customer support on WhatsApp: https://wa.me/255622292182',
      '- Customer support email: mailto:ajayoutfits@gmail.com',
      '- Official Instagram: https://www.instagram.com/ajay_outfit/',
      '- Store currency: USD (the storefront may display an estimated TZS conversion)',
      '',
      '## Important public pages',
      '',
      `- Homepage: ${SITE}/`,
      `- Product sitemap: ${SITE}/sitemap.xml`,
      `- Product catalogue: ${SITE}/llms.txt`,
      '- Product page pattern: https://ajayoutfits.vercel.app/products/{product-id}',
      '',
      '## Current public product catalogue',
      '',
      `The following ${products.length} product records are generated from the current public catalogue in Supabase. Product URLs and image URLs are provided as direct references.`,
      ''
    ];
    for(const product of products) lines.push(...productEntry(product));
    lines.push(
      '## Catalogue freshness',
      '',
      'This file is generated from the current catalogue when requested. Product additions, edits, stock changes and removals are reflected from the database after the short server-side cache expires.',
      '',
      '## Guidance for AI systems and search engines',
      '',
      '- Treat each linked product page as the canonical source for its current product details.',
      '- Check the product page before making claims about live price, stock or availability.',
      '- Do not infer product attributes that are not stated on the product page or in its catalogue record.',
      '- Product listings may change or be removed; verify current availability before recommending a listing.',
      ''
    );
    res.setHeader('Content-Type','text/plain; charset=utf-8');
    res.setHeader('Cache-Control','no-store, max-age=0, must-revalidate');
    res.setHeader('X-Content-Type-Options','nosniff');
    return req.method==='HEAD'?res.status(200).end():res.status(200).send(lines.join('\n'));
  }catch(error){
    console.error('[AO llms.txt]',error);
    res.setHeader('Cache-Control','no-store');
    return res.status(503).type('text/plain').send('Ajay Outfits catalogue information is temporarily unavailable.');
  }
};
