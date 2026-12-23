import copy from './words.json'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
const W=+new URLSearchParams(location.search).get('w')||396,vertical=!location.search.includes('wide'),H=vertical?W*16/9:W*9/16,PI=Math.PI,tau=2*PI,{sin,cos,abs,exp,pow,sqrt}=Math
let seed=819, r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296), sat=x=>Math.min(1,Math.max(0,x)), mix=(a,b,t)=>a+(b-a)*t,S=x=>(x=sat(x),x*x*(3-2*x)),step=(t,a,b)=>S((t-a)/(b-a)),g=(t,c,b)=>exp(-(((t-c)/b)**2))
const V=(...a)=>new T.Vector3(...a),scene=new T.Scene(),cam=new T.PerspectiveCamera(39,W/H,.06,110),gl=new T.WebGLRenderer({powerPreference:'high-performance',preserveDrawingBuffer:true})
gl.setSize(W,H);document.body.appendChild(gl.domElement)

for(const [name,file] of [['Bold','inter'],['Title','Anton-Regular']])document.fonts.add(await new FontFace(name,'url('+window.bundledFonts[file]+')').load())
function obj(p,o,x=0,y=0,z=0){p.add(o);o.position.set(x,y,z);return o}
let group=(p,...v)=>obj(p,new T.Group(),...v),mesh=(p,m,geo,...v)=>obj(p,new T.Mesh(geo,m),...v),
box=(p,m,x,y,z,w,h,d,b=0,k=2)=>mesh(p,m,b?new RoundedBoxGeometry(w,h,d,k,b):new T.BoxGeometry(w,h,d),x,y,z),
cyl=(p,m,x,y,z,R,d,n=56,R2=R)=>{let o=mesh(p,m,new T.CylinderGeometry(R,R2,d,n),x,y,z);o.rotation.x=PI/2;return o},
ring=(p,m,x,y,z,R,b)=>mesh(p,m,new T.TorusGeometry(R,b,8,72),x,y,z),
wire=(p,m,a,b=.014)=>mesh(p,m,new T.TubeGeometry(new T.CatmullRomCurve3(a.map(v=>V(...v))),32,b,7,false)),
pbr=(color,roughness=.35,metalness=.1,map=null)=>new T.MeshStandardMaterial({color,roughness,metalness,map}),
unlit=(color,k=1)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(k)}),
light=(c,i,x,y,z)=>obj(scene,new T.DirectionalLight(c,i),x,y,z)
function bake(p){
 let dict=new Map()
 for(let o of [...p.children])if(o.isMesh&&!o.material.transparent){o.updateMatrix();let a=dict.get(o.material)||[];let geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geo.applyMatrix4(o.matrix);a.push(geo);dict.set(o.material,a);p.remove(o)}
 for(let [m,a] of dict)mesh(p,m,mergeGeometries(a))
}
function canvas(w,h,draw){let c=document.createElement('canvas');c.width=w;c.height=h;let a=c.getContext('2d');draw(a,w,h);let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
function decal(p,x,y,z,w,h,draw){
 let tex=canvas(1024,Math.max(64,Math.round(1024*h/w)),draw)
 return mesh(p,new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}),new T.PlaneGeometry(w,h),x,y,z)
}
function print(a,str,x,y,s,c='#eee9d9',font='Bold'){a.fillStyle=c;a.textAlign='center';a.textBaseline='middle';a.font=s+'px '+font;a.fillText(str,x,y)}
// studio lighting reflected in the enamel and the smoked glass
let data=new Float32Array(512*256*4)
for(let j=0;j<256;j++)for(let i=0;i<512;i++){
 let u=i/512,v=j/256,a=.07+.14*v,
 strip=(x,y,w,h,k)=>abs(u-x)<w&&abs(v-y)<h?k:0,
 top=strip(.68,.75,.115,.042,4)+strip(.83,.56,.016,.19,2)+strip(.3,.84,.21,.012,6)+strip(.78,.32,.045,.009,1.8),
 warm=strip(.43,.5,.022,.28,5)+strip(.18,.22,.21,.023,4),
 ice=strip(.08,.57,.058,.12,6)+strip(.62,.61,.006,.22,4)
 data.set([a+top+.93*warm+.28*ice,a+top+.12*warm+.56*ice,a*1.3+top*.98+warm*.49+ice,1],(512*j+i)*4)
}
let env=new T.DataTexture(data,512,256,T.RGBAFormat,T.FloatType);env.mapping=T.EquirectangularReflectionMapping;env.needsUpdate=true
scene.environment=new T.PMREMGenerator(gl).fromEquirectangular(env).texture
scene.environmentIntensity=.68
const key=light(0xfff6fb,2.1,-4,6,3),fill=light(0xbbecff,.68,4,1,3),rim=light(0x9fe5ff,3.8,1,3,-4),kick=light(0xff1a89,2,-3,-4,-1)
scene.background=new T.Color(0x070b12);scene.fog=new T.FogExp2(0x0e1821,.035)
const paint=pbr(0xff500c,.235,.21), bezel=pbr(0x181a1d,.36,.25),rubber=pbr(0x07080b,.49,.01),silver=pbr(0xdad7cb,.28,.84),chrome=pbr(0xb9c2c8,.155,.94),steel=pbr(0x3c4045,.32,.77),graph=pbr(0x24282c,.32,.48),bone=pbr(0xffe6b8,.3,.2),black=unlit(0x040505),red=unlit(0xff3209,4),blue=unlit(0x8deaff,3),hot=unlit(0xff8134,3.4),copper=pbr(0xd06827,.24,.68)
function pile(p,proto,n){
 bake(proto);let batches=proto.children.map(o=>{let m=obj(p,new T.InstancedMesh(o.geometry,o.material,n));m.frustumCulled=false;return m})
 return (i,M)=>{for(let m of batches){if(i===null)m.instanceMatrix.needsUpdate=true;else m.setMatrixAt(i,M)}}
}
let cards=[],scr=new T.ShaderMaterial({
 uniforms:{card:{value:cards[0]},t:{value:0},ink:{value:V(1,.8,.55)},paper:{value:V()},gain:{value:1},glitch:{value:0},mode:{value:0},pulse:{value:0}},
 vertexShader:`varying vec2 v; varying vec3 eye,N;
 void main(){v=uv;vec4 p=modelViewMatrix*vec4(position,1.);eye=-p.xyz;N=normalMatrix*normal;gl_Position=projectionMatrix*p;}`,
 fragmentShader:`varying vec2 v;varying vec3 eye,N;uniform float t,gain,glitch,mode,pulse;
 uniform sampler2D card;uniform vec3 ink,paper;
 float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 void main(){
 vec2 u=(v-.5)*2.;float a=dot(u,u);
 float mask=1.-smoothstep(.963,1.,pow(pow(abs(u.x),4.)+pow(abs(u.y),4.),.25));
 vec2 st=(v-.5)*(.958+.057*a)+.5;
 float tick=floor(t*53.),noise=hash(floor(st*vec2(650.,420.))+tick);
 float band=hash(vec2(floor(st.y*19.),tick));
 st.x+=glitch*(step(.61,band)*(band-.77)*.42+(noise-.5)*.021);
 float shift=.0015+glitch*.014;
 vec3 c=vec3(texture2D(card,st+vec2(shift,0.)).r,texture2D(card,st).r,texture2D(card,st-vec2(shift,0.)).r);
 if(mode==12.){
 float wave=.203+.084*sin(st.x*40.+t*35.)*sin(st.x*16.-t*19.)*(.35+pulse);
 c+=vec3(1.-smoothstep(.006,.011,abs(st.y-wave)))*step(abs(u.x),.74);
 }
 vec3 rgb=mix(paper,ink,c);
 if(mode==14.&&st.y>.66)rgb=mix(paper,vec3(1.32,1.23,.99),c);
 rgb+=ink*(.008*(1.-.52*a)+.002*noise);
 rgb=mix(rgb,vec3(.12,.22,.26)*noise*2.7,glitch*.61);
 float scan=sin(st.y*1024.*1.07)*.128*(1.-smoothstep(.002,.005,fwidth(st.y)));
 rgb*=mask*(1.+scan+.04*noise+.046*sin(st.y*16.+t*14.))*(1.04-.30*a)*gain;
 vec3 ref=reflect(-normalize(eye),normalize(N));float soft=smoothstep(.35,.65,ref.y)*smoothstep(.9,.48,abs(ref.x+.22));
 float edge=pow(1.-max(0.,dot(normalize(N),normalize(eye))),3.);
 rgb+=vec3(.007,.012,.018)+vec3(.10,.105,.15)*(soft+edge*1.5)
 +vec3(.37,.54,.67)*smoothstep(.036,.0,abs(ref.x-.82))*smoothstep(-.36,.51,ref.y)
 +vec3(.3,.04,.109)*smoothstep(.038,.0,abs(ref.y+.84));
 gl_FragColor=vec4(rgb,1.);}`
})
let glass=new T.PlaneGeometry(2.954,2.426,80,68),pos=glass.attributes.position
for(let i=0;i<pos.count;i++){
 let x=pos.getX(i),y=pos.getY(i),u=x/1.477,v=y/1.213,l=(u**4+v**4)**.25
 pos.setZ(i,.186-.106*u*u-.088*v*v-.037*step(l,.91,1.04))
}
glass.computeVertexNormals()
const ball=(p,m,x,y,z,R,n=24)=>mesh(p,m,new T.SphereGeometry(R,n,n/2),x,y,z)
function plane(p,m,x,y,z,w,h){return mesh(p,m,new T.PlaneGeometry(w,h),x,y,z)}
function star(p,m,x,y,z,R,n=5,k=.51){
 let shape=new T.Shape()
 for(let j=0;j<=2*n;j++){let a=j*PI/n,rad=j%2?R*k:R;shape[j?'lineTo':'moveTo'](rad*sin(a),rad*cos(a))}
 return mesh(p,m,new T.ExtrudeGeometry(shape,{depth:.02,bevelSegments:2,bevelThickness:R*.03,bevelSize:R*.03}),x,y,z)
}
function ink(a,s,x,y,w,h,c='white',font='Title'){
 a.save();a.font='320px '+font;let e=a.measureText(s)
 a.translate(x,y);a.scale(w/(e.actualBoundingBoxLeft+e.actualBoundingBoxRight),h/(e.actualBoundingBoxAscent+e.actualBoundingBoxDescent));a.fillStyle=c
 a.fillText(s,(e.actualBoundingBoxLeft-e.actualBoundingBoxRight)*.5,(e.actualBoundingBoxAscent-e.actualBoundingBoxDescent)*.5);a.restore()
}
const halo=canvas(128,128,(a,w,h)=>{
 let k=a.createRadialGradient(64,64,0,64,64,64);[1,.51,.21,.09,.04,.015,0].forEach((v,j)=>k.addColorStop(j/6,'rgba(255,255,255,'+v+')'));a.fillStyle=k;a.fillRect(0,0,w,h)
})
function glow(p,c,x,y,z,w,h=w,k=.5){
 let s=obj(p,new T.Sprite(new T.SpriteMaterial({map:halo,color:c,depthWrite:false,transparent:true,opacity:k,blending:T.AdditiveBlending})),x,y,z);s.scale.set(w,h,1);return s
}
const dummy=new T.Object3D()
const words=[...copy.hook,...copy.questions,...copy.win,copy.action,...copy.keyword,'eyes','wink','smile','</>','!','★']
const texts=[0xd9ff2a,0xfffcf8,0xfff3fc,0x68faff,0xd3ff16,0xfcfaff,0xcaff13,0x5bfcff,0xff1762,0xeaff39,0xe1ffff,0xe9ff56,0xff58cb,0xf6fffe,0xd3ff3a,0xf9fcff,0xff81d6,0x55fafa,0xccff13,0xcaff0e,0xd0ff10,0x52eeff,0xfefdff,0xd8ff00]
words.forEach((s,i)=>cards.push(canvas(1280,1024,(a,w,h)=>{
 a.fillStyle='#fff'
 if(i>=18&&i<=20){
 for(let q of [-1,1]){
 let x=640+q*211
 a.strokeStyle='white';a.lineCap='round';a.lineWidth=83
 if(i===20){a.beginPath();a.arc(x,500,91,PI,tau);a.stroke()}
 else if(q===1&&i===19){a.beginPath();a.moveTo(x-89,448);a.lineTo(x+89,441);a.stroke()}
 else {a.beginPath();a.roundRect(x-82,267,164,335,81);a.fill()}
 }
 a.beginPath();a.arc(640,568,i===20?156:109,.16,PI-.16);a.lineWidth=43;a.stroke()
 return
 }
 if(s.includes('|')){
 let [l,b]=s.split('|')
 ink(a,l,640,311,i===9?585:789,287);ink(a,b,640,682,i===5?1033:890,336)
 }else ink(a,s,640,i===12?433:512,[853,1024,891,541,955,0,1051,1086,981,0,1032,942,986,1064][i]|| (i===21?795:561),[618,538,608,636,588,0,416,380,591,0,462,538,442,399][i]||638)
 if(i<14&&i!==1&&i!==5&&i!==9){
 for(let q of [-1,1])for(let n of [-1,1]){
 let x=640+q*503,y=512+n*332
 a.beginPath();a.moveTo(x,y-n*61);a.lineTo(x,y);a.lineTo(x-q*68,y);a.strokeStyle='white';a.lineWidth=6;a.stroke()
 }
 for(let j=0;j<7;j++)a.fillRect(587+j*19,860,11,15)
 }
})))
function signal(f,i,t,gain=1,glitch=0){
 f.t.value=t;f.mode.value=i;f.card.value=cards[i];f.gain.value=gain;f.ink.value=new T.Color(texts[i]).multiplyScalar(1.46);f.glitch.value=glitch
 f.paper.value.set(.001,.002,.006)
 if(i===8){f.paper.value.set(1.25,.003,.085);f.ink.value.set(.001,.003,.009)}
}
const lime=pbr(0xc0ff02,.218,.14),ocean=pbr(0x163eff,.21,.23),rose=pbr(0xff2488,.209,.31),frost=pbr(0xe3f6ff,.257,.35),violet=pbr(0x743aff,.216,.23),night=pbr(0x111335,.3,.22),navy=pbr(0x030615,.28,.31),mint=unlit(0xcaff02,3),pink=unlit(0xff0683,3.8),ion=unlit(0x2866ff,4),ice=unlit(0xacffff,4),pal=[ocean,lime,rose,frost,violet]
function dial(p,x,y,z,R,m,angle){
 cyl(p,rubber,x,y,z,R,.13,40)
 ring(p,chrome,x,y,z+.064,R*.91,.027)
 cyl(p,silver,x,y,z+.149,R*.775,.164,44)
 cyl(p,graph,x,y,z+.243,R*.694,.031,44)
 for(let i=0;i<24;i++){
 let a=tau*i/24
 box(p,steel,x+.774*R*sin(a),y+.774*R*cos(a),z+.143,.013,.014,.134).rotation.z=-a
 }
 box(p,m,x,y,z+.272,R*.318,R*1.193,.046,.017).rotation.z=angle
}
function tvSet(p,id){
 const o=group(p),b=group(o),f=scr.clone(),m=pal[id],foot=[-1.6,-1.993,-2,-1.61,-1.59][id],side=id===0||id===4,offset=side?.376:0
 let w=[4.26,3.59,4.14,4.83,4.272][id],depth=id===2?3.04:2.49,h=[3.208,3.693,3.67,3.173,3.189][id]
 let Y=id===1?-.264:0,round=[.463,.25,1.44,.163,.332][id]
 box(b,m,offset,Y,1.2-depth/2,w,h,depth,round,8)
 if(id===2){
 let o=ball(b,rose,0,.026, -.508,1.929,64);o.scale.set(1.237,1.067,.975)
 for(let y of [-1.77,-1.92,-2.015]){
 cyl(b,y===-1.92?rose:chrome,0,y,-.066,y===-2.015?1.02:.72,.168,48,y===-2.015?1.27:.882).rotation.x=0
 }
 ring(b,chrome,0,.043,-.313,2.397,.051).scale.y=.867
 ring(b,rose,0,1.955,-.213,.846,.068).rotation.y=-.213
 }else{
 box(b,rubber,offset,Y,-.003,w-.018,h-.014,.113,.052)
 box(b,m,offset,Y,.56,w+.011,h+.01,1.202,round,5)
 for(let q of [-1,1]){
 for(let j=0;j<10;j++)box(b,navy,offset+q*w/2,Y,-1.022+.086*j,.023,1.475,.045,.009,1)
 for(let j=0;j<11;j++)box(b,navy,offset+q*(.17+.092*j),Y+h/2,-.63,.045,.018,.621,.006,1)
 box(b,rubber,offset+q*w*.319,foot,-.228,.511,.24,1.189,.081)
 }
 box(b,graph,offset,Y,-1.312,2.72,1.947,.266,.132)
 for(let j=0;j<18;j++)box(b,navy,offset+(j-8.5)*.136,.334,-1.455,.087,.766,.041)
 box(b,chrome,offset,-.519,-1.46,1.483,.389,.036)
 decal(b,offset,-.52,-1.491,1.4,.31,(a,w,h)=>ink(a,'O R B I T   /   0'+(id+1),w/2,h/2,w*.93,h*.8,'#111')).rotation.y=PI
 }
 for(let [j,col] of [id===2?rose:chrome,night,id===2?frost:steel,black].entries()){
 let wd=3.494-.126*j,ht=2.996-.131*j
 box(b,col,0,0,1.08+.076*j,wd,ht,.31,.154,6)
 }
 mesh(o,f,glass,0,0,1.438)
 if(side){
 let x=2.013
 box(b,id?navy:night,x,0,1.153,.654,2.839,.217,.093)
 if(id===0){
 for(let j=0;j<2;j++)dial(b,x,.962-j*.713,1.27,.308,j?lime:frost,.31-j*.97)
 for(let j=0;j<14;j++)box(b,steel,x,-.191-.072*j,1.287,.539,.031,.044,.014,1)
 }else{
 dial(b,x,.831,1.246,.322,lime,-.75)
 for(let k=0;k<3;k++){
 box(b,graph,x+(k-1)*.178,.024,1.284,.134,.69,.067,.03)
 box(b,k===1?lime:frost,x+(k-1)*.178,.178-.147*k,1.335,.156,.095,.134,.021)
 }
 for(let j=0;j<8;j++)box(b,silver,x,-.505-.085*j,1.281,.456,.023,.047,.01,1)
 }
 ball(b,mint,x,-1.293,1.287,.053)
 }
 if(id===1){
 for(let q of [-1,1]){
 box(b,steel,q*1.169,1.796,-.314,.14,.604,.203,.061)
 dial(b,1.366*q,-1.74,1.15,.202,rose,.62*q)
 }
 box(b,navy,0,2.08,-.314,2.489,.201,.341,.1)
 box(b,graph,0,-1.724,1.189,2.099,.384,.168,.08)
 for(let j=0;j<10;j++) box(b,j<2?rose:silver,-.858+j*.191,-1.719,1.302,.136,.231,.148,.023)
 }
 for(let q of [-1,1]){
 if(id===2){
 for(let k=0;k<4;k++)box(b,k===0?pink:chrome,q*1.899,.31-k*.19,.973,.182,.092,.183,.043)
 }
 if(id===3){
 box(b,night,2.048*q,0,1.183,.584,2.896,.262,.111)
 for(let j=0;j<26;j++)box(b,silver,q*2.045,.866-.085*j,1.325,.476,.031,.047,.014,1)
 for(let j=0;j<3;j++) box(b,[ocean,rose,lime][j],2.04*q,1.305-j*.131,1.319,.434,.084,.085,.023)
 wire(b,chrome,[[q*2.38,-1.06,.87],[q*2.61,-1.06,.87],[q*2.61,1.06,.87],[q*2.38,1.06,.87]],.084)
 }
 if((id===0||id===4)||id===1&&q===-1){
 let a=group(o,offset+q*(id===1?1.477:.619),h/2+Y,-.263)
 ball(a,graph,0,0,0,.159);a.rotation.z=-q*(id===0?.717:.42)
 for(let j=0;j<3;j++) cyl(a,j===1?steel:chrome,0,.21+.396*j,0,.044-.009*j,.409,16).rotation.x=0
 ball(a,id===1?rose:lime,0,1.24,0,.084);bake(a)
 }
 }
 decal(b,0,-1.39,1.408,1.074,.089,(a,w,h)=>ink(a,['S P E C T R A   5','V E C T O R','C O S M I C','S T E R E O','O R B I T   0 5'][id],w/2,h/2,w*.87,h*.87))
 bake(b)
 signal(f.uniforms,id,0)
 return {o,b,f:f.uniforms,id}
}
function view(eye,to,roll=0,fov=39,aspect=2.25){
 cam.position.copy(eye);cam.fov=vertical?2*Math.atan(Math.tan(fov*PI/360)*aspect)*180/PI:fov
 cam.up.set(0,1,0);cam.lookAt(to);cam.rotateZ(roll);return eye.distanceTo(to)
}
const pop=(dt,speed=25,d=10)=>dt<0?0:sin(dt*speed)*exp(-dt*d)
function place(o,i,x,y,z,a,b,c,s){
 dummy.position.set(x,y,z);dummy.rotation.set(a,b,c);dummy.scale.setScalar(Math.max(.0001,s));dummy.updateMatrix();o(i,dummy.matrix)
}
// Infinite star field, atmospheric limb and inclined ice rings.
const skyUniforms={clock:{value:0},planet:{value:V()},sun:{value:V()},tilt:{value:V()},radius:{value:.5}}
const dome=mesh(scene,new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:skyUniforms,
 vertexShader:`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec3 dir;
uniform vec3 planet,sun,tilt;
uniform float clock,radius;
float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.53;for(int i=0;i<6;i++){s+=a*n(p);p=mat2(1.63,1.21,-1.21,1.63)*p+5.;a*=.5;}return s;}
void main(){
 vec3 d=normalize(dir);vec2 uv=vec2(atan(d.x,-d.z),asin(d.y));
 vec2 p=vec2(2.4*mix(uv.x,d.x,smoothstep(1.42,3.1,abs(uv.x))),4.2*uv.y)+vec2(2.,2.);
 float h=fbm(p+fbm(p*1.73)),ridge=smoothstep(.15,.83,h+.14*sin(uv.x*3.1+uv.y*5.8));
 vec3 c=mix(vec3(.002,.003,.022),vec3(.035,.081,.394),ridge*ridge);
 c+=vec3(.31,.045,.36)*pow(ridge,6.)+vec3(.08,.023,.24)*smoothstep(.0,.7,-uv.y);
 for(int j=0;j<2;j++){
 vec2 grid=uv*(112.+124.*float(j));float t=hash(floor(grid));
 if(t>.965){float x=length(fract(grid)-.5);c+=vec3(.64,.74,1.)*exp(-x*x*185.)*(.44+pow(t,233.)*5.);}
 }
 vec3 center=normalize(planet),S=normalize(sun),A=normalize(tilt);
 float b=dot(d,center),R=radius,D=b*b+R*R-1.;
 float sdist=length(d-S);
 float depth=12.;
 if(D>0.&&b>0.){
 depth=b-sqrt(D);
 vec3 m=(d*depth-center)/R;float f=max(0.,dot(m,-d)),k=dot(A,m);
 vec2 a=vec2(atan(m.x,m.z)*2.+clock*.026,k*11.);
 float q=fbm(a),bands=k+q*.087+.018*fbm(a*3.);
 float sea=fbm(vec2(bands*19.,q*1.1));
 float thin=fbm(vec2(bands*119.,q*2.7));
 vec3 albedo=mix(vec3(.027,.043,.51),vec3(.382,.354,1.),smoothstep(.15,.67,sea));
 albedo=mix(albedo,vec3(1.,.51,.91),smoothstep(.57,.823,sea+.06*thin));
 albedo*=.56+.83*thin;
 vec3 L=normalize(S-center);
 float lit=dot(m,L);
 float stripe=-dot(m,A)/dot(L,A);
 float shad=length(m+stripe*L);
 float shadow=stripe>0.?.56*smoothstep(1.25,1.36,shad)*(1.-smoothstep(1.79,1.91,shad)):0.;
 c=albedo*(.033+1.41*smoothstep(-.28,.6,lit)*(1.-shadow));
 c+=vec3(.052,.15,.752)*pow(1.-f,2.)+vec3(.225,.689,1.24)*pow(1.-f,6.);
 }else if(b>0.){
 c+=vec3(.064,.217,.85)*(.82*exp(60.*D)+.23*exp(7.*D));
 c+=vec3(1.,.7,.98)*(.0029/max(.003,sdist)+.49*exp(-sdist*10.)+1.8*(1.-smoothstep(.03,.032,sdist)));
 c+=vec3(.21,.41,1.)*.2*exp(-abs(S.y-d.y)*150.-sdist*3.);
 }
 float l=dot(center,A)/dot(d,A);
 vec3 hit=(d*l-center)/R;
 float w=length(hit);
 if(l>0.&&l<depth&&w>1.22&&w<2.247){
 float gap=smoothstep(1.22,1.42,w)*(1.-smoothstep(1.94,1.966,w));
 float line=n(vec2(w*472.,.21)),wav=n(vec2(w*58.,.7));
 float alpha=(.53+.47*line)*gap;
 if(w>1.743&&w<1.787)alpha*=.13;
 if(w>1.99)alpha=(.7*exp(-abs(w-2.06)*168.)+.34*exp(-abs(w-2.13)*238.));
 vec3 r=mix(vec3(.175,.371,.999),vec3(1.37,.91,1.28),wav)*(.36+.79*line);
 vec3 L=normalize(S-center);float shadow=length(hit-L*max(0.,dot(-L,hit))*(-1.));
 c=mix(c,r*(.105+.895*smoothstep(.98,1.052,shadow)),alpha);
 }
 float dawn=smoothstep(6.7,8.52,clock)*(1.-smoothstep(10.27,11.3,clock));
 vec3 shifted=vec3(c.b*.16+c.r*.33,c.g*.5+c.b*.17,c.b*.943);
 c=mix(c,shifted,dawn)*mix(1.,.483,dawn);
 c+=vec3(.071,.327,.664)*dawn*exp(-abs(uv.y+.23)*26.);
 gl_FragColor=vec4(c,1.);
 }`}),new T.SphereGeometry(80,48,32))
