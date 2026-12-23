import { ExplainerStage } from '/core/runtime/stage.js';
const film = window.FILM, paper = mono ? '#e4e4e4' : '#fff', ink = '#101010';
const accent = mono ? '#888' : '#79c9ff', gold = mono ? '#bbb' : '#f7ba61';
const stage = new ExplainerStage({id:'film', title:film.title, captions:film.captions, bg:paper});
stage.start((t, st) => {
    const c = st.ctx, i = Math.max(0,film.shots.findLastIndex(s=>s.start<=t)), s = film.shots[i];
    const sheet = film.mode==='sheet', u = Math.min(1,Math.max(0,(t-s.start)/(s.end-s.start)));
    const [camera,action,transition,title] = sheet ? ['wide','wave','cut',''] : art.shots[i];
    const [place,actors,props] = sheet ? [s.id,s.kind==='cast'?[s.id]:[],s.kind==='object'?[s.id]:[]] : blocking[i];
    const choice = (group,id)=>art[group][ids[group].indexOf(id)];
    function line(...p) {
        c.beginPath(); c.moveTo(p[0],p[1]);
        for(let j=2;j<p.length;j+=2)c.lineTo(p[j],p[j+1]);
        c.stroke();
    }
    function shape(color,x,y,w,h) {
        c.beginPath();
        if(h)c.rect(x,y,w,h); else c.arc(x,y,w,0,Math.PI*2);
        c.fillStyle=color; c.fill(); c.stroke();
    }
    function set(style) {
        line(-300,1220,1380,1220);
        if(style==='city') {
            for(let j=-1;j<6;j++){
                const y = 550+Math.abs(j%3)*140, x=j*230;
                shape(j%2?paper:accent,x,y,230,1220-y);
                for(let k=y+60;k<1150;k+=120)line(x+55,k,x+95,k,x+95,k+36);
            }
        } else if(style==='hills'||style==='beach'){
            shape(gold,808,560,95);
            if(style==='hills')line(-100,1200,240,620,500,950,660,740,1190,1220);
            else {
                shape(accent,-300,910,1680,310);
                line(160,1230,216,680,60,810,216,680,380,790,216,680,345,592);
            }
        } else {
            shape(style==='classroom'?ink:accent,160,490,760,440);
            if(style==='home')line(540,490,540,930,160,930,160,700,920,700);
            if(style==='office')line(260,820,440,680,560,760,800,570,725,574);
            shape(gold,80,1030,920,56);
            line(130,1086,130,1220); line(950,1086,950,1220);
        }
    }
    function actor(id,x,scale) {
        c.save(); c.translate(x,1270-(action==='jump'?160*Math.sin(Math.PI*u):0)); c.scale(scale,scale);
        c.rotate(action==='shake'?.09*Math.sin(26*u):.025*Math.sin(t*4));
        const hat=choice('cast',id), hand=action==='wave'?-420+75*Math.sin(19*u):action==='point'?-290:-140;
        line(-92,0,0,-172,96,0); line(0,-172,0,-395); line(-126,-143,0,-316,160,hand);
        shape(paper,0,-475,128);
        for(const a of [-43,43]){
            if(hat==='glasses')shape(paper,a,-488,40);
            shape(ink,a,-488,6);
        }
        line(-28,-427,12,-423,30,-432);
        if(hat==='cap')shape(accent,-115,-607,277,44);
        if(hat==='crown')line(-88,-570,-110,-680,-50,-620,0,-700,50,-620,110,-680,88,-570,-88,-570);
        if(hat==='bun')shape(ink,-90,-600,57);
        if(hat==='spikes')line(-90,-565,-133,-668,-40,-601,-38,-680,68,-590);
        c.restore();
    }
    function object(id,x,y,size) {
        c.save(); c.translate(x,y); c.scale(size,size); c.rotate(.05*Math.sin(t*3));
        const kind=choice('objects',id)||'box';
        if(kind==='coin'||kind==='clock'){
            shape(kind==='coin'?gold:paper,0,0,126);
            if(kind==='coin')line(-25,-38,0,-60,0,60); else line(0,-90,0,0,58,42);
        } else if(kind==='phone'){
            shape(accent,-84,-146,168,292); shape(paper,0,106,10);
        } else {
            shape(gold,-146,-108,292,216);
            if(kind==='chart')line(-100,65,-40,-24,10,8,95,-76);
            else line(0,-108,0,108);
            if(kind==='box')line(-146,-40,146,-40);
            if(kind==='book')line(30,-50,112,-50);
        }
        c.restore();
    }
    c.save(); c.fillStyle=paper; c.fillRect(0,0,1080,1920);
    c.lineWidth=14; c.strokeStyle=ink; c.lineJoin=c.lineCap='round';
    c.save();
    const z=camera==='push'?1+.18*u:camera==='pull'?1.18-.18*u:1;
    c.translate(540+(camera==='pan'?110*(u-.5):0),960); c.scale(z,z); c.translate(-540,-960);
    if(!sheet||s.kind==='set')set(choice('sets',place)||'hills');
    actors.forEach((id,j)=>actor(id,540+880*((j+.5)/actors.length-.5),Math.min(sheet?1.45:1,2.35/actors.length)));
    props.slice(0,4).forEach((id,j)=>object(id,540+850*((j+.5)/Math.min(props.length,4)-.5),actors.length?1370:960,sheet?2:actors.length?.55:1));
    c.restore();
    if(title){
        c.font='bold 76px sans-serif'; c.textAlign='center'; c.fillStyle=ink;
        c.fillText(title,540,322+30*Math.min(1,u*6),862);
    }
    if(transition!=='cut'&&u<.14){
        c.fillStyle=paper;
        if(transition==='fade')c.globalAlpha=1-u/.14;
        c.fillRect(transition==='wipe'?1080*u/.14:0,0,1080,1920);
    }
    c.restore();
    if(!sheet)st.drawCaptions(t);
});
