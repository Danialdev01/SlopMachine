import { ExplainerStage } from '/core/runtime/stage.js';
const film = window.FILM, sheet = film.mode === 'sheet';
const ink = '#101417', paper = '#ded9ca', red = '#dc593d';
const stage = new ExplainerStage({id:'film', title:film.title, captions:film.captions, bg:ink});
stage.start((t, st) => {
    const c = st.ctx, index = Math.max(0, film.shots.findLastIndex(s => s.start <= t));
    const shot = film.shots[index], u = (t-shot.start)/(shot.end-shot.start);
    const [place, actors, props, move] = sheet
        ? [shot.kind === 'set' ? shot.id : '', shot.kind === 'cast' ? [shot.id] : [], shot.kind === 'object' ? [shot.id] : [], '']
        : dossier.shots[index];
    const rect = (color,x,y,w,h) => { c.fillStyle=color; c.fillRect(x,y,w,h); };
    function oval(color,x,y,w,h) {
        c.fillStyle=color; c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); c.fill();
    }
    function portrait(id,x,y,scale) {
        const a = dossier.cast.find(v=>v.id===id);
        if (!a) return;
        c.save(); c.translate(x,y); c.scale(scale,scale);
        const hair = a.hair_color || ink, curls = a.hair==='curls';
        oval(ink,0,308,285,244); oval(a.coat||'#76888e',0,320,270,240);
        rect('#ad9680',-62,32,124,124);
        c.rotate(.034*Math.sin(t*2));
        oval(hair,0,-75,179,217);
        oval('#dbbea1',0,-42,151,191);
        if(curls) for(let j=0;j<19;j++) oval(hair,169*Math.cos(j*.24+2.56),192*Math.sin(j*.24+2.56)-70,44,48);
        else if(a.hair!=='bald') {
            c.save(); c.rotate(-.26); oval(hair,0,-222,170,72); c.restore();
        }
        if(a.hat && a.hat!=='none') rect(a.hat_color||ink,-190,-262,380,73);
        for(const side of [-1,1]) {
            oval(ink,side*61,-41,10,13);
            rect(ink,side*61-29,-79,58,6);
        }
        if(a.glasses && a.glasses!=='none') {
            c.strokeStyle=ink; c.lineWidth=7;
            for(const x of [-111,11]) c.strokeRect(x,-70,100,62);
            rect(ink,-11,-49,22,6);
        }
        rect('#785647',-32,66,64,5);
        c.globalAlpha=.34; rect(ink,0,-310,290,845);
        c.restore();
    }
    function object(id,x,y,scale) {
        const parts = dossier.objects.find(o=>o.id===id)?.parts || [];
        const dim = (p,i) => Math.max(.01, p.size[i] ?? p.size[0]);
        const radius = Math.max(.1,...parts.map(p=>Math.abs(p.at[0])+dim(p,0)/2));
        const top = Math.max(.1,...parts.map(p=>p.at[1]+dim(p,1)/2));
        c.save(); c.translate(x,y); const k=scale/Math.max(radius*2,top); c.scale(k,k);
        for(const p of parts) {
            const w=dim(p,0), h=dim(p,1);
            c.save(); c.translate(p.at[0],top/2-p.at[1]); c.rotate(-(p.turn?.[2]||0)*Math.PI/180);
            if(p.shape==='sphere') oval(p.color,0,0,w/2,h/2);
            else {
                rect(p.color,-w/2,-h/2,w,h);
                if(p.shape==='cylinder'||p.shape==='torus') oval(p.color,0,-h/2,w/2,w*.07);
                rect('#0004',0,-h/2,w/2,h);
            }
            c.restore();
        }
        c.restore();
    }
    c.save(); rect(ink,0,0,1080,1920);
    c.beginPath(); c.rect(64,340,952,1190); c.clip();
    const zoom=sheet?1:1+.09*(move==='pull_out'?1-u:u);
    c.translate(540,960); c.scale(zoom,zoom); c.translate(-540,-960);
    const [set,time,light]=place.split(':');
    rect(time==='night'?'#262e36':'#566169',0,0,1080,1920);
    if(set==='city') {
        for(let j=0;j<10;j++) {
            const y=510+(j*173)%410;
            rect(ink,j*114,y,108,1100);
            for(let r=0;r<8;r++) rect(r%3?'#363d41':paper,j*114+18,y+40+70*r,40,23);
        }
        rect(red,305,975,470,74);
    } else if(set) {
        const wide=set==='workshop', screen=light==='screen';
        const x=screen?310:wide?145:188, y=screen?805:460;
        rect(light==='lamp'?'#d69f69':screen?'#89acbe':paper,x,y,wide?790:466,screen?277:443);
        if(!screen) { rect(ink,x+211,y,22,443); rect(ink,x,y+200,wide?790:466,15); }
        rect('#191d20',0,1190,1080,500);
        if(wide) for(let j=0;j<9;j++) rect(j%2?'#88725b':'#b49d81',108+j%3*260,920+Math.floor(j/3)*146,251,138);
        else { rect('#947b66',144,1130,800,70); rect(ink,180,1200,45,400); rect(ink,856,1200,45,400); }
    }
    actors.forEach((id,j)=>portrait(id,1080*(j+1)/(actors.length+1),885,Math.min(1.45,1.6/actors.length)));
    props.forEach((id,j)=>object(id,1080*(j+1)/(props.length+1),sheet?930:1260,(sheet?765:396)/props.length));
    for(let y=340;y<1530;y+=8) rect('#0002',0,y,1080,2);
    c.restore();
    c.save(); rect(red,64,244,90,13);
    c.fillStyle=paper; c.font='bold 38px monospace';
    c.fillText((sheet?shot.kind:'FILE').toUpperCase()+' / '+String(index+1).padStart(2,'0'),184,266);
    if(sheet) { c.font='bold 54px sans-serif'; c.fillText(shot.name,64,1640,950); }
    c.restore();
    if(!sheet) st.drawCaptions(t);
});
