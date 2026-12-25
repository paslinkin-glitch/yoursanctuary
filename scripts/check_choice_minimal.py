"""Render the real chooser in mobile Chromium without loading remote media."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import shutil, io
from PIL import Image
ROOT = Path(__file__).resolve().parents[1]
OUT = Path('/tmp/yoursanctuary-choice-test')
OUT.mkdir(exist_ok=True)
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(ROOT/'app'),**kwargs)
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as p:
    chrome=shutil.which('google-chrome') or shutil.which('google-chrome-stable')
    browser=p.chromium.launch(executable_path=chrome,headless=True,args=['--no-sandbox'])
    for width,height in [(320,568),(390,628),(430,600),(390,844),(430,932)]:
        context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=2,is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
        page=context.new_page()
        def route(r):
            url=r.request.url
            if not url.startswith(base): return r.abort()
            if '/app.js?' in url:
                source=(ROOT/'app/app.js').read_text()
                start="  if (document.readyState === 'loading') {"
                hook="""window.__testChoice = function(){
                  var splash=document.getElementById('bootSplash'); if(splash)splash.hidden=true;
                  el.entry.hidden=true;
                  document.body.classList.add("is-inside"); el.stage.inert=false;
                  el.stage.hidden=false;
                  openStoryChoice();
                }; window.__testLanguageEntry = function(){abortSession("test-language");}; window.__testCloseChoice = function(){closeStoryChoice();el.entry.hidden=false;el.entry.inert=false;el.stage.inert=true;document.body.classList.remove("is-inside");}; window.__testInside = function(){return state.inside;};"""
                assert start in source
                return r.fulfill(status=200,content_type='application/javascript',body=source.replace(start,hook+'\n'+start))
            return r.continue_()
        page.route('**/*',route)
        page.goto(base+'/?app=1&route=fate&lang=ru',wait_until='domcontentloaded')
        page.wait_for_function("typeof window.__testChoice === 'function'")
        page.locator('#bootSplash').wait_for(state='hidden',timeout=12000)
        page.evaluate('window.__testLanguageEntry()')
        page.locator('#entry').wait_for(state='visible')
        page.evaluate('document.fonts.ready')
        switch=page.locator('#lang')
        assert switch.is_visible()
        assert switch.evaluate("e=>e.parentElement.id")=='entry'
        ru=switch.locator('[data-lang="ru"]')
        en=switch.locator('[data-lang="en"]')
        assert ru.get_attribute('aria-pressed')=='true'
        assert en.bounding_box()['width']>=44 and en.bounding_box()['height']>=44
        page.screenshot(path=str(OUT/f'entry-{width}-ru.png'))
        en.tap()
        assert en.get_attribute('aria-pressed')=='true'
        assert page.evaluate("document.documentElement.lang")=='en'
        assert page.locator('#entryMinimalWordmark').inner_text()=='Your sanctuary'
        assert page.evaluate("localStorage.getItem('sanctuary.lang')")=='en'
        assert page.evaluate("new URL(location.href).searchParams.get('lang')")=='en'
        assert not page.evaluate('window.__testInside()')
        page.screenshot(path=str(OUT/f'entry-{width}-en.png'))
        # A new entry without an explicit lang parameter restores the choice.
        page.goto(base+'/?app=1&route=fate',wait_until='domcontentloaded')
        page.wait_for_function("typeof window.__testLanguageEntry === 'function'")
        page.locator('#bootSplash').wait_for(state='hidden',timeout=12000)
        page.evaluate('window.__testLanguageEntry()')
        page.locator('#entry').wait_for(state='visible')
        assert page.evaluate("document.documentElement.lang")=='en'
        assert page.locator('#lang [data-lang="en"]').get_attribute('aria-pressed')=='true'
        page.evaluate('window.__testChoice()')
        assert page.locator('#choiceTitle').inner_text()=='Choose your path'
        assert page.locator('#chooseJourneyTitle').inner_text()=='Journey'
        assert page.locator('#continueFlow').inner_text()=='Stay in the flow'
        page.evaluate('window.__testCloseChoice()')
        page.locator('#entry').wait_for(state='visible')
        page.locator('#lang [data-lang="ru"]').tap()
        assert page.evaluate("localStorage.getItem('sanctuary.lang')")=='ru'
        assert page.locator('#entryMinimalWordmark').inner_text()=='Твое пространство'
        assert not page.evaluate('window.__testInside()')
        page.evaluate('window.__testChoice()')
        choice=page.locator('#storyChoice')
        choice.wait_for(state='visible')
        page.evaluate('document.fonts.ready')
        assert page.evaluate("""document.fonts.check('300 26px "YS Story Helvetica"','Выбери свой путь')""")
        assert choice.evaluate("e=>getComputedStyle(e).backgroundColor")=='rgb(11, 13, 14)'
        metrics=page.locator('#storyChoice .choice-card').evaluate_all("""els=>els.map(e=>{const b=e.getBoundingClientRect(),s=getComputedStyle(e),p=getComputedStyle(e,'::before');return{left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,border:s.borderWidth,shadow:s.boxShadow,weight:s.fontWeight,photo:p.height,photoURL:p.backgroundImage,position:p.position,fit:p.backgroundSize,filter:p.filter}})""")
        assert len(metrics)==2 and abs(metrics[0]['width']-metrics[1]['width'])<1, metrics
        assert all(m['border']=='0px' and m['shadow']=='none' and m['weight']=='300' and m['position']=='relative' and 'choice-' in m['photoURL'] and m['fit']=='cover' and m['filter']=='none' and 0<=m['left']<m['right']<=width for m in metrics),metrics
        for name in ['journey','stars']:
            assert page.evaluate("""async name => {
                const img=new Image(); img.src='./assets/choice-'+name+'-v239.webp';
                await img.decode(); return img.naturalWidth===540 && img.naturalHeight===960;
            }""", name)
        assert page.locator('#choiceTitle').evaluate("e=>getComputedStyle(e).letterSpacing") in ['normal','0px']
        assert page.locator('#storyChoice .choice-card-meta').evaluate_all("els=>els.every(e=>Number(getComputedStyle(e).opacity)>=.9)")
        assert page.locator('#continueFlow').evaluate("e=>getComputedStyle(e,'::after').width")=='16px'
        assert page.locator('#continueFlow').evaluate("e=>getComputedStyle(e,'::after').maskImage")!='none'
        assert page.locator('#continueFlow').evaluate("e=>getComputedStyle(e).columnGap")=='8px'
        assert page.locator('#chooseJourneyTitle').inner_text()=='Путь'
        assert page.locator('#chooseStarsTitle').inner_text()=='К звёздам'
        for id in ['chooseJourney','chooseStars','continueFlow','choiceExit']:
            button=page.locator('#'+id); box=button.bounding_box()
            assert button.is_visible() and box['height']>=44 and box['y']>=0 and box['y']+box['height']<=height, (id,box,width,height)
        assert choice.evaluate('e=>e.scrollHeight <= e.clientHeight+1'), (width,height)
        assert choice.locator('.choice-panel').evaluate("e=>getComputedStyle(e).animationName")=='none'
        shot=page.screenshot(path=str(OUT/f'choice-{width}x{height}.png'))
        bitmap=Image.open(io.BytesIO(shot)).convert('RGB')
        for m in metrics:
            photo_h=float(m['photo'].removesuffix('px'))
            for x in [m['left']+3,m['right']-3]:
                edge=[bitmap.getpixel((round(x*2),round((m['top']+f*photo_h)*2))) for f in [.2,.3,.4,.5,.6,.7]]
                values=[sum(rgb) for rgb in edge]
                assert not (max(values)-min(values)<24 and sum(values)/len(values)>405), ('bright uniform side strip',width,height,edge)

        context.close()
        print('PASS',width,height,metrics,flush=True)
    browser.close()
server.shutdown()
