"""python analyse.py a.wav [b.wav ...] [--png out_dir]  — objective comparison of fire/paper renders with recordings."""
import sys, os, json
import numpy as np, scipy.signal as sg
from scipy.io import wavfile
from PIL import Image, ImageDraw

BANDS = [(20, 60), (60, 150), (150, 500), (500, 1500), (1500, 4000), (4000, 8000), (8000, 16000)]

def load(p):
    sr, x = wavfile.read(p)
    x = x.astype(np.float64) / (32768 if x.dtype == np.int16 else 1)
    return sr, (x if x.ndim == 2 else np.stack([x, x], 1))

def lufs(sr, x):
    # BS.1770 K-weighting (RBJ equivalents), gated at -70 / -10
    def biquad(b, a): return np.array(b) / a[0], np.array(a) / a[0]
    f0, G, Q = 1681.97, 3.99984, .70718; K = np.tan(np.pi * f0 / sr); Vh = 10 ** (G / 20); Vb = Vh ** .49967
    a0 = 1 + K / Q + K * K
    b1, a1 = biquad([Vh + Vb * K / Q + K * K, 2 * (K * K - Vh), Vh - Vb * K / Q + K * K], [a0, 2 * (K * K - 1), 1 - K / Q + K * K])
    f0, Q = 38.135, .50033; K = np.tan(np.pi * f0 / sr); a0 = 1 + K / Q + K * K
    a2 = np.array([1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0])
    y = sg.lfilter([1, -2, 1], a2, sg.lfilter(b1, a1, x, axis=0), axis=0)
    n, h = int(.4 * sr), int(.1 * sr)
    if len(y) < n: y = np.pad(y, ((0, n - len(y)), (0, 0)))
    P = np.array([np.mean(y[i:i + n] ** 2, 0).sum() for i in range(0, len(y) - n + 1, h)])
    L = -.691 + 10 * np.log10(P + 1e-12); g = P[L > -70]
    if not len(g): return -99, np.array([-99.])
    rel = -.691 + 10 * np.log10(g.mean()) - 10
    g2 = P[(L > -70) & (L > rel)]
    return -.691 + 10 * np.log10(g2.mean()), L

