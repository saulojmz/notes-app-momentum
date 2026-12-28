# Rebuilds public/assets/shelf from Poly Haven / ambientCG downloads (see docs/CREDITS.md). Edit the source and output paths at the top. Run with the Blender python.
import bpy, sys, json, os, glob, numpy as np
from PIL import Image
R='/tmp/claude-0/s/230501759648/scratchpad/shelf/dl/models/'
OUT='/home/user/notes-app-momentum/hearth/public/assets/shelf/'
# name, target height, tris, yaw(deg, about up), row, onStack
ITEMS=[('carved_wooden_elephant',.105,2200,0,1,True),('marble_bust_01',.245,3400,0,2,False),('potted_plant_04',.135,3000,0,1,False),('lambis_shell',.052,2200,20,2,True),
       ('horse_statue_01',.225,3600,0,0,False),('seadogs_compass',.062,2600,0,0,True),('ceramic_vase_01',.215,1500,0,3,False),('concrete_cat_statue',.19,2400,0,3,False),('brass_goblets',.16,1800,0,0,False)]
T=340; N=3; atl={k:Image.new('RGB',(1024,1024),c) for k,c in (('diff',(128,128,128)),('nor',(128,128,255)),('arm',(255,160,0)))}
meta=[]; blob=b''
for i,(name,H,tris,yaw,row,stack) in enumerate(ITEMS):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=R+name+'/'+name+'_1k.gltf')
    ms=[o for o in bpy.data.objects if o.type=='MESH']
    if name=='brass_goblets': ms=ms[:1]
    if name=='horse_statue_01': pass
    mats={}
    for o in ms: mats.setdefault(o.data.materials[0].name if o.data.materials else '',[]).append(o)
    print(name,{k:len(v) for k,v in mats.items()})
    P=[];NN=[];U=[];I=[];off=0
    tot=sum(len(o.data.loop_triangles) or (o.data.calc_loop_triangles() or len(o.data.loop_triangles)) for o in ms)
    # tile split between materials
    sub=1 if len(mats)==1 else 2
    for mi,(mn,objs) in enumerate(mats.items()):
        mat=bpy.data.materials.get(mn)
        td=R+name+'/textures/'
        fs=os.listdir(td)
        def find(kinds):
            c=[f for f in fs if any(k in f.lower() for k in kinds)]
            if len(mats)>1:
                imgs=[n.image.filepath for n in mat.node_tree.nodes if n.type=='TEX_IMAGE' and n.image]
                b=[os.path.basename(x) for x in imgs]; print(mn,b)
                c2=[f for f in b if any(k in f.lower() for k in kinds)]
                if c2: c=c2
            return td+c[0]
        x0=(i%N)*(T+1); y0=(i//N)*(T+1); 
        tw=T//sub; tx=x0+mi*tw
        for k,ks in (('diff',('diff','_col','albedo')),('nor',('nor_gl','nor')),('arm',('arm','rough'))):
            im=Image.open(find(ks)).convert('RGB').resize((tw,T),Image.LANCZOS)
            if k=='arm' and 'arm' not in find(ks): g=im.convert('L'); im=Image.merge('RGB',(g.point(lambda v:255),g,g.point(lambda v:0)))
            atl[k].paste(im,(tx,y0))
        for o in objs:
            bpy.context.view_layer.objects.active=o; o.select_set(True)
            n0=len(o.data.loop_triangles); r=min(1,tris/tot)
            if r<1:
                m=o.modifiers.new('d','DECIMATE'); m.ratio=r; m.use_collapse_triangulate=True
            dg=bpy.context.evaluated_depsgraph_get(); e=o.evaluated_get(dg); me=e.to_mesh(); me.calc_loop_triangles()
            M=np.array(o.matrix_world); L=len(me.loops)
            vi=np.zeros(L,int); me.loops.foreach_get('vertex_index',vi)
            co=np.zeros(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)@M[:3,:3].T+M[:3,3]
            vn=np.array([v.normal[:] for v in me.vertices])@np.linalg.inv(M[:3,:3]); vn/=np.maximum(np.linalg.norm(vn,axis=1,keepdims=True),1e-9)
            uv=np.zeros(L*2); me.uv_layers.active.data.foreach_get('uv',uv); uv=uv.reshape(-1,2)%1.0001
            tri=np.array([t.loops[:] for t in me.loop_triangles])
            key={};rem=np.zeros(L,int);keep=[]
            for l in range(L):
                k=(vi[l],round(uv[l,0],4),round(uv[l,1],4))
                if k not in key: key[k]=len(keep); keep.append(l)
                rem[l]=key[k]
            P.append(co[vi[keep]]);NN.append(vn[vi[keep]])
            u=uv[keep].copy(); m=1.5
            u[:,0]=(tx+m+u[:,0]*(tw-2*m))/1024; u[:,1]=1-(y0+m+(1-u[:,1])*(T-2*m))/1024
            U.append(u); I.append(rem[tri]+off); off+=len(keep)
    P=np.concatenate(P);NN=np.concatenate(NN);U=np.concatenate(U);I=np.concatenate(I)
    # blender z-up -> y-up
    f=lambda a:np.stack([a[:,0],a[:,2],-a[:,1]],1)
    P=f(P);NN=f(NN)
    lo,hi=P.min(0),P.max(0); s=H/(hi[1]-lo[1]); P=(P-[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2])*s
    a=np.radians(yaw); Rm=np.array([[np.cos(a),0,np.sin(a)],[0,1,0],[-np.sin(a),0,np.cos(a)]]); P=P@Rm.T; NN=NN@Rm.T
    sz=P.max(0)-P.min(0); q=32767/np.abs(P).max()
    b0=len(blob)
    blob+=np.round(P*q).astype('<i2').tobytes(); 
    blob+=np.round(U*65535).clip(0,65535).astype('<u2').tobytes(); blob+=I.astype('<u2').tobytes(); blob+=np.round(NN*127).astype('i1').tobytes()
    blob+=b'\0'*(-len(blob)%4)
    meta.append(dict(name=name,offset=b0,verts=len(P),tris=len(I),scale=float(1/q),width=round(float(sz[0]),4),depth=round(float(sz[2]),4),height=round(float(sz[1]),4),row=row,onStack=stack))
    print(meta[-1])
h=json.dumps(dict(items=meta)).encode(); h+=b' '*(-(len(h)+4)%4)
open(OUT+'decor.bin','wb').write(len(h).to_bytes(4,'little')+h+blob)
atl['diff'].save(OUT+'decor_d.webp',quality=76,method=6); atl['nor'].save(OUT+'decor_n.webp',quality=76,method=6); atl['arm'].save(OUT+'decor_arm.webp',quality=68,method=6)
