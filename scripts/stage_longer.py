"""Extend only inspected Freedom prototype media, preserving catalogue identity and the old public assets."""
import concurrent.futures,copy,hashlib,json,math,os,pathlib,re,subprocess,sys,tempfile,urllib.parse,urllib.request
import cv2,numpy as np,boto3
from botocore.config import Config
from botocore.exceptions import ClientError
import stage_concept as base
BRANCH='refs/heads/ys/freedom-longer-20270102'
PREFIX='prototype/concept-longer-20270102/'
BASE='https://s3.twcstorage.ru/digital-sanctuary/'
BUCKET='digital-sanctuary'
base.PREFIX=PREFIX;base.BRANCH=BRANCH
def req(ok,msg):
 if not ok: raise ValueError(msg)
def urlsafe(url,hosts):
 p=urllib.parse.urlsplit(url)
 return p.scheme=='https' and p.hostname in hosts and not p.username and not p.password and not p.fragment and p.path.endswith('.mp4')
def download(url,p,hosts,expected=None):
 req(urlsafe(url,hosts),'Unapproved video source')
 class Redirect(urllib.request.HTTPRedirectHandler):
  def redirect_request(self,req,fp,code,msg,headers,newurl):
   if not urlsafe(newurl,hosts):raise ValueError('Invalid video redirect')
   return super().redirect_request(req,fp,code,msg,headers,newurl)
 for attempt in range(2):
  try:
   with urllib.request.build_opener(Redirect()).open(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=60) as r,p.open('wb') as f:
    req(r.status==200 and urlsafe(r.geturl(),hosts),'Invalid source response')
    size=0
    for b in iter(lambda:r.read(1024*1024),b''):
     size+=len(b);req(size<=1_000_000_000,'Master too large');f.write(b)
   if expected:req(base.sha(p)==expected,'Inspected original checksum mismatch')
   return
  except Exception:
   if attempt:raise
def pixabay_url(pid):
 secret=os.environ.get('PIXABAY_API_KEY','')
 req(bool(secret),'No authorized Pixabay API credential')
 url='https://pixabay.com/api/videos/?'+urllib.parse.urlencode({'key':secret,'id':pid})
 try:
  with urllib.request.urlopen(url,timeout=20) as r: data=json.load(r)
 except Exception:raise ValueError('Pixabay original unavailable; existing clip retained') from None
 hit=next((x for x in data.get('hits',[]) if x.get('id')==pid),None)
 req(hit is not None,'Pixabay source id not found')
 variants=[v for v in hit.get('videos',{}).values() if v.get('width',0)>=1080 and v.get('height',0)>=1920 and v.get('url')]
 variants.sort(key=lambda v:v['width']*v['height'],reverse=True)
 req(bool(variants),'No verified HD original')
 return variants[0]['url']
def frame(p,t,w,h):
 out=subprocess.check_output(['ffmpeg','-v','error','-ss',str(t),'-i',str(p),'-frames:v','1','-vf',f'scale={w}:{h},format=gray','-f','rawvideo','-'],timeout=35)
 req(len(out)==w*h,'Failed to sample existing frame')
 return np.frombuffer(out,dtype=np.uint8).reshape(h,w)
def match(master,old,c,w,h):
 # Reproduce the existing image before extending duration. Infer spatial crop and start from two exact existing samples.
 c0w=c.get('sourceWidth') or w;c0h=c.get('sourceHeight') or h
 cw=round((c.get('sourceCropWidth') or c0w)*w/c0w/2)*2
 ch=round((c.get('sourceCropHeight') or c0h)*h/c0h/2)*2
 if abs(cw/ch-9/16)>.003: cw,ch,*_=base.crop_dimensions(w,h)
 sw=max(90,round(w*160/ch));sh=max(160,round(h*160/ch))
 tm=[frame(old,t,90,160) for t in (.25,2.25)]
 raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(master),'-map','0:v:0','-an','-vf',f'fps=4,scale={sw}:{sh},format=gray','-f','rawvideo','-'],timeout=180)
 a=np.frombuffer(raw,dtype=np.uint8).reshape(-1,sh,sw)
 req(len(a)>9,'Insufficient frames for match')
 scans=[]
 for t in tm:
  scores=[]
  for im in a:
   _,s,_,loc=cv2.minMaxLoc(cv2.matchTemplate(im,t,cv2.TM_CCOEFF_NORMED));scores.append((float(s),loc))
  scans.append(scores)
 best=None
 for i in range(len(a)-8):
  s1,l1=scans[0][i];s2,l2=scans[1][i+8]
  distance=abs(l1[0]-l2[0])+abs(l1[1]-l2[1]);score=(s1+s2)/2-.012*distance
  if best is None or score>best[0]:best=(score,i,l1,l2)
 score,i,l1,l2=best
 req(score>=.52,'Existing plate match too weak; no change')
 x=round(((l1[0]+l2[0])/2)*w/sw/2)*2;y=round(((l1[1]+l2[1])/2)*h/sh/2)*2
 x=min(max(0,x),w-cw); y=min(max(0,y),h-ch);x-=x%2;y-=y%2
 start=max(0,i/4-.25)
 # With fully uncropped source no template displacement possible.
 if cw==w:x=0
 if ch==h:y=0
 return start,base.crop_dimensions(w,h,[cw,ch,x,y]),score
