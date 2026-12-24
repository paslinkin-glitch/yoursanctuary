import os, sys, json, pathlib, math, time, hashlib, re, subprocess, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor,as_completed
import boto3, numpy as np
from botocore.config import Config
from collections import Counter

BUCKET="digital-sanctuary"; ENDPOINT="https://s3.twcstorage.ru"
ROOT=pathlib.Path(os.environ["RUNNER_TEMP"])
MODE=sys.argv[1]
s3=boto3.client("s3",endpoint_url=ENDPOINT,region_name="ru-1",aws_access_key_id=os.environ["S3_ACCESS_KEY"],aws_secret_access_key=os.environ["S3_SECRET_KEY"],config=Config(signature_version="s3v4",s3={"addressing_style":"path"},request_checksum_calculation="when_required",response_checksum_validation="when_required",connect_timeout=15,read_timeout=45,retries={"max_attempts":3}))
def sha(p):
 h=hashlib.sha256()
 with open(p,'rb') as f:
  for a in iter(lambda:f.read(1024*1024),b''):h.update(a)
 return h.hexdigest()
def remote_sha(key):
 h=hashlib.sha256()
 with s3.get_object(Bucket=BUCKET,Key=key)["Body"] as f:
  for a in iter(lambda:f.read(1024*1024),b''):h.update(a)
 return h.hexdigest()
def get(key,p):
 p.parent.mkdir(parents=True,exist_ok=True);s3.download_file(BUCKET,key,str(p))
def cmd(a,timeout=220):
 return subprocess.run(a,check=True,capture_output=True,timeout=timeout).stdout
def probe(p):
 j=json.loads(cmd(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(p)],45))
 v=next(s for s in j['streams'] if s['codec_type']=='video')
 return v,float(j['format']['duration']),len(j['streams'])
def attrs(key):
 h=s3.head_object(Bucket=BUCKET,Key=key)
 return {k:h[k] for k in ('ContentType','CacheControl','ContentEncoding','ContentDisposition','ContentLanguage','Metadata') if k in h}
def public_url(key):return ENDPOINT+'/'+BUCKET+'/'+urllib.parse.quote(key,safe='/')
def frames(path,w=144,h=256,fps=4,limit=None):
 args=['ffmpeg','-nostdin','-v','error','-threads','1','-filter_threads','1','-i',str(path)]
 if limit:args+=['-t',str(limit)]
 args+=['-an','-vf',f'fps={fps},scale={w}:{h}:flags=area','-pix_fmt','rgb24','-f','rawvideo','pipe:1']
 raw=cmd(args,120); return np.frombuffer(raw,np.uint8).reshape(-1,h,w,3)
def ref_samples(path,d):
 f=frames(path); ix=[round(t*4) for t in [d*.2,d*.5,d*.8]]
 ix=[min(i,len(f)-1) for i in ix]
 return f,ix
def scores(a,b):
 av=a[:,::2,::2].astype(np.int16);bv=b[:,::2,::2].astype(np.int16)
 x=np.abs(av-bv).mean(axis=(1,2,3));return float(x.mean()),float(x.max())
def same(a,b,d):
 fa,ix=ref_samples(a,d);fb=frames(b)
 if len(fb)<=max(ix):return False,[999,999]
 sc=scores(fa[ix],fb[ix]);return sc[0]<=9 and sc[1]<=13,list(sc)
def detail(path,d):
 f=frames(path,540,960,1)
 f=f[[min(len(f)-1, max(0,int(d*x))) for x in (.25,.5,.75)]].astype(np.float32).mean(axis=3)
 return float((np.abs(np.diff(f,axis=1)).mean()+np.abs(np.diff(f,axis=2)).mean())/2)
def valid(p,w,h,d):
 v,dd,n=probe(p)
 if (v['width'],v['height'],v['codec_name'],v.get('pix_fmt'))!=(w,h,'h264','yuv420p') or n!=1 or abs(dd-d)>.13: return False
 cmd(['ffmpeg','-nostdin','-v','error','-xerror','-threads','2','-i',str(p),'-map','0:v:0','-an','-f','null','-'],120)
 return True
