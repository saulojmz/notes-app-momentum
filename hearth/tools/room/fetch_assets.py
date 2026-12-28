import sys,json,os,subprocess,urllib.request
from concurrent.futures import ThreadPoolExecutor
"""Downloads CC0 Poly Haven sources into .cache/room/src. Usage: fetch_assets.py m|t <ids...>"""
R=os.path.join(os.path.dirname(__file__),'../../.cache/room/src')
def api(i):
    p=f'{R}/{i}.json'
    if not os.path.exists(p): subprocess.run(['curl','-sf',f'https://api.polyhaven.com/files/{i}','-o',p],check=True)
    return json.load(open(p))
jobs=[]
def add(u,p):
    if not os.path.exists(p): os.makedirs(os.path.dirname(p),exist_ok=True); jobs.append((u,p))
def model(i,res='1k'):
    g=api(i)['gltf'][res]['gltf']; add(g['url'],f'{R}/{i}/{i}.gltf')
    for k,v in g['include'].items(): add(v['url'],f'{R}/{i}/{k}')
def tex(i,res='1k',maps=('Diffuse','nor_gl','arm','Displacement')):
    f=api(i)
    for m in maps:
        key=next((k for k in f if k.lower()==m.lower()),None)
        if key is None: print(i,'no',m,list(f)); continue
        e=f[key][res]; ext='png' if m=='Displacement' else 'jpg'
        e=e.get(ext) or e.get('png') or e['jpg']; add(e['url'],f"{R}/{i}/{m}.{e['url'].rsplit('.',1)[1]}")
if sys.argv[1]=='m':
    for i in sys.argv[2:]: model(i)
else:
    for i in sys.argv[2:]: tex(i.split(':')[0],(i+':1k').split(':')[1])
def dl(j):
    r=subprocess.run(['curl','-sf','--retry','3',j[0],'-o',j[1]]); 
    if r.returncode: print('FAIL',j)
list(ThreadPoolExecutor(8).map(dl,jobs)); print(len(jobs),'files')
