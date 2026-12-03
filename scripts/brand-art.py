from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from PIL.ImageColor import getrgb

OUT = Path(__file__).resolve().parent.parent / 'web' / 'public'
SERIF = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
SANS = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
ink='#1d2b23'; forest='#214d39'; lime='#e7f59b'; paper='#f8f7ef'; line='#d4dccc'
def font(path,size): return ImageFont.truetype(path,size)
def logo(size=180,opaque=False):
    p=Image.new('RGBA',(size,size),forest if opaque else '#00000000')
    mask=Image.new('L',(size,size),0); draw=ImageDraw.Draw(mask)
    sc=lambda v:round(v*size/64)
    draw.rounded_rectangle((sc(2),sc(2),sc(62),sc(62)),radius=sc(16),fill=255)
    base=Image.new('RGBA',(size,size)); px=base.load()
    a,b=getrgb('#345c46'),getrgb('#172e26')
    for y in range(size):
        for x in range(size):
            t=(x+y)/(2*size);px[x,y]=tuple(round(a[i]*(1-t)+b[i]*t) for i in range(3))+(255,)
    p.paste(base,(0,0),mask); d=ImageDraw.Draw(p)
    def stroke(pts,color):
        coords=[(sc(x),sc(y)) for x,y in pts]; w=sc(5.5); r=w/2
        d.line(coords,fill=color,width=w,joint='curve')
        for x,y in coords:d.ellipse((x-r,y-r,x+r,y+r),fill=color)
    stroke([(18,23),(46,23)],lime);stroke([(38,16),(46,23),(38,30)],lime)
    stroke([(46,41),(18,41)],paper);stroke([(26,34),(18,41),(26,48)],paper)
    return p
logo(540,True).resize((180,180),Image.Resampling.LANCZOS).convert('RGB').save(OUT/'apple-touch-icon.png',optimize=True)
im=Image.new('RGB',(1200,630),paper); d=ImageDraw.Draw(im)
d.line([(64,85),(1136,85)],fill=line,width=2)
badge=logo(96).resize((52,52),Image.Resampling.LANCZOS); im.paste(badge,(62,108),badge)
d.text((127,115),'Evenly.',font=font(BOLD,34),fill=ink)
d.text((61,190),'Good times.',font=font(SERIF,83),fill=ink)
d.text((61,292),'Fair shares.',font=font(SERIF,83),fill=forest)
d.text((65,418),'Split group expenses for free.',font=font(SANS,29),fill='#526257')
d.rounded_rectangle((746,155,1136,505),radius=25,fill='#e8efd9')
d.rounded_rectangle((773,183,1109,477),radius=15,fill='#fffef8')
d.text((805,216),'Dinner with friends',font=font(BOLD,24),fill=ink)
d.text((805,269),'Bill total',font=font(SANS,20),fill='#526257')
d.text((1068,269),'₹2,400',font=font(BOLD,21),fill=ink,anchor='ra')
d.text((805,305),'People',font=font(SANS,20),fill='#526257')
d.text((1068,305),'4',font=font(BOLD,21),fill=ink,anchor='ra')
d.line([(805,347),(1068,347)],fill=line,width=2)
d.text((805,378),'Per person',font=font(SANS,20),fill='#526257')
d.text((1068,371),'₹600',font=font(BOLD,39),fill=forest,anchor='ra')
d.line([(64,548),(1136,548)],fill=line,width=2)
d.text((65,576),'GROUPS  /  EXPENSES  /  SETTLEMENTS',font=font(BOLD,18),fill=forest)
im.save(OUT/'social-card.jpg',quality=84,progressive=True,optimize=True)