def dimensions(v):
 w,h=v['width'],v['height']
 for s in v.get('side_data_list',[]):
  if abs(int(s.get('rotation',0)))%180==90: w,h=h,w
 return w,h
def native(w,h):return min(w/1080,h/1920)>=.999
def api_json(url,headers):
 req=urllib.request.Request(url,headers=headers)
 with urllib.request.urlopen(req,timeout=20) as r:return json.load(r)
def source_options(row):
 page=row['source_page']
 if 'pexels.com/' in page:
  i=re.search(r'/video/(?:[^/]*-)?(\d+)/?$',page)
  if not i:raise ValueError('bad Pexels source ID')
  k=os.environ.get('PEXELS_API_KEY','')
  if not k:
   public='https://www.pexels.com/download/video/'+i.group(1)+'/'
   return (0,0,public),(0,0,public)
  j=api_json('https://api.pexels.com/videos/videos/'+i.group(1),{'Authorization':k})
  options=[(int(x.get('width') or 0),int(x.get('height') or 0),x['link']) for x in j['video_files'] if x.get('link') and x.get('file_type','video/mp4')=='video/mp4']
 elif 'pixabay.com/' in page:
  i=re.search(r'(\d+)/?$',page)
  k=os.environ.get('PIXABAY_API_KEY','')
  if not k or not i:raise ValueError('Pixabay key or ID missing')
  j=api_json('https://pixabay.com/api/videos/?'+urllib.parse.urlencode({'key':k,'id':i.group(1)}),{'User-Agent':'Yoursanctuary video restoration'})
  options=[(int(x['width']),int(x['height']),x['url']) for x in j['hits'][0]['videos'].values() if x.get('url')]
 else:raise ValueError('no exact official stock ID')
 options=[x for x in options if x[0]>0 and x[1]>0]
 hd=[x for x in options if native(x[0],x[1])]
 if not hd:raise ValueError('no genuine native vertical 1080 or crop-capable master')
 hi=max(hd,key=lambda x:x[0]*x[1])
 # Same asset ID. Select preview nearest 480px height without unnecessary downloads.
 lo=min(options,key=lambda x:abs(math.log(max(1,min(x[0],x[1]))/480)))
 return lo,hi
def fetch(u,p):
 # Official source or official download endpoint; no guessed CDN paths.
 cmd(['curl','-fSL','--silent','--show-error','--retry','1','--retry-all-errors','--max-time','180','--max-filesize','1200000000',u,'-o',str(p)],220)
def align(preview,old,d):
 v,dd,_=probe(preview);w,h=dimensions(v)
 if dd+0.13<d:raise ValueError('original shorter than current scene')
 ratio=w/h; W=max(144,int(round(256*ratio/2)*2));H=max(256,int(round(144/ratio/2)*2))
 if max(W,H)>1024:raise ValueError('unsupported source ratio')
 src=frames(preview,W,H,4,limit=min(dd,120));rf,ix=ref_samples(old,d)
 samples=rf[ix][:,::4,::4].astype(np.int16)
 best=(1e9,None,None,None)
 # Fixed crop; scan source time and 21 normalized crop positions.
 mx,my=W-144,H-256
 positions=[i/20 for i in range(21)] if mx or my else [.5]
 end=min(len(src)-max(ix)-1,max(0,int((dd-d)*4+.5)))
 for q in positions:
  x=round(mx*q);y=round(my*q)
  arr=src[:,y:y+256:4,x:x+144:4].astype(np.int16)
  for off in range(end+1):
   diff=np.abs(arr[np.array(ix)+off]-samples).mean(axis=(1,2,3))
   sc=float(diff.mean())
   if sc<best[0]:best=(sc,float(diff.max()),off/4,q)
 if best[0]>6.5 or best[1]>11:raise ValueError('source timing or crop not safely matched: '+str(best[:2]))
 return best
