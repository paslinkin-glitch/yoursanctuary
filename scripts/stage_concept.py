#!/usr/bin/env python3
"""Prepare and stage ONLY /prototype/concept-20270101/ media/catalog.

Use --validate-only locally. --apply is restricted to exact dedicated GitHub ref,
requires existing S3 credentials and verifies every immutable object before catalog.
No source masters are uploaded.
"""
from __future__ import annotations
import argparse, concurrent.futures, copy, hashlib, json, math, os, pathlib, re, subprocess, tempfile, urllib.request, urllib.parse
PREFIX='prototype/concept-20270101/'
BUCKET='digital-sanctuary'
ENDPOINT='https://s3.twcstorage.ru'
BASE=ENDPOINT+'/'+BUCKET+'/'
BRANCH='refs/heads/ys/concept-freedom-20270101'
ROLES=['persona','shadow','trickster','anima_animus','self']
MAX_MASTER=1_000_000_000
ALLOWED_SOURCE_HOSTS={'videos.pexels.com','assets.mixkit.co','cdn.pixabay.com','videos.pixabay.com','cdn.coverr.co'}
def require(condition,msg):
 if not condition: raise ValueError(msg)
def source_key(c):
 page=str(c.get('sourcePage',''));host='pexels' if 'pexels' in page.lower() else ('pixabay' if 'pixabay' in page.lower() else 'local')
 m=re.search(r'(?:id-|video/)(\d+)',page)
 return host+':'+(m.group(1) if m else str(c.get('sourceId') or c.get('id') or ''))
def safe_source(url):
 p=urllib.parse.urlsplit(url)
 return p.scheme=='https' and p.netloc in ALLOWED_SOURCE_HOSTS and p.path.lower().endswith('.mp4') and not p.fragment
def validate(m,baseline=None):
 groups=m['groups'];clips=m['clips'];new=m['new']
 require(len(clips)==30 and len(groups)==6,'Exactly 30 clips and six groups required')
 require(len({x['id'] for x in clips})==30,'Duplicate clip id')
 require(all(re.fullmatch(r'[a-zA-Z0-9_-]{1,48}',x['id']) for x in clips),'Invalid clip id')
 require(len({source_key(c) for c in clips})==30,'Duplicate player sourceKey')
 require(len({g['id'] for g in groups})==6,'Duplicate group id')
 require(sorted(n for g in groups for n in g['scenes'])==list(range(1,31)),'Missing or repeated group scene')
 fixed=[g for g in groups if g.get('fixedPosition')]
 require(len(fixed)==1 and fixed[0]['fixedPosition']==4 and clips[fixed[0]['scenes'][4]-1]['id']=='u-37','Fixed group or anchor mismatch')
 require(all(len(g['scenes'])==5 and [clips[n-1].get('archetype') for n in g['scenes']]==ROLES for g in groups),'Role order mismatch')
 fresh={x['id']:x for x in new}
 require(len(fresh)==len(new) and set(fresh)<=set(c['id'] for c in clips) and 'u-37' not in fresh,'Unknown, repeated or protected new id')
 baseline_map={c['id']:c for c in baseline} if baseline else {}
 for c in clips:
  require(c.get('sourcePage') and c.get('sourceId') and c.get('title') and c.get('license'),'Missing clip attribution')
  if c['id'] in fresh:
   n=fresh[c['id']]
   require(safe_source(n['source_url']),'Unsafe master URL')
   require(re.fullmatch('[0-9a-f]{64}',n.get('source_sha256','')) is not None,'Expected SHA-256 missing')
   require(type(n.get('start',0)) in (int,float) and math.isfinite(n['start']) and 0<=n['start']<=1200,'Invalid start')
   require(type(n['duration']) in (int,float) and math.isfinite(n['duration']) and 5.0<=n['duration']<=7.0,'New clip duration must be 5–7s')
   require(n.get('fps',30) in (24,25,30,50,60),'FPS unsupported')
   if n.get('crop') is not None:
    require(len(n['crop'])==4 and all(type(i) is int for i in n['crop']),'Invalid crop [w,h,x,y]')
   if urllib.parse.urlsplit(n['source_url']).netloc=='videos.pexels.com':
    match=re.search(r'/video-files/(\d+)/',n['source_url'])
    require(match is not None and match.group(1) in (str(c['sourceId']).replace('pexels-',''), source_key(c).split(':')[-1]),'Pexels ID URL mismatch')
  else:
   for k in ('url720','url1080'):
    u=c.get(k,'')
    require(u.startswith(BASE+'prototype/') or u.startswith(BASE+'new_relise_v2/'),'Legacy URL outside established bucket')
    require(u.endswith('.mp4') and '?' not in u and '#' not in u and '..' not in u,'Invalid legacy media path')
    if baseline:
     require(c['id'] in baseline_map and u==baseline_map[c['id']][k],'Legacy URL not identical to live baseline')
 return m