def encode(master,p,width,height,crop,start,dur,fps):
 cw,ch,x,y=crop;maxrate='1700k' if width==720 else '5500k';buf='3000k' if width==720 else '9000k'
 args=['ffmpeg','-v','error','-nostdin','-y','-ss',str(start),'-i',str(master),'-t',str(dur),'-map','0:v:0','-an','-sn','-dn','-vf',f'crop={cw}:{ch}:{x}:{y},scale={width}:{height}:flags=lanczos,fps={fps},setsar=1','-c:v','libx264','-preset','fast','-crf','21' if width==720 else '19','-maxrate',maxrate,'-bufsize',buf,'-pix_fmt','yuv420p','-movflags','+faststart','-g',str(fps*2),'-threads','2',str(p)]
 subprocess.run(args,check=True,timeout=540)
 q=base.probe(p);v=q['streams'][0]
 req(len(q['streams'])==1 and v['codec_type']=='video' and v['codec_name']=='h264' and (v['width'],v['height'])==(width,height) and v['pix_fmt']=='yuv420p','Output validation failure')
 req(abs(float(q['format']['duration'])-dur)<.08,'Wrong encoded duration')
 req(width!=720 or p.stat().st_size<=3_200_000,'720p exceeds bounded bitrate budget')
 return p.stat().st_size
def s3client():
 req(os.environ.get('GITHUB_REF')==BRANCH,'Wrong branch')
 return boto3.client('s3',endpoint_url='https://s3.twcstorage.ru',region_name='ru-1',aws_access_key_id=os.environ['S3_ACCESS_KEY'],aws_secret_access_key=os.environ['S3_SECRET_KEY'],config=Config(request_checksum_calculation='when_required',response_checksum_validation='when_required'))
def put(s3,p,ctype='video/mp4'):
 key=PREFIX+p.name; digest=base.sha(p)
 req(re.fullmatch(r'[a-zA-Z0-9_-]+-(720|1080)\.mp4|freedom-v2\.js',p.name) is not None,'Unexpected object key')
 try: old=s3.head_object(Bucket=BUCKET,Key=key)
 except ClientError as e:
  if str(e.response.get('Error',{}).get('Code')) not in ('404','NoSuchKey','NotFound'):raise
  old=None
 if old:
  req(old['ContentLength']==p.stat().st_size and old.get('Metadata',{}).get('sha256')==digest,'Immutable object conflict')
 else:
  with p.open('rb') as f:
   s3.put_object(Bucket=BUCKET,Key=key,Body=f,ContentType=ctype,CacheControl='public,max-age=31536000,immutable',Metadata={'sha256':digest},IfNoneMatch='*')
 h=s3.head_object(Bucket=BUCKET,Key=key)
 req(h['ContentLength']==p.stat().st_size and h.get('Metadata',{}).get('sha256')==digest,'Upload checksum failure')
 if ctype=='video/mp4':base.rangecheck(BASE+key,'video/mp4',p.stat().st_size)
