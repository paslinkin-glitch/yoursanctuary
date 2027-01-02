"""Build isolated B3 clips and publish immutable S3 objects. Nothing writes outside the release prefix."""
import argparse,concurrent.futures,hashlib,json,math,os,pathlib,re,subprocess,tempfile,time,urllib.parse,urllib.request
import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
BRANCH='refs/heads/ys/b3-media-20270102'
PREFIX='prototype/freedom-b3-20270102/'
BASE='https://s3.twcstorage.ru/digital-sanctuary/'
BUCKET='digital-sanctuary'
def req(ok,msg):
 if not ok: raise RuntimeError(msg)
def sh(cmd,timeout=600):
 return subprocess.check_output(cmd,timeout=timeout)
def sha(p):
 h=hashlib.sha256()
 with open(p,'rb') as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def validate_url(u,pid):
 p=urllib.parse.urlsplit(u)
 req(p.scheme=='https' and p.hostname=='videos.pexels.com' and not p.password and not p.username and not p.query and not p.fragment and re.fullmatch(r'/video-files/'+str(pid)+r'/[a-zA-Z0-9_.-]+\.mp4',p.path),'Unexpected media origin')
def download(c,p):
 u=c['sourceUrl'];validate_url(u,c['sourceId'])
 for attempt in range(3):
  try:
   subprocess.run(['curl','--fail','--silent','--show-error','--max-time','220','--retry','2','--proto','=https','-o',str(p),u],check=True,timeout=300)
   req(10000<p.stat().st_size<1_000_000_000,'Unexpected source size');return
  except Exception:
   if attempt==2:raise
def probe(p):
 return json.loads(sh(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(p)],30))
def crop_for(c,w,h):
 ch=min(h,(w*16)//9)
 ch=ch//32*32;cw=ch*9//16
 req(cw>=1080 and ch>=1920,'Source lacks native portrait resolution')
 x=round((w-cw)*c['center']/2)*2;y=round((h-ch)/4)*2
 return cw,ch,x,y
def filter_for(c,wh,crop,dur,w,h):
 cw,ch,x,y=crop
 if c['pan']:
  # Reframe the walking silhouette continuously across the original landscape without zoom.
  # FFmpeg crop x is evaluated each frame, t starts at the segment's timestamp.
  # At 0s person enters from right; then follows to the left until mid segment.
  expression=f"max(0,min(iw-ow,{x}-(iw-ow)*0.135*t))"
  xc="'"+expression+"'"
 else:xc=str(x)
 return f'crop={cw}:{ch}:{xc}:{y},scale={w}:{h}:flags=lanczos,fps=30,setsar=1'
def encode(c,p,path,width,height, crop,start,dur):
 maxrate='1700k' if width==720 else '5500k'
 buf='2600k' if width==720 else '9000k'
 for crf in ([21,23,25] if width==720 else [19,21]):
  cmd=['ffmpeg','-v','error','-nostdin','-y','-threads','2','-ss',str(start),'-i',str(p),'-t',str(dur),'-map','0:v:0','-an','-sn','-dn','-map_metadata','-1','-map_chapters','-1','-write_tmcd','0','-vf',filter_for(c,(width,height),crop,dur,width,height),'-c:v','libx264','-preset','fast','-crf',str(crf),'-maxrate',maxrate,'-bufsize',buf,'-pix_fmt','yuv420p','-movflags','+faststart','-g','60','-threads','2',str(path)]
  subprocess.run(cmd,check=True,timeout=540)
  if width!=720 or path.stat().st_size<=3_200_000:break
 return verify_encoded(path,width,height,dur)
def verify_encoded(path,width,height,dur):
 q=probe(path);v=q['streams'][0]
 req(len(q['streams'])==1 and v['codec_type']=='video' and v['codec_name']=='h264' and (v['width'],v['height'])==(width,height) and v['pix_fmt']=='yuv420p','Invalid codec/dimensions/audio: '+str([(x.get('codec_type'),x.get('codec_name'),x.get('width'),x.get('height'),x.get('pix_fmt')) for x in q['streams']]))
 req(abs(float(q['format']['duration'])-dur)<0.075,'Duration mismatch')
 req(width!=720 or path.stat().st_size<=3_200_000,'720p exceeds 3.2MB')
 header=path.open('rb').read(32768)
 req(header.find(b'moov')>=0 and header.find(b'moov')<header.find(b'mdat'),'Missing faststart')
 # Decode all frames; error exit on a damaged stream.
 subprocess.run(['ffmpeg','-v','error','-xerror','-threads','2','-i',str(path),'-map','0:v:0','-f','null','-'],check=True,timeout=300)
 return q
def s3client():
 req(os.environ.get('GITHUB_REF')==BRANCH and os.environ.get('GITHUB_REPOSITORY')=='paslinkin-glitch/yoursanctuary','Wrong repository / branch')
 req(os.environ.get('S3_ACCESS_KEY') and os.environ.get('S3_SECRET_KEY'),'S3 secrets absent')
 return boto3.client('s3',endpoint_url='https://s3.twcstorage.ru',region_name='ru-1',aws_access_key_id=os.environ['S3_ACCESS_KEY'],aws_secret_access_key=os.environ['S3_SECRET_KEY'],config=Config(request_checksum_calculation='when_required',response_checksum_validation='when_required'))
def rangecheck(url,length):
 req(url.startswith(BASE+PREFIX),'Wrong public key')
 for i in range(4):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'Range':'bytes=0-1023','User-Agent':'YOURSANCTUARY-media-audit'}),timeout=20) as r:
    req(r.status==206 and r.headers.get('Content-Range')==f'bytes 0-1023/{length}' and len(r.read())==1024,'Range or size mismatch')
    req('video/mp4' in r.headers.get('Content-Type',''),'Invalid content type')
   return
  except Exception:
   if i==3:raise
   time.sleep(2*(i+1))