def crop_dimensions(w,h,crop=None):
 if crop is None:
  cw=min(w,int(h*9/16));cw-=cw%2
  ch=min(h,int(w*16/9));ch-=ch%2
  x=(w-cw)//2;x-=x%2;y=(h-ch)//2;y-=y%2
 else:cw,ch,x,y=crop
 require(all(type(i) is int and i%2==0 for i in (cw,ch,x,y)) and min(cw,ch)>0 and x>=0 and y>=0 and x+cw<=w and y+ch<=h,'Crop outside source or non-even')
 require(abs(cw/ch-9/16)<.003,'Crop must be portrait 9:16')
 return cw,ch,x,y
def sha(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
 return h.hexdigest()
class SafeRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,newurl):
  if not safe_source(newurl):raise ValueError('Master redirect outside approved source host')
  return super().redirect_request(req,fp,code,msg,headers,newurl)
def get_master(url,path,expected):
 with urllib.request.build_opener(SafeRedirect()).open(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=90) as r, path.open('wb') as f:
  require(r.status==200 and safe_source(r.geturl()),'Invalid master response')
  size=0
  for chunk in iter(lambda:r.read(1024*1024),b''):
   size+=len(chunk);require(size<=MAX_MASTER,'Master too large');f.write(chunk)
 require(sha(path)==expected,'Master bytes differ from inspected source')
def probe(path):
 p=subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_type,width,height,codec_name,pix_fmt,avg_frame_rate:format=duration','-of','json',str(path)],capture_output=True,text=True,check=True)
 return json.loads(p.stdout)
def transcode(master,out,width,height,crop,start,duration,fps):
 cw,ch,x,y=crop
 maxrate='1800k' if width==720 else '5500k';bufsize='3000k' if width==720 else '9000k'
 args=['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-ss',str(start),'-i',str(master),'-t',str(duration),'-map','0:v:0','-an','-sn','-dn','-vf',f'crop={cw}:{ch}:{x}:{y},scale={width}:{height}:flags=lanczos,fps={fps},setsar=1','-c:v','libx264','-preset','medium','-crf','21' if width==720 else '19','-maxrate',maxrate,'-bufsize',bufsize,'-pix_fmt','yuv420p','-movflags','+faststart','-g',str(fps*2),'-threads','2',str(out)]
 subprocess.run(args,check=True)
 p=probe(out);streams=p['streams'];v=streams[0]
 require(len(streams)==1 and v['codec_type']=='video' and v['codec_name']=='h264' and v['pix_fmt']=='yuv420p','Unexpected output stream')
 require((v['width'],v['height'])==(width,height),'Wrong output dimensions')
 require(abs(float(p['format']['duration'])-duration)<=.075,'Truncated output duration')
 require(width!=720 or out.stat().st_size<2_500_000,'720p exceeds 2.5 MB')
 return out.stat().st_size