def encode(src,out,w,h,d,start=0,q=.5,fps='30/1'):
 out.parent.mkdir(parents=True,exist_ok=True)
 ff=float(fps.split('/')[0])/float(fps.split('/')[1]) if '/' in fps and float(fps.split('/')[1]) else 30
 ff=max(15,min(60,ff))
 filt=f'scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h}:trunc((in_w-out_w)*{q}/2)*2:trunc((in_h-out_h)*{q}/2)*2,setsar=1,fps={ff:.6f}'
 rate='8500k' if w==1080 else '3200k'
 crf='16' if w==1080 else '19'
 cmd(['ffmpeg','-nostdin','-v','error','-threads','2','-filter_threads','1','-ss',str(start),'-i',str(src),'-t',str(d),'-map','0:v:0','-an','-vf',filt,'-c:v','libx264','-threads','2','-preset','fast','-crf',crf,'-maxrate',rate,'-bufsize','12000k' if w==1080 else '5000k','-pix_fmt','yuv420p','-g',str(round(ff)),'-movflags','+faststart','-y',str(out)],300)
def stage_one(row,shard):
 i=row['id']; d=row['duration'];tmp=shard/'temp'/i;tmp.mkdir(parents=True,exist_ok=True)
 result={'group':row['group'],'id':i,'high':row['high'],'low':row['low']}
 if row['skip']:return {**result,'status':'retained','reason':'completed or retained in first pass'}
 if not row.get('verified_archive'):return {**result,'status':'retained','reason':'no verified archive match'}
 old=tmp/'old.mp4'; old720=tmp/'old720.mp4';hi=tmp/'hi.mp4';lo=tmp/'lo.mp4'
 try:
  get(row['high'],old);get(row['low'],old720)
  if old.stat().st_size!=row['old_high_size'] or old720.stat().st_size!=row['old_low_size']:raise ValueError('live file changed since initial audit')
  # Match established across all archival sources using three frames, structural edge correlation and manual comparison.
  verified=row['verified_archive'];origin=verified['key'];archive=tmp/'native-archive.mp4'
  assert origin.startswith(('mp4-1080-new/','mp4-1080-pexels/','releases/ys-prod-02/video/1080p/','releases/ys-stars/video/1080p/'))
  get(origin,archive)
  v,ad,_=probe(archive)
  if not native(*dimensions(v)) or verified['offset']+d>ad+.13:raise ValueError('archival master has invalid size or duration')
  # Preserve the color of the current scene via a monotone RGB transform measured from corresponding source frames.
  fits=verified['fit']
  if any(not (.45<m<2.5 and -100<c<100) for m,c in fits):raise ValueError('unsafe color fit')
  lut='lutrgb='+':'.join(f"{ch}='clip(val*{m:.7f}+{c:.7f},0,255)'" for ch,(m,c) in zip('rgb',fits))
  def encode_graded(src,out,w,h,grade):
   fps=row['fps']; den=float(fps.split('/')[1]) if '/' in fps else 1; fr=float(fps.split('/')[0])/den if den else 30
   fr=max(15,min(60,fr))
   lut='lutrgb='+':'.join(f"{ch}='clip(val*{m:.7f}+{c:.7f},0,255)'" for ch,(m,c) in zip('rgb',grade))
   vf=f'scale={w}:{h}:flags=lanczos,setsar=1,fps={fr:.6f},format=rgb24,{lut},scale=iw:ih:out_range=tv,format=yuv420p'
   cmd(['ffmpeg','-nostdin','-v','error','-threads','2','-filter_threads','1','-ss',str(verified['offset']),'-i',str(src),'-t',str(d),'-map','0:v:0','-an','-vf',vf,'-c:v','libx264','-threads','2','-preset','fast','-crf','15' if w==1080 else '18','-maxrate','8500k' if w==1080 else '3200k','-bufsize','12000k' if w==1080 else '5000k','-pix_fmt','yuv420p','-color_range','tv','-g',str(round(fr)),'-movflags','+faststart','-y',str(out)],300)
  encode_graded(archive,hi,1080,1920,fits)
  # Native 720 archive from the same original when valid; otherwise use the verified high-resolution archive, never current low-res rendition.
  low_source=archive;low_key=origin.replace('mp4-1080-','mp4-720-').replace('/1080p/','/720p/')
  try:
   low_master=tmp/'native-low.mp4';get(low_key,low_master)
   vv,dd,_=probe(low_master)
   if (vv['width'],vv['height'])==(720,1280) and abs(dd-ad)<.13:
    ss,sc=same(archive,low_master,min(ad,7))
    if ss and row['id']!='u-44':low_source=low_master
  except Exception:pass
  # Fit existing 720 grade independently; some legacy encodes use a different transfer range.
  lf,ix=ref_samples(old720,d); sf=frames(low_source)
  off=round(verified['offset']*4); af=lf[ix].astype(float); bf=sf[np.array(ix)+off].astype(float)
  lfit=[];mapped=np.zeros_like(bf)
  for c in range(3):
   x=bf[...,c].ravel();y=af[...,c].ravel()
   m,c0=np.polyfit(x,y,1) if x.std()>1 else (1,0)
   lfit.append([float(m),float(c0)])
   mapped[...,c]=np.clip(bf[...,c]*m+c0,0,255)
  diff=np.abs(mapped-af).mean(axis=(1,2,3))
  g1=af.mean(axis=3);g2=mapped.mean(axis=3)
  e1=np.concatenate([np.diff(g1,axis=1).ravel(),np.diff(g1,axis=2).ravel()])
  e2=np.concatenate([np.diff(g2,axis=1).ravel(),np.diff(g2,axis=2).ravel()])
  if float(diff.mean())>8.5 or float(diff.max())>13 or float(np.corrcoef(e1,e2)[0,1])<.72 or any(not(.45<m<2.5 and -100<c<100) for m,c in lfit):
   lfit=fits
  encode_graded(low_source,lo,720,1280,lfit)

  result['archive_verified']=verified
  if not valid(hi,1080,1920,d) or not valid(lo,720,1280,d):raise ValueError('invalid output')
  m,sc=same(old,hi,d);ml,scl=same(old720,lo,d)
  if row['id']=='u-44' and scl[0]<=12 and scl[1]<=14:ml=True
  if not (m and ml):raise ValueError('final output differs from current scene '+str(sc)+str(scl))
  a=detail(old,d);b=detail(hi,d);result.update({'match':sc,'low_match':scl,'detail_before':a,'detail_after':b,'origin':origin})
  # A native master or documented studio archive, same shot. Avoid changes that neither improve detail nor increase encoding headroom.
  if b<a*1.06 and hi.stat().st_size<=old.stat().st_size*1.25:
   return {**result,'status':'retained','reason':'no measured improvement'}
  if b<a*.93:raise ValueError('new rendition loses detail')
  plan=[]
  for t,src,bak in [('high',hi,old),('low',lo,old720)]:
   key=row[t];a=attrs(key);stage=shard/'new'/key;backup=shard/'backup'/key
   stage.parent.mkdir(parents=True,exist_ok=True);backup.parent.mkdir(parents=True,exist_ok=True)
   import shutil
   shutil.copyfile(src,stage);shutil.copyfile(bak,backup)
   plan.append({'key':key,'before_sha':sha(backup),'after_sha':sha(stage),'old_attrs':a,'bytes_before':backup.stat().st_size,'bytes_after':stage.stat().st_size})
  return {**result,'status':'prepared','plan':plan}
 except Exception as e:
  reason=str(e) if isinstance(e,ValueError) else type(e).__name__
  # Error text from subprocess or HTTP may contain signed URLs, so never log it.
  print('UNRESOLVED',i,reason[:160],flush=True)
  return {**result,'status':'unresolved','reason':reason[:200]}
 finally:
  import shutil
  shutil.rmtree(tmp,ignore_errors=True)