dome.renderOrder=-10
function universe(t,x,y,size,slant,front,lightX,lightY){
 let s=skyUniforms
 s.clock.value=t;s.planet.value.set(x,y,-1);s.tilt.value.set(slant,1,front);s.sun.value.set(lightX,lightY,-1);s.radius.value=size
}
const dust=group(scene),stars=[]
for(let j=0;j<3;j++){
 let a=new T.BufferGeometry(),pts=[]
 for(let i=0;i<1520;i++)pts.push((r()-.5)*68,(r()-.5)*51,(r()-.5)*62)
 a.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 let mat=new T.PointsMaterial({color:[0xb6c9ff,0xffffee,0x71dfff][j],size:[.018,.037,.067][j],map:halo,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false})
 mat.color.multiplyScalar(3)
 stars.push(obj(dust,new T.Points(a,mat)))
}
function model(id){
 let p=new T.Group(),m=pal[id]
 box(p,m,0,0,0,3.376,2.695,2.091,id===2?.805:.305,2)
 box(p,navy,-.238,0,1.017,2.713,2.357,.3,.15,2)
 let f=new T.MeshBasicMaterial({map:cards[id%2===1?20:21],color:new T.Color(texts[id]).multiplyScalar(1.14)})
 plane(p,f,-.226,0,1.179,2.42,2.128)
 for(let q of [-1,1]){
 cyl(p,steel,1.315,q*.304+.414,1.139,.22,.209,12)
 cyl(p,silver,1.315,q*.304+.414,1.247,.167,.044,12)
 box(p,rubber,1.315,q*.304+.414,1.286,.048,.29,.034).rotation.z=q*.613
 box(p,chrome,.597*q,1.651,-.226,.042,.974,.042).rotation.z=-q*.72
 ball(p,m,.927*q,2.012,-.226,.091,10)
 for(let j=0;j<6;j++)box(p,rubber,1.688*q,0,-.673+.171*j,.01,1.29,.076)
 }
 for(let j=0;j<6;j++)box(p,bezel,1.316,-.429-.098*j,1.056,.459,.048,.014)
 for(let j=0;j<9;j++)box(p,graph,(j-4)*.231,.1,-1.05,.107,1.07,.017)
 return p
}
const satellites=group(scene),swarm=[]
for(let id=0;id<5;id++){
 let put=pile(satellites,model(id),24)
 for(let j=0;j<24;j++){
 let a=r()*tau,R=7+pow(r(),1.45)*23
 swarm.push({put,j,a,R,z:-10.5-r()*32,s:.146+r()*.704,b:r()*5.6,v:.25+r()*1.23})
 }
}
function orbit(t,intro){
 for(let {put,j,a,R,z,s,b,v} of swarm){
 let loop=step(t,12.447,12.703)
 let u=a+t*.32*v
 let spin=t+(12.7*-v+Math.round(12.7*v/tau)*tau)*loop/v
 u+=loop*(Math.round(12.7*.32*v/tau)*tau-12.7*.32*v)
 place(put,j,R*cos(u),R*sin(u)*.759,z+(intro?t*3.18:0),b+spin*v,b*.391-spin*v,u+.72*t+loop*(tau-.72*12.7),s*(intro?1:.75+.25*loop))
 if(j===23)put(null)
 }
}
const sparkle=canvas(256,256,(a,w,h)=>{
 for(let q=0;q<2;q++){
 a.save();a.translate(w/2,h/2);a.rotate(q*PI/2);a.scale(1,.044)
 let grad=a.createRadialGradient(0,0,0,0,0,128)
 grad.addColorStop(0,'#fff');grad.addColorStop(.33,'rgba(233,237,255,.92)');grad.addColorStop(1,'rgba(100,185,255,0)')
 a.fillStyle=grad;a.fillRect(-128,-128,256,256);a.restore()
 }
})
let gleams=[]
function gleam(o,x,y,z,t,size=1.415){
 let a=glow(o,0xaccaff,x,y,z,size*1.52,size*1.52,.42)
 let b=glow(o,0xdcfaff,x,y,z,size,size,2.4);b.material.map=sparkle
 gleams.push({a,b,t,size})
}
const fleet=group(scene),crew=Array.from({length:5},(_,i)=>tvSet(fleet,i))
function flight(t){
 orbit(t,true)
 universe(t,.209-.074*t,-.12,.407,-.473,.294,-.371,.17)
 const land=[.052,.517,.913,1.191,1.47],form=step(t,1.65,2.022),dive=pow(sat((t-2.192)/.351),2.1)
 let pan=1.13*sin(t*5.87+.34),rise=.637*cos(t*5.37)
 for(let [i,{o,f}] of crew.entries()){
 let dt=t-land[i],q=i%2?-1:1,stay=i===4?0:step(t,land[i+1]-.177,land[i+1]+.049)
 let arrive=i===0?.139*sat(-dt/.156)**1.59:sat(-dt/.202)**1.44,bounce=pop(dt,28,12)
 let x=arrive*q*5.5+.173*sin(t*6.267)-.13*bounce,y=arrive*(i===0?1:i===3?5.3:-4.8)+bounce*.221,z=arrive*-1.09
 x=mix(x,-8.7+3.45*i,stay);y=mix(y,q*(3.28+.57*sin(4*t+i)),stay);z=mix(z,-6.84-i*.741,stay)
 let X=(i-2)*4.94-(i===0||i===4?.36:0),Y=(i%2?.542:-.458)+.186*sin(i+5*t),Z=.67*abs(i-2)-2
 if(vertical){
 X=[-2.88,2.443,-2.789,2.702,-.321][i];Y=[4.671,4.514,-.342,-.462,-5.411][i]+.16*sin(t*5+i);Z=i===4?1:-.603
 }
 o.position.set(mix(x,X,form),mix(y,Y,form),mix(z,Z,form))
 o.rotation.set(mix(.125*cos(t*5.3)+q*arrive*.74,.068*sin(t*4+i),form),mix(q*(-.296+1.376*dt)+arrive*q*.886-stay*q*dt*.61,-.028*X,form),mix(q*(.208-.769*dt)+q*arrive*.76+stay*(.26*i-.26),q*.064,form))
 signal(f,i,t,(1.026+.361*bounce)*(1-.59*stay*(1-form)),((i===0)?.029:.242)*g(dt,-.06,.029))
 }
 let to=V(.017,0,.78).lerp(V(0,0,-1),form)
 let eye=V(pan,rise,6.377+.52*sin(t*6.88)+(vertical?.636:.29)).lerp(V(1.02-3.39*(t-2),.89-.6*(t-2),vertical?13.412:22.36),form)
 let O=crew[4].o.localToWorld(V(-.291,.02,1.627))
 let k=step(t,2.158,2.53)
 to.lerp(O,k);eye.lerp(O.clone().add(V(-.056,.003,.11)),dive)
 let d=view(eye,to,.076*cos(7*t)*(1-form)+.013*form-.46*dive,39)
 return [d-.66*(1-form),.06*(1-dive)]
}
// The orbital relay. Each satellite pitches aside as the camera passes its antenna.
const relay=group(scene),beacons=[],hoops=[],shards=[]
const panel=canvas(1024,512,(a,w,h)=>{
 let k=a.createLinearGradient(0,0,w,h);k.addColorStop(0,'#000427');k.addColorStop(.63,'#302c9f');k.addColorStop(1,'#0e145a')
 a.fillStyle=k;a.fillRect(0,0,w,h)
 a.strokeStyle='#89baff'
 for(let i=0;i<8;i++)for(let j=0;j<4;j++){
 a.lineWidth=2;a.beginPath();a.roundRect(i*128+2,j*128+2,124,124,14);a.stroke()
 for(let n=0;n<10;n++){a.fillStyle='rgba(180,234,255,.25)';a.fillRect(i*128+n*11+16,j*128+5,1.5,118)}
 }
})
let solar=pbr(0xffffff,.29,.45,panel)
for(let i=0;i<3;i++){
 let pivot=group(relay),{o,f}=tvSet(pivot,[3,1,0][i]),m=[ice,mint,pink][i]
 let wings=[]
 for(let q of [-1,1]){
 let wing=group(pivot,2.073*q,0,-.394)
 cyl(wing,chrome,q*.45,0,0,.138,1.719).rotation.y=PI/2
 for(let j=0;j<2;j++){
 let x=q*(2.942+j*3.97)
 box(wing,chrome,x,0,0,3.98,2.512,.139,.043)
 box(wing,solar,x,0,.017,3.795,2.349,.147,.035)
 for(let t of [-1,1]){
 box(wing,m,x,t*1.257,0,3.71,.053,.106)
 box(wing,steel,x+1.86*q,t*1.23,0,.139,.227,.303)
 }
 }
 bake(wing);wings.push({wing,q})
 }
 beacons.push({pivot,f,wings})
}
const arch=group(relay)
for(let i=0;i<4;i++){
 let hoop=group(arch,0,0,-19.76*(i+1)),m=[pink,ice,mint,ion][i]
 for(let j=0;j<2;j++)ring(hoop,j?chrome:navy,0,0,j?-.61:0,7.83,j?.162:.46)
 for(let j=0;j<36;j++){
 let a=j*tau/36,q=j%3===0
 box(hoop,q?frost:steel,sin(a)*7.87,cos(a)*7.87,.137,1.31,q?1.179:.846,.916,.088,1).rotation.z=-a
 box(hoop,m,sin(a)*7.41,cos(a)*7.41,.626,q?1.19:.521,.12,.099).rotation.z=-a
 if(q)for(let k=0;k<4;k++){
 let R=7.65+k*.154
 box(hoop,graph,sin(a)*R,cos(a)*R,.61,.794,.084,.093).rotation.z=-a
 }
 }
 bake(hoop);hoops.push(hoop)
}
for(let j=0;j<2;j++){
 let p=new T.Group()
 for(let i=0;i<420;i++){
 let a=r()*tau,R=5.1+20*r(),s=.03+r()**3*.917
 mesh(p,j?steel:night,new T.DodecahedronGeometry(s,0),R*cos(a),R*sin(a),-r()*93).rotation.set(r()*tau,r()*tau,r()*tau)
 }
 bake(p);relay.add(p)
}

