import cv2, numpy as np, os, json
S='/home/myuser/projects/tracker-app/design/landing/photos/persona1'
PY,PX=160,191; SIG=3.0; TRIM=16
offs=json.load(open('offs.json')); a=np.load('a2.npy')
def lum(im): return cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
def tidx(h,w,oy,ox): return ((np.arange(h)+oy)%PY)[:,None], ((np.arange(w)+ox)%PX)[None,:]
def hp(g): return g-cv2.GaussianBlur(g,(0,0),SIG)
def k_fit(J,A,sel):
    L=cv2.GaussianBlur(J,(0,0),SIG); m=hp(A*(255-L)); y=hp(J)
    tex=cv2.GaussianBlur(np.abs(y-m),(0,0),6); w=((tex<8)&sel).astype(np.float32); w[:,:30]=0
    den=(w*m*m).sum(); return (float((w*m*y).sum()/den) if den>50 else None), float(w.sum())
os.makedirs('out4',exist_ok=True); rep={}
for f,(oy,ox,s) in offs.items():
    J=cv2.imread(os.path.join(S,f)).astype(np.float32); g=lum(J); L=cv2.GaussianBlur(g,(0,0),8)
    yi,xi=tidx(*g.shape,oy,ox); A=a[yi,xi]
    k_all,_=k_fit(g,A,np.ones_like(g,bool))
    k_dark,nd=k_fit(g,A,L<90); k_lite,nl=k_fit(g,A,L>=140)
    k_dark=k_dark if k_dark is not None else k_all; k_lite=k_lite if k_lite is not None else k_all
    if k_lite>3: k_lite=k_dark                      # near-white areas carry no measurable mark
    t=np.clip((L-90)/50,0,1)                       # dark -> light blend
    K=np.clip((1-t)*k_dark+t*k_lite,0.4,4.0)
    Ak=(A*K)[...,None]; I=np.clip((J-Ak*255)/(1-Ak),0,255)
    after_d,_=k_fit(lum(I.astype(np.float32)),A,L<90); after_l,_=k_fit(lum(I.astype(np.float32)),A,L>=140)
    rep[f]=(round(k_dark,2),round(k_lite,2),None if after_d is None else round(after_d,3),None if after_l is None else round(after_l,3))
    cv2.imwrite('out4/'+f,I[:,TRIM:].round().astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,95])
for f,v in rep.items(): print(f,'k dark',v[0],'k light',v[1],'residual dark',v[2],'light',v[3])
