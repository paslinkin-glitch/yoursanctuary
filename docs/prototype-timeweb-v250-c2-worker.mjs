const ORIGIN = 'https://s3.twcstorage.ru/digital-sanctuary/prototype/site-v250-c/';
const FILES = new Map([["index.html","text/html"],["release-candidate/app.js","application/javascript"],["release-candidate/apple-touch-icon.png","image/png"],["release-candidate/assets/brand-icon.svg","image/svg+xml"],["release-candidate/assets/choice-journey-v238.webp","image/webp"],["release-candidate/assets/choice-journey-v239.webp","image/webp"],["release-candidate/assets/choice-stars-v238.webp","image/webp"],["release-candidate/assets/choice-stars-v239.webp","image/webp"],["release-candidate/assets/entry-bay.jpg","image/jpeg"],["release-candidate/assets/entry-portal-v233.webp","image/webp"],["release-candidate/assets/entry-portal-v234.webp","image/webp"],["release-candidate/assets/fate-card-01.webp","image/webp"],["release-candidate/assets/fate-card-02.webp","image/webp"],["release-candidate/assets/fate-card-03.webp","image/webp"],["release-candidate/assets/journey-card-03.webp","image/webp"],["release-candidate/assets/journey-card-11.webp","image/webp"],["release-candidate/assets/journey-card-16.webp","image/webp"],["release-candidate/assets/main-bg.webp","image/webp"],["release-candidate/assets/sanctuary-mark.svg","image/svg+xml"],["release-candidate/assets/stars-card-07.webp","image/webp"],["release-candidate/assets/stars-card-19.webp","image/webp"],["release-candidate/assets/stars-card-20.webp","image/webp"],["release-candidate/assets/story-journey.webp","image/webp"],["release-candidate/assets/story-stars.webp","image/webp"],["release-candidate/audio.js","application/javascript"],["release-candidate/buffer.js","application/javascript"],["release-candidate/diagnostics.js","application/javascript"],["release-candidate/favicon-48.png","image/png"],["release-candidate/favicon.ico","image/vnd.microsoft.icon"],["release-candidate/fog-interaction.js","application/javascript"],["release-candidate/fonts/OFL-Cormorant-Garamond.txt","text/plain"],["release-candidate/fonts/OFL-Manrope.txt","text/plain"],["release-candidate/fonts/cormorant-garamond-cyrillic.woff2","font/woff2"],["release-candidate/fonts/cormorant-garamond-latin.woff2","font/woff2"],["release-candidate/fonts/georgia-card-regular.woff2","font/woff2"],["release-candidate/fonts/helvetica-story-light.woff2","font/woff2"],["release-candidate/fonts/helvetica-story-regular.woff2","font/woff2"],["release-candidate/fonts/manrope-cyrillic.woff2","font/woff2"],["release-candidate/fonts/manrope-latin.woff2","font/woff2"],["release-candidate/freedom-v2.js","application/javascript"],["release-candidate/icon-192.png","image/png"],["release-candidate/icon-512-maskable.png","image/png"],["release-candidate/icon-512.png","image/png"],["release-candidate/index.html","text/html"],["release-candidate/manifest.json","application/json"],["release-candidate/og-freedom-20261227.jpg","image/jpeg"],["release-candidate/og-preview.png","image/png"],["release-candidate/player.js","application/javascript"],["release-candidate/privacy.html","text/html"],["release-candidate/style.css","text/css"],["release-candidate/sw.js","application/javascript"],["release-candidate/videos-data.js","application/javascript"],["release-candidate/videos-pexels.js","application/javascript"],["release-candidate/videos-unified.js","application/javascript"]]);
const ENTRY='/release-candidate/?app=1&route=fate&lang=ru&freedomV2=1&verify=1';
export default { async fetch(request) {
  const url=new URL(request.url);
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
  if(url.pathname==='/')return new Response(null,{status:302,headers:{Location:ENTRY,'Cache-Control':'no-store','X-YS-Hosting':'Timeweb-S3-v250-c'}});
  if(url.pathname==='/release-candidate')return new Response(null,{status:308,headers:{Location:'/release-candidate/'+url.search,'Cache-Control':'no-store'}});
  if(url.pathname==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain; charset=utf-8','X-YS-Hosting':'Timeweb-S3-v250-c'}});
  let key=url.pathname.slice(1);
  if(key==='release-candidate/')key+='index.html';
  if(key==='favicon.ico')key='release-candidate/favicon.ico';
  if(!FILES.has(key))return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  const versioned=key==='release-candidate/index.html'||key==='release-candidate/sw.js'||key==='release-candidate/audio.js';
  const headers=new Headers();
  for (const name of ['range','if-none-match','if-modified-since'])if(!versioned&&request.headers.has(name))headers.set(name,request.headers.get(name));
  try{
    const origin=await fetch(ORIGIN+key,{method:request.method,headers,redirect:'error',cf:{cacheEverything:true,cacheTtl:300}});
    if(!origin.ok&&origin.status!==304)return new Response('Temporary storage error',{status:origin.status===404?404:502,headers:{'Cache-Control':'no-store','X-YS-Hosting':'Timeweb-S3-v250-c'}});
    const h=new Headers(origin.headers);h.delete('set-cookie');h.delete('content-disposition');
    h.set('Content-Type',FILES.get(key)+(/^(text\/|application\/javascript)/.test(FILES.get(key))?'; charset=utf-8':''));
    h.set('X-Content-Type-Options','nosniff');h.set('X-YS-Hosting','Timeweb-S3-v250-c');
    h.set('X-Robots-Tag','noindex, nofollow');h.set('Referrer-Policy','strict-origin-when-cross-origin');
    h.set('Cache-Control',/\.(html)$|\/sw\.js$/.test(key)?'no-cache, max-age=0, must-revalidate':'public, max-age=3600');
    if(key==='release-candidate/sw.js')h.set('Service-Worker-Allowed','/release-candidate/');
    if(key==='release-candidate/freedom-v2.js')h.set('Cache-Control','no-store');
    if(versioned){
      h.delete('content-length');h.delete('content-encoding');h.delete('etag');h.delete('last-modified');
      h.set('Cache-Control','no-store, max-age=0, must-revalidate');
      if(request.method==='HEAD')return new Response(null,{status:origin.status,headers:h});
      let body=await origin.text();
      body=body.replaceAll('freedom-v2.js?v=247','freedom-v2.js?v=250-c');
      if(key==='release-candidate/index.html'||key==='release-candidate/sw.js')body=body.replaceAll('audio.js?v=247','audio.js?v=250-c2');
      if(key==='release-candidate/audio.js'){
        const token='  var SCENE_AMB = {';
        const source='url: root + spec.file + \'.\' + FORMAT';
        if(!body.includes(token)||!body.includes(source))return new Response('Audio version mismatch',{status:502,headers:{'Cache-Control':'no-store'}});
        body=body.replace(token,"  /* Temporary owner-supplied prototype scores. Never activates on the main\n     site or native Capacitor APK, and only the two story tables are touched. */\n  var prototypeScoreEnabled = false;\n  try {\n    prototypeScoreEnabled = window.location.hostname === 'prototype.yoursanctuary.ru' &&\n      !(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) &&\n      !(window.Capacitor && (window.Capacitor.platform === 'android' || window.Capacitor.platform === 'ios'));\n  } catch (_) {}\n  if (prototypeScoreEnabled) {\n    MUSIC.prototype_journey = { file: 'journey-prototype', level: 1, url: 'https://s3.twcstorage.ru/digital-sanctuary/prototype/temporary-score-20270101/journey-prototype.m4a' };\n    MUSIC.prototype_stars = { file: 'stars-prototype', level: 1, url: 'https://s3.twcstorage.ru/digital-sanctuary/prototype/temporary-score-20270101/stars-prototype.m4a' };\n    SCENE_MUSIC.journey = [0].concat(repeat('prototype_journey', 20));\n    SCENE_MUSIC.stars = [0].concat(repeat('prototype_stars', 20));\n  }\n\n"+token).replace(source,'url: spec.url || '+source.slice(5));
      }
      if(key==='release-candidate/index.html')body=body.replace('</head>','<style id="ys-continue-hotspot">#freedomChoice #freedomContinue{min-height:62px;opacity:1}#freedomChoice #freedomContinue::before{display:block}@media(max-height:400px){#freedomChoice #freedomContinue{min-height:44px;gap:3px}}</style></head>');
      if(key==='release-candidate/sw.js')body=body.replace("const VERSION = '248';","const VERSION = '250-c2';");
      return new Response(body,{status:origin.status,headers:h});
    }
    return new Response(request.method==='HEAD'||origin.status===304?null:origin.body,{status:origin.status,headers:h});
  }catch(err){console.error(JSON.stringify({event:'storage_unavailable',key,error:String(err)}));return new Response('Temporary storage error',{status:502,headers:{'Cache-Control':'no-store','X-YS-Hosting':'Timeweb-S3-v250-c'}});}
}};