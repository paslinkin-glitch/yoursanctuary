import json, pathlib, cv2, numpy as np
R=pathlib.Path(__file__).resolve().parent
D=R.parents[1]/'data'
zones=json.loads((D/'hotspots.json').read_text())['scenes']
cv2.setNumThreads(1)
def iou(a,b):
 x=max(a[0],b[0]);y=max(a[1],b[1]);xx=min(a[2],b[2]);yy=min(a[3],b[3]);inter=max(0,xx-x)*max(0,yy-y)
 area=lambda z:max(0,z[2]-z[0])*max(0,z[3]-z[1]);return inter/max(.00001,area(a)+area(b)-inter)
def rect(z):p=np.asarray(z['points']);return np.array([p[:,0].min(),p[:,1].min(),p[:,0].max(),p[:,1].max()])
def track(id,obj):
 zone=next(z for z in zones[id] if z['object']==obj);ks=zone['keyframes'];cap=cv2.VideoCapture(str(R/'audit-media'/f'{id}-720.mp4'))
 fps=cap.get(cv2.CAP_PROP_FPS);cap.set(cv2.CAP_PROP_POS_FRAMES,round(ks[0]['t']*fps));stride=round(fps/5);W,H=240,426
 box=rect(ks[0])*[W,H,W,H];current=box.copy();prev=None; results=[];last_st=0;rejected=0
 for step in range(1+int((ks[-1]['t']-ks[0]['t'])*fps/stride)):
  frame=round(ks[0]['t']*fps)+step*stride
  cap.set(cv2.CAP_PROP_POS_FRAMES,frame);ok,im=cap.read()
  if not ok:break
  gray=cv2.cvtColor(cv2.resize(im,(W,H)),cv2.COLOR_BGR2GRAY);t=frame/fps
  if prev is not None:
   mask=np.zeros((H,W),np.uint8);x1,y1,x2,y2=np.clip(current,[0,0,0,0],[W-1,H-1,W-1,H-1]).astype(int);mask[y1:y2,x1:x2]=255
   p=cv2.goodFeaturesToTrack(prev,80,.01,4,mask=mask)
   if p is None or len(p)<8:rejected+=1;prev=gray;continue
   nxt,st,err=cv2.calcOpticalFlowPyrLK(prev,gray,p,None)
   good=(st.ravel()==1)&(err.ravel()<20);a,b=p[good].reshape(-1,2),nxt[good].reshape(-1,2)
   if len(a)<8:rejected+=1;prev=gray;continue
   M,ins=cv2.estimateAffinePartial2D(a,b,method=cv2.RANSAC,ransacReprojThreshold=2)
   if M is None or ins.mean()<.6:rejected+=1;prev=gray;continue
   pts=np.array([[current[0],current[1]],[current[2],current[3]]]);pts=pts@M[:,:2].T+M[:,2]
   current=np.array([pts[:,0].min(),pts[:,1].min(),pts[:,0].max(),pts[:,1].max()])
  prev=gray
  for k in ks[1:]:
   if abs(t-k['t'])<=stride/fps/2:
    pred=current/np.array([W,H,W,H]);results.append({'t':round(t,2),'iou':round(iou(pred,rect(k)),3),'predicted':pred.round(3).tolist(),'human':rect(k).tolist()})
 cap.release()
 return {'scene':id,'object':obj,'method':'LK sparse optical flow + affine RANSAC; seeded manual rectangle','missedOrRejectedSteps':rejected,'anchorComparisons':results,'qualification':'Compare to conservative manual interaction rectangle, not semantic object mask ground truth.'}
results=[track('u-30','water'),track('u-37','mountain'),track('u-13','tree')]
print(json.dumps(results,ensure_ascii=False,indent=2));(D/'tracking-pilot.json').write_text(json.dumps(results,indent=2))