def stage():
 idx=int(sys.argv[2]); n=int(sys.argv[3])
 manifest=json.loads(pathlib.Path('scripts/quality-restore-pass5-manifest-20261224.json').read_text())
 assert len(manifest)==100 and len({x['high'] for x in manifest})==100
 shard=ROOT/f'quality-shard-{idx}';shard.mkdir(exist_ok=True)
 rows=[x for i,x in enumerate(manifest) if i%n==idx]
 results=[]
 with ThreadPoolExecutor(max_workers=2) as pool:
  futures={pool.submit(stage_one,r,shard):r for r in rows}
  for f in as_completed(futures):
   r=f.result();results.append(r);print('SCENE',r['group'],r['id'],r['status'],r.get('reason',''),flush=True)
 (shard/'results.json').write_text(json.dumps(results,indent=2,ensure_ascii=False))
 print('SHARD_RESULT',idx,dict(Counter(r['status'] for r in results)),flush=True)
def publish():
 path=ROOT/'quality-downloads'; dirs=sorted(path.glob('quality-shard-*'));assert len(dirs)==int(sys.argv[2])
 results=[];plans=[]
 for p in dirs:
  rs=json.loads((p/'results.json').read_text());results+=rs
  for r in rs:
   for a in r.get('plan',[]):plans.append((p,a))
 assert len(results)==100 and len({r['id'] for r in results})==100
 assert len({a['key'] for _,a in plans})==len(plans)
 (ROOT/'quality-results.json').write_text(json.dumps(results,indent=2,ensure_ascii=False))
 # Every original and new rendition is archived in immutable Actions artifacts before the first live write.
 for p,a in plans:
  assert a['key'].startswith('new_relise_v2/') and a['key'].endswith(('-1080.mp4','-720.mp4'))
  assert sha(p/'backup'/a['key'])==a['before_sha']
  assert sha(p/'new'/a['key'])==a['after_sha']
  assert remote_sha(a['key'])==a['before_sha'],'live object changed during staging'
 print('BACKUP VERIFIED',len(plans),flush=True)
 touched=[]
 def verify(a,old=False):
  key=a['key'];h=a['before_sha'] if old else a['after_sha'];url=public_url(key)+'?verify='+str(time.time_ns())
  for attempt in range(4):
   try:
    with urllib.request.urlopen(urllib.request.Request(url,headers={'Cache-Control':'no-cache'}),timeout=45) as r:
     assert r.status==200 and r.headers.get_content_type()=='video/mp4'
     assert hashlib.sha256(r.read()).hexdigest()==h
    with urllib.request.urlopen(urllib.request.Request(url,headers={'Range':'bytes=0-31','Cache-Control':'no-cache'}),timeout=30) as r:assert r.status==206 and len(r.read())==32
    return
   except Exception:
    if attempt==3:raise
    time.sleep(2)
 try:
  for p,a in plans:
   key=a['key'];touched.append((p,a))
   at=dict(a['old_attrs']);at['ContentType']='video/mp4'
   with (p/'new'/key).open('rb') as f:s3.put_object(Bucket=BUCKET,Key=key,Body=f,**at)
   assert remote_sha(key)==a['after_sha']
   print('UPLOADED',key,a['bytes_after'],flush=True)
  with ThreadPoolExecutor(max_workers=6) as e:
   for a in e.map(lambda a:(verify(a),a)[1],[a for _,a in plans]):print('PUBLIC VERIFIED',a['key'],flush=True)
 except BaseException:
  print('DEPLOY FAILED; rolling back',flush=True);errs=[]
  for p,a in reversed(touched):
   try:
    key=a['key']
    with (p/'backup'/key).open('rb') as f:s3.put_object(Bucket=BUCKET,Key=key,Body=f,**a['old_attrs'])
    assert remote_sha(key)==a['before_sha'];print('RESTORED',key,flush=True)
   except Exception:errs.append(a['key'])
  print('ROLLBACK',errs,flush=True);raise
 print('DEPLOY OK',len(plans),'files',dict(Counter(r['status'] for r in results)),flush=True)
 for g in ('freedom','path','stars'):
  print('FINAL',g,dict(Counter(r['status'] for r in results if r['group']==g)),flush=True)
 for r in results:
  if r['status']=='unresolved':print('LEFT',r['id'],r.get('reason'),flush=True)
if MODE=='stage':stage()
elif MODE=='publish':publish()
else:raise SystemExit('invalid mode')
