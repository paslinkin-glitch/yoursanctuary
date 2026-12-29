import concurrent.futures as cf, json, subprocess as sp, tempfile, sys, time, re, pathlib, os
ROOT=pathlib.Path(__file__).resolve().parent
REG=json.loads((ROOT/'registry.json').read_text())
(ROOT/'audit-media').mkdir(exist_ok=True); (ROOT/'raw-frames').mkdir(exist_ok=True)
def curl(url, dest, range_=None, head=False):
    headers=dest.with_suffix(dest.suffix+'.headers')
    args=['curl','--silent','--show-error','--fail','--location','--connect-timeout','12','--max-time','100','--retry','1','-H','Origin: https://yoursanctuary.ru','-D',str(headers),'-o',str(dest),'-w','%{http_code} %{time_starttransfer} %{time_total} %{size_download}']
    if range_: args+=['--range',range_,'--max-filesize','2097152']
    if head: args+=['--head']
    p=sp.run(args+[url],capture_output=True,text=True)
    h={}
    if headers.exists():
        for line in headers.read_text(errors='replace').splitlines():
            if line.startswith('HTTP/'): h={}
            elif ':' in line:
                k,v=line.split(':',1);h[k.lower()]=v.strip()
    try: status,ttfb,total,received=p.stdout.strip().split()
    except ValueError: status,ttfb,total,received='0','0','0','0'
    return {'status':int(status),'ttfb_s':float(ttfb),'time_s':float(total),'bytes_received':int(float(received)),'headers':{k:h.get(k) for k in ['content-type','content-length','content-range','accept-ranges','access-control-allow-origin','cache-control','etag','last-modified']},'error':p.stderr.strip()[:160] if p.returncode else None}
def probe(f):
 p=sp.run(['ffprobe','-v','error','-show_entries','stream=codec_type,codec_name,width,height,r_frame_rate,duration,bit_rate,pix_fmt:format=duration,size,bit_rate','-of','json',str(f)],capture_output=True,text=True)
 try: r=json.loads(p.stdout)
 except: return None
 v=next((x for x in r.get('streams',[]) if x.get('codec_type')=='video'),None)
 return {'video':v,'format':r.get('format',{}),'audioStreams':len([x for x in r.get('streams',[]) if x.get('codec_type')=='audio'])} if v else None
def collect(c):
 id=c['id']; out=ROOT/'audit-media'/f'{id}.json'
 if out.exists():
  try:
   d=json.loads(out.read_text()); 
   if d['sd']['status']==200 and d.get('sd_probe'): return d
  except: pass
 sd=ROOT/'audit-media'/f'{id}-720.mp4'; hd=ROOT/'audit-media'/f'{id}-1080-prefix.mp4'
 r720=curl(c['url720'],sd); r1080=curl(c['url1080'],hd,'0-262143')
 p720=probe(sd) if r720['status']==200 and sd.exists() else None
 p1080=probe(hd) if r1080['status']==206 and hd.exists() else None
 data={'id':id,'sourceId':c['sourceId'],'order':c['order'],'file':c['file'],'stage':c['stage'],'archetype':c['archetype'],'soundCategory':c.get('soundCategory'),'title':c.get('title'),'url1080':c['url1080'],'url720':c['url720'],'sourcePage':c.get('sourcePage'),'registryDuration':c.get('duration'),'registrySize':c.get('size'),'registrySize720':c.get('size720'),'sd':r720,'hdRange':r1080,'sd_probe':p720,'hd_prefix_probe':p1080}
 out.write_text(json.dumps(data,ensure_ascii=False,indent=2))
 print(id,'SD',r720['status'],p720 and p720['video'].get('width'),'HD range',r1080['status'],p1080 and p1080['video'].get('width'),flush=True)
 return data
if __name__=='__main__':
 ids=sys.argv[1:]
 target=[c for c in REG if c['id'] in ids] if ids else REG
 with cf.ThreadPoolExecutor(max_workers=4) as pool: list(pool.map(collect,target))
