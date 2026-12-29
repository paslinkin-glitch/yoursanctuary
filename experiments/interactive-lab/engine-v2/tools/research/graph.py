import json,csv,math,pathlib,itertools,statistics
from PIL import Image
import cv2,numpy as np
R=pathlib.Path(__file__).resolve().parent
DEST=R.parents[1]/'data'
PROTOTYPE= [4,11,12,13,20,30,36,37,40,41,48,51,52,53,56]
PROTOTYPE={f'u-{i:02}' for i in PROTOTYPE}
cols=('num','location','objects','shotScale','viewpoint','cameraMotion','lighting','weather','timeOfDay','emotion','energy','observation','soundEnvironment')
ann={}
for row in csv.reader(open(R/'annotation.tsv'),delimiter='\t'):
 a=dict(zip(cols,row));a['objects']=a['objects'].split(',');a['energy']=float(a['energy']);a['shotScale']=a['shotScale'].strip();ann['u-'+a.pop('num')]=a
reg=json.loads((R/'registry.json').read_text()); scenes=[]
def img_lab(id,k):
 p=R/'raw-frames'/f'{id}-{k}.jpg'
 a=np.array(Image.open(p).convert('RGB').resize((40,72)))
 lab=cv2.cvtColor(a,cv2.COLOR_RGB2LAB).reshape(-1,3)
 return [round(float(x),2) for x in lab.mean(axis=0)]
for c in reg:
 id=c['id'];m=json.loads((R/'audit-media'/f'{id}.json').read_text());v=json.loads((R/'audit-media'/f'{id}-visual.json').read_text());a=ann[id].copy()
 a['observedSeason']='winter' if 'snow' in a['objects'] else 'autumn' if id in ['u-14','u-34','u-35'] else None
 a['semanticSource']='human_review_of_five_actual_720p_frames'
 a['cameraMotionConfidence']='approximate' if v['motion'] is None or v['reliableSamples']<4 or a['cameraMotion']=='unknown' else 'reviewed_with_optical_flow_support'
 a['timeOfDayConfidence']='visual_estimate'
 a['interactiveSuitability']='prototype' if id in PROTOTYPE else 'candidate'
 if id in ['u-01','u-08','u-22','u-23','u-50','u-60']:a['interactiveSuitability']='excluded' if id=='u-23' else 'reserve'
 if id=='u-23':a['exclusionReason']='Лава: нет совместимых безопасных эмоциональных переходов в текущем прототипе.'
 hd=m['hd_prefix_probe']['video']; 
 try: hdbytes=int(m['hdRange']['headers']['content-range'].rsplit('/',1)[1])
 except:hdbytes=None
 p720=m['sd_probe']['video']; s={'id':id,'sourceId':c['sourceId'],'order':c['order'],'file':c['file'],'stage':c['stage'],'archetype':c['archetype'],'registryTitle':c.get('title'),'registrySoundCategory':c.get('soundCategory'),'sourcePage':c.get('sourcePage'),'url720':c['url720'],'url1080':c['url1080'],'duration':float(p720['duration']),'width':int(hd['width']),'height':int(hd['height']),'size720':m['sd']['bytes_received'],'size1080':hdbytes,'formats':{'720':p720,'1080':hd},'audioStreams720':m['sd_probe']['audioStreams'],'audioStreams1080Header':m['hd_prefix_probe']['audioStreams'],'http':{'720':m['sd'],'1080Range':m['hdRange']},'visual':v,'entryLab':img_lab(id,0),'exitLab':img_lab(id,4),**a}
 scenes.append(s)
