"""A Little Hello — original 10-bar instrumental and UI foley for BOT Space.

All voices are generated here from oscillators and seeded noise. No loops,
recordings, soundfonts or other external audio. Run with Python, NumPy, SciPy.
"""
from pathlib import Path
import sys
import math
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR, BPM, SECONDS = 44100, 120, 20
BAR = 4 * 60 / BPM
N = SR * SECONDS
TAU = 2 * math.pi
rng = np.random.default_rng(74075)
dry, sends = [np.zeros((N, 2)) for _ in range(2)]


def hz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def timeline(duration):
    return np.arange(round(SR * duration)) / SR


def envelope(t, attack=.003, release=.035):
    return (1 - np.exp(-t / attack)) * np.sin(
        np.minimum(1, (t[-1] - t) / release) * np.pi / 2) ** 2


def noise(t, low, high):
    sos = signal.butter(2, [low, high], 'bandpass', fs=SR, output='sos')
    y = signal.sosfilt(sos, rng.normal(size=len(t)))
    return y / np.std(y)


def put(at, sound, volume, pan=0, wet=.14):
    start = round(at * SR)
    end = min(start + len(sound), N)
    angle = (pan + 1) * math.pi / 4
    stereo = (sound[:end-start] * volume)[:, None] * [math.cos(angle), math.sin(angle)]
    dry[start:end] += stereo
    sends[start:end] += wet * stereo


def mallet(at, note, length, volume, pan=0):
    # Resonance of the bar, two short inharmonic overtones and the felt strike.
    t = timeline(length)
    p = TAU * hz(note) * t
    voice = np.sin(p + .58*np.sin(2*p)*np.exp(-44*t)) * np.exp(-5.9*t)
    voice += .29*np.sin(4.007*p) * np.exp(-23*t)
    voice += .092*np.sin(9.13*p) * np.exp(-48*t)
    voice += .082 * noise(t, 1050, 5800) * np.exp(-97*t)
    put(at, voice * envelope(t, .0018, .085), volume, pan, .26)


def strings(at, note, length, volume, pan=0):
    # A little pizzicato double course. Different partials ring for different times.
    t = timeline(length)
    p = TAU * hz(note) * t + .13*(1-np.exp(-55*t))
    v = np.zeros_like(t)
    for k in range(1, 10):
        strength = np.sin(k*.81) / k**1.4
        v += strength * (np.sin(p*k) + .42*np.sin(p*k*1.0028)) * np.exp(-(4.4+k*1.7)*t)
    put(at, v*envelope(t, .0023, .047), volume, pan, .18)


def chord(at, notes, length):
    t = timeline(length)
    for j,note in enumerate(notes):
        p = TAU * hz(note) * t
        phase = rng.random()*TAU
        v = (.63*np.sin(p+phase+.26*np.sin(2*p)*np.exp(-3*t)) +
             .4*np.sin(.9975*p+phase) + .15*np.sin(2*p+phase))
        v *= .86 + .14*np.sin(5*np.pi*t+phase)
        put(at+.007*j, v*envelope(t,.035,.19)*np.exp(-.69*t), .056, (-1)**j*.48, .24)


def bass(at, note, length, volume):
    t = timeline(length)
    p = TAU*hz(note)*t + .2*(1-np.exp(-64*t))
    v = np.sin(p)+.39*np.sin(2*p)*np.exp(-4*t)+.17*np.sin(3*p)*np.exp(-9*t)
    v = np.tanh(1.23*v)*np.exp(-1.52*t)
    put(at, v*envelope(t,.007,.078),volume,0,.012)


def kick(at, volume=1.):
    t = timeline(.32)
    phase = TAU*(53*t + 108*.023*(1-np.exp(-t/.023)))
    v = np.sin(phase)*np.exp(-13*t)+.073*noise(t,520,3000)*np.exp(-110*t)
    put(at, v*envelope(t,.0008), .46*volume, 0, .015)


def rim(at, volume=1.):
    t = timeline(.21)
    v = (.65*np.sin(TAU*226*t)+.34*np.sin(TAU*427*t))*np.exp(-30*t)
    v += .36*noise(t, 1150, 6800)*np.exp(-21*t)
    v += .26*np.sin(TAU*1460*t)*np.exp(-90*t)
    put(at, v*envelope(t,.0007), .225*volume, -.085, .31)


def tick(at, volume, pan=.26, open_hat=False):
    t = timeline(.22 if open_hat else .102)
    v = noise(t, 6200, 12800) * np.exp(-(21 if open_hat else 53)*t)
    put(at, v*envelope(t,.0015), .049*volume, pan, .12)


