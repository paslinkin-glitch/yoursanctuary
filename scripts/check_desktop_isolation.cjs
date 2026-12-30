const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const appHost='digital-sanctuary.website.twcstorage.ru';
const landingHost='yoursanctuary.ru';
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json','.webm':'video/webm','.ico':'image/x-icon'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try {
 for (const [w,h,mobile] of [[1366,768,false],[1920,1080,false],[1024,600,false],[390,844,true],[844,390,true]]) {
  const ctx=await browser.newContext({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  const requests=[];
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(/(?:mc\.yandex\.ru|googletagmanager\.com|cloud\.umami\.is)/.test(u.hostname)){requests.push(u.href);return route.fulfill({body:'',contentType:'text/javascript'});}
   if(/\.mp4$/i.test(u.pathname))return route.fulfill({path:path.join(root,'landing/background.webm'),contentType:'video/webm',headers:{'Access-Control-Allow-Origin':'*'}});
   if(u.hostname!==appHost&&u.hostname!==landingHost)return route.abort();
   const dir=u.hostname===appHost?path.join(root,'app'):root;
   const f=path.resolve(dir,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(!f.startsWith(dir+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({path:f,contentType:types[path.extname(f)]||'application/octet-stream'});
  });
  const p=await ctx.newPage();
  for(const r of ['fate','journey','stars']){
   await p.goto('https://'+appHost+'/?app=1&route='+r+'&verify=desktop-test');
   const d=await p.evaluate(()=>{
    const e=document.querySelector('#stage'),b=e.getBoundingClientRect(),v=document.querySelector('#playerCurrent').getBoundingClientRect();
    return {x:b.x,y:b.y,w:b.width,h:b.height,vw:v.width,vh:v.height,fit:getComputedStyle(document.querySelector('#playerCurrent')).objectFit,scroll:document.documentElement.scrollWidth};
   });
   const expected=mobile?w:Math.min(w,h*9/16);
   assert(Math.abs(d.w-expected)<1.5, `stage width ${w}x${h} ${r}: ${d.w} expected ${expected}`);
   assert(Math.abs(d.x-(w-expected)/2)<1.5, 'centered stage');
   assert(Math.abs(d.h-h)<2,'height');
   assert(Math.abs(d.vw-d.w)<1.5 && Math.abs(d.vh-d.h)<1.5 && d.fit==='cover','video fills only stage');
   assert(d.scroll<=w+1,'no horizontal overflow');
   const overlays=await p.evaluate(()=>{
    const out=[];
    for(const id of ['finale','fateFinale']){
      const el=document.getElementById(id),was=el.hidden;el.hidden=false;
      const b=el.getBoundingClientRect(),inner=el.querySelector(id==='finale'?'.finale-inner':'.fate-finale-inner').getBoundingClientRect();
      out.push({id,x:b.x,w:b.width,inner:inner.width});el.hidden=was;
    }return out;
   });
   for(const o of overlays){
     assert(Math.abs(o.w-expected)<1.5 && Math.abs(o.x-(w-expected)/2)<1.5,'finale bounds '+o.id);
     if(!mobile)assert(o.inner<=o.w,'finale fits portrait frame');
   }
   console.log('PASS layout',w,h,r,JSON.stringify(d));
  }
  assert.equal(requests.length,0,'technical app traffic must not load analytics');
  if(!mobile&&w===1366){
   await p.goto('https://'+appHost+'/?app=1&route=journey');
   await p.waitForFunction(()=>document.body.classList.contains('is-inside'),{timeout:5000}).catch(()=>{});
   await p.waitForTimeout(500);
   assert(requests.some(x=>x.includes('mc.yandex.ru')),'regular app analytics must still initialize');
   requests.length=0;
   await p.goto('https://'+landingHost+'/?verify=desktop-test');
   await p.waitForTimeout(700);
   assert.equal(requests.length,0,'technical landing traffic must not load analytics');
   const cta=await p.locator('#watch-now').getAttribute('data-app-href');
   assert(new URL(cta).searchParams.has('verify'),'technical CTA must propagate verification flag');
   await p.goto('https://'+landingHost+'/');
   await p.waitForTimeout(700);
   assert(requests.some(x=>x.includes('mc.yandex.ru')),'regular landing Metrika still initialize');
   assert(requests.some(x=>x.includes('googletagmanager.com')),'regular landing GA still initialize');
   const cta2=await p.locator('#watch-now').getAttribute('data-app-href');
   assert(!new URL(cta2).searchParams.has('verify'),'ordinary CTA not marked');
   console.log('PASS analytics guard and CTA propagation');
  }
  await ctx.close();
 }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
