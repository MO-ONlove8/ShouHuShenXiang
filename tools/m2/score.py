"""D350. Original sixteen-bar light battle cue. Run at the project root with NumPy and FFmpeg."""
from pathlib import Path
import numpy as np
import subprocess
S=44100
beat=60/96
N=round(64*beat*S)
mix=np.zeros(N)
rng=np.random.default_rng(347)
sin,exp=np.sin,np.exp
def add(pos,x,level):
    start=round(pos*beat*S)
    mix[(np.arange(len(x))+start)%N]+=x*level
def tone(pos,midi,kind,amp,dur=1):
    length=dur*beat
    t=np.arange(round(S*(length+.38)))/S
    phase=2*np.pi*440*2**((midi-69)/12)*t
    tail=exp(-np.maximum(0,t-length)*17)
    if kind=='bow':
        x=sum(sin(phase*r+.16*sin(27*t))+.31*sin(phase*2*r+.2) for r in [.998,1.003])*.5
        env=(1-exp(-8*t))*exp(-.6*t)*tail
    elif kind=='flute':
        p=phase+.44*sin(t*31)*(1-exp(-5*t))+.26*exp(-40*t)
        x=sin(p)+.21*sin(2*p)+.065*sin(3*p)+.012*rng.normal(size=len(t))
        env=(1-exp(-38*t))*exp(-1.6*t)*tail
    else:
        p=phase+.5*(1-exp(-35*t))
        x=sin(p+.66*exp(-17*t)*sin(2*p))+.44*sin(2.001*p)*exp(-4*t)+.24*sin(3.005*p)*exp(-8*t)+.12*sin(4.012*p)*exp(-10*t)
        env=(1-exp(-310*t))*exp(-(4.9 if kind=='pluck' else 3.6)*t)*tail
    add(pos,x*env,amp)
def drum(pos,amp,f=86):
    t=np.arange(round(.47*S))/S
    p=2*np.pi*f*t+8*(1-exp(-53*t))
    add(pos,(sin(p)+.33*sin(p*1.52)+.10*sin(p*2.7))*(1-exp(-490*t))*exp(-15*t),amp)
def brush(pos,amp):
    t=np.arange(round(.15*S))/S
    noise=np.diff(rng.standard_normal(len(t)+1))
    add(pos,np.convolve(noise,np.ones(7)/3,'same')*(1-exp(-150*t))*exp(-34*t),amp)
# Bass and upper strings move independently beneath a syncopated ostinato.
chords=[(38,57,62,65),(34,53,60,62),(41,57,60,67),(36,55,62,64),
        (38,53,57,64),(34,53,57,62),(31,55,58,65),(36,55,60,64),
        (34,53,60,62),(36,55,60,64),(38,57,62,65),(41,57,60,67),
        (31,55,58,62),(33,52,57,60),(34,53,60,62),(36,55,60,62)]
phrases=[
 [(0,69,1), (1.5,72,.4),(2,74,1.5)],[(.5,72,.8),(1.5,69,1),(3,65,.5),(3.5,67,.5)],
 [(0,69,1.3),(2,65,1)],[(1,62,1.6)],
 [(0,69,.5),(.5,72,.5),(1,74,1),(2.5,77,.55),(3,76,.7)],[(0,74,1.8),(2.5,72,1)],
 [(0,67,.75),(1,69,.6),(2,65,1)],[(0,64,1),(1.5,67,1.2)],
 [(0,65,.8),(1,69,.45),(1.5,72,.5),(2,74,1.3)],[(0,76,.7),(1,74,.75),(2.5,72,1)],
 [(.5,69,.5),(1,74,1),(2.5,77,1.2)],[(0,79,.8),(1,77,.65),(2,72,1.7)],
 [(0,74,1.3),(2,70,.65),(3,67,1)],[(.5,69,1),(2,64,1)],
 [(0,65,1),(1.5,67,.5),(2,69,.7),(3,72,.8)],[(0,67,1.2),(2,64,.8),(3.5,60,.45)]]
for bar,((root,a,b,c),phrase) in enumerate(zip(chords,phrases)):
    j=bar*4
    for note in [root+12,a,b,c]:
        tone(j,note,'bow',.053,3.9)
    for t,n,l in [(0,root,.33),(1.5,root+7,.14),(2,root,.21),(3.5,root+12,.10)]:
        tone(j+t,n,'bass',l,1)
    for i,n in enumerate([a,b,c,b,a,c,b,a] if bar%2==0 else [a,c,b,a,b,c,a,b]):
        if i!=6 or bar%4==1:tone(j+i*.5+.012*(i%2),n,'pluck',(.17 if i%3==0 else .095)*rng.uniform(.92,1.07),.7)
    for t,n,d in phrase:
        tone(j+t+.012,n,'flute' if bar%4!=3 else 'pluck',.176,d)
        if t==0:tone(j+t,n-12,'pluck',.09,.8)
    for t in ([0,1.5,2.75,3.5] if bar%4==3 else [0,1.5,2.5]):
        drum(j+t,.31 if not t else .15,84 if not t else 118)
    for t in [1,3]:
        drum(j+t,.105,238)
        brush(j+t,.105)
    for t in [.5,1.5,2.5,3.5]:brush(j+t,.045)
# All releases, room reflections and dotted delay wrap around the loop.
dry=mix.copy()
for ms,level in [(37,.09),(73,.07),(119,.055),(161,.036),(469,.082),(938,.035)]:
    mix+=np.roll(dry,round(ms*S/1000))*level
mix=np.tanh(mix*1.2)
mix*=.095/np.sqrt(np.mean(mix*mix))
target=Path("src/creator/assets/resources/soundtrack.mp3")
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(S),'-ac','1','-i','pipe:0','-map_metadata','-1','-b:a','112k',str(target)],input=mix.astype('<f4').tobytes(),check=True)
print('seconds',N/S,'peak',np.max(abs(mix)))
