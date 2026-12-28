# Rebuilds public/assets/shelf from Poly Haven / ambientCG downloads (see docs/CREDITS.md). Edit the source and output paths at the top. Run with the Blender python.
from PIL import Image
import numpy as np
D='dl/'; OUT='/home/user/notes-app-momentum/hearth/public/assets/shelf/'
L=[('hessian_380_nor_gl.jpg','hessian_380_Rough.jpg','hessian_380_AO.jpg'),('rough_linen_nor_gl.jpg','rough_linen_Rough.jpg','rough_linen_AO.jpg'),('leather_red_02_nor_gl.jpg','leather_red_02_Rough.jpg','leather_red_02_AO.jpg'),('L37/Leather037_1K-JPG_NormalGL.jpg','L37/Leather037_1K-JPG_Roughness.jpg','L37/Leather037_1K-JPG_Displacement.jpg')]
S=512; out=Image.new('RGB',(S,S*4))
for i,(n,r,a) in enumerate(L):
    crop=(0,0,1024,1024)
    N=np.asarray(Image.open(D+n).convert('RGB').crop(crop).resize((S,S),Image.LANCZOS)).astype(float)
    R=np.asarray(Image.open(D+r).convert('L').crop(crop).resize((S,S),Image.LANCZOS)).astype(float)
    A=np.asarray(Image.open(D+a).convert('L').crop(crop).resize((S,S),Image.LANCZOS)).astype(float)
    xy=N[...,:2]-N[...,:2].mean((0,1)); print(n,xy.std((0,1)),R.mean(),R.std(),A.mean(),A.std())
    k=26/xy.std(); xy=(128+xy*k).clip(0,255)            # equalised strength; the shader sets the amount
    cav=((A-A.mean())/A.std()*20 + (R-R.mean())/max(R.std(),1)*8 +150).clip(0,255)
    out.paste(Image.fromarray(np.dstack([xy,cav]).round().astype('uint8')),(0,S*i))
out.save(OUT+'surface.webp',quality=58,method=6,use_sharp_yuv=True)