D={s['id']:s for s in scenes}
aff={
 ('forest','field'):.65,('forest','river'):.72,('forest','lake'):.62,('forest','mountain'):.66,
 ('forest','macro'):.62,('field','mountain'):.72,('field','lake'):.42,('river','lake'):.78,('river','coast'):.48,
 ('river','macro'):.76,('lake','mountain'):.83,('lake','coast'):.53,('lake','field'):.42,
 ('mountain','coast'):.46,('mountain','field'):.75,('urban','field'):.3,('urban','forest'):.22,('urban','lake'):.33,
 ('field','macro'):.55,('storm','coast'):.38,('storm','field'):.27
}
def equal_or_adj(a,b,adj,default=.35):return 1 if a==b else adj.get(frozenset([a,b]),default)
time_adj={frozenset(['morning','day']):.77,frozenset(['day','sunset']):.55,frozenset(['sunset','twilight']):.9,frozenset(['morning','twilight']):.45}
weather_adj={frozenset(['fog','mist']):.94,frozenset(['fog','cloud']):.77,frozenset(['mist','cloud']):.78,frozenset(['clear','cloud']):.72,frozenset(['fog','rain']):.65}
sound_adj={frozenset(['water','river']):.9,frozenset(['water','ocean']):.7,frozenset(['wind','water']):.66,frozenset(['wind','river']):.55,frozenset(['wind','rain']):.72}
weights={'semantic':.26,'spatial':.12,'color':.20,'lighting':.08,'movement':.09,'weather':.06,'emotion':.06,'archetype':.06,'sound':.07}
def score(a,b):
 oa,ob=set(a['objects']),set(b['objects']); common=oa&ob
 group=1.0 if a['location']==b['location'] else aff.get((a['location'],b['location']),aff.get((b['location'],a['location']),.12))
 semantic=.67*group+.33*(len(common)/max(1,len(oa|ob)))
 perspective=1 if a['viewpoint']==b['viewpoint'] else .68 if {a['viewpoint'],b['viewpoint']} <= {'aerial','level'} else .42
 spatial=.65*group+.35*perspective
 delta=np.linalg.norm(np.array(a['exitLab'])-np.array(b['entryLab']))
 color=math.exp(-float(delta)/58)
 lighting=.55*equal_or_adj(a['timeOfDay'],b['timeOfDay'],time_adj)+.45*(1 if a['lighting']==b['lighting'] else max(.18,1-abs(a['visual']['brightness']-b['visual']['brightness'])*2))
 ma,mb=a['visual']['motion'],b['visual']['motion']
 if ma and mb:
  motion_energy=math.exp(-abs(ma['motionMagnitudePx']-mb['motionMagnitudePx'])/4)
  if ma['motionMagnitudePx']<1 or mb['motionMagnitudePx']<1:direction=.78
  else:
   x=np.array([ma['dxPxPerSample'],ma['dyPxPerSample']]);y=np.array([mb['dxPxPerSample'],mb['dyPxPerSample']]);den=np.linalg.norm(x)*np.linalg.norm(y)
   direction=.5+.5*float(np.dot(x,y)/den) if den>.05 else .7
  movement=.55*motion_energy+.45*direction
 else:movement=.8 if a['cameraMotion']==b['cameraMotion'] else .55
 weather=equal_or_adj(a['weather'],b['weather'],weather_adj)
 emotion=max(0,1-abs(a['energy']-b['energy']))
 archetype=(.65 if a['archetype']!=b['archetype'] else 1)*.65 + .35*max(.2,1-abs(a['order']-b['order'])/60)
 sound=equal_or_adj(a['soundEnvironment'],b['soundEnvironment'],sound_adj,default=.32)
 vals={'semantic':semantic,'spatial':spatial,'color':color,'lighting':lighting,'movement':movement,'weather':weather,'emotion':emotion,'archetype':archetype,'sound':sound}
 total=round(sum(vals[k]*weights[k] for k in weights),4)
 reasons=[]
 if a['location']=='fire' or b['location']=='fire':reasons.append('energetic_outlier')
 if group<.3:reasons.append('incompatible_space')
 if not common and group<.76:reasons.append('no_visible_connection')
 if abs(a['visual']['brightness']-b['visual']['brightness'])>.32:reasons.append('exposure_jump')
 if abs(a['energy']-b['energy'])>.58:reasons.append('energy_jump')
 if {a['timeOfDay'],b['timeOfDay']}=={'day','twilight'} and abs(a['visual']['brightness']-b['visual']['brightness'])>.20:reasons.append('time_exposure_discontinuity')
 if total<.49:reasons.append('low_score')
 return {'from':a['id'],'to':b['id'],'score':total,'allowed':not reasons,'rejectedReasons':reasons,'sharedObjects':sorted(common),'components':{k:round(v,3) for k,v in vals.items()}}