def build_clip(n,c,root,local_sources=None):
 master=root/(c['id']+'.source.mp4')
 if local_sources:
  p=pathlib.Path(local_sources)/(str(c['sourceId']).replace('pexels-','')+'.mp4')
  if not p.is_file():p=pathlib.Path(local_sources)/(c['id']+'.mp4')
  require(p.is_file() and sha(p)==n['source_sha256'],'Local inspected master missing or mismatched')
  master=p
 else:get_master(n['source_url'],master,n['source_sha256'])
 p=probe(master);v=next(x for x in p['streams'] if x['codec_type']=='video')
 w,h=v['width'],v['height'];duration=n['duration'];start=n['start'];fps=n.get('fps',30)
 require(float(p['format']['duration'])+0.04>=start+duration,'Inspected source too short')
 crop=crop_dimensions(w,h,n.get('crop'))
 out720=root/(c['id']+'-720.mp4');out1080=root/(c['id']+'-1080.mp4')
 c=copy.deepcopy(c)
 c.update(size720=transcode(master,out720,720,1280,crop,start,duration,fps),size=transcode(master,out1080,1080,1920,crop,start,duration,fps),url720=BASE+PREFIX+out720.name,url1080=BASE+PREFIX+out1080.name,url=BASE+PREFIX+out1080.name,width=1080,height=1920,duration=duration,vertical=True,tier='1080',sourceWidth=w,sourceHeight=h,sourceCropWidth=crop[0],sourceCropHeight=crop[1],caption_ru='',caption_en='',is_finale=False)
 if not local_sources:master.unlink()
 print('Prepared',c['id'],out720.stat().st_size,out1080.stat().st_size,flush=True)
 return c,[out720,out1080]
def render(clips,groups):
 # Identical role/order/fixed anchor checks to the live module.
 return "/* Freedom 30-scene concept; stable player contract unchanged. */\n(function(root){\n'use strict';\nvar clips = "+json.dumps(clips,ensure_ascii=False,separators=(',',':'))+";\nvar groups = "+json.dumps(groups,ensure_ascii=False,separators=(',',':'))+""";
clips.forEach(function(c){['url','url720','url1080'].forEach(function(k){if(c[k]&&c[k].indexOf('./media/')===0)c[k]=new URL(c[k],location.href).href;});});
var roles = ['persona','shadow','trickster','anima_animus','self'];
function enabled(){return new URLSearchParams(location.search).get('freedomV2')==='1';}
function build(pool,sourceKey,random){
  random=random||Math.random;
  var blocks=groups.map(function(e){return {fixed:e.fixedPosition||0,clips:e.scenes.map(function(n){return clips[n-1];})};});
  var list=blocks.reduce(function(out,b){return out.concat(b.clips);},[]);
  if(list.length!==30||new Set(list.map(sourceKey)).size!==30||blocks.some(function(b){return b.clips.length!==5||b.clips.some(function(c,i){return !c||c.archetype!==roles[i]||!c.url720||!c.url1080;});}))return [];
  var fixed=blocks.find(function(b){return b.fixed===4;});
  if(!fixed||fixed.clips[4].id!=='u-37')return [];
  var movable=blocks.filter(function(b){return b!==fixed;});
  for(var i=movable.length-1;i>0;i--){var j=Math.floor(random()*(i+1)),tmp=movable[i];movable[i]=movable[j];movable[j]=tmp;}
  movable.splice(3,0,fixed);
  return movable.reduce(function(out,b){return out.concat(b.clips.map(function(c){return Object.assign({},c);}));},[]);
}
root.YSFreedomV2={first:20,total:30,anchor:'u-37',enabled:enabled,build:build};
})(window);
"""
def rangecheck(url,kind='video/mp4',expected=None):
 for attempt in range(3):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'Range':'bytes=0-0','User-Agent':'Mozilla/5.0'}),timeout=25) as r:
    require(r.status==206 and r.headers.get('Content-Type','').split(';')[0]==kind and len(r.read(2))==1,'Bad range '+url)
    if expected is not None:require(int(r.headers['Content-Range'].split('/')[-1])==expected,'Size mismatch '+url)
   return
  except Exception:
   if attempt==2:raise
