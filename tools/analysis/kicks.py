# 指定时间段 + 频段内的精确起音点：python3 kicks.py 单声道.wav 起始秒 结束秒 低频Hz 高频Hz
import sys, numpy as np, wave
w=wave.open(sys.argv[1]); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(np.float32)/32768
a,b=float(sys.argv[2]),float(sys.argv[3]); lo,hi=float(sys.argv[4]),float(sys.argv[5])
F=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/sr); F[(f<lo)|(f>hi)]=0; y=np.fft.irfft(F,len(x))
hop=int(sr*0.005); e=np.array([np.sqrt(np.mean(y[i*hop:(i+1)*hop]**2)) for i in range(len(y)//hop)]); d=20*np.log10(e+1e-7)
on=[];last=-1
for i in range(int(a/0.005),int(b/0.005)):
    if d[i]-d[i-8:i].min()>9 and i*0.005-last>0.18: on.append(round(i*0.005,3)); last=i*0.005
print(on)
