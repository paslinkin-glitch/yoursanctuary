from PIL import Image,ImageDraw
from pathlib import Path
for g in range(4):
 nums=range(g*15+1,g*15+16);w,h=170,302;cw,ch=w,h+24
 c=Image.new('RGB',(cw*5,ch*3),'#1b1c1b');d=ImageDraw.Draw(c)
 for j,num in enumerate(nums):
  p=Path(f'raw-frames/u-{num:02d}-2.jpg')
  if not p.exists():continue
  im=Image.open(p).resize((w,h));x=j%5*cw;y=j//5*ch; c.paste(im,(x,y+24));d.text((x+4,y+5),f'u-{num:02d}',fill='white')
 c.save(f'contact-middle-{g+1}.jpg',quality=93)
for g in range(6):
 nums=range(g*10+1,g*10+11);w,h=100,178;cw,ch=w,h+22
 c=Image.new('RGB',(cw*5,ch*10),'#1b1c1b');d=ImageDraw.Draw(c)
 for j,num in enumerate(nums):
  for k in range(5):
   p=Path(f'raw-frames/u-{num:02d}-{k}.jpg')
   if not p.exists():continue
   im=Image.open(p).resize((w,h));x=k*cw;y=j*ch;c.paste(im,(x,y+22));d.text((x+3,y+3),f'{num:02d}/{k}',fill='white')
 c.save(f'contact-temporal-{g+1}.jpg',quality=90)
