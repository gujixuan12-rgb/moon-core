# 分频段响度表（每 0.1 秒）：python3 bands.py 单声道.wav [起始秒] [结束秒]  —— 用来看配乐结构
import sys, numpy as np, wave
w=wave.open(sys.argv[1]); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float32)/32768
hop=int(sr*0.02); n=len(x)//hop
def band(lo,hi):
    F=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/sr); F[(f<lo)|(f>hi)]=0; y=np.fft.irfft(F,len(x))
    return np.array([np.sqrt(np.mean(y[i*hop:(i+1)*hop]**2)) for i in range(n)])
sub=band(25,90); mid=band(150,2000); hi=band(4000,10000); full=np.array([np.sqrt(np.mean(x[i*hop:(i+1)*hop]**2)) for i in range(n)])
db=lambda a:20*np.log10(a+1e-6)
T0=float(sys.argv[2]) if len(sys.argv)>2 else 0; T1=float(sys.argv[3]) if len(sys.argv)>3 else 45
print("t    full  sub  mid  hi   (dB, 0.1s steps)")
for i in range(int(T0/0.02),int(T1/0.02),5):
    print(f"{i*0.02:5.2f} {db(full[i:i+5].max()):5.1f} {db(sub[i:i+5].max()):5.1f} {db(mid[i:i+5].max()):5.1f} {db(hi[i:i+5].max()):5.1f}")
