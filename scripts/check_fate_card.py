"""Real Chromium regression for finale artwork and sharing; no external website calls."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import shutil
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
OUT=Path('/tmp/yoursanctuary-card-test'); OUT.mkdir(exist_ok=True)
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(ROOT/'app'),**kwargs)
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler); Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as p:
    chrome=shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=p.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,reduced_motion='no-preference',accept_downloads=True,service_workers='block')
    page=context.new_page()
    def route(r):
        url=r.request.url
        if not url.startswith(base): return r.abort()
        if '/app.js?' in url:
            source=(ROOT/'app/app.js').read_text()
            hook="""window.__testCard = function(route, seed, lang, kind) {
              state.route = route; state.lang = lang; state.fate.seed = seed;
              state.fate.number = (route==='fate'?'F-':route==='stars'?'S-':'P-')+seed+'-25';
              state.fate.kind = kind; state.finaleKind=kind;
              state.fate.response = fateResponse(kind); state.finaleOpen = true; state.inside = false;
              el.fateFinale.hidden = route !== 'fate'; el.finale.hidden = route === 'fate';
              var target = route==='fate'?el.fateFinale:el.finale;
              target.classList.remove('is-closing','is-staying','is-settled','is-actions');
              document.body.classList.add('is-finale-open'); el.stage.inert = true;
              if (el.sceneError) el.sceneError.hidden=true;
              var splash=document.getElementById('bootSplash'); if(splash)splash.hidden=true;
              document.body.classList.toggle('is-stars-finale',route==='stars');
              document.body.classList.toggle('is-fate-finale',route==='fate');
              if(route==='fate')openFateFinale(kind); else if(route==='stars')openStarsFinale(); else openFinale();
            }; window.__testHud = function(){setControls(true);updateStageHud(state.index,currentClip());}; window.__testFateLock = function(){return state.locked;}; window.__testEntrance = function(){abortSession('test');}; window.__testInside = function(){return state.inside && !!state.session;}; window.__testFinaleLanguage = function(lang){ applyLanguage(lang,false); }; window.__testFirstFrame = function(){if(!state.inside || !currentClip())return false; handleFrameReady(currentClip());return true;};"""
            start="  if (document.readyState === 'loading') {"
            source=source.replace(start,hook+"\n"+start)
            return r.fulfill(status=200,content_type='application/javascript',body=source)
        return r.continue_()
    page.route('**/*',route)
    page.add_init_script("""try {localStorage.setItem('sanctuary.fate.door.until',String(Date.now()+7200000))}catch(e){}
Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
Object.defineProperty(navigator,'share',{configurable:true,value:async ({files})=>{
 let bytes=new Uint8Array(await files[0].arrayBuffer());
 window.__cardShare={name:files[0].name,type:files[0].type,signature:Array.from(bytes.slice(0,8)),size:bytes.length};
}})""")
    page.goto(base+'/?app=1&route=fate',wait_until='domcontentloaded')
    page.wait_for_function("typeof window.__testCard === 'function'")
    page.wait_for_function("!window.__testFateLock()")
    assert not page.evaluate("localStorage.getItem('sanctuary.fate.door.until')")
    assert page.locator('#fateFinaleTimer').count()==0
    # Actual return screen, not a synthetic illustration. Use the existing
    # abort flow, check the loaded Helvetica face and re-enter by vertical swipe.
    page.locator("#bootSplash").wait_for(state="hidden",timeout=10000)
    page.evaluate("window.__testEntrance()")
    page.locator('#entry').wait_for(state='visible')
    page.wait_for_function("document.fonts.check('300 35px \"YS Story Helvetica\"','Твое пространство')")
    assert page.locator('#entryMinimalWordmark').is_visible()
    assert 'YS Story Helvetica' in page.locator('#entryMinimalWordmark').evaluate("(e)=>getComputedStyle(e).fontFamily")
    assert page.locator("#entryMinimalWordmark span").evaluate_all("(els)=>els.map(e=>getComputedStyle(e).fontWeight)")==["300","300"]
    bg=page.locator('#entry .entry-bg').evaluate("(e)=>getComputedStyle(e).backgroundImage")
    assert 'radial-gradient' in bg and 'url(' not in bg
    assert page.locator('#entry .entry-bg').evaluate("(e)=>getComputedStyle(e,'::after').animationName")=='entry-ambient-drift'
    rects=page.locator("#entryMinimalWordmark span").evaluate_all("els=>els.map(e=>({top:e.getBoundingClientRect().top,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))")
    assert abs(rects[0]['top']-rects[1]['top'])<1 and rects[0]['left']>0 and rects[1]['right']<390
    assert page.locator('#entry .entry-swipe-hint').is_visible()
    assert page.locator('#swipeHintText').evaluate("(e)=>getComputedStyle(e).clipPath")== 'inset(50%)'
    assert page.locator('#entry .entry-swipe-arrow').evaluate("(e)=>getComputedStyle(e).animationName")=='entry-gesture-rise'
    page.emulate_media(reduced_motion='reduce')
    assert page.locator('#entry .entry-swipe-arrow').evaluate("(e)=>getComputedStyle(e).animationName")=='none'
    assert page.locator('#entry .entry-bg').evaluate("(e)=>getComputedStyle(e,'::after').animationName")=='none'
    page.emulate_media(reduced_motion='no-preference')
    assert not page.locator('#entryActions').is_visible()
    assert not page.locator('#entry .entry-subtitle').is_visible()
    page.screenshot(path=str(OUT/'entry.png'))
    page.evaluate('''() => {
      const e=document.getElementById('entry');
      const a=new Touch({identifier:1,target:e,clientX:195,clientY:620});
      const b=new Touch({identifier:1,target:e,clientX:195,clientY:420});
      e.dispatchEvent(new TouchEvent('touchstart',{touches:[a],changedTouches:[a],bubbles:true}));
      e.dispatchEvent(new TouchEvent('touchend',{touches:[],changedTouches:[b],bubbles:true}));
      // The external media URLs are intentionally blocked in this fixture.
      // After the real swipe enters, emulate the player reporting its first frame.
      if(!window.__testInside() || !window.__testFirstFrame()) throw new Error('swipe did not open session');
    }''')
    page.wait_for_function("window.__testInside()")
    page.locator('#entry').wait_for(state='hidden',timeout=8000)
    # Check the actual visible player HUD, not a redrawn icon mockup.
    page.evaluate("window.__testHud()")
    assert page.locator('.stage-controls').is_visible()
    metrics=page.locator('.stage-controls .stage-icon').evaluate_all("els=>els.map(e=>({box:e.getBoundingClientRect().width,height:e.getBBox().height,stroke:e.getAttribute('stroke-width')}))")
    assert len(metrics)==3 and all(m['box']==24 and 14<=m['height']<=17 and m['stroke']=='1.6' for m in metrics), metrics
    assert page.locator('.stage-progress-tick.is-active').count()==1
    assert page.locator('.stage-progress-tick.is-active').evaluate("e=>getComputedStyle(e).boxShadow")!='none'
    assert page.locator('.stage-progress-tick:not(.is-active)').evaluate_all("els=>els.every(e=>getComputedStyle(e).boxShadow==='none')")
    page.locator('.stage-bottom').screenshot(path=str(OUT/'player-controls.png'))


    for story,prefix in [('fate','F'),('journey','P'),('stars','S')]:
        page.evaluate("([story])=>window.__testCard(story,537,'ru','quick')",[story])
        canvas=page.locator('#fateCard' if story=='fate' else '#storyCard')
        btn=page.locator('#fateSaveBtn' if story=='fate' else '#storySaveBtn')
        assert canvas.evaluate('(e)=>[e.width,e.height]')==[1080,1350]
        selector='#fateFinale' if story=='fate' else '#finale'
        quote='#fateFinalePhrase' if story=='fate' else '#finalePhrase'
        assert page.locator(selector).evaluate("(e)=>e.classList.contains('is-closing')")
        assert page.locator(quote).evaluate("(e)=>getComputedStyle(e).clipPath")== 'inset(50%)'
        page.wait_for_function("(sel)=>document.querySelector(sel).classList.contains('is-settled')",arg=selector,timeout=7000)
        assert page.locator(selector).evaluate("(e)=>e.classList.contains('is-actions')"),'card and share must arrive together'
        assert page.locator(quote).evaluate("(e)=>getComputedStyle(e).clipPath")== 'inset(50%)'
        btn.wait_for(state='visible',timeout=8000)
        page.wait_for_timeout(700)
        print(story, 'visible label:', repr(btn.inner_text()), flush=True)
        assert btn.inner_text()=='Поделиться'
        page.wait_for_function("(id)=>!document.getElementById(id).disabled",arg='fateSaveBtn' if story=='fate' else 'storySaveBtn')
        if story=='fate':
            assert not page.locator('#fateReturnBtn').is_visible()
            assert page.locator('#fateFinale .fate-finale-actions button:visible').count()==1
        else:
            assert not page.locator('#finaleStayBtn').is_visible()
            assert page.locator('#finaleActions button:visible').count()==1
        assert page.evaluate("document.fonts.check('400 48px \"YS Card Georgia\"','Свобода')")
        page.screenshot(path=str(OUT/f'{story}.png'))
        page.evaluate("window.__cardShare=null")
        btn.click()
        page.wait_for_function("window.__cardShare !== null")
        shared=page.evaluate("window.__cardShare")
        assert shared['name']==f'yoursanctuary-{story}-{prefix}-537-25.png'
        assert shared['type']=='image/png' and shared['signature']==[137,80,78,71,13,10,26,10] and shared['size']>10000
        brand=page.locator('#fateFinaleBrand' if story=='fate' else '#storyCardBrand')
        assert brand.is_visible() and brand.text_content()=='Твое пространство'
        page.evaluate("window.__testFinaleLanguage('en')")
        assert brand.text_content()=='Your sanctuary' and btn.inner_text()=='Share'
        page.wait_for_function("(id)=>!document.getElementById(id).disabled",arg='fateSaveBtn' if story=='fate' else 'storySaveBtn')
        page.screenshot(path=str(OUT/f'{story}-en.png'))
        page.evaluate("window.__testFinaleLanguage('ru')")
        assert brand.text_content()=='Твое пространство' and btn.inner_text()=='Поделиться'
        page.wait_for_function("(id)=>!document.getElementById(id).disabled",arg='fateSaveBtn' if story=='fate' else 'storySaveBtn')

    # Desktop/older WebView fallback still exports full PNG, not a URL.
    page.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:undefined})")
    downloads=[]
    page.on('download',lambda d:downloads.append(d))
    page.locator('#storySaveBtn').click()
    assert page.locator('#storySaveBtn').inner_text()=='Скачать PNG'
    assert page.locator('#storyShareNotice').is_visible() and not downloads
    with page.expect_download() as captured: page.locator('#storySaveBtn').click()
    exported=Image.open(captured.value.path()); assert exported.size==(1080,1350)
    browser.close()
server.shutdown()
print('PASS: all three mobile cards, Georgian font, one-phase reveal, real PNG sharing and explicit fallback')