def onsets(sr, m):
    """Crackle events: 1 ms envelope of the >1 kHz band against its local floor."""
    hp = sg.sosfilt(sg.butter(4, 1000, 'hp', fs=sr, output='sos'), m)
    h = sr // 1000; n = len(hp) // h
    e = np.sqrt((hp[:n * h].reshape(n, h) ** 2).mean(1)) + 1e-7
    w = 400; pad = np.pad(e, w // 2, mode='edge')
    floor = np.array([np.median(pad[i:i + w]) for i in range(0, n, 50)]); floor = np.repeat(floor, 50)[:n]
    r = 20 * np.log10(e / floor)
    pk, _ = sg.find_peaks(r, height=10, distance=12)
    return hp, e, r, pk, h

def pop_stats(sr, m, e, r, pk, h):
    cents, durs, lows = [], [], []
    for p in pk[np.argsort(-r[pk])][:80]:
        s = max(0, p * h - h * 2); seg = m[s:s + int(.03 * sr)]
        if len(seg) < 500: continue
        S = np.abs(np.fft.rfft(seg * np.hanning(len(seg) * 2)[len(seg):])) ** 2; f = np.fft.rfftfreq(len(seg), 1 / sr)
        k = f > 200; cents.append((S[k] * f[k]).sum() / S[k].sum())
        lows.append(S[(f > 150) & (f < 1000)].sum() / S[k].sum())
        t = e[p]; d = 0
        while p + d < len(e) and e[p + d] > t * .1 and d < 200: d += 1
        durs.append(d)
    q = lambda v: [round(float(a), 2) for a in np.percentile(v, [10, 50, 90])] if len(v) else None
    return dict(centroid_hz=q(cents), decay20dB_ms=q(durs), energy_150_1k=q(lows))

def spectrogram(sr, m, path, title, secs=60):
    m = m[:int(secs * sr)]; N = 1024 if len(m) / sr > 3 else 512; hop = max(32, len(m) // 1400)
    f, t, S = sg.stft(m, sr, nperseg=N, noverlap=N - min(hop, N // 2), nfft=4096)
    S = 20 * np.log10(np.abs(S) + 1e-7); H = 420; W = 1400
    fr = np.geomspace(40, 18000, H)[::-1]; I = S[np.clip(np.searchsorted(f, fr), 0, len(f) - 1)]
    I = I[:, np.linspace(0, I.shape[1] - 1, W).astype(int)]
    v = np.clip((I + 110) / 75, 0, 1)
    rgb = np.stack([np.clip(v * 2.2, 0, 1), np.clip(v * 2.2 - .7, 0, 1), np.clip(np.where(v < .35, v * 1.4, 1.0 - v * 1.6 + (v > .75) * (v - .75) * 4), 0, 1)], -1)
    im = Image.new('RGB', (W + 60, H + 150), (12, 10, 10)); im.paste(Image.fromarray((rgb * 255).astype(np.uint8)), (60, 20)); d = ImageDraw.Draw(im)
    for q in (60, 100, 200, 500, 1000, 2000, 5000, 10000): y = 20 + int(np.argmin(abs(fr - q))); d.text((4, y - 5), str(q), fill=(200, 190, 170)); d.line([(54, y), (60, y)], fill=(200, 190, 170))
    k = max(1, len(m) // W); w = m[:k * W].reshape(-1, k)[:W]; mx = abs(m).max() + 1e-9
    for i in range(len(w)): d.line([(60 + i, 505 - w[i].max() / mx * 55), (60 + i, 505 - w[i].min() / mx * 55)], fill=(230, 170, 90))
    d.text((64, 4), f'{title}  {len(m)/sr:.2f}s  peak {20*np.log10(mx):.1f} dBFS', fill=(240, 230, 210)); im.save(path)

def zoom(sr, m, pk, r, h, path):
    im = Image.new('RGB', (1400, 480), (12, 10, 10)); d = ImageDraw.Draw(im)
    for j, p in enumerate(pk[np.argsort(-r[pk])][:18]):
        s = max(0, p * h - int(.004 * sr)); w = m[s:s + int(.03 * sr)]; x0, y0 = (j % 6) * 233, (j // 6) * 160 + 80; g = 70 / (abs(w).max() + 1e-9)
        d.line([(x0 + i * 225 / len(w), y0 - v * g) for i, v in enumerate(w)], fill=(230, 170, 90)); d.text((x0 + 2, y0 - 78), '30 ms', fill=(120, 110, 100))
    im.save(path)

def report(p, png=None):
    sr, x = load(p); m = x.mean(1); L, st = lufs(sr, x)
    f, P = sg.welch(m, sr, nperseg=8192); tot = P[(f > 20) & (f < 16000)].sum()
    # spectrum of the bed alone: median over time ignores crackles
    ff, tt, S = sg.stft(m, sr, nperseg=4096); B = np.median(np.abs(S) ** 2, 1); bt = B[(ff > 20) & (ff < 16000)].sum()
    o = dict(file=os.path.basename(p), secs=round(len(m) / sr, 1), lufs=round(L, 1), short_term_range=[round(float(v), 1) for v in np.percentile(st, [5, 95])],
             peak_db=round(20 * np.log10(abs(x).max() + 1e-9), 2), crest_db=round(20 * np.log10(abs(m).max() / (m.std() + 1e-12) + 1e-12), 1), clipped=int((abs(x) >= .999).sum()),
             bands_db={f'{a}-{b}': round(10 * np.log10(P[(f >= a) & (f < b)].sum() / tot + 1e-12), 1) for a, b in BANDS},
             bed_bands_db={f'{a}-{b}': round(10 * np.log10(B[(ff >= a) & (ff < b)].sum() / bt + 1e-12), 1) for a, b in BANDS},
             stereo_corr=round(float(np.corrcoef(x[:, 0], x[:, 1])[0, 1]), 2))
    hp, e, r, pk, h = onsets(sr, m)
    T = len(m) / sr; o['onsets_per_s'] = {f'>{k}dB': round(float((r[pk] > k).sum() / T), 2) for k in (10, 16, 22, 28)}
    if len(pk) > 3:
        gaps = np.diff(pk) * .001; o['gap_cv'] = round(float(gaps.std() / gaps.mean()), 2); o['pops'] = pop_stats(sr, m, e, r, pk, h)
    env = np.sqrt((sg.sosfilt(sg.butter(4, 500, 'lp', fs=sr, output='sos'), m)[:len(m) // 441 * 441].reshape(-1, 441) ** 2).mean(1)); o['low_env_cv'] = round(float(env.std() / env.mean()), 2)
    if png:
        b = os.path.join(png, os.path.splitext(os.path.basename(p))[0]); spectrogram(sr, m, b + '_spec.png', os.path.basename(p))
        if len(pk) > 3 and T > 5: zoom(sr, m, pk, r, h, b + '_pops.png')
    return o

if __name__ == '__main__':
    a = sys.argv[1:]; png = None
    if '--png' in a: i = a.index('--png'); png = a[i + 1]; del a[i:i + 2]
    for p in a: print(json.dumps(report(p, png)))
