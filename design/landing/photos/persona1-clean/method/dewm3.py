# Per-image refinement of the shared Stocksy tile: sub-pixel shift, sharpness and luminance-binned gain,
# then inversion of the white alpha blend and a stroke-masked clean-up of JPEG ringing in dark areas.
import cv2, numpy as np, json, sys, os
D=os.path.dirname(os.path.abspath(__file__)); S=os.path.join(D,'../../persona1')
PY,PX=160,191; SIG=3.0; TRIM=16
a0=np.load(os.path.join(D,'a2.npy')); offs=json.load(open(os.path.join(D,'offs.json')))
hp=lambda x:x-cv2.GaussianBlur(x,(0,0),SIG)
fy=np.fft.fftfreq(PY)[:,None]; fx=np.fft.fftfreq(PX)[None,:]
def shift(t,dy,dx): return np.real(np.fft.ifft2(np.fft.fft2(t)*np.exp(-2j*np.pi*(fy*dy+fx*dx))))
def lap(t): return np.roll(t,1,0)+np.roll(t,-1,0)+np.roll(t,1,1)+np.roll(t,-1,1)-4*t
def tiled(t,h,w,oy,ox): return t[((np.arange(h)+oy)%PY)[:,None],((np.arange(w)+ox)%PX)[None,:]]
def find_off(g):
    # tile offset of a new comp: fold its high-pass onto the tile grid and cross-correlate with the mark
    h,w=g.shape; y=hp(g); ww=(cv2.GaussianBlur(np.abs(y),(0,0),6)<10).astype(np.float32); ww[:,:30]=0
    yi=(np.arange(h)%PY)[:,None]*np.ones((1,w),int); xi=(np.arange(w)%PX)[None,:]*np.ones((h,1),int)
    num=np.zeros((PY,PX)); den=np.zeros((PY,PX)); np.add.at(num,(yi,xi),ww*y); np.add.at(den,(yi,xi),ww)
    F=num/np.maximum(den,1); F-=F.mean(); t=hp(a0.astype(np.float32))
    cc=np.real(np.fft.ifft2(np.fft.fft2(t)*np.conj(np.fft.fft2(F)))); oy,ox=np.unravel_index(np.argmax(cc),cc.shape)
    return int(oy),int(ox),float(cc.max()/np.sqrt((F*F).sum()*(t*t).sum()))