def apply(root,clips,paths,catalog):
 # Secrets are consumed only after ALL local checks; no changes outside prefix.
 require(os.getenv('GITHUB_REF')==BRANCH,'Apply only in isolated concept workflow')
 import boto3
 from botocore.config import Config
 from botocore.exceptions import ClientError
 s3=boto3.client('s3',endpoint_url=ENDPOINT,region_name='ru-1',aws_access_key_id=os.environ['S3_ACCESS_KEY'],aws_secret_access_key=os.environ['S3_SECRET_KEY'],config=Config(request_checksum_calculation='when_required',response_checksum_validation='when_required'))
 def preflight(path):
  key=PREFIX+path.name
  require(path.parent==root and re.fullmatch(r'[a-zA-Z0-9_-]+-(?:720|1080)\.mp4|freedom-v2\.js',path.name),'Invalid stage key')
  digest=sha(path)
  try:h=s3.head_object(Bucket=BUCKET,Key=key)
  except ClientError as e:
   if str(e.response.get('Error',{}).get('Code')) in ('404','NoSuchKey','NotFound'):return False
   raise
  require(h['ContentLength']==path.stat().st_size and h.get('Metadata',{}).get('sha256')==digest,'Existing immutable key conflict '+key)
  return True
 # Validate existing keys before upload. No existing bytes can be replaced.
 statuses={p:preflight(p) for p in [*paths,catalog]}
 def put(path,mime):
  if not statuses[path]:
   with path.open('rb') as body:
    s3.put_object(Bucket=BUCKET,Key=PREFIX+path.name,Body=body,ContentType=mime,CacheControl='no-store' if path==catalog else 'public,max-age=31536000,immutable',Metadata={'sha256':sha(path)},IfNoneMatch='*')
  require(preflight(path),'S3 object not visible after put')
 for p in paths:put(p,'video/mp4')
 # Validate every clip rendition, including legacy read-only URLs.
 checks=[(c[k],'video/mp4',c.get('size720' if k=='url720' else 'size')) for c in clips for k in ('url720','url1080')]
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as e:list(e.map(lambda a:rangecheck(*a),checks))
 print('Verified 60/60 media range responses. Publishing isolated catalogue.',flush=True)
 put(catalog,'application/javascript')
 with urllib.request.urlopen(BASE+PREFIX+catalog.name,timeout=25) as r:require(r.read()==catalog.read_bytes(),'Catalog byte mismatch')
 print('VERIFIED isolated concept catalog and 60 media; existing prefixes unchanged.',flush=True)
def main():
 p=argparse.ArgumentParser()
 p.add_argument('--manifest',type=pathlib.Path,required=True)
 p.add_argument('--baseline',type=pathlib.Path,required=True)
 p.add_argument('--output',type=pathlib.Path,required=True)
 p.add_argument('--local-sources',type=pathlib.Path)
 p.add_argument('--validate-only',action='store_true')
 p.add_argument('--apply',action='store_true')
 args=p.parse_args()
 m=json.loads(args.manifest.read_text())
 baseline=json.loads(args.baseline.read_text().split('var clips = ',1)[1].split(';\nvar groups',1)[0])
 validate(m,baseline)
 if args.validate_only:print('VALID 30 unique scenes, 6 groups, fixed u-37 at 20, source whitelist.');return
 if args.apply:require(os.getenv('GITHUB_REF')==BRANCH,'Wrong GitHub branch; refusing apply')
 root=args.output.resolve();root.mkdir(parents=True,exist_ok=True)
 clips=copy.deepcopy(m['clips']);idx={c['id']:i for i,c in enumerate(clips)}
 paths=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as e:
  futures=[e.submit(build_clip,n,clips[idx[n['id']]],root,args.local_sources) for n in m['new']]
  for f in concurrent.futures.as_completed(futures):
   clip,out=f.result();clips[idx[clip['id']]]=clip;paths.extend(out)
 out=root/'freedom-v2.js';out.write_text(render(clips,m['groups']))
 (root/'resolved-catalog.json').write_text(json.dumps(clips,ensure_ascii=False,indent=2))
 # Structural JS test exercises the exact stable player contract.
 test=pathlib.Path(__file__).with_name('test_catalog.cjs')
 subprocess.run(['node',str(test),str(out)],check=True)
 if args.apply:apply(root,clips,paths,out)
 else:print('Local encode verified; no S3 changes.')
if __name__=='__main__':main()
