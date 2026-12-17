// EXAMPLE overlap check from a trench film. Copy to <project>/tools/overlap_check.ts and swap the imports for your own
// collision, ground and prop-path modules. The structure is what matters: every frame, every actor's filtered pose
// (castLook, the motion the picture renders), feet on a floor, body outline against the solid set, props and debris paths.
// npx tsx tools/overlap_check.ts
import {castLook} from '../src/lookmotion';
import {grenadeAt,rookAt} from '../src/propPaths';
import {BOARD,SQ,ROOK1,G_HIT,T} from '../src/cues';
import {obstruction as obs} from '../src/trenchCollision';
import {camAt,DURATION,FPS,SHELL_T} from '../src/cues';
import {earth,inStep,STEP,walkingTop} from '../src/trenchGround';
import {intervals,floorBelow,obstruction} from '../src/trenchCollision';
import {fragments} from '../src/trenchEffects';

const bad=new Map<string,number[]>(),frames=Math.round(DURATION*FPS);
const issue=(label:string,f:number)=>{if(!bad.has(label))bad.set(label,[]);const list=bad.get(label)!;if(list[list.length-1]!==f)list.push(f);};
let samples=0;
for(let f=0;f<frames;f++){
  const t=f/FPS,cam=camAt(t).p;
  for(const a of castLook(t,cam)){   // v2: the filtered motion the picture actually renders
    samples++;const [x,y,z]=a.pos,deck=walkingTop(x,z,t>=SHELL_T,.027);
    if(a.ground){if(Math.abs(y-earth(x,z))>.012)issue(a.id+' / feet off the terrain',f);}
    else if(!a.air&&(deck===undefined||Math.abs(y-deck)>.012))issue(a.id+' / unsupported feet',f);
    if(a.air&&earth(x,z)>y+.02)issue(a.id+' / jump path under the ground',f);
    if(a.lie||a.ground)continue;   // fallen flat: the body lies along the boards (checked by eye); on open ground nothing to hit
    // The physical body is a narrow billboard. Sample its outline through the boots, torso and head.
    const yaw=Math.atan2(cam[0]-x,cam[2]-z),dx=Math.cos(yaw),dz=-Math.sin(yaw);
    for(const [lo,hi,width] of [[.018,.44,.12],[.44,1.16,.17],[1.16,1.78,.19]]){
      for(const s of [-1,-.5,0,.5,1]){
        const px=x+s*width*dx,pz=z+s*width*dz;
        if(earth(px,pz)>y+lo+.012)issue(a.id+' / earth',f);
        if(inStep(px,pz)&&STEP>y+lo+.012)issue(a.id+' / step riser',f);
        for(const solid of intervals(px,pz))if(solid.top>y+lo+.005&&solid.bottom<y+hi-.005)issue(a.id+' / '+solid.name,f);
      }
    }
  }
}
// v2: the 3D props. The grenade: its two ends against the solid set, except the instant it strikes the Lump's lip.
for(let f=0;f<frames;f++){
  const t=f/FPS,g=grenadeAt(t);if(!g)continue;
  if(Math.abs(t-G_HIT)<0.05)continue;
  const [x,y,z]=g.p,a=g.rot[2];
  for(const k of [-.13,.12,.22])if(obs(x-Math.sin(a)*k,y+Math.cos(a)*k,z,t>=SHELL_T))issue('grenade / inside the set',f);
}
// the sergeant's mitten (a 46 mm ball on the rook's crown) against the other pieces on the board, while it carries the rook
const pieceAt=(f:number,r:number)=>[BOARD[0]+(f-3.5)*SQ,BOARD[2]+(3.5-r)*SQ];
const OTHERS:[number,number,number][]=[[6,0,.0625],[5,1,.04],[6,1,.04],[7,2,.04],[3,2,.059],[0,1,.04],[5,2,.056],[6,7,.0625],[5,6,.04],[6,5,.04],[7,6,.04]];
for(let f=0;f<frames;f++){
  const t=f/FPS;if(Math.abs(t-T.moved)>1.5)continue;
  const r=rookAt(t);if(r===ROOK1&&t>T.chess+1)continue;
  const my=r[1]+.066+.03;
  for(const [pf,pr,h] of OTHERS){const [px,pz]=pieceAt(pf,pr);if(Math.hypot(r[0]-px,r[2]-pz)<.046+.016&&my-.045<BOARD[1]+h)issue('mitten / piece '+pf+','+pr,f);}
}
const paths=fragments();
for(const [i,p] of paths.entries()){
  const [x,y,z]=p.points[p.points.length-1],h=floorBelow(x,z,y+.001,p.lands>=SHELL_T);
  if(p.lands>=DURATION||Math.abs(y-p.radius-h)>.012)issue('fragment '+i+' / landing',Math.round(p.lands*FPS));
  for(let j=1;j<p.points.length-1;j++){
    const [px,py,pz]=p.points[j];
    if(obstruction(px,py,pz,p.at+j*p.dt>=SHELL_T))issue('fragment '+i+' / swept path',Math.floor((p.at+j*p.dt)*FPS));
  }
}
for(const [label,fs] of bad)console.error(label+' at frame '+fs[0]+'..'+fs[fs.length-1]+' ('+fs.length+' samples)');
console.log(frames+' frames, '+samples+' actor poses, '+paths.length+' fragment paths and landings. '+(bad.size?bad.size+' failures.':'CLEAN.'));
if(bad.size)process.exitCode=1;