def pop(at, note, semitones, volume, pan=0):
    t = timeline(.212)
    f = hz(note)
    p = TAU*(f*t + (hz(note-semitones)-f)*.031*(1-np.exp(-t/.031)))
    v = (np.sin(p)+.23*np.sin(2*p))*np.exp(-17*t)
    put(at, v*envelope(t,.003),volume,pan,.23)


def bell(at, note, volume, pan=0):
    t = timeline(.78)
    p = TAU*hz(note)*t
    v = np.sin(p+.42*np.sin(2.001*p)*np.exp(-7*t))+.18*np.sin(2.01*p)
    put(at, v*np.exp(-5.7*t)*envelope(t,.004,.12),volume,pan,.32)


def keypress(at, pan, level=1.):
    t = timeline(.064)
    v = noise(t, 1200, 5300)*np.exp(-89*t)
    v += 1.3*np.sin(TAU*rng.uniform(675,1060)*t)*np.exp(-107*t)
    put(at, v*envelope(t,.0006,.014), .086*level,pan,.12)


def swish(at, length, pan):
    t = timeline(length)
    q = t/length
    fade = np.sin(np.pi*q)**2
    v = (noise(t,310,1500)*(1-q)+noise(t,1800,5000)*q)*fade
    put(at, v*(1-q),.051,-pan,.23)
    put(at, v*q,.051,pan,.23)


# D6/9 | Bm7 | Gmaj9 | Asus4 A7 | Dmaj9 | Bm7 | Em9 | A13 | G6 A7 | D6/9
# Beat positions below are eighths. A few milliseconds of swing keep the upbeats light.
parts = [
    (38,[54,57,59,64]), (35,[54,57,59,62]), (31,[54,57,59,62]),
    (33,[52,55,57,62]), (38,[54,57,61,64]), (35,[54,57,59,62]),
    (40,[55,59,62,66]), (33,[55,59,61,66]), (31,[52,55,59,62]),
    (38,[54,57,59,64]),
]
for bar,(root,notes) in enumerate(parts):
    s = bar*BAR
    short = bar in (3,8)
    last = bar==9
    chord(s,notes,1.10 if short else (1.78 if last else 2.04))
    if short:
        chord(s+1,[52,55,57,61],1.03)
    bass(s+.011,root,.46,.33)
    if last:
        bass(s+.51,45,.22,.21)
        bass(s+.773,38,.90,.335)
        kick(s)
        kick(s+.767,.78)
        tick(s+.273,.66)
        rim(s+.513,.64)
        for i,n in enumerate([50,57,64,66,71,74]):
            strings(s+.764+i*.014,n,.76,.104,(i-2)*.16)
        continue
    bass(s+.534,root+12,.185,.16)
    bass(s+.789,root+7,.182,.186)
    bass(s+1.022,33 if short else root,.43,.296)
    bass(s+1.532,(33 if short else root)+7,.228,.192)
    for step in [1,3,5,7]:
        if step==7 and bar in (1,3,7,8):
            continue
        voicing = [55,57,61,64] if short and step>3 else notes
        pan = -.35 if step in (1,5) else .32
        for j,n in enumerate(voicing):
            strings(s+step*.25+.016+j*.008,n+(12 if step==3 and j==0 else 0),
                    .194 if step==3 else .255,.061 if step in (1,5) else .045,pan)
    kick(s)
    kick(s+1,.91)
    if bar in (1,4,6,8):
        kick(s+1.766,.57)
    rim(s+.51,.9)
    rim(s+1.506,1.)
    for step in range(8):
        tick(s+step*.25+(.019 if step%2 else .004),
             (.76 if step%2 else .32)*rng.uniform(.83,1.12),.24,step==7 and bar in (2,5,7))
    if bar in (1,5,7):
        tick(s+1.645,.41,-.19)
        rim(s+1.865,.35)


