import numpy as np, subprocess as sp, pathlib as pl, re, json, wave
from functools import lru_cache
sr=48000
N=round(sr*12.7)
sin,exp,pi=np.sin,np.exp,np.pi
rng=np.random.default_rng(411)
def grid(d):return np.arange(round(sr*d))/sr
def cmd(args,data=None):
 a=sp.run(['ffmpeg','-hide_banner','-y']+args,input=data,capture_output=True,check=True)
 return a.stdout,a.stderr.decode()
def db(v):return 10**(v/20)
def peak(x):return max(np.abs(x).max(),1e-8)
def rms(x):return max(np.mean(x*x)**.5,1e-8)
def norm(x,v):return x*(db(v)/peak(x))
def source(filename,fx='anull'):
 return np.frombuffer(cmd(['-i',str(filename),'-af',fx,'-ac','1','-ar',str(sr),'-f','f32le','-'])[0],np.float32).astype(float)
def write(name,x):
 cmd(['-ar',str(sr),'-ac','2','-f','f32le','-i','-','-c:a','pcm_s24le',name+'.wav'],x.astype('f').tobytes())
def env(t,attack,decay):
 return np.minimum(t/attack,1)*exp(-t/decay)
def osc(t,f,phase=0):return sin(2*pi*t*f+phase)
def noise(t,f=18000):
 return np.interp(t,np.arange(int(f*t[-1])+2)/f,rng.normal(size=int(f*t[-1])+2))
vo,fx,mus=[np.zeros((N,2)) for _ in range(3)]
def put(bus,t,x,vol,pan=0):
 y=norm(x,vol);n=round(sr*t)
 if n>=N:return
 if n<0:y=y[-n:];n=0
 y=y[:N-n]
 if not len(y):return
 y[-min(len(y),375):]*=np.linspace(1,0,min(len(y),375))
 bus[n:n+len(y)]+=y[:,None]*np.sqrt([1-pan,1+pan])[None,:]
# ORBITAL • sound for the flight, the suit and the signal
def thump(t,f,v):
 u=grid(.411)
 p=2*pi*(f*u+1.94*(1-exp(-u*87)))
 put(fx,t,(np.tanh(1.7*sin(p))+.38*sin(2*p)+.24*sin(4*p))*env(u,.002,.081),v)
def bell(t,f,v,pan=0,dec=.122,bus=fx):
 u=grid(dec*5)
 p=osc(u,f,.84*osc(u,2.008*f)*exp(-u*51))
 x=p+.36*osc(u,2.004*f)+.19*osc(u,f*4.12)*exp(-u*13)+.18*osc(u,f*5.31)*exp(-u*28)
 put(bus,t,x*env(u,.0016,dec),v,pan)
def noiseBurst(t,d,v,pan,freq=14000):
 u=grid(d)
 n=noise(u,freq);n=n-.72*np.roll(n,3)
 put(fx,t,n*env(u,.00065,d*.127),v,pan)
def motor(t,d,f,end,v,pan):
 u=grid(d)
 p=np.cumsum(2*pi*np.interp(u,[0,d*.19,d*.66,d],[f*.57,f*1.1,f,end])/sr)
 x=np.tanh(sin(p)+.31*sin(p*3)+.21*sin(p*6)+.165*noise(u,6500))*(.71+.29*sin(p*.17))
 put(fx,t,x*np.sin(u*pi/d)**.43,v,pan)
def chirp(t,f,h,d,v):
 u=grid(d);p=2*pi/sr*np.cumsum(np.linspace(f,h,len(u)))
 put(fx,t,(sin(p)+.211*sin(2*p))*env(u,.004,d*.56),v)
def flyby(t,d,v,dir):
 u=grid(d)
 for q in [-1,1]:
  k=u/d-.5-q*dir*.112
  ph=2*pi/sr*np.cumsum(136-91*np.tanh(k*7.1))
  w=noise(u,2200)+.29*noise(u,9900)+.302*sin(ph)+.123*sin(ph*2.83)
  put(fx,t-d*.5,w*np.exp(-k*k*28)*np.sin(pi*u/d),v,.887*q)
F=69.29566
for j,(t,m) in enumerate(zip([.095,.528,.906,1.204,1.493],[12,7,3,10,0])):
 pan=(-1)**(j+1)*.243 if j<4 else 0
 if j:flyby(t-.061,.23,-18,(-1)**j)
 noiseBurst(t,.068,-14,pan)
 thump(t,[94,82,72,65,56][j],-11)
 bell(t+.004,F*6*2**(m/12),-18,pan,.097)
 for k in range(3):bell(t+.074+.023*k,F*12*2**((m+[0,7,12][k])/12),-29-k,-pan,.08)
flyby(2.027,.69,-14,-1)
chirp(2.37,177,867,.144,-23)
for j,t in enumerate([2.694,3.546,4.311,5.163]):
 thump(t,82-9*j,-12)
 noiseBurst(t,.13,-13,.24*(-1)**j)
 if j<3:
  bell(t+.032,F*[8,10.068,11.987][j],-22,0,.074)
  flyby([3.225,4.015,4.831][j],.423,-13,(-1)**j)
