# 《月核》混音：配乐（music/score.mp3，后移 1.0 秒，截到第一个大乐句 46.13 秒处，结尾淡出）+ 开头倒放吸气 + 代码合成音效
# 用法：python3 tools/audio.py 配乐_48k.wav music/cues.json out.wav（依赖 numpy；由 tools/build.sh 调用）
import sys, json, wave, numpy as np
SR = 48000
src, cues_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
C = json.load(open(cues_path))
w = wave.open(src); sr0 = w.getframerate(); ch = w.getnchannels()
x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
x = x.reshape(-1, ch)
if ch == 1: x = np.repeat(x, 2, 1)
assert sr0 == SR, sr0
DUR = C['dur']; N = int(DUR * SR)
mix = np.zeros((N, 2), np.float32)
rng = np.random.default_rng(7)
T = lambda s: int(round(s * SR))

# ---- 配乐 ----
OFF = 1.0; M_END = C['musicEnd']           # 音乐时间的截止点（乐句边界）
FADE0, FADE1 = C['fade0'], M_END
seg = x[:T(M_END)].copy()
tt = np.arange(len(seg)) / SR
g = np.clip((FADE1 - tt) / (FADE1 - FADE0), 0, 1); g = np.where(tt < FADE0, 1, g) ** 1.6
seg *= g[:, None]
mix[T(OFF):T(OFF) + len(seg)] += seg * 0.92

# ---- 开头吸气：倒放歌曲开头 1.4 秒，渐强接到第一声 808 ----
pre = x[:T(1.4)][::-1].copy()
L = len(pre); env = np.linspace(0, 1, L) ** 2.6
pre *= env[:, None] * 0.55
st = T(OFF + 0.03) - L
if st < 0: pre = pre[-st:]; st = 0
mix[st:st + len(pre)] += pre

def place(sig, t, gain=1.0, pan=0.0):
    i = T(t); n = min(len(sig), N - i)
    if n <= 0: return
    if sig.ndim == 1:
        l = np.sqrt(0.5 * (1 - pan)); r = np.sqrt(0.5 * (1 + pan))
        mix[i:i + n, 0] += sig[:n] * gain * l * 1.414; mix[i:i + n, 1] += sig[:n] * gain * r * 1.414
    else:
        mix[i:i + n] += sig[:n] * gain

def lp(sig, fc):   # 一阶低通（重复两次 ≈ 二阶）
    a = np.exp(-2 * np.pi * fc / SR); y = np.zeros_like(sig); acc = 0.0
    for _ in range(2):
        out = np.empty_like(sig); acc = 0.0
        for i in range(len(sig)): acc = (1 - a) * sig[i] + a * acc; out[i] = acc
        sig = out
    return sig
def fastlp(sig, fc):  # 频域低通
    F = np.fft.rfft(sig); f = np.fft.rfftfreq(len(sig), 1 / SR); F *= 1 / (1 + (f / fc) ** 4); return np.fft.irfft(F, len(sig))
def bp(sig, lo, hi):
    F = np.fft.rfft(sig); f = np.fft.rfftfreq(len(sig), 1 / SR); F *= (1 / (1 + (lo / np.maximum(f, 1)) ** 4)) * (1 / (1 + (f / hi) ** 4)); return np.fft.irfft(F, len(sig))
def noise(d): return rng.standard_normal(T(d)).astype(np.float32)

# 咔：岩壳开裂（尖锐瞬态 + 几下细碎裂响 + 低沉一顿）
def crack():
    d = 0.9; n = T(d); s = np.zeros(n, np.float32)
    for k, (dt, a) in enumerate([(0, 1.0), (0.018, 0.55), (0.041, 0.4), (0.07, 0.3), (0.11, 0.18)]):
        b = bp(noise(0.06), 1800, 9000) * np.exp(-np.arange(T(0.06)) / SR / 0.008) * a
        s[T(dt):T(dt) + len(b)] += b
    body = bp(noise(d), 120, 900) * np.exp(-np.arange(n) / SR / 0.12) * 0.5
    thump = np.sin(2 * np.pi * 55 * np.arange(n) / SR) * np.exp(-np.arange(n) / SR / 0.18) * 0.6
    return (s + body + thump) * 0.9
