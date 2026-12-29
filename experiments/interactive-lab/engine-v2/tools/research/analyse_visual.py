import os,json,pathlib,math,concurrent.futures as cf
import cv2,numpy as np
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parent
cv2.setNumThreads(1)
REG=json.loads((R/'registry.json').read_text())
def sample(id):
 path=R/'audit-media'/f'{id}-720.mp4'
 meta=R/'audit-media'/f'{id}.json'
 if not meta.exists() or not json.loads(meta.read_text()).get('sd_probe'): return None
 cap=cv2.VideoCapture(str(path))
 if not cap.isOpened():return None
 fps=cap.get(cv2.CAP_PROP_FPS); n=int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
 if not fps or n<2:cap.release();return None
 # Sequentially read once, downsample at roughly 3 fps. Save original frame samples as 240x426.
 picks={round((n-1)*p):j for j,p in enumerate([.08,.26,.50,.74,.92])}
 step=max(1,int(round(fps/3)))
 rgb=[];flow=[];last=None; samples={}
 k=0
 while True:
  ok,f=cap.read()
  if not ok:break
  if k in picks:
   img=cv2.resize(f,(240,426),interpolation=cv2.INTER_AREA)
   cv2.imwrite(str(R/'raw-frames'/f'{id}-{picks[k]}.jpg'),img,[cv2.IMWRITE_JPEG_QUALITY,91])
   rgb.append(cv2.cvtColor(img,cv2.COLOR_BGR2RGB))
   samples[str(picks[k])]=round(k/fps,3)
  if k%step==0:
   g=cv2.cvtColor(cv2.resize(f,(180,320),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY)
   if last is not None:
    pts=cv2.goodFeaturesToTrack(last,120,.015,6)
    if pts is not None and len(pts)>=8:
     nxt,st,err=cv2.calcOpticalFlowPyrLK(last,g,pts,None,winSize=(15,15),maxLevel=2)
     good=(st.ravel()==1) & (err.ravel()<25)
     a,b=pts[good].reshape(-1,2),nxt[good].reshape(-1,2)
     if len(a)>=8:
      M,inl=cv2.estimateAffinePartial2D(a,b,method=cv2.RANSAC,ransacReprojThreshold=1.8)
      if M is not None and inl is not None:
       pred=a@M[:,:2].T+M[:,2]; resid=np.linalg.norm(b-pred,axis=1)
       t0=np.array([90,160]); center=M[:,:2]@t0+M[:,2]-t0
       flow.append([float(center[0]),float(center[1]),float(math.sqrt(M[0,0]**2+M[1,0]**2)-1),float(inl.mean()),float(np.median(resid)),float(np.median(np.linalg.norm(b-a,axis=1)))])
   last=g
  k+=1
 cap.release()
 if not rgb:return None
 arr=np.concatenate([a.reshape(-1,3)[::12] for a in rgb]); lab=cv2.cvtColor(arr.reshape(-1,1,3).astype(np.uint8),cv2.COLOR_RGB2LAB).reshape(-1,3)
 hsv=cv2.cvtColor(arr.reshape(-1,1,3).astype(np.uint8),cv2.COLOR_RGB2HSV).reshape(-1,3)
 q=Image.fromarray(np.vstack(rgb)).quantize(colors=5,method=Image.Quantize.MEDIANCUT)
 pal=q.getpalette(); palette=[{'hex':'#%02x%02x%02x'%tuple(pal[3*idx:3*idx+3]),'share':round(cnt/(q.width*q.height),3)} for cnt,idx in sorted(q.getcolors(),reverse=True)]
 rows=np.asarray(flow)
 moving=rows[rows[:,3]>=.55] if len(rows) else rows
 # Image-plane motion only, not proof of camera direction in dynamic scenes.
 features={'labMean':[round(float(x),2) for x in lab.mean(axis=0)],'brightness':round(float(np.mean(lab[:,0])/255),3),'saturation':round(float(np.mean(hsv[:,1])/255),3),'contrast':round(float(np.std(lab[:,0])/255),3),'palette':palette,'frameTimes':samples,'decodedFrames':k,'reportedFrames':n,'durationDecodedSec':round(k/fps,3),'motionSamples':len(flow),'reliableSamples':len(moving)}
 if len(moving):
  med=np.median(moving,axis=0);features['motion']={'dxPxPerSample':round(float(med[0]),3),'dyPxPerSample':round(float(med[1]),3),'scaleDelta':round(float(med[2]),5),'inlierRatio':round(float(med[3]),3),'residualPx':round(float(med[4]),3),'motionMagnitudePx':round(float(med[5]),3),'scaledWidth':180,'sampleIntervalSec':round(step/fps,4)}
 else:features['motion']=None
 (R/'audit-media'/f'{id}-visual.json').write_text(json.dumps(features,indent=2))
 return id
if __name__=='__main__':
 import sys
 ids=sys.argv[1:]
 target=[x['id'] for x in REG if not ids or x['id'] in ids]
 with cf.ThreadPoolExecutor(max_workers=3) as ex:
  for x in ex.map(sample,target): print(x,flush=True)