u=grid(2.55)
ph=np.cumsum(2*pi/sr*(50+u*14-13*osc(u,1.265)))
put(fx,2.464,(sin(ph)+.45*sin(2*ph)+.218*noise(u,1860))*np.sin(pi*u/2.55)**.551,-21)
chirp(5.176,146,43,.309,-15)
chirp(5.698,657,1107,.081,-18)
chirp(5.793,1386,976,.126,-17)
for j,hit in enumerate([5.946,6.136,6.343,6.554]):
 pan=(-1)**j*.57;motor(hit-.126,.183,171+40*j,616,-22,pan)
 thump(hit,127-j*15,-16)
 for i in range(4):noiseBurst(hit+.029*i,.046,-14-i,pan,10912)
flyby(6.517,1.174,-15,-1)
for q in [-1,1]:
 u=grid(1.026)
 x=noise(u,925)+.29*noise(u,9800)+.43*osc(u,84+24*u)
 put(fx,6.43,x*np.sin(pi*u/1.026)**.651,-20,.67*q)
for t in [7.238,8.011,8.703,9.369]:
 noiseBurst(t,.139,-13,0);thump(t,62,-14)
motor(7.866,.271,376,121,-22,-.381)
chirp(8.24,1090,1180,.061,-21)
chirp(8.358,1090,1180,.051,-21)
flyby(8.692,.339,-17,1)
bell(8.763,F*24,-17,.471,.166)
for j,t in enumerate([9.437,9.752,10.009]):
 thump(t,[51.92,61.73,69.29][j],-7)
 u=grid(.26);f=[103.83,123.47,138.59][j]
 put(fx,t,np.tanh(1.394*osc(u,f)+.311*osc(u,2*f))*env(u,.009,.079),-15)
flyby(10.301,.409,-16,1)
thump(10.386,86,-11)
for j,t in enumerate([10.564,10.694,10.824,10.954]):
 pan=(j-1.5)*.367
 noiseBurst(t,.087,-14,pan)
 thump(t,101-j*15,-14)
 bell(t,F*8*2**([0,3,7,12][j]/12),-18,pan,.127)
for i,t in enumerate([10.77,11.107,11.523,11.841]):
 for j in range(16):
  noiseBurst(t+.021+j*.017,.046,-21-j*.61,(-1)**i*.671)
  if j%4==0:bell(t+j*.029,F*16*2**(j/12),-27-j*.4,(-1)**i*.57,.098)
flyby(12.54,.324,-12,-1)
# Double-time arpeggiator. The kick drops out as the robot opens.
B=.395
def bass(t,f,v,d=.239):
 u=grid(d)
 phase=2*pi*(f*u+.194*(1-exp(-u*91)))
 x=np.tanh(1.12*sin(phase)+.61*sin(2*phase)+.29*sin(phase*3+.4)+.32*sin(4*phase)*exp(-u*16))
 put(mus,t,x*env(u,.006,d*.61),v)
def clap(t):
 u=grid(.211)
 x=noise(u,10300);x=x-.68*np.roll(x,2)
 y=.62*osc(u,186)*exp(-u*22)+x*(.478+.28*osc(u,75)*exp(-u*48))
 put(mus,t,y*env(u,.001,.057),-18)
def kick(t):
 u=grid(.247);p=2*pi*(51*u+1.69*(1-exp(-u*72)))
 put(mus,t,(np.tanh(1.31*sin(p))+.38*sin(p*2)+.184*noise(u)*exp(-u*184))*env(u,.001,.089),-14)
for i in range(28):
 t=1.493+B*i
 root,notes=[(0,[0,3,7,10,14]),(-4,[0,4,7,11,14]),(-2,[0,4,7,9,14]),(0,[0,3,7,10,14]),(-4,[0,4,7,11,14]),(-2,[0,4,7,9,14]),(0,[0,3,7,10,14])][i//4]
 f=F*2**(root/12)
 if i%4==0:
  for j,m in enumerate(notes):
   u=grid(1.64);v=f*2*2**(m/12)
   x=osc(u,v)+.58*osc(u,v*1.003)+.293*osc(u,v*2.009)+.142*osc(u,v*3.007)
   put(mus,t+.011*j,x*np.sin(pi*u/1.64)**.74,-32 if i==12 else -28,.526*(-1)**j)
 if 5.075<t<7.58 or 9.41<t<10.68:continue
 if i%2==0:kick(t)
 else:clap(t+.014)
 for j in range(2):
  u=grid(.127);a=noise(u,23000)
  put(mus,t+j*.201,(a-np.roll(a,1))*env(u,.001,.017+.012*j),-28+j,.41*(-1)**i)
  m=notes[[0,2,3,1,2,4,3,2][2*(i%4)+j]]
  bell(t+j*B/2,f*4*2**(m/12),-23-.91*j,.305*(-1)**j,.083,mus)
 if i%4!=3:bass(t+.012,f,-16,.293)
 if i%4 in [1,2,3]:bass(t+.211,f*([1,2,1.5,2][i%4]),-18,.152)
for t,notes in [(1.835,[12,15,19,24]),(6.564,[0,3,7,10,12,15,19,24]),(7.226,[19,15,12]),(11.624,[0,7,12,15,19,24])]:
 for j,m in enumerate(notes):
  bell(t+j*.071,F*4*2**(m/12),-21 if t>=10 else -24,.4*(-1)**j,.153,mus)
for t,l in [(.053,.102),(.071,.064),(.118,.047),(.1975,.071)]:
 n=int(t*sr)
 fx[n:]+=fx[:-n,::-1]*l
 mus[n:]+=mus[:-n,::-1]*(l*1.57)
if __name__=='__main__':
 mix=fx*.81+mus*1.35
 mix[-3600:]*=np.linspace(1,0,3600)[:,None]
 write('score',norm(mix,-1))
