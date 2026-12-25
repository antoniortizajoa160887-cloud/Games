import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
im=Image.open('/home/user/Games/public/art/bg-home.webp').convert('RGB'); a=np.asarray(im).astype(np.float32)
H,W,_=a.shape
x0,x1,y0,y1=300,790,40,600
# smooth sky on both sides of the hole, then blend across it row by row
def side(c0,c1):
    s=np.median(a[y0:y1,c0:c1],axis=1); return gaussian_filter(s,(34,0),mode='nearest')
L=side(300,345)*.6+side(180,250)*.4; R=side(775,850)
t=np.linspace(0,1,x1-x0)[None,:,None]; t=t*t*(3-2*t)
fill=L[:,None]*(1-t)+R[:,None]*t
rng=np.random.default_rng(3); grain=gaussian_filter(rng.normal(0,1,(y1-y0,x1-x0)),1.1)*1.6
fill+=grain[...,None]
yy,xx=np.mgrid[y0:y1,x0:x1]
d=np.hypot((xx-541)/240,(yy-312)/262)
m=np.clip((1-d)/0.34,0,1); m=m*m*(3-2*m)
a[y0:y1,x0:x1]=a[y0:y1,x0:x1]*(1-m[...,None])+fill*m[...,None]
Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save('/tmp/art/bg-home-clean.png')
Image.fromarray(np.clip(a,0,255).astype(np.uint8)).crop((0,0,1080,900)).resize((720,600)).save('/tmp/shots/moon.png')
