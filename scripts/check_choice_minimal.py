"""Render the real chooser in mobile Chromium without loading remote media."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import shutil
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
    for width,height in [(320,568),(390,844),(430,932)]:
        context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=2,is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
        page=context.new_page()
        def route(r):
            url=r.request.url
            if not url.startswith(base): return r.abort()
            if '/app.js?' in url:
                source=(ROOT/'app/app.js').read_text()
                start="  if (document.readyState === 'loading') {"
                hook="""window.__testChoice = function(){
                  state.lang='ru';
                  var splash=document.getElementById('bootSplash'); if(splash)splash.hidden=true;
                  el.entry.hidden=true;
                  document.body.classList.add("is-inside"); el.stage.inert=false;
                  el.stage.hidden=false;
                  openStoryChoice();
                };"""
                assert start in source
                return r.fulfill(status=200,content_type='application/javascript',body=source.replace(start,hook+'\n'+start))
            return r.continue_()
        page.route('**/*',route)
        page.goto(base+'/?app=1&route=fate',wait_until='domcontentloaded')
        page.wait_for_function("typeof window.__testChoice === 'function'")
        page.locator('#bootSplash').wait_for(state='hidden',timeout=12000)
        page.evaluate('window.__testChoice()')
        choice=page.locator('#storyChoice')
        choice.wait_for(state='visible')
        page.evaluate('document.fonts.ready')
        assert page.evaluate("""document.fonts.check('300 26px "YS Story Helvetica"','Выбери свой путь')""")
        assert choice.evaluate("e=>getComputedStyle(e).backgroundColor")=='rgb(11, 13, 14)'
        metrics=page.locator('#storyChoice .choice-card').evaluate_all("""els=>els.map(e=>{const b=e.getBoundingClientRect(),s=getComputedStyle(e),p=getComputedStyle(e,'::before');return{left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,border:s.borderWidth,shadow:s.boxShadow,weight:s.fontWeight,photo:p.height,photoURL:p.backgroundImage,position:p.position}})""")
        assert len(metrics)==2 and abs(metrics[0]['width']-metrics[1]['width'])<1, metrics
        assert all(m['border']=='0px' and m['shadow']=='none' and m['weight']=='300' and m['position']=='relative' and 'choice-' in m['photoURL'] and 0<=m['left']<m['right']<=width for m in metrics),metrics
        for name in ['journey','stars']:
            assert page.evaluate("""async name => {
                const img=new Image(); img.src='./assets/choice-'+name+'-v238.webp';
                await img.decode(); return img.naturalWidth===540 && img.naturalHeight===960;
            }""", name)
        assert page.locator('#choiceTitle').evaluate("e=>getComputedStyle(e).letterSpacing") in ['normal','0px']
        assert page.locator('#storyChoice .choice-card-meta').evaluate_all("els=>els.every(e=>Number(getComputedStyle(e).opacity)>=.9)")
        assert 'brightness' in page.locator('#chooseJourney').evaluate("e=>getComputedStyle(e,'::before').filter")
        assert 'saturate' in page.locator('#chooseStars').evaluate("e=>getComputedStyle(e,'::before').filter")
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
        page.screenshot(path=str(OUT/f'choice-{width}.png'))
        context.close()
        print('PASS',width,height,metrics,flush=True)
    browser.close()
server.shutdown()
