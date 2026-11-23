import cv2, numpy as np, os, json
S='/home/myuser/projects/tracker-app/design/landing/photos/persona1'
PY,PX=160,191
files=sorted(f for f in os.listdir(S) if f.endswith('.jpg'))
imgs={f:cv2.imread(os.path.join(S,f)).astype(np.float32) for f in files}
def lum(im): return cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
def hp(g): return g-cv2.GaussianBlur(g,(0,0),3)
def fold(a,oy=0,ox=0):
    h,w=a.shape; acc=np.zeros((PY,PX)); cnt=np.zeros((PY,PX))
    ys=(np.arange(h)+oy)%PY; xs=(np.arange(w)+ox)%PX
    np.add.at(acc,(ys[:,None],xs[None,:]),a); np.add.at(cnt,(ys[:,None],xs[None,:]),1)
    return acc/np.maximum(cnt,1)
# template from the aligned landscape group
land=[f for f in files if imgs[f].shape[:2]==(800,1200)]
T=np.median(np.stack([fold(hp(lum(imgs[f]))[:,30:],0,30) for f in land]),0)
T-=T.mean()
# per-image grid offset by circular cross-correlation of folded high-pass with the template
offs={}
for f in files:
    F0=fold(hp(lum(imgs[f]))[:,30:],0,30); F0-=F0.mean()
    cc=np.real(np.fft.ifft2(np.fft.fft2(T)*np.conj(np.fft.fft2(F0))))
    oy,ox=np.unravel_index(np.argmax(cc),cc.shape)
    score=cc.max()/np.sqrt((T**2).sum()*(F0**2).sum())
    offs[f]=(int(oy),int(ox),round(float(score),3))
print(json.dumps(offs))
np.save('T.npy',T); json.dump(offs,open('offs.json','w'))
