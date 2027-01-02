"""Reframe 29, preserving all existing bytes and publishing a separate verified manifest."""
import json, pathlib,tempfile,os,urllib.request,hashlib,time
from botocore.exceptions import ClientError
import stage_b3 as b
BASE=b.BASE;PREFIX=b.PREFIX
def put(s3,p,ctype):
 b.req(p.name in ('b3-29-r2-720.mp4','b3-29-r2-1080.mp4','media-manifest-r2.json'),'Only immutable correction objects')
 key=PREFIX+p.name;digest=b.sha(p)
 try:h=s3.head_object(Bucket=b.BUCKET,Key=key)
 except ClientError as e:
  if str(e.response.get('Error',{}).get('Code')) not in ('404','NoSuchKey','NotFound'):raise
  h=None
 if h:
  b.req(h['ContentLength']==p.stat().st_size and h.get('Metadata',{}).get('sha256')==digest,'Immutable object conflict')
 else:
  with p.open('rb') as f:s3.put_object(Bucket=b.BUCKET,Key=key,Body=f,ContentType=ctype,CacheControl='public,max-age=31536000,immutable',Metadata={'sha256':digest},IfNoneMatch='*')
 h=s3.head_object(Bucket=b.BUCKET,Key=key)
 b.req(h['ContentLength']==p.stat().st_size and h.get('Metadata',{}).get('sha256')==digest,'Wrong object metadata')
 if ctype=='video/mp4':b.rangecheck(BASE+key,p.stat().st_size)
 return digest
def filt(c,wh,crop,dur,w,h):
 cw,ch,x,y=crop
 # Source's silhouette enters from the right at ~1s, x center decreases ~0.1 frame-width/s.
 # Start at maximum x; follow at a restrained constant rate to keep the figure and sand in frame.
 # Use n/30 (frame index for this CFR source) rather than source timestamps so crop determinism is guaranteed.
 # Source is ~30fps as verified by ffprobe; filter fps=30 is applied before crop.
 xc="'max(0,min(iw-ow,iw*1.06-ow/2-iw*0.10*n/30))'"
 return f'fps=30,crop={cw}:{ch}:{xc}:{y},scale={w}:{h}:flags=lanczos,setsar=1'
b.put=put;b.filter_for=filt
def main():
 data=json.load(open('docs/freedom-b3-plan.json'));b.verify_plan(data)
 c=next(x for x in data if x['id']=='b3-29').copy()
 c['id']='b3-29-r2';c['center']=1.0
 s3=b.s3client();out=pathlib.Path('/tmp/b3fix');out.mkdir(exist_ok=True)
 with tempfile.TemporaryDirectory() as d:
  clip=b.build(c,pathlib.Path(d),out,s3)
 clip['id']='b3-29'
 clip['sourceCropPanExpression']='max(0,min(iw-ow,iw*1.06-ow/2-iw*0.10*n/30))'
 old=s3.get_object(Bucket=b.BUCKET,Key=PREFIX+'media-manifest.json')
 raw=old['Body'].read()
 b.req(hashlib.sha256(raw).hexdigest()==old.get('Metadata',{}).get('sha256'),'Old manifest SHA mismatch')
 clips=json.loads(raw);b.req([i['id'] for i in clips]==[i['id'] for i in data] and len(clips)==29,'Incomplete base')
 clips=[clip if e['id']=='b3-29' else e for e in clips]
 # All selected object paths immutable; verify the new variant and all unchanged variants.
 for e in clips:
  for urlfield,sizefield,shafield in [('url720','size720','sha256720'),('url1080','size','sha2561080')]:
   u=e[urlfield];b.req(u.startswith(BASE+PREFIX),'Non-B3 key')
   h=s3.head_object(Bucket=b.BUCKET,Key=u[len(BASE):])
   b.req(h['ContentLength']==e[sizefield] and h.get('Metadata',{}).get('sha256')==e[shafield],'Wrong B3 object')
   b.rangecheck(u,e[sizefield])
 p=out/'media-manifest-r2.json';p.write_text(json.dumps(clips,ensure_ascii=False,indent=2)+'\n')
 digest=put(s3,p,'application/json')
 with urllib.request.urlopen(BASE+PREFIX+p.name,timeout=30) as r:b.req(r.status==200 and hashlib.sha256(r.read()).hexdigest()==digest,'Manifest verification failure')
 print('Complete correction manifest SHA256 '+digest,flush=True)
if __name__=='__main__':main()
