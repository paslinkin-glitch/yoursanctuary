import json,pathlib
from PIL import Image,ImageDraw
R=pathlib.Path(__file__).resolve().parent;D=R.parents[1]/'data'
c=json.loads((D/'video-metadata.json').read_text());V={s['id']:s for s in c['scenes']}
# Boxes conservatively INSIDE an object, not asserted as complete segmentation.
# Three annotated instants: 8%, 50%, 92% of actual decoded clip. Coordinates x,y,w,h.
# Two geometries per scene; each label is a target category, not fixed destination.
# Static shorthand uses same safe interior area in all three actual sampled frames.
z={
 'u-04':[('fog','К туману',[(.19,.45,.50,.18),(.12,.45,.52,.18),(.12,.44,.52,.17)]),('sky','К небу',[(.25,.12,.50,.20)])],
 'u-11':[('tree','В лес',[(.19,.48,.48,.12),(.18,.55,.55,.13),(.18,.68,.60,.14)]),('mountain','К горам',[(.21,.29,.53,.14),(.18,.31,.53,.14),(.18,.34,.55,.14)])],
 'u-12':[('fog','К туману',[(.18,.19,.60,.25),(.16,.23,.58,.25),(.18,.22,.61,.24)]),('tree','В лес',[(.20,.67,.55,.18),(.18,.68,.52,.16),(.18,.68,.55,.15)])],
 'u-13':[('tree','В лес',[(.10,.53,.55,.28),(.10,.55,.55,.28),(.10,.57,.55,.27)]),('sky','К небу',[(.35,.14,.35,.20),(.35,.16,.35,.18),(.34,.17,.36,.19)])],
 'u-20':[('water','К воде',[(.29,.70,.48,.19)]),('tree','В лес',[(.12,.38,.23,.20),(.10,.40,.23,.20),(.11,.39,.24,.20)])],
 'u-30':[('water','К воде',[(.07,.33,.44,.10),(.10,.33,.54,.10),(.35,.29,.47,.11)]),('mountain','К горам',[(.23,.13,.53,.11),(.23,.13,.51,.11),(.22,.13,.54,.11)])],
 'u-36':[('water','К воде',[(.24,.60,.53,.24)]),('mountain','К горам',[(.17,.10,.53,.17)])],
 'u-37':[('water','К воде',[(.32,.52,.27,.20),(.32,.53,.27,.20),(.32,.52,.27,.20)]),('mountain','К горам',[(.16,.18,.49,.13),(.15,.18,.48,.13),(.16,.18,.48,.13)])],
 'u-40':[('water','К воде',[(.23,.67,.53,.18)]),('mountain','К горам',[(.25,.28,.49,.22),(.23,.27,.49,.21),(.23,.27,.49,.21)])],
 'u-41':[('fog','К туману',[(.16,.32,.67,.16),(.16,.33,.67,.15),(.16,.34,.67,.15)]),('tree','В лес',[(.20,.63,.59,.23)])],
 'u-48':[('tree','В лес',[(.42,.42,.34,.30),(.43,.41,.34,.31),(.45,.42,.35,.30)]),('fog','К дымке',[(.09,.26,.24,.24),(.31,.27,.22,.24),(.09,.28,.22,.23)])],
 'u-51':[('fog','К туману',[(.22,.33,.55,.20),(.20,.35,.60,.20),(.19,.32,.59,.21)]),('tree','В лес',[(.19,.65,.58,.20)])],
 'u-52':[('tree','В лес',[(.18,.60,.60,.22)]),('sky','К небу',[(.22,.17,.56,.22)])],
 'u-53':[('water','К озеру',[(.43,.52,.44,.21),(.42,.54,.45,.20),(.41,.55,.45,.20)]),('mountain','К горам',[(.20,.28,.58,.12),(.20,.29,.58,.11),(.20,.29,.58,.11)])],
 'u-56':[('water','К воде',[(.06,.68,.35,.16),(.17,.68,.40,.16),(.40,.68,.37,.16)]),('tree','К деревьям',[(.66,.34,.24,.23),(.72,.34,.22,.23),(.08,.40,.27,.19)])]
}
hot={}
for id,pairs in z.items():
 t=[V[id]['visual']['frameTimes'][k] for k in ('0','2','4')]
 zones=[]
 for tag,label,boxes in pairs:
  if len(boxes)==1:boxes=boxes*3
  poly=[]
  for tm,(x,y,w,h) in zip(t,boxes):
   assert 0<=x<x+w<=1 and 0<=y<y+h<=1
   poly.append({'t':tm,'points':[[x,y],[round(x+w,4),y],[round(x+w,4),round(y+h,4)],[x,round(y+h,4)]]})
  if id=='u-56' and tag=='tree':
   poly=poly[:2]
  if id=='u-48' and tag=='fog':
   continue
  zones.append({'id':id+'-'+tag,'object':tag,'label':label,'from':poly[0]['t'],'to':poly[-1]['t'],'keyframes':poly,'interpolation':'linear','provenance':'manual-safe-interior-reviewed-on-real-keyframes','confidence':'prototype'})
 hot[id]=zones
data={'version':1,'coordinates':'normalized source video x,y; transform through object-fit:cover before hit test','method':'Conservative manually reviewed temporal boxes; actual 3 time anchors, not full object masks, not ML segmentation. Hide outside time range.','scenes':hot}
(D/'hotspots.json').write_text(json.dumps(data,ensure_ascii=False,indent=2))
for batch in range(3):
 ids=list(z)[batch*5:batch*5+5];w,h=180,320;canvas=Image.new('RGB',(w*3,(h+24)*len(ids)),'#171717'); d=ImageDraw.Draw(canvas)
 for i,id in enumerate(ids):
  for j,k in enumerate([0,2,4]):
   im=Image.open(R/'raw-frames'/f'{id}-{k}.jpg').resize((w,h));dr=ImageDraw.Draw(im)
   for ix,zone in enumerate(hot[id]):
    if j>=len(zone['keyframes']):continue
    points=[(round(x*w),round(y*h)) for x,y in zone['keyframes'][j]['points']];col=['#f3cf75','#8de3cc'][ix]
    dr.line(points+[points[0]],fill=col,width=2); dr.text(points[0],zone['object'],fill=col,stroke_width=1,stroke_fill='black')
   y=i*(h+24);canvas.paste(im,(j*w,y+24));d.text((j*w+4,y+4),f'{id} / frame {k}',fill='white')
 canvas.save(R/f'hotspot-review-{batch+1}.jpg',quality=93)
print('zones',sum(map(len,hot.values())))
