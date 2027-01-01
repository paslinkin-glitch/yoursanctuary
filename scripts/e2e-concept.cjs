const {chromium,devices}=require('playwright');
const fs=require('fs'),assert=require('assert/strict');
const name=process.env.CASE||'concept-desktop', phone=process.env.VIEWPORT==='phone', route=process.env.ROUTE||'continue';
const kbps=Number(process.env.KBPS||30000),latency=Number(process.env.LATENCY||25),cpu=Number(process.env.CPU||1);
const result={name,route,kbps,latency,cpu,steps:[],errors:[],http:[],checks:{}};
const stageVideo=()=>document.querySelector('video.is-current');
async function main(){
  const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']} : {});
  try{
    const ctx=await browser.newContext(phone?{...devices['Pixel 7'],serviceWorkers:'allow'}:{viewport:{width:1366,height:768},serviceWorkers:'allow'});
    const p=await ctx.newPage(),cdp=await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency,downloadThroughput:Math.round(kbps*1000/8),uploadThroughput:Math.round(kbps*1000/32),connectionType:kbps<=3000?'cellular4g':'wifi'});
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
    p.on('pageerror',e=>result.errors.push(String(e)));
    p.on('response',r=>{if(r.status()>=400&&/^(https:\/\/)?(?:prototype\.yoursanctuary\.ru|s3\.twcstorage\.ru|yoursanctuary\.ru)\//.test(r.url()))result.http.push({status:r.status(),url:r.url()});});
    await p.addInitScript(()=>{
      window.__qa={samples:0,blank:0,blankMax:0,blankSince:0,share:null};
      Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>{window.__qa.share={files:(payload.files||[]).map(f=>({name:f.name,type:f.type,size:f.size}))};}});
      Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
      const frame=()=>{
        if(document.body?.classList.contains('is-inside')&&!document.body.classList.contains('is-finale-open')){
          const q=window.__qa;q.samples++;
          const sp=document.querySelector('#bootSplash');
          const covered=sp&&getComputedStyle(sp).visibility!=='hidden'&&Number(getComputedStyle(sp).opacity)>.03;
          const error=document.querySelector('#sceneError');
          const errorVisible=error&&!error.hidden;
          const shown=[...document.querySelectorAll('.video-slots video')].some(v=>v.readyState>=2&&Number(getComputedStyle(v).opacity)>.02);
          if(!covered&&!shown&&!errorVisible){q.blank++;if(!q.blankSince)q.blankSince=performance.now();q.blankMax=Math.max(q.blankMax,performance.now()-q.blankSince);}
          else q.blankSince=0;
        }
        requestAnimationFrame(frame);
      };requestAnimationFrame(frame);
    });
    const entry=process.env.ENTRY||'https://prototype.yoursanctuary.ru/concept/';
    const started=Date.now();
    const response=await p.goto(entry,{waitUntil:'domcontentloaded',timeout:45000});
    assert(response.ok(),'Entry not available');
    await p.waitForURL(/\/concept\//,{timeout:45000});
    assert((new URL(p.url())).searchParams.get('verify')==='1','Analytics isolation missing');
    await p.waitForFunction(()=>document.querySelector('script[src*="freedom-v2.js?v=concept-r1"]'),null,{timeout:30000});
    result.checks.isolatedConcept=true;
    function state(){return p.evaluate(()=>{const v=document.querySelector('video.is-current');return {src:v?.currentSrc,ready:v?.readyState,playing:!!v&&!v.paused,t:v?.currentTime,opacity:v?Number(getComputedStyle(v).opacity):0,quality:document.querySelector('#stage')?.dataset.quality,choice:!document.querySelector('#freedomChoice')?.hidden,audio:window.SanctuaryAudio?.snapshot?.()};});}
    async function ready(old,limit=35000){
      await p.waitForFunction(old=>{const v=document.querySelector('video.is-current');return v&&v.currentSrc&&v.currentSrc!==old&&v.readyState>=2&&!v.paused&&v.currentTime>.05&&Number(getComputedStyle(v).opacity)>.95;},old,{timeout:limit});
      return state();
    }
    let current=await ready('',45000);result.firstFrameMs=Date.now()-started;result.firstAudio=current.audio;
    result.checks.version='concept-r1';
    result.layout=await p.evaluate(()=>{const b=document.querySelector('#stage').getBoundingClientRect();return {width:b.width,height:b.height,x:b.x,y:b.y,vw:innerWidth,vh:innerHeight,scroll:document.documentElement.scrollWidth};});
    const l=result.layout,expected=phone?l.vw:Math.min(l.vw,l.vh*9/16);
    assert(Math.abs(l.width-expected)<3&&Math.abs(l.height-l.vh)<3&&Math.abs(l.x-(l.vw-expected)/2)<3&&l.scroll<=l.vw+2,'Stage adaptive geometry wrong: '+JSON.stringify(l));
    result.checks.adaptive=true;
    if(await p.locator('#stageHoldHint').isVisible()){
      await p.locator('#stageHoldHint').click();
      await p.waitForFunction(()=>document.querySelector('video.is-current')?.paused,null,{timeout:10000});
      await p.locator('#stageHoldHint').click();
      await p.waitForFunction(()=>!document.querySelector('video.is-current')?.paused,null,{timeout:10000});
      result.checks.pauseResume=true;
    }
    async function swipe(){
      if(!phone){await p.locator('body').press('ArrowDown');return;}
      const {width,height}=p.viewportSize(),x=Math.round(width*.5),y=Math.round(height*.76),delta=Math.round(height*.42);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      for(let i=1;i<=6;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-Math.round(delta*i/6)}]});}
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    function record(clip,index,part,ms){assert(clip.src.startsWith('https://s3.twcstorage.ru/')||process.env.LOCAL_MEDIA==='1','Non-S3 scene: '+clip.src);result.steps.push({part,index,ms,src:clip.src,quality:clip.quality,ready:clip.ready,audioPlaying:!!clip.audio?.playing});}
    record(current,1,'freedom',result.firstFrameMs);
    let freedomCount=route==='continue'?30:20;let seen=new Set([current.src]);
    for(let i=2;i<=freedomCount;i++){
      if(i===21){
        await p.locator('#freedomChoice').waitFor({state:'visible',timeout:20000});result.checks.choiceAt20=true;
        const t=Date.now();await p.locator('#freedomContinue').click();current=await ready(current.src);record(current,i,'freedom',Date.now()-t);
      }else{
        const t=Date.now();await swipe();current=await ready(current.src);record(current,i,'freedom',Date.now()-t);
      }
      assert(!seen.has(current.src),'Repeated scene in one session');seen.add(current.src);if(i===20)assert(current.src.includes('choice20-photo'),'Wrong protected scene 20');
      if(i===3){
        try{await p.waitForFunction(()=>window.SanctuaryAudio?.snapshot?.().playing,null,{timeout:8000});}catch(_){}
        result.audioAfterSwipe=(await state()).audio;
      }
    }
    result.checks.uniqueFreedom=seen.size;
    if(route!=='continue'){
      await p.locator('#freedomChoice').waitFor({state:'visible',timeout:20000});result.checks.choiceAt20=true;
      const t=Date.now();await p.locator(route==='journey'?'#freedomWater':'#freedomMountain').click();
      current=await ready(current.src,45000);record(current,1,route,Date.now()-t);
      for(let i=2;i<=20;i++){const t=Date.now();await swipe();current=await ready(current.src);record(current,i,route,Date.now()-t);}
      result.checks.otherStoryCount=20;
    }
    await swipe();
    const finale=route==='continue'?'#fateFinale':'#finale',card=route==='continue'?'#fateCard':'#storyCard',share=route==='continue'?'#fateSaveBtn':'#storySaveBtn';
    await p.locator(finale).waitFor({state:'visible',timeout:30000});
    await p.locator(share).waitFor({state:'visible',timeout:30000});
    await p.waitForFunction(sel=>!document.querySelector(sel)?.disabled,share,{timeout:30000});
    const canvas=await p.locator(card).evaluate(c=>{const ctx=c.getContext('2d'),pixels=ctx.getImageData(0,0,c.width,c.height).data;let colors=new Set();for(let i=0;i<pixels.length;i+=4000){if(pixels[i+3])colors.add([pixels[i],pixels[i+1],pixels[i+2]].join(','));}return{w:c.width,h:c.height,colors:colors.size};});
    assert(canvas.w===1080&&canvas.h===1350&&canvas.colors>10,'Card blank or incomplete: '+JSON.stringify(canvas));result.card=canvas;
    if(route==='continue')assert((await p.locator('#fateFinaleKicker').innerText()).includes('30 ИЗ 30'),'Wrong finale count');
    await p.locator(share).click();await p.waitForFunction(()=>window.__qa.share?.files?.length===1,null,{timeout:15000});result.shared=await p.evaluate(()=>window.__qa.share);
    assert(result.shared.files[0].type==='image/png'&&result.shared.files[0].size>10000,'Share payload is not a rendered PNG');
    result.checks.finale=true;result.checks.pngShare=true;
    result.monitor=await p.evaluate(()=>window.__qa);
    result.qualityCounts=result.steps.reduce((a,x)=>(a[x.quality||'?']=(a[x.quality||'?']||0)+1,a),{});
    result.maxTransitionMs=Math.max(...result.steps.slice(1).map(x=>x.ms));
    assert(result.errors.length===0,'Unhandled browser JS errors');
    assert(result.monitor.blankMax<=500,'Uncovered video gap longer than 500 ms: '+result.monitor.blankMax);
    if(kbps<=3000)assert((result.qualityCounts['720']||0)>0,'No 720p adaptation on constrained network');
    result.passed=true;
  }finally{await browser.close();}}
main().catch(e=>{result.passed=false;result.failure=String(e?.stack||e);process.exitCode=1;}).finally(()=>{fs.writeFileSync(process.env.RESULT||'concept-e2e-result.json',JSON.stringify(result,null,2));console.log('RESULT '+JSON.stringify({name:result.name,passed:result.passed,firstFrameMs:result.firstFrameMs,maxTransitionMs:result.maxTransitionMs,sceneCount:result.steps.length,quality:result.qualityCounts,layout:result.layout,checks:result.checks,card:result.card,monitor:result.monitor,firstAudio:result.firstAudio?.playing,audioAfterSwipe:result.audioAfterSwipe?.playing,http:result.http,errors:result.errors,failure:result.failure}));});