# 呼啸：带通噪声扫频，掠过镜头
def whoosh(d, f0, f1, peak=0.55):
    n = T(d); tt = np.arange(n) / n; s = noise(d)
    out = np.zeros(n, np.float32); hop = T(0.02)
    for i in range(0, n, hop):
        fc = f0 * (f1 / f0) ** tt[i]; seg = s[i:i + hop * 3]
        out[i:i + len(seg)] += bp(seg, fc * 0.6, fc * 1.6)[:len(seg)] * np.hanning(len(seg)) * 0.6
    env = np.where(tt < peak, (tt / peak) ** 2, ((1 - tt) / (1 - peak)) ** 1.5)
    return out * env
# 金属咔嗒（棘轮）：尖锐的点击 + 不谐和的金属余振
def click():
    d = 0.5; n = T(d); t = np.arange(n) / SR
    s = bp(noise(0.012), 900, 5000) * np.exp(-np.arange(T(0.012)) / SR / 0.002) * 1.2
    out = np.zeros(n, np.float32); out[:len(s)] += s
    for f, a, tau in [(640, 0.25, 0.06), (1010, 0.18, 0.05), (1530, 0.1, 0.04), (2210, 0.05, 0.03), (330, 0.25, 0.09)]:
        out += np.sin(2 * np.pi * f * t + rng.random() * 6) * a * np.exp(-t / tau)
    out += np.sin(2 * np.pi * 70 * t) * np.exp(-t / 0.06) * 0.8
    return out
# 机械锁定：重的金属“哐”
def clunk():
    d = 1.4; n = T(d); t = np.arange(n) / SR
    out = bp(noise(d), 200, 3000) * np.exp(-t / 0.03) * 0.8
    for f, a, tau in [(312, 0.3, 0.4), (517, 0.22, 0.3), (843, 0.16, 0.25), (1290, 0.1, 0.2), (2230, 0.06, 0.12)]:
        out += np.sin(2 * np.pi * f * t + rng.random() * 6) * a * np.exp(-t / tau)
    out += np.sin(2 * np.pi * 48 * t) * np.exp(-t / 0.25) * 0.7
    return out
# 低频轰鸣：点火 / 开火
def boom(d=2.5, f0=70, f1=32):
    n = T(d); t = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-t / 0.35)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) * np.exp(-t / 0.9) * 0.8 + fastlp(noise(d), 400) * np.exp(-t / 0.5) * 0.35).astype(np.float32)
# 金色光闪（落点）：高频的、慢衰减的嘶光，不带音高
def shimmer(d=1.6):
    n = T(d); t = np.arange(n) / SR
    s = bp(noise(d), 2500, 7000) * (np.minimum(1, t / 0.03)) * np.exp(-t / 0.35)
    return s * 0.22
# 齿轮摩擦：密集的齿啮合声
def gearpass(d=1.2):
    n = T(d); t = np.arange(n) / SR; rate = 38 + 40 * (t / d); ph = np.cumsum(rate) / SR
    ticks = (np.sin(2 * np.pi * ph) > 0.92).astype(np.float32)
    s = bp(ticks + noise(d) * 0.05, 800, 7000) * 0.6
    env = np.sin(np.pi * np.clip(t / d, 0, 1)) ** 1.5
    return s * env
# 上冲的增强音（开火冲出竖井）
def riser(d=1.0):
    return whoosh(d, 300, 6000, 0.92) * 1.2

for c in C['sfx']:
    kind, t, gain = c[0], c[1], c[2]; pan = c[3] if len(c) > 3 else 0.0
    sig = {'crack': lambda: crack(), 'click': lambda: click(), 'clunk': lambda: clunk(), 'boom': lambda: boom(),
           'shimmer': lambda: shimmer(), 'gear': lambda: gearpass(), 'riser': lambda: riser(),
           'wh_s': lambda: whoosh(0.7, 500, 3000), 'wh_m': lambda: whoosh(1.1, 300, 2500), 'wh_l': lambda: whoosh(1.6, 200, 1800, 0.7),
           'wh_down': lambda: whoosh(0.9, 2500, 400, 0.3)}[kind]()
    place(sig.astype(np.float32), t, gain, pan)

# 末尾淡出到底
fe0, fe1 = C['fadeOut']
tt = np.arange(N) / SR
gfo = np.where(tt > fe0, np.clip((fe1 - tt) / (fe1 - fe0), 0, 1) ** 1.3, 1.0)
mix *= gfo[:, None]

# 软限幅
peak = np.max(np.abs(mix)); print('峰值(限幅前)', round(float(peak), 3))
mix = mix / max(1.0, peak / 0.95)
y = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
o = wave.open(out, 'wb'); o.setnchannels(2); o.setsampwidth(2); o.setframerate(SR); o.writeframes(y.tobytes()); o.close()
print('写出', out, DUR, '秒')
