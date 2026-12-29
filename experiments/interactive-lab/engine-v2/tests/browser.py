"""App entry-point tests on Chromium. Real S3 and controlled local media modes.
Run: python tests/browser.py --media-root /path/to/audit-media --mode local
Remote mode omits local override; no production mutation.
"""
import argparse,json,threading,sys,time,os
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
P=argparse.ArgumentParser();P.add_argument('--media-root',required=True);P.add_argument('--mode',choices=['local','local-hd','remote'],default='local');P.add_argument('--mobile',action='store_true');P.add_argument('--throttle',type=float,default=0);P.add_argument('--resilience',action='store_true');P.add_argument('--initial-failure',action='store_true');P.add_argument('--soak',type=int,default=12);P.add_argument('--output',default='reports/browser-results.json');a=P.parse_args()
ROOT=Path(__file__).resolve().parents[1];M=Path(a.media_root).resolve();meta=json.loads((ROOT/'data/video-metadata.json').read_text()); urls={x['url720']:x['id'] for x in meta['scenes']}; hdurls={x['url1080']:x['id'] for x in meta['scenes']}; fixture_bytes=0; fixture_requests=0;blocked_fixtures=set()
# SimpleHTTPRequestHandler supports normal responses; explicit Range for real files under controlled network.
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*x,**kw):super().__init__(*x,directory=str(ROOT),**kw)
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path=='/vendor/audio.js' and a.resilience and a.mode.startswith('local'):
   source=(ROOT/'vendor/audio.js').read_text().replace('https://s3.twcstorage.ru/digital-sanctuary/audio-v2/music/',base+'/fixture/')
   b=source.encode();self.send_response(200);self.send_header('Content-Type','application/javascript');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  if self.path=='/data/runtime-data.js' and a.mode in ('local','local-hd'):
   body=(ROOT/'data/runtime-data.js').read_text()
   for u,id in urls.items():body=body.replace(u,base+'/fixture/'+id+'-720.mp4')
   if a.mode=='local-hd':
    for u,id in hdurls.items():body=body.replace(u,base+'/fixture/'+id+'-1080.mp4')
   b=body.encode('utf-8');self.send_response(200);self.send_header('Content-Type','application/javascript');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  if self.path.startswith('/fixture/'):
   global fixture_bytes,fixture_requests
   name=self.path.split('/')[-1];f=M/name
   if '/' in name or not f.is_file() or name in blocked_fixtures:self.send_error(404);return
   total=f.stat().st_size; req=self.headers.get('Range')
   start,end=0,total-1
   if req:
    import re
    m=re.fullmatch(r'bytes=(\d+)-(\d*)',req)
    if not m:self.send_error(416);return
    start=int(m[1]);end=min(total-1,int(m[2])) if m[2] else total-1
    if not 0<=start<=end<total:self.send_error(416);return
   self.send_response(206 if req else 200);self.send_header('Content-Type','audio/mp4' if name.endswith('.m4a') else 'video/mp4');self.send_header('Accept-Ranges','bytes');self.send_header('Access-Control-Allow-Origin','*');self.send_header('Content-Length',str(end-start+1))
   if req:self.send_header('Content-Range',f'bytes {start}-{end}/{total}')
   self.end_headers();fixture_requests+=1
   with open(f,'rb') as stream:
    stream.seek(start);left=end-start+1
    while left>0:
     b=stream.read(min(left,65536));left-=len(b)
     try:self.wfile.write(b);fixture_bytes+=len(b)
     except (BrokenPipeError,ConnectionResetError):break
   return
  super().do_GET()
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
errors=[];metrics={}; checks={}
def assertcheck(name,val):checks[name]=bool(val);assert val,name
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('BROWSER_BIN','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
 ctx=browser.new_context(viewport={'width':390,'height':844} if a.mobile else {'width':1060,'height':900},is_mobile=a.mobile,has_touch=a.mobile,user_agent=('Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' if a.mobile else None))
 page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));failed_requests=[];page.on('requestfailed',lambda r:failed_requests.append({'url':r.url,'failure':r.failure}))
 if a.mode=='local':
  page.add_init_script("""Object.defineProperty(navigator,'connection',{configurable:true,value:{type:'cellular',effectiveType:'3g',downlink:1.5,rtt:150,saveData:true}});""")
  # The local server rewrites only 720p fixture URLs. No resolution is simulated.
 if a.resilience:page.add_init_script('Math.random=()=>0;')
 if a.throttle:
  cdp=ctx.new_cdp_session(page);cdp.send('Network.enable');cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':150,'downloadThroughput':int(a.throttle*1000000/8),'uploadThroughput':int(a.throttle*1000000/8),'connectionType':'cellular3g'})
 if a.initial_failure:
  for id in urls.values():blocked_fixtures.add(id+'-720.mp4')
 page.goto(base+'/index.html',wait_until='domcontentloaded')
 if a.initial_failure:
  page.wait_for_function('window.YSLab&&!document.querySelector("#problem").hidden&&!YSLab.snapshot().pending',timeout=40000)
  assertcheck('initial_failed_no_display',page.evaluate('YSLab.snapshot().displayed') is None)
  blocked_fixtures.clear();page.locator('#skip').click()
  page.wait_for_function('YSLab.snapshot().displayed&&!YSLab.snapshot().pending',timeout=40000)
  x=page.evaluate('YSLab.snapshot()');assertcheck('initial_skip_only_commits_shown',x['history']==[x['displayed']] and x['visited']==[x['displayed']])
  result={'mode':a.mode,'checks':checks,'metrics':x,'errors':errors};Path(a.output).write_text(json.dumps(result,ensure_ascii=False,indent=2));print(json.dumps(result,ensure_ascii=False));browser.close();server.shutdown();sys.exit(0)
 try:page.wait_for_function('window.YSLab && YSLab.snapshot().displayed',timeout=40000)
 except Exception:
  print(json.dumps({'error':'first frame timeout','snapshot':page.evaluate('window.YSLab&&YSLab.snapshot()'),'failedRequests':failed_requests,'pageErrors':errors},ensure_ascii=False,indent=2))
  page.screenshot(path=str(ROOT/'reports/browser-remote-error.png'))
  raise
 initial=page.evaluate('YSLab.snapshot()');metrics['initial']=initial
 assertcheck('two_video_slots',page.locator('video').count()==2)
 assertcheck('first_frame_decoded',initial['width']>0 and initial['readyState']>=2)
 start=initial['displayed']
 if a.resilience:
  page.get_by_role('button',name='Включить звук').click()
  page.wait_for_function('YSLab.snapshot().audio.key && YSLab.snapshot().audio.position>0.2',timeout=15000)
  metrics['audioBefore']=page.evaluate('YSLab.snapshot().audio')
  try:
   page.wait_for_function('Array.from(document.querySelectorAll("video")).some(v=>!v.classList.contains("is-current")&&!v.classList.contains("is-outgoing")&&v.readyState>=2)',timeout=7000)
   metrics['prewarmedBeforeForward']=True
  except Exception:metrics['prewarmedBeforeForward']=False
 page.get_by_role('button',name='Дальше').click()
 page.wait_for_function('(old)=>YSLab.snapshot().displayed!==old && !YSLab.snapshot().pending',arg=start,timeout=40000)
 second=page.evaluate('YSLab.snapshot()');metrics['second']=second;assertcheck('forward_history',second['history'][-2]==start)
 if a.resilience:
  audio_after=second['audio'];metrics['audioAfter']=audio_after;assertcheck('audio_track_not_restarted',audio_after['key']==metrics['audioBefore']['key'] and audio_after['position']>=metrics['audioBefore']['position']-.08);page.get_by_role('button',name='Выключить звук').click()
 page.get_by_role('button',name='Назад').click()
 page.wait_for_function('(id)=>YSLab.snapshot().displayed===id && !YSLab.snapshot().pending',arg=start,timeout=40000);assertcheck('back_restores',page.evaluate('YSLab.snapshot().displayed')==start)
 page.reload(wait_until='domcontentloaded');page.wait_for_function('(id)=>window.YSLab&&YSLab.snapshot().displayed===id',arg=start,timeout=40000);assertcheck('reload_preserves',True)
 page.get_by_role('button',name='Исследовать').click()
 page.wait_for_function('document.querySelectorAll("#hotspots button:not([hidden])").length>0',timeout=15000)
 page.screenshot(path=str(ROOT/'reports/browser-hotspots.png'));btn=page.locator('#hotspots button').first;target_object=btn.get_attribute('data-object');btn.click()
 page.wait_for_function('(old)=>YSLab.snapshot().displayed!==old && !YSLab.snapshot().pending',arg=start,timeout=40000)
 snap=page.evaluate('YSLab.snapshot()');assertcheck('hotspot_semantic',target_object in snap['objects']);metrics['hotspot']=snap
 # rapid input is coalesced not parallel downloads
 for _ in range(6):page.keyboard.press('ArrowUp')
 page.wait_for_function('!YSLab.snapshot().pending && !YSLab.snapshot().queued',timeout=60000)
 snap=page.evaluate('YSLab.snapshot()');assertcheck('rapid_slots',page.locator('video').count()==2);assertcheck('rapid_history_unique',len(snap['history'])==len(set(snap['history'])))
 metrics['final']=snap
 if a.resilience:
  # Native CDP touch sequence, not just a keyboard shortcut.
  touch=ctx.new_cdp_session(page);stage_box=page.locator('#stage').bounding_box()
  x=stage_box['x']+stage_box['width']*.73;y=stage_box['y']+stage_box['height']*.66
  touch.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
  touch.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y-150}]})
  touch.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  old=snap['displayed'];page.wait_for_function('(id)=>YSLab.snapshot().displayed!==id&&!YSLab.snapshot().pending',arg=old,timeout=40000)
  assertcheck('native_touch_swipe',True)
  now=page.evaluate('YSLab.snapshot()');old=now['displayed']
  # Block all fresh video requests, including remote fallback; warmed source could still
  # complete. Reload first, then block all candidates (except current) before navigation.
  url_ids={x['url720']:x['id'] for x in meta['scenes']}|{x['url1080']:x['id'] for x in meta['scenes']}
  for id in url_ids.values():
   if id!=old:blocked_fixtures.update([id+'-720.mp4',id+'-1080.mp4'])
  # Need to invalidate the prewarmed spare; reload starts only current.
  page.reload(wait_until='domcontentloaded');page.wait_for_function('(id)=>window.YSLab&&YSLab.snapshot().displayed===id',arg=old,timeout=40000)
  page.get_by_role('button',name='Дальше').click()
  page.wait_for_function('!document.querySelector("#problem").hidden&&!YSLab.snapshot().pending',timeout=40000)
  assertcheck('failure_preserves_committed_scene',page.evaluate('YSLab.snapshot().displayed')==old)
  blocked_fixtures.clear();page.get_by_role('button',name='Повторить').click()
  page.wait_for_function('(id)=>YSLab.snapshot().displayed!==id&&!YSLab.snapshot().pending',arg=old,timeout=40000);assertcheck('retry_recovers',True)
  # Short continuous playback; no claim of hours-long memory test.
  b=page.evaluate('YSLab.snapshot()');page.wait_for_timeout(a.soak*1000);e=page.evaluate('YSLab.snapshot()')
  metrics['continuous']={'seconds':a.soak,'before':b,'after':e};assertcheck('continuous_slots',e['videoSlots']==2);assertcheck('continuous_ready',e['readyState']>=2)
  # Synthetic persisted page lifecycle event (not a claim of actual browser BFCache admission).
  page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));")
  page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));")
  page.wait_for_function("!SanctuaryPlayer.active().paused",timeout=10000);assertcheck('persisted_page_lifecycle_resumes',True)
 metrics['fixtureTransfer']={'bytes':fixture_bytes,'requests':fixture_requests};metrics['emulatedMbps']=a.throttle
 page.screenshot(path=str(ROOT/('reports/browser-'+a.mode+('-slow' if a.throttle else '')+('-mobile.png' if a.mobile else '-desktop.png'))))
 assertcheck('no_page_errors',not errors)
 print(json.dumps({'mode':a.mode,'mobileEmulation':a.mobile,'checks':checks,'metrics':metrics,'errors':errors},ensure_ascii=False,indent=2))
 out=Path(a.output);out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps({'mode':a.mode,'mobileEmulation':a.mobile,'checks':checks,'metrics':metrics,'errors':errors},ensure_ascii=False,indent=2))
 browser.close()
server.shutdown()