pairs=[score(a,b) for a,b in itertools.permutations(scenes,2)]
assert len(pairs)==3540
adj={}
for s in scenes:
 q=sorted([x for x in pairs if x['from']==s['id'] and x['allowed']],key=lambda x:(-x['score'],x['to']))
 adj[s['id']]=q[:8]
proto={}
for id in sorted(PROTOTYPE):
 q=sorted([x for x in pairs if x['from']==id and x['to'] in PROTOTYPE and x['allowed']],key=lambda x:(-x['score'],x['to']))
 proto[id]=q
summary={'scenes':len(scenes),'directedPairs':len(pairs),'allowedPairs':sum(p['allowed'] for p in pairs),'excludedPairs':sum(not p['allowed'] for p in pairs),'fullIsolated':[k for k,v in adj.items() if not v],'prototype':sorted(PROTOTYPE),'prototypeOutDegrees':{k:len(v) for k,v in proto.items()},'meanPrototypeTopChoice':round(statistics.mean(v[0]['score'] for v in proto.values() if v),3)}
assert len(PROTOTYPE)==15
for id in PROTOTYPE:
 visited={id}; stack=[id]
 while stack:
  a=stack.pop()
  for e in proto[a]:
   if e['to'] not in visited: visited.add(e['to']);stack.append(e['to'])
 assert len(visited)==len(PROTOTYPE),(id,visited)
summary['prototypeStronglyConnected']=True
# Compact but lossless pair table: IDs are indexes into sceneOrder; components follow componentOrder.
sceneOrder=[s['id'] for s in scenes]; iof={id:i for i,id in enumerate(sceneOrder)}
reasonCodes=sorted({r for p in pairs for r in p['rejectedReasons']}); reasonIndex={r:i for i,r in enumerate(reasonCodes)}
compact=[[iof[p['from']],iof[p['to']],p['score'],int(p['allowed']),[reasonIndex[x] for x in p['rejectedReasons']],p['sharedObjects'],[p['components'][k] for k in weights]] for p in pairs]
graph={'version':2,'model':'manual semantic annotations + measured visual features; heuristic, not ML calibrated user response','weights':weights,'summary':summary,'adjacency':adj,'prototypeAdjacency':proto,'sceneOrder':sceneOrder,'reasonCodes':reasonCodes,'componentOrder':list(weights),'pairColumns':['fromIndex','toIndex','score','allowed01','rejectedReasonIndexes','sharedObjects','componentValues'],'pairs':compact}
catalog={'version':1,'registryCommit':'8a6fc7951b1aad0df9d745d411fce9cd98e830a7','source':'main registry read only','notes':'720p fully downloaded/decoded; 1080p verified from first 256 KiB range MP4 header, not full decoded; camera movement and time/weather reviewed estimates; colors and motion image-plane measured; scene names retained separately from actual annotations.','scenes':scenes}
DEST.mkdir(parents=True,exist_ok=True)
(DEST/'video-metadata.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2))
(DEST/'scene-graph.json').write_text(json.dumps(graph,ensure_ascii=False,separators=(',',':')))
(DEST/'graph-summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print(json.dumps(summary,ensure_ascii=False,indent=2))
for k,v in proto.items(): print(k,[(x['to'],x['score']) for x in v[:4]])