def put(s3,p,ctype):
 req(re.fullmatch(r'b3-(0[1-9]|1[0-9]|2[1-9]|30)-(720|1080)\.mp4|media-manifest\.json',p.name),'Unexpected key')
 key=PREFIX+p.name; digest=sha(p)
 try:old=s3.head_object(Bucket=BUCKET,Key=key)
 except ClientError as e:
  if str(e.response.get('Error',{}).get('Code')) not in ('404','NoSuchKey','NotFound'):raise
  old=None
 if old:
  req(old['ContentLength']==p.stat().st_size and old.get('Metadata',{}).get('sha256')==digest,'Immutable object conflict')
 else:
  with p.open('rb') as f:s3.put_object(Bucket=BUCKET,Key=key,Body=f,ContentType=ctype,CacheControl='public,max-age=31536000,immutable',Metadata={'sha256':digest},IfNoneMatch='*')
 h=s3.head_object(Bucket=BUCKET,Key=key)
 req(h['ContentLength']==p.stat().st_size and h.get('Metadata',{}).get('sha256')==digest,'S3 HEAD checksum mismatch')
 if ctype=='video/mp4':rangecheck(BASE+key,p.stat().st_size)
 return digest
def frames(p,id,out,dur):
 for j,t in enumerate([0.25,dur/2,max(.3,dur-.45)]):
  sh(['ffmpeg','-v','error','-threads','2','-ss',str(t),'-i',str(p),'-frames:v','1','-vf','scale=360:640',str(out/f'{id}-{j}.jpg')],60)
  req((out/f'{id}-{j}.jpg').stat().st_size>1000,'Invalid quality frame')
def recover(s3,p,width,height,dur):
 # Existing immutable outputs from a previous interrupted run can be safely reused
 # exclusively after retrieving and SHA-checking the bytes and verifying complete decode.
 key=PREFIX+p.name
 try: h=s3.head_object(Bucket=BUCKET,Key=key)
 except ClientError as e:
  if str(e.response.get('Error',{}).get('Code')) in ('404','NoSuchKey','NotFound'): return False
  raise
 with p.open('wb') as f: s3.download_fileobj(BUCKET,key,f)
 req(p.stat().st_size==h['ContentLength'] and sha(p)==h.get('Metadata',{}).get('sha256'),'Existing immutable content unverified')
 verify_encoded(p,width,height,dur)
 rangecheck(BASE+key,p.stat().st_size)
 print('Reused verified immutable object '+p.name,flush=True)
 return True
