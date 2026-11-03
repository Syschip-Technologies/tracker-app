import cv2, numpy as np, os, json
S='/home/myuser/projects/tracker-app/design/landing/photos/persona1'
PY,PX=160,191; SIG=3.0
offs=json.load(open('offs.json'))
good=[f for f,(oy,ox,s) in offs.items() if s>=0.2]
def lum(im): return cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
def tidx(h,w,oy,ox): return ((np.arange(h)+oy)%PY)[:,None], ((np.arange(w)+ox)%PX)[None,:]
sxy=np.zeros((PY,PX)); sxx=sxy.copy()
for f in good:
    J=lum(cv2.imread(os.path.join(S,f)).astype(np.float32))
    L=cv2.GaussianBlur(J,(0,0),SIG); y=J-L; x=255-L
    tex=cv2.GaussianBlur(np.abs(y),(0,0),6)            # content texture; watermark detail is small
    w=((tex<6)&(x>25)).astype(np.float32); w[:,:30]=0
    yi,xi=tidx(*J.shape,*offs[f][:2])
    np.add.at(sxy,(yi,xi),w*x*y); np.add.at(sxx,(yi,xi),w*x*x)
hpa=sxy/np.maximum(sxx,1e-6)                             # high-pass of alpha, per tile pixel
# Gaussian transfer function on the periodic tile grid
fy=np.fft.fftfreq(PY)[:,None]; fx=np.fft.fftfreq(PX)[None,:]
G=np.exp(-2*(np.pi**2)*(SIG**2)*(fy**2+fx**2)); K=1-G
A=np.fft.fft2(hpa)*K/(K**2+1e-3)
a=np.real(np.fft.ifft2(A)); a-=np.percentile(a,35); a=np.clip(a,0,0.8)
np.save('a2.npy',a)
print('alpha max',round(float(a.max()),3),'p99',round(float(np.percentile(a,99)),3),'p90',round(float(np.percentile(a,90)),3))
cv2.imwrite('alpha2.png',np.clip(a/a.max()*255,0,255).astype(np.uint8))
