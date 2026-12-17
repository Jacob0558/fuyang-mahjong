from pathlib import Path
import sys,wave,shutil
import lameenc,numpy as np,parselmouth as pm
from parselmouth.praat import call
old=Path('miniprogram/assets/voice')
out=Path('runtime/tonal-mp3')
out.mkdir(exist_ok=True)
if not Path('runtime/before-voice').exists():shutil.copytree(old,'runtime/before-voice')
# Add an intonation envelope above the original Mandarin lexical tones.
suits=[
 [0,1.0,1.8,0,2.7,1.2,-.35],
 [0,1.2,2.4,.5,1.6,2.5,2.1],
 [0,.9,1.6,-.7,.6,2.4,3.3],
 [0,.2,1.7,-.35,2.1,1.7,.25]]
calls=[
 [0,.8,2.8,3.6,2.8,.6,-.8],
 [0,3.0,3.8,2.1,1.3,0,-.9],
 [.6,.3,1.7,3.9,4.0,2.5,.25],
 [.6,1.9,.5,.1,2.9,3.2,.6],
 [.3,1.8,-.6,2,.4,2.6,3.6],
 [1.8,1,-.7,2.3,.4,2.5,3.3]]
for n in range(40):
 s=pm.Sound(f'runtime/voices-new/{n}.wav')
 r=int(s.sampling_frequency)
 v=s.values[0]; idx=np.flatnonzero(abs(v)>.0035)
 s=s.extract_part(max(0,(idx[0]-.034*r)/r), min(s.duration,(idx[-1]+.048*r)/r))
 m=call(s,"To Manipulation",.008,86,345)
 pitch=call(m,"Extract pitch tier")
 curve=np.array(suits[n//9] if n<34 else calls[n-34],dtype=float)
 if n<34:
  curve[1:3]+=[-.15,.5,.75,.2,0,.5,-.2,.4,.25][n%9]
  if n in [31,32,33]:curve[-2:]+=[.5,1.5]
 for i in range(1,call(pitch,"Get number of points")+1):
  x=call(pitch,'Get time from index',i)/s.duration
  semis=np.interp(x,[0,.17,.32,.46,.63,.82,1],curve)
  call(pitch,'Formula',f'if col={i} then self*{2**(semis/12)} else self fi')
 call([pitch,m],"Replace pitch tier")
 dur=call(m,'Extract duration tier')
 shape=[.97,.94,.99,1.09,1.04] if n<34 else ([1,1,1.04,1.18,1.15] if n<37 else [.94,.92,.98,1,1.03])
 for x,ratio in zip([0,.28,.48,.72,1],shape):
  call(dur,'Add point',x*s.duration,ratio)
 call([dur,m],"Replace duration tier")
 a=call(m,"Get resynthesis (overlap-add)").values[0].copy()
 x=np.linspace(0,1,len(a))
 a*=np.interp(x,[0,.16,.4,.56,.75,.95,1],[.95,1.03,.92,1.03,1.14,.92,.78])
 a-=a.mean()
 a*=np.minimum(1,np.minimum(x,1-x)*58)
 # Soft limiting keeps the stressed word clear without harsh consonant peaks.
 a=np.tanh(a*.15/max(.001,np.sqrt(np.mean(a*a))))*.88
 pcm=(a*32767).round().astype('<i2')
 enc=lameenc.Encoder()
 enc.set_channels(1);enc.set_in_sample_rate(r);enc.set_bit_rate(64);enc.set_quality(2)
 (out/f'{n}.mp3').write_bytes(enc.encode(pcm.tobytes())+enc.flush())
 assert .22<len(a)/r<1.35 and np.isfinite(a).all()
 if n in (2,23,34,35,36,37):print(n,round(len(a)/r,3),round(np.max(abs(a)),2))
print('bytes',sum(p.stat().st_size for p in out.glob('*.mp3')))
for p in out.glob('*.mp3'):shutil.copy2(p,old/p.name)