def run(f,out_dir,verbose=True):
    src=f if os.path.isabs(f) else os.path.join(S,f); f=os.path.basename(f)
    J=cv2.imread(src).astype(np.float32); h,w=J.shape[:2]
    if f not in offs or os.path.isabs(src) and not src.startswith(os.path.abspath(S)): offs[f]=find_off(cv2.cvtColor(J,cv2.COLOR_BGR2GRAY))
    g=cv2.cvtColor(J,cv2.COLOR_BGR2GRAY); L=cv2.GaussianBlur(g,(0,0),8)
    oy,ox,_=offs[f]; y=hp(g)
    tex=cv2.GaussianBlur(np.abs(y),(0,0),6); flat=(tex<10); flat[:,:30]=False
    wd=flat&(L<120)                      # fit where the mark is strongest relative to content
    if wd.sum()<5000: wd=flat
    # the mark is I + a*(c - I) with c a little above white (fit per image), so it still shows on snow
    A0=tiled(a0,h,w,oy,ox); X=np.stack([hp(A0)[flat],-hp(A0*L)[flat]],1)
    co,*_=np.linalg.lstsq(X,y[flat],rcond=None); c=float(np.clip(co[0]/co[1],250,300)) if co[1]>0 else 270.0
    def score(t):
        m=hp(tiled(t,h,w,oy,ox)*(c-L))[wd]; yy=y[wd]; return (m@yy)/np.sqrt((m@m)*(yy@yy)+1e-9)
    best=(-1,0,0)
    for dy in np.arange(-1,1.01,0.125):
        for dx in np.arange(-1,1.01,0.125):
            s=score(shift(a0,dy,dx)); best=max(best,(s,dy,dx))
    _,dy,dx=best; a1=shift(a0,dy,dx)
    bc=max((score(np.clip(a1+c*lap(a1),0,1)),c) for c in np.arange(-0.3,0.61,0.05))[1]
    a=np.clip(a1+bc*lap(a1),0,1); A=tiled(a,h,w,oy,ox)
    # luminance-binned gain, interpolated; bins without enough flat evidence borrow neighbours
    edges=[0,40,80,120,170,256]; ks=[]; cs=[]
    for lo,hi in zip(edges[:-1],edges[1:]):
        sel=flat&(L>=lo)&(L<hi); m=hp(A*(c-L))[sel]; yy=y[sel]
        if sel.sum()>3000 and (m@m)>1e3: ks.append(float(m@yy/(m@m))); cs.append((lo+hi)/2)
    ks=np.clip(ks,0.3,4.0); K=np.interp(L,cs,ks) if ks.size else np.ones_like(L)
    # local gain refinement: regress the remaining mark in a sliding window and correct K (3 passes)
    m=hp(A*(c-L)); wf=flat.astype(np.float32)
    G=lambda x:cv2.GaussianBlur(x,(0,0),45)
    for _ in range(3):
        Ak=(A*K)[...,None]; I=(J-Ak*c)/(1-Ak)
        r=hp(cv2.cvtColor(np.clip(I,0,255).astype(np.float32),cv2.COLOR_BGR2GRAY))
        num=G(wf*m*r); den=G(wf*m*m); conf=np.clip(den/(np.percentile(den,90)+1e-9)*4,0,1)
        K=np.clip(K+conf*np.clip(num/(den+1e-6),-0.6,0.6),0.3,4.0)
    Ak=(A*K)[...,None]; I=(J-Ak*c)/(1-Ak)
    # per-image tile correction: fold this image's own remaining high-pass mark over its tile repeats
    yi=((np.arange(h)+oy)%PY)[:,None]*np.ones((1,w),int); xi=((np.arange(w)+ox)%PX)[None,:]*np.ones((h,1),int)
    sup=cv2.dilate((a>0.004).astype(np.uint8),np.ones((5,5),np.uint8)).astype(np.float32)
    sc=(c-L)*K/(1-A*K)
    # the stroke edges differ between dark and bright areas (JPEG), so dark and bright bands get their own correction
    tb=np.clip((L-150)/60,0,1)
    for _ in range(3):
        gi=cv2.cvtColor(np.clip(I,0,255).astype(np.float32),cv2.COLOR_BGR2GRAY); r=hp(gi)
        tx=cv2.GaussianBlur(np.abs(r),(0,0),6); ww=((tx<8)).astype(np.float32); ww[:,:30]=0
        corr=np.zeros((h,w),np.float32)
        for bw in (1-tb,tb):
            num=np.zeros((PY,PX)); den=np.zeros((PY,PX))
            np.add.at(num,(yi,xi),bw*ww*r*sc); np.add.at(den,(yi,xi),bw*ww*sc*sc)
            if den.sum()<1e-3: continue
            P=num/(den+np.percentile(den,50)*0.5+1e-6)*sup     # shrink where few repeats are flat
            corr+=bw*P[yi,xi]*sc
        I=I-corr[...,None]
    # JPEG ringing around strokes survives the inversion: smooth only on the stroke band, scaled by darkness
    gA=cv2.GaussianBlur(np.abs(cv2.Laplacian(A.astype(np.float32),cv2.CV_32F)),(0,0),1.0)
    band=np.clip(gA/np.percentile(gA,99),0,1)*np.clip((140-L)/100,0,1)
    sm=cv2.bilateralFilter(np.clip(I,0,255).astype(np.float32),7,12,3)
    I=I*(1-band[...,None])+sm*band[...,None]
    I=np.clip(I,0,255)
    # bright, flat areas (sky, snow): any stroke residue is visible, so refill stroke pixels from their surroundings
    ms=cv2.dilate(np.clip((A-0.003)/0.01,0,1).astype(np.float32),np.ones((3,3),np.uint8))
    gi=cv2.cvtColor(I.astype(np.float32),cv2.COLOR_BGR2GRAY); keep=1-ms
    tbg=cv2.GaussianBlur(np.abs(hp(gi))*keep,(0,0),8)/(cv2.GaussianBlur(keep,(0,0),8)+1e-3)
    R=np.clip((3.5-tbg)/2,0,1)*np.clip((L-170)/40,0,1)
    if R.max()>0:
        F=cv2.GaussianBlur(I*keep[...,None],(0,0),4)/(cv2.GaussianBlur(keep,(0,0),4)[...,None]+1e-3)
        wgt=(R*ms)[...,None]; I=I*(1-wgt)+F*wgt
        # stroke rims just outside the mask: small edge-preserving smooth (sub-6-level steps only) on the same areas
        rim=np.clip(cv2.GaussianBlur(cv2.dilate(ms,np.ones((7,7),np.uint8)),(0,0),2),0,1)
        B=cv2.bilateralFilter(I.astype(np.float32),9,5,4)
        wr=(R*rim)[...,None]; I=I*(1-wr)+B*wr
    gi=cv2.cvtColor(I.astype(np.float32),cv2.COLOR_BGR2GRAY); r=hp(gi)
    m=hp(A*(c-L)); res=float((m[wd]@r[wd])/(m[wd]@m[wd]))
    if verbose: print(f,'c',round(c),'shift',dy,dx,'sharp',round(bc,2),'gains',dict(zip([int(c) for c in cs],np.round(ks,2))),'residual k',round(res,3))
    os.makedirs(out_dir,exist_ok=True)
    cv2.imwrite(os.path.join(out_dir,f),I[:,TRIM:].round().astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,95])
if __name__=='__main__':
    out=sys.argv[1]
    for f in (sys.argv[2:] or sorted(offs)): run(f,out)