# The robot's four-note greeting returns under the invitation in bar nine.
# (eighth, MIDI pitch, duration in seconds, accent)
melody = [
    [(0,69,.29,.84),(1,74,.31,.85),(2,78,.54,1),(4,81,.37,.94),(5.5,78,.30,.71),(6.5,76,.36,.8)],
    [(0,74,.46,1),(2,71,.28,.82),(3,69,.27,.66),(4,71,.68,.92)],
    [(0,71,.45,.87),(1.5,74,.25,.75),(2,76,.46,.86),(5,67,.26,.68),(6,69,.29,.71),(7,71,.29,.79)],
    [(0,74,.52,.87),(2,76,.39,.8),(3.5,73,.22,.69),(4,76,.28,.82),(5,79,.44,.86)],
    [(2,78,.42,.98),(3.5,76,.23,.69),(4,74,.38,.94),(5,69,.26,.73),(6,74,.42,.88)],
    [(0,71,.37,.85),(1,73,.31,.74),(2,74,.48,.91),(4,78,.32,.91),(5,76,.31,.73),(6,74,.52,.94)],
    [(0,67,.31,.91),(1,71,.31,.81),(2,74,.47,.95),(4,79,.33,.87),(5,78,.25,.73),(6,76,.41,.84)],
    [(0,69,.34,.9),(1,73,.29,.81),(2,76,.44,.94),(4,81,.29,.91),(5,79,.26,.74),(6,76,.33,.86)],
    [(0,69,.30,.85),(1,74,.30,.88),(2,78,.48,1),(4,76,.31,.93),(5,73,.25,.77),(6,81,.48,1)],
    [(0,78,.42,1),(1.5,76,.31,.83),(3,74,.89,1.07)],
]
for bar,phrase in enumerate(melody):
    for step,note,length,level in phrase:
        when = bar*BAR+step*.25+(.02 if step%2==1 else .006)
        pan = (-.34 if step<4 else .34) if bar in (6,7) else -.045
        mallet(when,note,length,.274*level,pan)
        strings(when+.008,note-12,length+.066,.118*level,-pan)

# 0–4 s. Spring up and two small, tuned waves.
swish(.015,.32,.31)
pop(.115,74,15,.138,-.12)
pop(3.325,78,8,.13,-.31)
pop(3.555,81,8,.119,.22)
# 4–8 s. Keystrokes and a rising message-send sound.
for i,at in enumerate((4.62,4.755,4.912,5.089,5.29,6.832,7.025,7.345)):
    keypress(at, (-1)**i*.17, rng.uniform(.68,1.14))
swish(7.447,.34,.72)
pop(7.59,81,16,.146,.19)
# 8–12 s. Two-note reply and a tiny trailing bubble.
pop(8.02,78,7,.163,.18)
bell(8.061,81,.118,.16)
bell(8.256,86,.105,-.12)
pop(10.88,78,11,.091,.31)
pop(11.02,81,7,.077,.22)
# 12–16 s. Two panels fan out across the stereo field.
swish(11.764,.39,-.89)
pop(12.105,71,11,.113,-.63)
pop(12.34,76,10,.096,.6)
swish(13.877,.28,.85)
keypress(14.293,.59)
keypress(14.568,-.55)
# 16–20 s. Invitation, button and a short, settled D-major signature.
swish(15.737,.34,.53)
bell(16.051,81,.098,.31)
bell(16.29,86,.079,-.34)
keypress(18.639,.02,1.19)
pop(18.766,74,8,.144,0)
for when,n in [(18.807,78),(18.94,81),(19.088,86)]:
    bell(when,n,.123,(when-18.93)*1.9)

# Stereo early reflections and short, diffuse room. Keep the low end centered and dry.
for side in range(2):
    t = timeline(.64)
    ir = noise(t,420,6900)*np.exp(-8.2*t)
    ir[t<.033] = 0
    ir *= .49/np.linalg.norm(ir)
    for delay,gain in [(.023,.44),(.056,.36),(.096,.28),(.158,.17)]:
        ir[round((delay+.0045*side)*SR)] += gain
    send = .63*sends[:,side]+.37*sends[:,1-side]
    dry[:,side] += signal.fftconvolve(send,ir)[:N]

mix = signal.sosfilt(signal.butter(2,30,'highpass',fs=SR,output='sos'),dry,axis=0)
mix = np.tanh(mix*1.46)
mix[:240] *= np.linspace(0,1,240)[:,None]
mix[-round(.42*SR):] *= np.cos(np.linspace(0,np.pi/2,round(.42*SR)))[:,None]**2
mix[-round(.042*SR):] = 0
mix *= 10**(-2.3/20) / np.max(np.abs(mix))
samples = np.rint(mix*32767).astype('<i2')
path = Path(sys.argv[1])
wavfile.write(path, SR, samples)
rate, check = wavfile.read(path)
assert rate == SR and check.shape == (N,2) and np.array_equal(samples,check)
assert not np.any(check[-1600:])
print(path, check.shape, rate, check.shape[0]/rate, 'seconds')
print('Peak dBFS %.2f, RMS dBFS %.2f, stereo correlation %.3f' % (
    20*np.log10(np.abs(mix).max()),10*np.log10(np.mean(mix**2)),np.corrcoef(mix.T)[0,1]))
