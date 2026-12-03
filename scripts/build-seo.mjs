import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import { landingHtml } from '../web/landing.js';

const f = new URL('../dist/',import.meta.url);
const file = (name)=>new URL(name,f);
const title = 'Evenly | Free Group Expense Splitter';
const desc = 'Split bills for trips, dinner, and shared homes. Track group expenses, split costs your way, and see who owes what with Evenly.';
const clean = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let origin=null;
const setting = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || '';
if (setting) {
 const parsed=new URL(setting);
 if (parsed.protocol!=='https:' || parsed.username || parsed.password || parsed.pathname!=='/' || parsed.search || parsed.hash)
  throw Error('SITE_URL or RENDER_EXTERNAL_URL must be a bare HTTPS site origin.');
 origin=parsed.origin;
}
if (!origin && process.env.RENDER==='true') throw Error('Render did not supply an external URL for the canonical and sitemap. Set SITE_URL to the official HTTPS origin.');
const url=origin ? origin+'/' : null;
const image=origin ? origin+'/social-card.jpg' : null;
const meta=[];
let schemaHash='';
const add=(kind,key,value)=>meta.push('<meta '+kind+'="'+clean(key)+'" content="'+clean(value)+'">');
if(url){
 meta.push('<link rel="canonical" href="'+clean(url)+'">');
 add('name','robots','index, follow, max-image-preview:large');
 add('property','og:type','website');add('property','og:site_name','Evenly');add('property','og:locale','en_IN');add('property','og:url',url);
 add('property','og:title',title);add('property','og:description',desc);add('property','og:image',image);
 add('property','og:image:width','1200');add('property','og:image:height','630');add('property','og:image:alt','Evenly. Good times. Fair shares.');
 add('name','twitter:card','summary_large_image');add('name','twitter:title',title);add('name','twitter:description',desc);add('name','twitter:image',image);
 add('name','twitter:image:alt','Evenly. Good times. Fair shares.');
 const json={'@context':'https://schema.org','@type':'WebApplication',name:'Evenly',url,description:desc,image,applicationCategory:'FinanceApplication',
  operatingSystem:'Any modern web browser',isAccessibleForFree:true,offers:{'@type':'Offer',price:'0',priceCurrency:'INR'}};
 const schema=JSON.stringify(json).replaceAll('<','\\u003c');
 schemaHash=" 'sha256-"+createHash('sha256').update(schema).digest('base64')+"'";
 meta.push('<script type="application/ld+json">'+schema+'</script>');
}else add('name','robots','noindex, nofollow');
// Static-only deployments cannot set frame-ancestors through HTML; the
// HTTP response header belongs on the host (see render.yaml and README.md).
let security='';
if(origin){
 let endpoints='';
 if(process.env.VITE_SUPABASE_URL){
  const backend=new URL(process.env.VITE_SUPABASE_URL);
  if(backend.protocol!=='https:'||backend.username||backend.password||backend.pathname!=='/'||backend.search||backend.hash)
   throw Error('VITE_SUPABASE_URL must be a bare HTTPS origin.');
  endpoints=' '+backend.origin+' wss://'+backend.host;
 }
 const policy=["default-src 'self'","script-src 'self'"+schemaHash,"style-src 'self'","img-src 'self' blob: data:",
  "media-src 'self'","connect-src 'self'"+endpoints,"object-src 'none'","base-uri 'none'","form-action 'self'","frame-src 'none'",
  "font-src 'self'","worker-src 'none'"].join('; ');
 security='<meta http-equiv="Content-Security-Policy" content="'+clean(policy)+'">';
}
let html=await readFile(file('index.html'),'utf8');
const shell=/<div id="root" tabindex="-1"><\/div>/;
if(!shell.test(html)) throw Error('Landing mount point was missing from the production HTML');
const closing='</head>';
if(!html.includes(closing)) throw Error('Could not find the document head');
html=html.replace('<!-- EVENLY_SECURITY -->',security).replace('<!-- EVENLY_META -->','').replace(closing,()=>meta.join('\n')+'\n'+closing)
 .replace(shell,()=>'<div id="root" tabindex="-1">'+landingHtml(true)+'</div>');
await writeFile(file('index.html'),html);
// Render injects the revision it actually builds. The GitHub deployment record
// uses this marker to avoid reporting a push as live before Render serves it.
const renderRevision=process.env.RENDER_GIT_COMMIT;
if(renderRevision && /^[a-f0-9]{40}$/.test(renderRevision)){
 await writeFile(file('deployment.json'),JSON.stringify({commit:renderRevision})+'\n');
}

// Invite links stay HTTPS: browsers without the Android app get this same SPA.
// Exclude the invitation entry page from indexing and keep it out of the sitemap.
const joinHtml=html.replace(/<meta name="robots" content="[^"]*">/,'<meta name="robots" content="noindex, follow">');
await mkdir(file('join/'),{recursive:true});
await writeFile(file('join/index.html'),joinHtml);
await writeFile(file('robots.txt'),url?'User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n');
await writeFile(file('sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+(url?'\n  <url><loc>'+clean(url)+'</loc></url>\n':'')+'</urlset>\n');
console.log(url?'Prerendered Evenly and built crawl files for '+url:'Prerendered Evenly with indexing disabled for this local artifact');
