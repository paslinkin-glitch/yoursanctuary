'use strict';
// Focused real-Chromium contract; local HTTP only, never click the external player link.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const {spawn} = require('node:child_process');
const root = path.resolve(__dirname,'..');
const mime={'.html':'text/html','.webp':'image/webp','.woff2':'font/woff2','.js':'text/javascript','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  const f=path.resolve(root,'.'+(u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname));
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ys-motion-'));
let chrome,ws,seq=0;
async function main(){
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  chrome=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let chromeLog='', launchError; chrome.stderr.on('data',x=>{chromeLog=(chromeLog+x).slice(-10000)}); chrome.on('error',e=>{launchError=e});
  const portFile=path.join(profile,'DevToolsActivePort');
  for(let i=0;i<300&&!fs.existsSync(portFile);i++){if(launchError)throw launchError;if(chrome.exitCode!==null)throw Error('Chrome exited '+chrome.exitCode+' '+chromeLog);await wait(100)}
  assert(fs.existsSync(portFile),'Chrome launch failed: '+chromeLog);
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  const pending=new Map();
  ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){pending.get(x.id)(x);pending.delete(x.id)}});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>reject(Error(method+' timed out')),10000);pending.set(id,x=>{clearTimeout(timer);x.error?reject(Error(JSON.stringify(x.error))):resolve(x.result)});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
  await call('Page.enable');await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['https://mc.yandex.ru/*','https://www.googletagmanager.com/*','https://www.google-analytics.com/*']});
  for(const route of ['/','/landing/']){
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await call('Page.navigate',{url:origin+route});
    for(let i=0;i<80;i++){try{if(await evaluate("document.readyState==='complete'&&!!document.querySelector('.slide-tabs')"))break;}catch(_){}await wait(100)}
    const before=await evaluate("({animation:getComputedStyle(document.getElementById('photo')).animationName,transform:getComputedStyle(document.getElementById('photo')).transform})");
    assert.equal(before.animation,'ys-cinematic-drift');await wait(1400);
    const after=await evaluate("getComputedStyle(document.getElementById('photo')).transform");assert.notEqual(before.transform,after,'background is static');
    for(const [i,routeName] of [[1,'stars'],[2,''],[0,'journey']]){
      await evaluate('document.querySelectorAll(".slide-tab")['+i+'].click()');await wait(400);
      const result=await evaluate(`(()=>{const t=document.querySelector('.slide-tabs'),a=t.querySelector('.active'),c=getComputedStyle(t,'::after'),h=document.getElementById('watch-now');return {selected:a.dataset.slide,pressed:a.getAttribute('aria-pressed'),left:a.getBoundingClientRect().left-t.getBoundingClientRect().left,transform:c.transform,href:h.dataset.appHref,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
      assert.equal(result.selected,String(i));assert.equal(result.pressed,'true');assert(!result.overflow);
      const tx=result.transform==='none'?0:Number(result.transform.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,\s*([^,]+)/)[1]);
      assert(Math.abs(tx-result.left)<1.5,JSON.stringify(result));
      assert.equal(new URL(result.href).searchParams.get('route'),routeName||null);
    }
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.equal(await evaluate("getComputedStyle(document.getElementById('photo')).animationName"),'none');
    console.log('LANDING_MOTION_PASS',route,before.transform,after,'three tabs, reduced motion, no overflow');
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{if(ws)ws.close();if(chrome)chrome.kill();server.close();});
