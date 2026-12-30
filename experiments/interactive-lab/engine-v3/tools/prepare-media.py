import concurrent.futures as cf,json,subprocess,pathlib,hashlib,shutil
here=pathlib.Path(__file__).resolve().parent
m=json.load(open(here/'selection-manifest.json'))
root=here.parent/'media-work';root.mkdir(exist_ok=True)
media=here.parent/'media';media.mkdir(exist_ok=True)
def prepare(c):
 id=c['id']; src=root/c['filename']; base=root/f'm-{id}'
 subprocess.run(['curl','-fLsS','--retry','2','--max-time','180',c['download_url'],'-o',str(src)],check=True)
 h=hashlib.sha256(src.read_bytes()).hexdigest(); assert h==c['sha256'], (id,h)
 w=c['streams'][0]['width']; ht=c['streams'][0]['height']; dur=float(c['format']['duration']); length=min(dur,10)
 start=max(0,(dur-length)/2)
 out={}
 for q in [720,1080]:
  target=base.with_name(base.name+f'-{q}.mp4')
  vf=f'crop=ih*9/16:ih,scale={q}:{q*16//9}:flags=lanczos,setsar=1' if w>ht else f'scale={q}:{q*16//9}:flags=lanczos,setsar=1'
  subprocess.run(['ffmpeg','-v','error','-y','-threads','2','-ss',str(start),'-i',str(src),'-t',str(length),'-vf',vf,'-an','-c:v','libx264','-threads','2','-preset','fast','-crf','22' if q==1080 else '24','-maxrate','4200k' if q==1080 else '2100k','-bufsize','8400k' if q==1080 else '4200k','-pix_fmt','yuv420p','-movflags','+faststart',str(target)],check=True)
  subprocess.run(['ffmpeg','-v','error','-threads','2','-i',str(target),'-f','null','-'],check=True)
  out[str(q)]=target.stat().st_size
  shutil.copy2(target,media/target.name)
 subprocess.run(['ffmpeg','-v','error','-y','-ss','1','-i',str(base.with_name(base.name+'-720.mp4')),'-frames:v','1','-vf','scale=360:640','-quality','83',str(base.with_suffix('.webp'))],check=True)
 print(id, out, flush=True); return {'id':id,'size':out,'sourceStart':start,'duration':length}
with cf.ThreadPoolExecutor(max_workers=3) as e:
 results=list(e.map(prepare,[c for c in m['clips'] if c['id']!=43605]))
json.dump(results,open(root/'prepared.json','w'),ensure_ascii=False,indent=2)
