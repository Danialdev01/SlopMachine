import assert from 'node:assert/strict';
import {compileTimingAttrs} from '@hyperframes/core/compiler';
import {TransportClock} from '../node_modules/@hyperframes/core/dist/runtime/clock.js';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {TARGET} from './audio.mjs';

// No manifest field is interpreted as a path. Only dependencies bundled with this build are permitted.
const fontBytes=readFileSync(new URL('../node_modules/@fontsource/inter/files/inter-latin-700-normal.woff2',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function assets(style) {
    const art={faceless:'faceless',generative:'generative',flat_cartoon:'cartoon'}[style];
    assert(typeof art==='string');
    return [{id:'font_default',sha256:sha(fontBytes)},
        {id:style==='flat_cartoon'?'guide01':style,sha256:sha(readFileSync(new URL('../compositions/'+art+'.mjs',import.meta.url)))}];
}
export const BUILD='hf-0.10.40-v4';
export function compile(m) {
    const current=m.build===BUILD;
    assert.equal(m.schema,'hyperframes.v1');
    assert(Number.isInteger(m.version) && m.version>0);
    assert(Number.isSafeInteger(m.seed) && m.seed>=0);
    assert.deepEqual(m.assets,assets(m.style));
    assert.deepEqual(m.safe_area,[48,74,468,780]);
    assert.deepEqual(m.mix,current ? TARGET : {lufs:-17,true_peak:-2});
    assert(!current || ['local','licensed','silent'].includes(m.voice) && (m.voice==='silent')===m.silent);
    assert(typeof m.silent==='boolean' && (!m.silent || m.style==='generative'));
    assert(typeof m.topic==='string' && m.topic.trim() && m.topic.length<=160 && !/[<>\x00-\x1f]|:\/\//u.test(m.topic));
    assert(/^#[0-9a-fA-F]{6}$/.test(m.accent));
    assert(['upper_safe','center_safe','lower_safe'].includes(m.captions.position));
    assert([1,2,3].includes(m.captions.max_lines));
    assert(['word','keyword','none'].includes(m.captions.highlight));
    assert(['faceless','flat_cartoon','generative'].includes(m.style));
    assert(['ms','en'].includes(m.language) && ['master','preview','scene'].includes(m.profile));
    assert(['hf-0.10.40-v1','hf-0.10.40-v2',BUILD].includes(m.build) && m.composition === m.style+'.v1');
    assert(/^[0-9a-f]{64}$/.test(m.digest) && m.fence && m.job && m.attempt === 1);
    assert(Array.isArray(m.scenes) && m.scenes.length && m.scenes.length <= 90);
    let end = 0;
    const clips = m.scenes.map(({text,duration_ms},i)=>{
        assert(Number.isInteger(duration_ms) && duration_ms >= 500);
        assert(typeof text === 'string' && text.trim() && text.length <= 350 && !/[<>\x00-\x1f]|:\/\//u.test(text));
        const start = Math.round(end*.03);
        end += duration_ms;
        const stop = Math.round(end*.03);
        // Offsets where the picture changes inside this scene. Older builds hold one picture.
        const offsets = current ? m.visuals?.[i] : [0];
        assert(Array.isArray(offsets) && offsets[0]===0 && offsets.length<=90
            && offsets.every((ms,k)=>Number.isInteger(ms) && ms<duration_ms && (!k || ms-offsets[k-1]>=500)));
        const visuals = offsets.map(ms=>Math.round((end-duration_ms+ms)*.03));
        return {start,stop,text,i,visuals};
    });
    assert(!current || m.visuals.length===clips.length);
    assert(end === m.duration_ms && end <= 180000 && (m.profile==='scene' || end>=15000));
    const frames = clips.at(-1).stop;
    const clock = new TransportClock({duration:frames/30});
    const width = m.profile==='master'?1080:540, height=width*16/9;
    const font = fontBytes.toString('base64');
    const [captionY,artY,artWidth]={lower_safe:[710,270,440],upper_safe:[270,348,416],center_safe:[420,478,308]}[m.captions.position];
    const {html,unresolved}=compileTimingAttrs(`<!doctype html><html lang="${m.language}"><head><meta charset="utf-8"><title>Studio</title><style>
        @font-face{font-family:Studio;src:url(data:font/woff2;base64,${font})}
        body{margin:0;background:#f9f5e8;color:#162e32;font:700 25px Studio}
        section{position:absolute;width:540px;height:960px;transform-origin:top left;transform:scale(${width/540})}
        header,footer,p{position:absolute;left:48px;width:420px;margin:0;overflow-wrap:anywhere}
        header{top:116px;font-size:39px;line-height:1.12;letter-spacing:-1px}
        footer{top:${captionY}px;line-height:1.3}
        p{top:74px;font-size:17px;letter-spacing:2px;color:#27645e}
        svg{position:absolute;top:${artY}px;left:${258-artWidth/2}px;width:${artWidth}px}
    </style></head><body><main data-no-timeline="true" data-composition-id="${m.style}" data-duration="${frames/30}" data-width="${width}" data-height="${height}">
    ${clips.map(c=>`<section id="scene-${c.i}" hidden class="clip" data-start="${c.start/30}" data-duration="${(c.stop-c.start)/30}" data-track-index="0"><p></p><header></header><article></article><footer></footer></section>`).join('')}
    </main></body></html>`);
    assert.equal(unresolved.length,0);
    function seek(frame){
        assert(Number.isInteger(frame) && frame>=0 && frame<frames);
        clock.seek(frame/30);
        const n=Math.round(clock.now()*30);
        const c=clips.find(c=>n>=c.start && n<c.stop);
        const visual=c.visuals.findLastIndex(at=>n>=at);
        // `shot` counts pictures across the whole piece, so neighbouring pictures always differ.
        const shot=clips.slice(0,c.i).reduce((sum,prior)=>sum+prior.visuals.length,visual);
        return {...c,t:(n-c.start)/(c.stop-c.start),n,visual,shot,since:n-c.visuals[visual]};
    }
    return {frames,clips,html,width,height,seek};
}