def build(n,c,folder,s3):
 p=folder/(c['id']+'.source.mp4')
 try:
  if n.get('pixabay_id'):
   source=pixabay_url(n['pixabay_id'])
   hosts={'videos.pixabay.com','cdn.pixabay.com'}
  else:
   source=n['source_url'];hosts={'videos.pexels.com'}
   req('/video-files/'+str(c['sourceId']).replace('pexels-','')+'/' in source,'Source id mismatch')
  download(source,p,hosts,n.get('source_sha256'))
  ff=base.probe(p);v=next(x for x in ff['streams'] if x['codec_type']=='video')
  w,h=v['width'],v['height'];total=float(ff['format']['duration'])
  if n['mode']=='original':
   start=n['start'];crop=base.crop_dimensions(w,h,n['crop']);score=1.0
  else:
   old=folder/(c['id']+'.old.mp4')
   req(c['url720'].startswith(BASE),'Existing source not from authorized bucket')
   download(c['url720'],old,{'s3.twcstorage.ru'})
   start,crop,score=match(p,old,c,w,h)
  dur=min(12,math.floor((total-start-.06)*2)/2)
  if dur<float(c['duration'])+.9: return {'id':c['id'],'status':'unchanged','reason':'Natural continuation too short','original':total,'current':c['duration']}
  req(dur>=8 and dur<=12,'Unsafe duration')
  c2=copy.deepcopy(c);files=[]
  for wi,he in [(720,1280),(1080,1920)]:
   out=folder/(c['id']+'-'+str(wi)+'.mp4');size=encode(p,out,wi,he,crop,start,dur,30);files.append(out)
   c2['size720' if wi==720 else 'size']=size;c2['url'+str(wi)]=BASE+PREFIX+out.name
  c2['url']=c2['url1080'];c2['duration']=dur
  c2.update(sourceWidth=w,sourceHeight=h,sourceCropWidth=crop[0],sourceCropHeight=crop[1],sourceDuration=total,start=start)
  for f in files:put(s3,f)
  out={'id':c['id'],'status':'extended','clip':c2,'original':total,'oldDuration':c['duration'],'match':round(score,3),'start':start,'newDuration':dur}
  return out
 except Exception as e:
  # No old public object is touched on source/encode failure, keep the previous approved clip.
  return {'id':c['id'],'status':'unchanged','reason':type(e).__name__+': '+str(e).split('?')[0][:150],'current':c['duration']}
 finally:
  if p.exists():p.unlink()
def main():
 import argparse
 parser=argparse.ArgumentParser();parser.add_argument('--manifest',required=True);parser.add_argument('--group',type=int);parser.add_argument('--combine');parser.add_argument('--out',required=True);args=parser.parse_args()
 m=json.load(open(args.manifest));clips=m['clips'];groups=m['groups'];tasks={x['id']:x for x in m['tasks']}
 req(len(clips)==30 and len(groups)==6 and clips[19]['id']=='u-37','Invalid baseline')
 req('u-37' not in tasks and 'u-54' not in tasks,'Protected scene')
 out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
 s3=s3client()
 if args.combine:
  rows=[r for p in pathlib.Path(args.combine).rglob('group-*.json') for r in json.load(open(p))]
  req(len(rows)==len(tasks) and len({r['id'] for r in rows})==len(tasks),'Missing or duplicate task result')
  updates={r['id']:r['clip'] for r in rows if r['status']=='extended'}
  req(len(updates)>=15,'Too few verified extensions')
  resolved=[updates.get(c['id'],c) for c in clips]
  req(all(x['url']==y['url'] for x,y in zip(clips,resolved) if x['id'] not in updates),'Unexpected asset change')
  for c in resolved:
   for key in ['url720','url1080']:base.rangecheck(c[key],'video/mp4',c.get('size720' if key=='url720' else 'size'))
  cat=out/'freedom-v2.js';cat.write_text(base.render(resolved,groups))
  subprocess.run(['node','scripts/test_catalog.cjs',str(cat)],check=True)
  put(s3,cat,'application/javascript')
  (out/'resolved-catalog.json').write_text(json.dumps(resolved,ensure_ascii=False,indent=2))
  (out/'report.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
  print('EXTENSIONS',len(updates),'OF',len(tasks),'TOTAL',sum(c['duration'] for c in resolved),'60/60 range OK')
  return
 req(args.group in range(1,7),'Invalid group')
 rows=[]
 for i in groups[args.group-1]['scenes']:
  c=clips[i-1];n=tasks.get(c['id'])
  if not n:continue
  r=build(n,c,out,s3);rows.append(r);print('CLIP',r['id'],r['status'],r.get('newDuration'),r.get('match'),r.get('reason'),flush=True)
 (out/('group-'+str(args.group)+'.json')).write_text(json.dumps(rows,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