def build(c,folder,out,s3):
 id=c['id']; print(f'Processing {id} source {c["sourceId"]}',flush=True)
 src=folder/f'{id}.source.mp4';download(c,src);q=probe(src)
 v=next(i for i in q['streams'] if i['codec_type']=='video')
 w,h=v['width'],v['height'];total=float(q['format']['duration'])
 req(abs(float(v.get('duration',total))-total)<2,'Inconsistent source duration')
 crop=crop_for(c,w,h);start=c['start'];dur=min(c['duration'], math.floor((total-start-.05)*2)/2)
 req(dur>=5.5 and dur<=12,'Scene too short')
 # Durable named clip bytes: checksum verification before upload and after download.
 paths=[]
 for wi,he in [(720,1280),(1080,1920)]:
  p=folder/f'{id}-{wi}.mp4'
  if not recover(s3,p,wi,he,dur):encode(c,src,p,wi,he,crop,start,dur)
  paths.append(p)
 frames(paths[1],id,out,dur)
 # No S3 media write occurs before both variants passed full decode and technical checks.
 hashes={p.name:put(s3,p,'video/mp4') for p in paths}
 x,y=crop[2:]
 clip=dict(id=id,order=c['order'],episode=c['episode'],episodeName=c['episodeName'],title=c['title'],meaning=c['meaning'],sourceId='pexels-'+str(c['sourceId']),sourcePage=c['sourcePage'],source='pexels',credit='Pexels',license='Pexels License (free; curated cropped prototype; no source downloads in UI)',archetype=c['archetype'],editorialArchetype=c['archetype'],stage=c['stage'],soundCategory='road',caption_ru='',caption_en='',emotionCategory='unknown',choiceDirection='neutral',width=1080,height=1920,duration=dur,vertical=True,tier='1080',is_finale=False,is_surreal=False,sourceWidth=w,sourceHeight=h,sourceCropWidth=crop[0],sourceCropHeight=crop[1],sourceCropX=x,sourceCropY=y,sourceCropPan=c['pan'],sourceDuration=total,start=start,size720=paths[0].stat().st_size,size=paths[1].stat().st_size,sha256720=hashes[paths[0].name],sha2561080=hashes[paths[1].name],url720=BASE+PREFIX+paths[0].name,url1080=BASE+PREFIX+paths[1].name,url=BASE+PREFIX+paths[1].name,rangeVerified=True)
 print(f'Done {id} {dur}s {clip["size720"]} {clip["size"]}',flush=True)
 src.unlink()
 return clip
def verify_plan(data):
 expected=[f'b3-{i:02}' for i in range(1,31) if i!=20]
 req([x['id'] for x in data]==expected and len(set(x['sourceId'] for x in data))==29,'Invalid B3 plan')
 for c in data:validate_url(c['sourceUrl'],c['sourceId'])
def main():
 p=argparse.ArgumentParser();p.add_argument('--plan',required=True);p.add_argument('--group',type=int);p.add_argument('--assemble');p.add_argument('--out',required=True);a=p.parse_args();data=json.load(open(a.plan));verify_plan(data)
 s3=s3client();out=pathlib.Path(a.out);out.mkdir(parents=True,exist_ok=True)
 if a.assemble:
  files=sorted(pathlib.Path(a.assemble).rglob('group-*.json'));req(len(files)==6,'Incomplete group reports')
  clips=sorted([c for f in files for c in json.load(open(f))],key=lambda c:c['order'])
  req([c['id'] for c in clips]==[c['id'] for c in data] and all(c['rangeVerified'] for c in clips),'Incomplete catalog')
  for c in clips:
   for suffix,field,sha_field in [('720','size720','sha256720'),('1080','size','sha2561080')]:
    key=PREFIX+c['id']+'-'+suffix+'.mp4'; h=s3.head_object(Bucket=BUCKET,Key=key)
    req(h['ContentLength']==c[field] and h.get('Metadata',{}).get('sha256')==c[sha_field],'Final S3 metadata mismatch')
  manifest=out/'media-manifest.json';manifest.write_text(json.dumps(clips,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
  digest=put(s3,manifest,'application/json')
  with urllib.request.urlopen(BASE+PREFIX+manifest.name,timeout=30) as r: req(r.status==200 and hashlib.sha256(r.read()).hexdigest()==digest,'Published manifest not verified')
  print(f'COMPLETE: 29 clips, 58 variants, manifest SHA256 {digest}',flush=True)
 else:
  req(a.group in range(1,7),'Invalid group')
  with tempfile.TemporaryDirectory() as d:
   folder=pathlib.Path(d)
   # Two concurrent scenes per runner; independent groups parallel.
   with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    clips=list(pool.map(lambda c:build(c,folder,out,s3),[c for c in data if c['episode']==a.group]))
   (out/f'group-{a.group}.json').write_text(json.dumps(clips,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
if __name__=='__main__':main()
