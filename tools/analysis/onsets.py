# 找起音点（底鼓 / 高频）：python3 onsets.py 单声道.wav [截止秒]  —— 节拍网格 B(k) 就是据此拟合的
import sys, numpy as np, wave
w=wave.open(sys.argv[1]); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float32)/32768
T1=float(sys.argv[2]) if len(sys.argv)>2 else 45
hop=int(sr*0.01); n=len(x)//hop
F=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/sr)
def band(lo,hi):
    G=F.copy(); G[(f<lo)|(f>hi)]=0; y=np.fft.irfft(G,len(x))
    return 20*np.log10(np.array([np.sqrt(np.mean(y[i*hop:(i+1)*hop]**2)) for i in range(n)])+1e-6)
sub=band(25,100); kick=band(40,160); full=20*np.log10(np.array([np.sqrt(np.mean(x[i*hop:(i+1)*hop]**2)) for i in range(n)])+1e-6)
hi=band(3000,12000)
def onsets(e,thr,gap=0.15):
    out=[];last=-9
    for i in range(5,min(n,int(T1*100))):
        if e[i]-e[i-5:i].min()>thr and e[i]>e.max()-30 and i/100-last>gap: out.append((round(i/100,2),round(float(e[i]),1)));last=i/100
    return out
print("first sound >-40dB:", next(i/100 for i in range(n) if full[i]>-40))
print("SUB onsets:", onsets(sub,12,0.3))
print("HI onsets:", [o[0] for o in onsets(hi,10,0.12)])
# coarse loudness per second
print("sec full/sub:", " ".join(f"{s}:{full[s*100:(s+1)*100].max():.0f}/{sub[s*100:(s+1)*100].max():.0f}" for s in range(int(T1))))
