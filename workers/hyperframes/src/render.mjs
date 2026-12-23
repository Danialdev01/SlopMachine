import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {openSync,closeSync,readSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import puppeteer from 'puppeteer-core';
import speak from 'espeak-ng';
import {compile,BUILD} from './compiler.mjs';
import {ENCODE,master,measure,checkMix} from './audio.mjs';
import {keywordIndex,planCaptions} from './captions.mjs';
import {lintHyperframeHtml} from '@hyperframes/lint';
import faceless from '../compositions/faceless.mjs';
import flat_cartoon from '../compositions/cartoon.mjs';
import generative from '../compositions/generative.mjs';

// Read stdin as a stream: a request carrying cached narration exceeds one pipe buffer, and a
// synchronous read of a non-blocking pipe fails with EAGAIN.
const input=[];
for await (const chunk of process.stdin) input.push(chunk);
const {manifest:m,secret,cache={}}=JSON.parse(Buffer.concat(input).toString('utf8'));
const {width,height,clips,frames,html,seek}=compile(m);
const lint=await lintHyperframeHtml(html);
assert(lint.ok,'Composition failed HyperFrames lint');
const draw={faceless,flat_cartoon,generative}[m.style];
const ff=(...args)=>execFileSync('ffmpeg',['-nostdin','-v','error','-threads','2','-filter_threads','2','-y',...args],{maxBuffer:20000000});
const pcm = Buffer.alloc(frames*1600*2);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
// Narration cached from an earlier test (PLAN2-14) is used only when the manifest names its digest and the
// bytes match it exactly; anything else is synthesized again. Each clip's PCM digest is signed in the report.
const reuse=new Map((Array.isArray(m.reuse)?m.reuse:[]).map(r=>[r.i,r.sha256]));
const narration=[];
if (!m.silent) {
    for (const c of clips) {
        const segment=Buffer.alloc((c.stop-c.start)*3200);
        const cached=typeof cache[c.i]==='string' && reuse.has(c.i) ? Buffer.from(cache[c.i],'base64') : null;
        const reused=!!cached && cached.length===segment.length && sha(cached)===reuse.get(c.i);
        if (reused) {
            cached.copy(segment);
        } else {
            // A licensed voice is prepared before the render. Never replace it with the local synthesizer.
            assert(m.voice!=='licensed','Licensed narration is missing for scene '+(c.i+1));
            const voice=await speak({arguments:['-w','speech.wav','-s','162','-v',m.language,'--',c.text]});
            const wav=Buffer.from(voice.FS.readFile('speech.wav'));
            const speed=Math.max(1,(wav.length-44)/44100/((c.stop-c.start)/30));
            assert(speed<=2,'Narration exceeds available time');
            writeFileSync('voice.wav',wav);
            const part=ff('-i','voice.wav','-af',`atempo=${speed},loudnorm=I=-17:TP=-2:LRA=9`,'-ar','48000','-ac','1','-f','s16le','-');
            assert(part.length>500 && part.some(x=>x!==0));
            part.copy(segment,0,0,segment.length);
            writeFileSync(`voice-${c.i}.raw`,segment);
        }
        segment.copy(pcm,c.start*3200);
        narration.push({i:c.i,sha256:sha(segment),reused});
    }
    writeFileSync('speech.raw',pcm);
    if (m.build===BUILD) {
        master(ff,'speech.raw','mastered.raw');
        renameSync('mastered.raw','speech.raw');
    }
}
const captions=[];
const captionFrames = new Array(frames);
if (!m.silent && m.build !== 'hf-0.10.40-v1') {
    for (const clip of clips) {
        for (const cue of planCaptions(clip, m.captions, pcm)) {
            assert(cue.end > cue.start, 'Caption does not fit its shot');
            captionFrames.fill(cue, cue.start, cue.end);
        }
    }
}
// Only the trusted launcher selects a shard. Bind every frame to this exact job and timeline.
const count=Number(process.env.HF_PART_COUNT??1);
const joining=process.env.HF_PART_INDEX==='join';
const index=joining ? 0 : Number(process.env.HF_PART_INDEX??0);
assert(Number.isInteger(count) && count>=1 && count<=8);
assert(Number.isInteger(index) && index>=0 && index<count);
assert(count===1 ? process.env.HF_PART_INDEX===undefined : process.env.HF_PART_INDEX!==undefined);
const shard=count>1 && !joining;
const boundary=i=>Math.floor(frames*i/count);
const first=shard?boundary(index):0, stop=shard?boundary(index+1):frames;
const binding=sha(JSON.stringify([m,count,sha(pcm)]));
const sign=(meta,jpeg)=>createHmac('sha256',secret).update(binding).update(meta).update(jpeg).digest();
function storeFrame(fd,n,{jpeg,scene,group,text}){
    const meta=Buffer.from(JSON.stringify({n,scene,group,text}));
    const header=Buffer.alloc(8);
    header.writeUInt32BE(meta.length);
    header.writeUInt32BE(jpeg.length,4);
    writeFileSync(fd,Buffer.concat([header,meta,jpeg,sign(meta,jpeg)]));
}
function* loadFrames(){
    for(let i=0;i<count;i++){
        const fd=openSync('hf-'+i+'.bin','r');
        function read(size){
            const bytes=Buffer.alloc(size);
            for(let at=0;at<size;){
                const got=readSync(fd,bytes,at,size-at,null);
                assert(got>0,'Truncated frame part '+i);
                at+=got;
            }
            return bytes;
        }
        try{
            for(let n=boundary(i);n<boundary(i+1);n++){
                const header=read(8), metadata=header.readUInt32BE(), size=header.readUInt32BE(4);
                assert(metadata<=8192 && size<=8*1024*1024 && size>0);
                const meta=read(metadata), jpeg=read(size);
                assert(read(32).equals(sign(meta,jpeg)),'Mismatched frame part '+i);
                const frame=JSON.parse(meta);
                assert.equal(frame.n,n);
                yield {...frame,jpeg};
            }
            assert.equal(readSync(fd,Buffer.alloc(1),0,1,null),0);
        }finally{closeSync(fd)}
    }
}
// Chromium's compositor sometimes stops answering for good, mostly under heavy load. Waiting longer never helps,
// so a call gets one minute and then a fresh browser paints the same frame.
const STALL_MS=Number(process.env.HF_STALL_MS??60000), BROWSERS=4;
let browser=null, page=null, cdp=null, opened=0;
const launch=()=>puppeteer.launch({executablePath:'/usr/lib/chromium/chromium',pipe:true,
    args:['--no-sandbox','--disable-gpu','--disable-partial-raster','--run-all-compositor-stages-before-draw','--disable-threaded-animation','--disable-threaded-scrolling','--disable-dev-shm-usage','--disable-background-networking','--disable-crash-reporter','--no-zygote','--single-process','--disable-breakpad','--disable-crashpad-for-testing'],
    defaultViewport:{width,height},headless:true,protocolTimeout:STALL_MS});
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
async function open(){
    opened++;
    browser=await launch();
    page=await browser.newPage();
    await page.bringToFront();
    await page.setOfflineMode(true);
    await page.setContent(html);
    await page.evaluate(async()=>{await document.fonts.load('700 25px Studio');await document.fonts.ready});
    cdp=await page.createCDPSession();
}
async function snapshot(n, capture=true){
    for(;;){
        try{
            if(!browser) await open();
            return await paint(n,capture);
        }catch(e){
            // A stalled browser does not answer a close request either.
            const stalled=/timed out|Timed out/.test(e.message);
            if(stalled){browser?.process()?.kill('SIGKILL');browser=null}
            if(!stalled || opened>=BROWSERS) throw e;
            console.error('Chromium stalled at frame '+n+'. Starting browser '+(opened+1)+'.');
        }
    }
}
async function paint(n, capture){
    const c=seek(n);
    let cue=captionFrames[n];
    if (!cue) {
        const words=c.text.split(/\s+/);
        const groups=m.captions.highlight==='word' ? words : words.join(' ').match(m.captions.max_lines===1 ? /.{1,18}(?:\s|$)|\S+/gu : /.{1,32}(?:\s|$)|\S+/gu);
        const group=Math.floor(c.t*groups.length);
        cue={group,text:groups[group]};
    }
    let power=0;
    for(let j=0;j<1600;j+=8) power+=Math.abs(pcm.readInt16LE(n*3200+j*2));
    const art=draw(c,clips.length,m.seed,Math.min(1,power/750000),m.accent);
    const painted=await page.evaluate(({i,title,label,caption,art,lines,highlight,keyword})=>{
        const sections=document.querySelectorAll('section');
        sections.forEach((s,k)=>s.hidden=i!==k);
        const s=sections[i];
        s.querySelector('p').textContent=label;
        s.querySelector('header').textContent=title;
        const footer=s.querySelector('footer');
        footer.textContent=caption;
        if(highlight==='keyword'){
            const words=caption.split(' ');
            const mark=document.createElement('mark');
            mark.textContent=words[keyword];
            mark.style.background='#ffda86';
            const before=words.slice(0,keyword).join(' ');
            const after=words.slice(keyword+1).join(' ');
            footer.replaceChildren(before ? before+' ' : '',mark,after ? ' '+after : '');
        }
        s.querySelector('article').innerHTML='<svg viewBox="0 0 440 420">'+art+'</svg>';
        for(const [tag,h] of [['footer',Math.min(2,lines)*33],['header',145]]){
            const el=s.querySelector(tag);
            if(el.offsetHeight>h || el.scrollWidth>420) throw Error('Outside safe area');
        }
        return footer.textContent;
    },{i:c.i,lines:m.captions.max_lines,highlight:m.captions.highlight,title:m.topic.slice(0,36),label:`${m.language==='ms'?'BAB':'PART'}  ${c.i+1}  /  ${clips.length}`,caption:cue.text,keyword:captionFrames[n] ? keywordIndex(cue.text) : 0,art});
    if (!capture) return;
    const jpeg=Buffer.from((await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:92,optimizeForSpeed:true})).data,'base64');
    return {jpeg,scene:c.i,group:cue.group,text:painted.trim()};
}
try{
    // Paint each distinct caption at its shot position before starting the export.
    for (const [frame,cue] of captionFrames.entries()) {
        if (!joining && cue && cue.start===frame && frame>=first && frame<stop) await snapshot(frame,false);
    }
    const probes=new Map();
    for(const n of new Set([frames-1,Math.floor(frames*.61),clips[1]?.start??0,Math.floor(clips[0].stop/2),0])){
        if(!joining && n>=first && n<stop) probes.set(n,(await snapshot(n)).jpeg);
    }
    if(shard){
        const fd=openSync('hf-'+index+'.bin','wx',0o600);
        try{
            for(let n=first;n<stop;n++){
                const frame=await snapshot(n);
                if(probes.has(n)) assert(frame.jpeg.equals(probes.get(n)),'Random seek differs at '+n);
                storeFrame(fd,n,frame);
            }
        }finally{closeSync(fd)}
    }else{
    const parts=joining ? loadFrames() : null;
    const encoder=spawn('ffmpeg',['-v','error','-filter_threads','2','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-',
        ...m.silent?['-an']:['-f','s16le','-ar','48000','-ac','1','-i','speech.raw',...m.build===BUILD?ENCODE:['-c:a','aac']],
        '-threads','3','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-crf','20','-movflags','+faststart','out.mp4'],{stdio:['pipe','ignore','inherit']});
    const done=once(encoder,'close');
    try {
        for(let n=0;n<frames;n++){
            const {jpeg,scene,group,text}=joining ? parts.next().value : await snapshot(n);
            // The signed report records the footer text actually painted, as frame intervals.
            const last=captions.at(-1);
            if(last && last.scene===scene && last.group===group) last.end=n+1;
            else captions.push({scene,group,start:n,end:n+1,text});
            if(probes.has(n)) assert(jpeg.equals(probes.get(n)),'Random seek differs at '+n);
            if(!encoder.stdin.write(jpeg)) await once(encoder.stdin,'drain');
        }
        if(joining) assert(parts.next().done);
    }finally{parts?.return();encoder.stdin.end()}
    assert.equal((await done)[0],0);
    }
}finally{await browser?.close()}
if(shard){console.log('{}')}else{
const streams=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json','out.mp4'])).streams;
const [v,a]=streams;
assert(v.codec_name==='h264' && v.width===width && v.height===height && +v.nb_frames===frames && v.avg_frame_rate==='30/1');
assert(m.silent?!a:a.codec_name==='aac' && Math.abs(+a.duration-frames/30)<1/30);
if(a){
    const decoded=ff('-xerror','-i','out.mp4','-vn','-ac','1','-ar','16000','-f','f32le','-');
    const levels=new Float32Array(decoded.buffer,decoded.byteOffset,decoded.length/4);
    for(const c of clips){
        const samples=levels.subarray(Math.round(c.start*16000/30),Math.round(c.stop*16000/30));
        assert(samples.some(x=>Math.abs(x)>.001) && samples.every(x=>Math.abs(x)<1),'Empty or clipped narration');
    }
}
const loudness=a && m.build===BUILD ? checkMix(measure('-i','out.mp4')) : null;
const pixels=ff('-xerror','-i','out.mp4','-vf','scale=36:64,format=gray','-f','rawvideo','-');
assert.equal(pixels.length,frames*2304);
let best=-1, coverFrame=0;
for(let n=0;n<frames;n++){
    const p=pixels.subarray(n*2304,(n+1)*2304);
    assert(Math.max(...p)-Math.min(...p)>48);
    let score=0;
    for(let k=1;k<p.length;k++) score+=Math.abs(p[k]-p[k-1]);
    if(score>best){best=score;coverFrame=n}
}
ff('-ss',String(coverFrame/30),'-i','out.mp4','-frames:v','1','cover.png');
const result=JSON.stringify({job:m.job,attempt:m.attempt,profile:m.profile,version:m.version,fence:m.fence,digest:m.digest,build:m.build,frames,width,height,coverFrame,
    video:hash('out.mp4'),cover:hash('cover.png'),audio:!!a,narration,captions,loudness,qa:true});
console.log(JSON.stringify({result,signature:createHmac('sha256',secret).update(result).digest('hex')}));
}