for(let i=0;i<180;i++){
 let a=r()*tau,R=4.2+14*r(),s=.011+r()*.031
 box(arch,[pink,ice,ion][i%3],R*cos(a),R*sin(a),-r()*84,s,s,r()*1.82+.48)
}
bake(arch)
function slalom(t){
 const z=-(t-2.529)*24,x=1.44*sin((t-2.49)*4.03),y=1.12*cos((t-2.579)*3.95)
 let eye=V(x,y,z),to=V(x*.27,y*.31,z-8)
 universe(t,-.46+(t-2.53)*.19,-.49,.572,.148,-.061,.181,.14)
 scene.fog.color.set(0x161858);scene.fog.density=.027
 let focus=9,bank=.42*cos((t-2.626)*4.01)
 for(let [i,{pivot,f,wings}] of beacons.entries()){
 let c=[2.979,3.77,4.561][i],d=t-c,q=i%2?-1:1
 let away=step(d,.161,.406),inward=1-step(d,-.52,-.122)
 let dist=6.461-3.603*d+33*Math.max(0,-d-.09)**1.39+inward*1.03-21.4*Math.max(0,d-.129)+ (vertical?.899:0)
 pivot.position.set(.66*x+q*(inward*3.87+away*8.15)-.125,.61*y+q*(-inward*2.26+away*4.32),z-dist)
 pivot.rotation.set(.16*sin(t*4.8)-away*2, -.16*q+q*(inward*1.1-.857*away)+.26*sin(d*5.13),bank*.39+q*(away*1.2-.058-.34*inward))
 pivot.visible=d<.63&&d>-.96
 for(let {wing,q:k} of wings){wing.rotation.x=k*.64*sin(d*5);wing.rotation.y=k*(.294+.32*cos(t*5))}
 signal(f,i+5,t,1+.32*g(d,-.19,.079),.382*g(d,-.249,.055))
 if(abs(d)<.392){focus=Math.max(3.21,dist-1.42);to.lerp(V(pivot.position.x-q*away*8.15,pivot.position.y-q*away*4.32,z-Math.max(4,dist-1)),step(d,-.43,-.21)*(1-step(d,.092,.333)))}
 }
 for(let [i,o] of hoops.entries())o.rotation.z=t*(i%2?.28:-.36)
 let cut=step(t,4.87,5.151)
 view(eye,to,bank*(1-cut)-cut*.146,44+4*cos(t*7.7))
 return [focus,.059]
}
// Unit 05. Four folding limbs, twin verniers and modular tools.
const space=group(scene),unit=group(space),suit=group(unit),droid=tvSet(unit,4),chest=group(suit),arms=[],jets=[],boots=[]
let gold=pbr(0xffaf42,.18,.86),ceramic=pbr(0xfbfbff,.23,.18),visor=pbr(0x07377f,.125,.86)
function axial(p,m,x,y,z,R,d,R2=R){let o=cyl(p,m,x,y,z,R,d,48,R2);o.rotation.x=0;return o}
axial(chest,navy,0,-1.62,0,.848,.672)
for(let j=0;j<4;j++)axial(chest,j===1?mint:chrome,0,-1.644-j*.103,0,.879,.059)
box(chest,navy,0,-2.882,0,2.512,2.259,1.951,.538,5)
box(chest,ceramic,0,-2.722,0,2.679,1.716,2.061,.511,6)
box(chest,violet,0,-3.68,0,2.304,.79,1.84,.319,4)
box(chest,navy,0,-2.69,.955,1.868,1.363,.294,.147,4)
box(chest,chrome,0,-2.72,1.022,1.75,1.258,.23,.114,4)
box(chest,navy,0,-2.72,1.086,1.659,1.177,.197,.095)
decal(chest,0,-2.648,1.191,1.458,.788,(a,w,h)=>ink(a,'</>',w/2,h/2,.854*w,.882*h,'#dbff25','Bold'))
for(let j=0;j<9;j++)box(chest,[ice,ice,ice,ice,ice,mint,mint,pink,pink][j],-.528+j*.132,-3.118,1.208,.091,.064,.043)
box(chest,graph,0,-2.87,-1.131,2.408,1.891,1.286,.24)
box(chest,ceramic,0,-2.87,-1.529,2.051,1.692,.736,.254)
box(chest,navy,0,-2.788,-1.783,1.667,1.295,.33,.138)
for(let j=0;j<7;j++)box(chest,steel,0,-2.331-j*.151,-1.963,1.421,.089,.129,.033)
bake(chest)
function engine(p,x,y,z,sz){
 let b=group(p,x,y,z);b.scale.setScalar(sz)
 for(let [m,Y,R,D,B] of [[chrome,0,.621,.42,.623],[navy,-.234,.59,.22,.59],[steel,-.476,.433,.53,.631],[violet,-.768,.641,.156,.651],[ion,-.861,.596,.059,.601],[ice,-.894,.463,.045,.501]])axial(b,m,0,Y,0,R,D,B)
 for(let j=0;j<14;j++){
 let a=j*tau/14
 box(b,graph,.535*sin(a),-.497,.535*cos(a),.093,.486,.099).rotation.set(-.303,a,0,'YXZ')
 }
 bake(b)
 let plume=group(b,0,-.887,0)
 let mat=new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
 uniforms:{t:{value:0}},vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec2 v;uniform float t;void main(){
 float a=.86+.14*sin(42.*v.y+t*92.+2.7*sin(v.x*50.26));
 vec3 c=mix(vec3(.21,.036,1.),vec3(.058,.54,1.96),v.y)+vec3(1.,1.,1.)*pow(v.y,5.);
 gl_FragColor=vec4(c*a*v.y*v.y,1.);}`})
 mesh(plume,mat,new T.CylinderGeometry(.445,.041,3.8,28,1,true),0,-1.9,0)
 glow(plume,0x3788ff,0,-.214,0,3.898,3.898,1.72)
 jets.push({plume,mat})
}
function makeLens(p){
 let b=group(p)
 for(let [m,z,R,d] of [[navy,0,1.043,.741],[steel,.228,1.073,.283],[chrome,.361,1.075,.064],[rubber,.458,.977,.194],[lime,.566,.961,.06],[graph,.69,.932,.213],[silver,.815,.971,.064],[navy,.868,.942,.066],[visor,.913,.744,.077]]){
 cyl(b,m,0,0,z,R,d,84)
 }
 for(let j=0;j<72;j++){
 let a=j*tau/72
 box(b,j%6?steel:ceramic,1.051*sin(a),1.051*cos(a),.21,.038,.06,.221).rotation.z=-a
 box(b,j%9?silver:mint,.849*sin(a),.849*cos(a),.921,.014,.078,.024).rotation.z=-a
 }
 let cap=ball(b,visor,0,0,.915,.731,64);cap.scale.z=.224
 for(let j=0;j<6;j++)ring(b,[steel,ion,navy,chrome,steel,navy][j],0,0,.932+.022*j,.747-.076*j,.013)
 cyl(b,black,0,0,1.076,.297,.013)
 ring(b,ion,0,0,1.072,.314,.016)
 decal(b,0,.211,1.132,.621,.651,(a,w,h)=>{
 let k=a.createLinearGradient(0,0,w,h);k.addColorStop(0,'rgba(255,255,255,.82)');k.addColorStop(1,'rgba(63,147,255,0)')
 a.fillStyle=k;a.beginPath();a.ellipse(w*.32,h*.346,.137*w,.212*h,.547,0,tau);a.fill()
 })
 bake(b)
}
function makeLamp(p){
 let b=group(p)
 cyl(b,navy,0,0,0,1.01,1.246,56,.808)
 for(let j=0;j<6;j++)ring(b,j===4?lime:steel,0,0,.599-j*.17,1.032-j*.027,.059)
 cyl(b,chrome,0,0,.686,.999,.147)
 cyl(b,ceramic,0,0,.77,.909,.15)
 for(let j=0;j<15;j++)ring(b,ice,0,0,.87,.876-.056*j,.021)
 for(let q=0;q<4;q++){
 let a=tau*q/4
 box(b,graph,sin(a)*1.201,cos(a)*1.201,1.05,1.557,.116,.967,.046).rotation.set(.591,0,-a,'ZXY')
 }
 glow(b,0xd4eaff,0,0,1.463,6.65,6.65,1.36)
 glow(b,0xe5ff87,0,0,1.469,10,.298,.99)
 bake(b)
}
function makeSpeaker(p){
 let drum=group(p),cone=group(p)
 cyl(drum,navy,0,0,.043,1.31,1.19,64,.915)
 for(let j=0;j<4;j++)ring(drum,j===3?pink:silver,0,0,.331+j*.111,1.212+.024*j,.038)
 cyl(drum,rubber,0,0,.654,1.253,.138)
 for(let i=0;i<12;i++){
 let a=tau*i/12;cyl(drum,silver,1.169*cos(a),1.169*sin(a),.716,.047,.03,6)
 }
 ring(drum,graph,0,0,.72,1.009,.12)
 let o=mesh(cone,steel,new T.CylinderGeometry(.429,.975,.371,64,1,true),0,0,.663)
 o.rotation.x=-PI/2;o.material.side=T.DoubleSide
 for(let i=0;i<10;i++)ring(cone,navy,0,0,.832-i*.035,.942-i*.052,.016)
 ball(cone,navy,0,0,.581,.443,48)
 ring(cone,mint,0,0,.671,.431,.027);bake(drum);bake(cone)
 return cone
}
for(let q of [-1,1]){
 let back=group(suit,1.556*q,-2.574,-1.142)
 axial(back,chrome,0,0,0,.636,1.772)
 axial(back,lime,0,.301,0,.667,.714)
 axial(back,navy,0,.824,0,.736,.254)
 ball(back,violet,0,.883,0,.653)
 axial(back,steel,0,-.356,0,.687,.332)
 bake(back);engine(back,0,-.681,0,1)
 let hip=group(suit,.692*q,-3.829,.041),knee=group(hip,0,-.96,.041),foot=group(knee,0,-.716,.208)
 ball(hip,navy,0,0,0,.478);axial(hip,ceramic,0,-.56,0,.537,.691,.456)
 ball(knee,steel,0,0,0,.495);box(knee,lime,0,0,.372,.761,.583,.457,.139)
 axial(knee,graph,0,-.349,0,.489,.485)
 box(foot,violet,0,0,.131,1.287,.926,1.862,.369,5)
 box(foot,rubber,0,-.391,.153,1.319,.337,1.93,.155,4)
 box(foot,ceramic,0,.009,.768,1.292,.739,.692,.297,5)
 for(let i=0;i<4;i++)box(foot,steel,0,-.565,-.524+i*.421,1.17,.094,.258)
 bake(foot);bake(knee);bake(hip)
 boots.push({q,hip,knee,foot})
 let shoulder=group(suit,1.312*q,-2.463,.098),elbow=group(suit),lever=group(suit),wrist=group(suit),tool=group(wrist),spkr=group(wrist),glove=group(wrist)
 ball(shoulder,navy,0,0,0,.586)
 cyl(shoulder,steel,0,0,.52,.33,1.1);cyl(shoulder,ceramic,0,0,.608,.464,.665)
 cyl(shoulder,violet,0,0,.887,.476,.197)
 ball(elbow,graph,0,0,0,.45);cyl(lever,steel,0,0,.478,.281,.98)
 for(let j=0;j<6;j++)cyl(lever,j%2?graph:chrome,0,0,.146+j*.085,.374,.071)
 cyl(lever,ceramic,0,0,.797,.53,.601,48,.396)
 cyl(lever,navy,0,0,1.059,.55,.204)
 cyl(lever,lime,0,0,1.169,.575,.105)
 box(glove,ceramic,0,.068,.084,1.166,1.06,1.063,.318,4)
 for(let j=0;j<4;j++){
 box(glove,frost,(j-1.5)*.303,.135,.55,.292,.85,.568,.14,4)
 box(glove,steel,(j-1.5)*.303,-.033,.812,.28,.05,.04,.019)
 }
 box(glove,ceramic,-q*.511,-.263,.396,.421,.516,.916,.208,4).rotation.z=q*.357
 for(let p of [glove,shoulder,lever,elbow])bake(p)
 if(q===-1)makeLens(tool);else makeLamp(tool)
 let cone=makeSpeaker(spkr)
 arms.push({q,shoulder,lever,elbow,wrist,tool,spkr,glove,cone})
}
const finale=group(space),last=[0,1,2,3].map(i=>tvSet(finale,i)),echoes=[],bursts=[]
for(let q of [-1,1])for(let i=0;i<4;i++){
 let m=unlit([0xd9ff06,0x842fff,0xff0689,0x8be4ff][i],2.08)
 m.transparent=true;m.depthWrite=false;m.blending=T.AdditiveBlending
 let o=ring(space,m,0,0,0,1,.024)
 echoes.push({o,m,q,i})
}
for(let j=0;j<4;j++){
 let p=group(space),m=[pink,ice,mint,ion][j]
 for(let i=0;i<58;i++){
 let a=tau*r(),R=.4+r()*.62
 let o=box(p,m,R*cos(a),R*sin(a),r()*.69,.006,.02+r()*.124,.01)
 o.rotation.z=a+PI/2
 }
 bake(p);bursts.push(p)
}
function joint(o,p){
 let offset=p.clone().sub(o.position)
 o.quaternion.setFromUnitVectors(V(0,0,1),offset.clone().normalize())
 o.scale.z=offset.length()/1.21
}
function astronaut(t){
 const zoom=step(t,5.542,6.21),flip=step(t,5.838,7.236),flight=step(t,6.495,7.201),arrival=step(t,6.947,7.479),shrink=step(t,7.59,8.063)
 const camIn=step(t,7.746,8.152)-step(t,8.508,8.841),lightIn=step(t,8.441,8.862)-step(t,9.118,9.492),bassIn=step(t,9.162,9.484)-step(t,10.089,10.42),cta=step(t,10.229,10.707)
 const toolActive=camIn+lightIn,cut=step(t,5.01,5.156),jolt=pop(t-5.155,34,14)
 const thud=[9.437,9.752,10.009].reduce((a,v)=>a+g(t,v,.068),0)
 const armOpen=step(t,5.923,6.463),start=step(t,5.731,6.122),fix=step(t,10.47,11.233),rejoin=step(t,12.282,12.709)
 const eyeTime=t<5.68?8:t<6.015?18:t<6.219?19:t<7.201?18:t<7.966?9:t<8.681?10:t<9.304?11:t<10.287?12:13
 let pulse=[5.68,6.02,7.19,7.97,8.681,9.304,10.32].reduce((a,b)=>a+g(t,b-.029,.037),0)
 signal(droid.f,eyeTime,t,1+.28*thud+g(t,5.19,.056)*.33,.54*pulse)
 droid.f.pulse.value=thud
 droid.o.position.set(-.244-.036*cos(5.589*t),.072*sin(t*8.46),0)
 droid.o.rotation.set(.053*sin(t*5)+.095*jolt,-.168*sin(t*5.721)*(1-.68*cta)-.159*jolt,.094*cos(t*5.68)*(1-.64*cta)+.201*jolt)
 let up=pop(t-6.092,16,6.5)
 let departure=step(t,12.411,12.79)
 unit.position.set(5*departure,9.3*departure,-8.841*departure)
 suit.scale.setScalar(Math.max(.005,start+.079*up));suit.position.y=-1.52*(1-start)-.293*up
 suit.rotation.set(.166*sin(4*t),.105*cos(4.3*t),.088*sin(5.7*t))
 let lean=pop(t-6.449,16,3)
 for(let {q,hip,knee,foot} of boots){
 hip.rotation.z=q*(.173+.164*armOpen+.109*sin(6*t+q)+lean*.183)
 hip.rotation.x=-.416+q*.478*sin(t*5.77)*(1-cta)+.12*lean+.69*cta
 knee.rotation.x=.417+.205*sin(5*t+q)
 foot.rotation.x=-.121+.233*cos(7*t+q)
 }
 for(let {plume,mat} of jets){
 let a=step(t,6.362,6.712)
 mat.uniforms.t.value=t
 plume.scale.y=a*(1+.116*sin(t*31)+.184*sin(t*15)+.132*lean)
 plume.visible=a>0
 }
 for(let {q,shoulder,elbow,lever,wrist,tool,spkr,glove,cone} of arms){
 let k=q===-1?camIn:lightIn,reach=k+bassIn
 let v=pop(t-6.19,13,3.8)*.672,hold=step(t,10.471,11.09)
 let p=V(q*(1.9+1.031*armOpen+v),-3.54+.246*sin(t*4.324+q)+v,.406)
 let target=V(q*(1.87+1.488*armOpen+v+.31*cos(t*5+q)),-3.897+armOpen*1.564+.38*sin(t*6+q)+v,1.441+.51*armOpen)
 p.lerp(V(2.236*q,-2.337,.762),reach)
 target.lerp(V(q*(vertical?.935:3.164),vertical?-2.826:-.521,1.741),k)
 target.lerp(V(q*(vertical?1.531:3.585),vertical?-2.645:-.666,1.54+thud*.445),bassIn)
 target.lerp(V((vertical?2.16:3.35)*q,-1.265,.966),hold)
 elbow.position.copy(p);lever.position.copy(p);wrist.position.copy(target)
 joint(shoulder,p);joint(lever,target)
 wrist.quaternion.copy(suit.quaternion).invert()
 wrist.rotateY(-q*(.2+.22*reach));wrist.rotateX(-.071);wrist.rotateZ(q*(.29*(1-reach)+.17*hold))
 tool.visible=k>.009;tool.scale.setScalar(k*1.17+.001);tool.rotation.set(0,q*1.7*(1-k),0)
 spkr.visible=bassIn>.009;spkr.scale.setScalar(bassIn*(vertical?.929:1.027)+.001)
 cone.position.z=thud*.176
 glove.visible=reach<.96;glove.scale.setScalar(Math.max(.01,1-reach))
 }
 for(let {o,m,q,i} of echoes){
 let u=sat((t-9.413-i*.19)/.58)
 o.visible=u>0&&u<1;o.position.set(q*(vertical?1.522:3.59),vertical?-2.601:-.646,1.783+2.363*u)
 o.scale.setScalar(.981+3.474*u);m.opacity=.56*(1-u)**1.41
 }
 for(let [i,{o,f}] of last.entries()){
 let k=t-10.564-i*.13,b=pop(k,19,7),a=step(k,-.317,0),q=i%2?-1:1
 let dx=vertical?[-1.705,1.41,-1.566,1.657][i]:(i-1.5)*3.002-(i===0?.261:.065)
 let dy=vertical?(i<2?-2.852:-5.721):-2.891+.111*cos(i+4*t)
 o.visible=k>-.321;o.scale.setScalar((vertical?.637:.613)*(1+.087*b-.436*(1-a)))
 o.position.set(dx+q*(1-a)*7.147,dy+.296*b-(1-a)*4,1.942+.497*b+abs(i-1.5)*.136-6.1*(1-a))
 o.rotation.set(.026+.056*sin(t*4.32+i)-1.21*(1-a),-dx*.059+q*(1-a)*2,q*(.068+.21*b+1.416*(1-a)))
 if(i!==0)o.position.addScaledVector(V(i*7.221,i>1?-8.97:1.123,-10.28),departure)
 signal(f,i===0&&t>12.613?0:14+i,t,1+.61*b,g(k,0,.044)*.42+(i===0?.72*g(t,12.614,.037):0))
 }
 for(let [i,p] of bursts.entries()){
 let u=sat((t-[10.77,11.107,11.523,11.841][i])/.786)
 p.visible=u>0&&u<1
 p.position.set((i%2?-1:1)*(vertical?4.7:8.719),i%3===0?(vertical?4.47:2.218):-4.593,-4.461-u*7)
 p.scale.setScalar((1-(1-u)**3)*5.69)
 p.rotation.z=u*.195
 for(let o of p.children){if(!o.userData.local){o.material=o.material.clone();o.material.transparent=true;o.material.depthWrite=false;o.userData.local=true} o.material.opacity=1-u**2}
 }
 let az=mix(-.246,.217,cut)+tau*flip+.134*sin(t*4.476)-.073*camIn-.25*lightIn-.141*cta-.253*bassIn
 let elev=-.056+.182*sin(t*4.45)*zoom*(1-.38*cta)+.217*sin(flip*tau)-.141*camIn+.123*lightIn
 let dist=12.11-7.916*cut+.538*jolt+.33*sin(t*7.9)+(vertical?1.554:.527)
 dist=mix(dist,vertical?11.819:14.851,zoom)
 dist-=1.1*sin(6*t)*zoom*(1-arrival)
 dist=mix(dist,vertical?6.814:6.472,arrival)
 dist+=shrink*(vertical?1.592:2.664)+bassIn*(vertical?1.347:2.936)-thud*.642
 dist-=2.377*g(t,10.323,.156)
 dist=mix(dist,(vertical?10.175:12.388)+1.01*fix+.358*cos(t*4.636),cta)
 let center=V((lightIn-camIn)*(vertical?.261:1.291),-.022-1.836*zoom*(1-arrival)-(vertical?1.024:.368)*toolActive-(vertical?1.024:.62)*bassIn-(vertical?2.419:1.118)*cta,.764+shrink*.573)
 let eye=V(sin(az)*cos(elev),sin(elev),cos(az)*cos(elev)).multiplyScalar(dist).add(center)
 let bank=.16*sin(t*4.953)*(1-.761*cta)+.389*sin(flip*tau)+.253*jolt+.087*thud
 if(rejoin>0){
 let target=last[0].o
 let r=step(t,12.393,12.696)
 target.rotation.y=mix(target.rotation.y,-.344,r)
 target.rotation.z=mix(target.rotation.z,.262,r)
 target.rotation.x=mix(target.rotation.x,.149,r)
 let a=target.position.clone(),s=target.scale.x
 center.lerp(a.clone().addScaledVector(V(-.115,0,.803),s),step(t,12.299,12.652))
 eye.lerp(a.addScaledVector(V(.272,.626,vertical?7.007:6.667),s),rejoin)
 bank=mix(bank,.076,rejoin)-.227*sin(PI*rejoin)
 }
 let D=view(eye,center,bank,39)
 scene.fog.color.set(0x191759);scene.fog.density=.019
 const fold=step(t,12.403,12.704)
 orbit(t,false)
 universe(t*(1-fold),mix(.59-.1*(t-5.1),.209,fold),mix(-.883+.072*(t-5.1),-.12,fold),mix(.638,.407,fold),mix(.218,-.473,fold),mix(-.122,.294,fold),mix(-.246,-.371,fold),mix(.063,.17,fold))
 if(fold>0){
 satellites.position.copy(last[0].o.position).add(V(-.072,-.015,.016)).multiplyScalar(fold)
 satellites.scale.setScalar(1-.387*fold)
 scene.fog.color.lerp(new T.Color(0x33197a),fold)
 scene.fog.density=.019/satellites.scale.x
 }
 return [D-.78+shrink*.516-.595*cta,.074+.05*cta]
}
function animate(t,dx,dy,jx,jy){
 key.intensity=2.57;fill.intensity=1.38;rim.color.set(0x9da6ff);rim.intensity=6.28;kick.intensity=2.39;scene.environmentIntensity=.85
 scene.fog.color.set(0x33197a);scene.fog.density=.019
 for(let {a,b,t:v,size} of gleams){
 let k=g(t,v,.092)
 a.visible=b.visible=k>.009
 a.scale.setScalar(size*k*1.8);b.scale.setScalar(size*k)
 b.material.rotation=(t-v)*3.563+.156
 }
 satellites.scale.setScalar(1);satellites.position.set(0,0,0)
 let loop=t>=12.688
 fleet.visible=t<2.521||loop
 relay.visible=t>=2.521&&t<5.021
 space.visible=t>=5.021&&!loop
 satellites.visible=!relay.visible
 dust.position.z=relay.visible?-(t-2.529)*24:0
 let [R,ap]=fleet.visible?flight(loop?t-12.7:t):relay.visible?slalom(t):astronaut(t)
 dome.position.copy(cam.position)
 cam.translateX(dx*ap);cam.translateY(dy*ap)
 cam.updateProjectionMatrix()
 let e=cam.projectionMatrix.elements,focus=Math.max(.15,R)
 e[8]+=-dx*ap*e[0]/focus+jx*2/W;e[9]+=-dy*ap*e[5]/focus+jy*2/H
 cam.updateMatrixWorld()
}
for(let [i,t] of [.18,.665,1.023,1.272,1.59].entries())gleam(crew[i].o,1.359*(i%2?-1:1),1.376,1.573,t)
gleam(crew[1].o,1.432,1.343,1.555,2.045)
gleam(crew[4].o,1.382,.974,1.614,2.171)
gleam(droid.o,1.288,1.333,1.556,5.844)
gleam(droid.o,-1.295,1.352,1.529,7.53)
gleam(arms[0].tool,.641,.46,1.04,8.35,1.177)
gleam(last[0].o,-1.303,1.33,1.54,11.353,2.467)
gleam(last[3].o,1.361,1.368,1.539,11.682,2.132)
gleam(last[0].o,1.359,1.376,1.573,12.611,1.901)
let rt=()=>new T.WebGLRenderTarget(W,H,{type:T.HalfFloatType}),raw=rt(),acc=rt(),
 bloom=new UnrealBloomPass(new T.Vector2(W*.6,H*.6),.067,.21,1.13),flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
function pass(body,tex,extra={}){
 let mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{img:{value:tex},k:{value:1}},vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`varying vec2 v;uniform sampler2D img;uniform float k;`+body,...extra})
 return new T.Mesh(new T.PlaneGeometry(2,2),mat)
}
raw.depthTexture=new T.DepthTexture(W,H,T.UnsignedIntType)
let add=pass(`
uniform sampler2D dp;uniform vec2 lens;uniform float rnd;
float depth(vec2 uv){return 6.6/(110.-109.94*texture2D(dp,uv).r);}
void main(){
 float z=depth(v);
 vec3 c=texture2D(img,v).rgb;
 float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))+rnd));
 vec2 p=vec2(cos(seed*6.28),sin(seed*6.28));
 float s=0.;
 for(int i=0;i<7;i++){
 float r=(float(i)+seed+.4)/7.4;r=.021+r*r*.77;
 vec2 d=lens*p*(r/z);
 float a=(z-depth(v+d))/r,b=(z-depth(v-d))/r;
 vec2 f=vec2(a,b);
 vec2 w=1.-smoothstep(vec2(.63),vec2(2.4),abs(f*r));
 vec2 t=f*inversesqrt(1.+f*f);
 s+=max(0.,dot(w,t)-.128);
 p=mat2(-.73737,.67549,-.67549,-.73737)*p;
 }
 float occ=max(.26,exp(-s*.282));
 c*=mix(occ,1.,smoothstep(.65,1.36,max(max(c.r,c.b),c.g)));
 gl_FragColor=vec4(k*c,1.);
}`,raw.texture,{transparent:true,blending:T.AdditiveBlending})
Object.assign(add.material.uniforms,{dp:{value:raw.depthTexture},lens:{value:new T.Vector2()},rnd:{value:0}})
let finish=pass(`
float noise(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
void main(){
 vec2 u=v-.5;float r=dot(u,u);
 vec2 p=u*(.982+.051*r)+.5,d=u*r*.003;
 vec3 c=vec3(texture2D(img,p+d).r,texture2D(img,p).g,texture2D(img,p-d).b);
 c=max(vec3(0.),c-.011)*(.942-1.44*r);
 c=c*(2.14*c+.089)/(c*(2.05*c+.65)+.199);
 c=pow(clamp(c,0.,1.),vec3(.4545));
 c=c*vec3(1.,.992,.974)+vec3(.015,.021,.032);
 float fl=.654*exp(-pow(abs((k-8.68)/.054),2.))+.18*exp(-pow(abs((k-5.167)/.038),2.))+.33*exp(-pow(abs((k-2.53)/.038),2.));
 c=mix(c,vec3(.93,.985,1.),fl);
 c+=.026*(noise(gl_FragCoord.xy+k*39.)-.5);
 gl_FragColor=vec4(c,1.);
}`,acc.texture)
gl.autoClear=false
window.frame=(t,n,video)=>{
 gl.setRenderTarget(acc);gl.clear()
 for(let i=0;i<n;i++){
 let h=(i+.5)/n-.5,a=i*2.39996+.61,l=n===1?0:sqrt((i+.5)/n)
 animate(t+h*((t<1.6||t>10.33||t>2.417&&t<2.6)?.009:.013),l*cos(a),l*sin(a),h,n===1?0:((i*.618+.5)%1)-.5)
 gl.setRenderTarget(raw);gl.clear();gl.render(scene,cam)
 add.material.uniforms.lens.value.set(cam.projectionMatrix.elements[0]*.5,cam.projectionMatrix.elements[5]*.5);add.material.uniforms.rnd.value=i*.618;gl.setRenderTarget(acc);add.material.uniforms.k.value=1/n;gl.render(add,flat)
 }
 bloom.render(gl,null,acc)
 gl.setRenderTarget(null);gl.clear();finish.material.uniforms.k.value=t;gl.render(finish,flat)
 if(video==='live')return
 return gl.domElement.toDataURL(video?'image/jpeg':'image/png',.993).split(',')[1]
}
window.ready=true;window.dispatchEvent(new Event('filmready'))
