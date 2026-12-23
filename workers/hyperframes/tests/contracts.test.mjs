import test from 'node:test';
import assert from 'node:assert/strict';
import {compile} from '../src/compiler.mjs';
import {input} from './input.mjs';
for(const seconds of [12,15,60,61,180,181]) test('duration '+seconds,()=>{
    const {manifest:m}=input();
    m.duration_ms=seconds*1000;
    m.scenes[0].duration_ms=m.duration_ms-10000;
    if(seconds===12||seconds===181) return assert.throws(()=>compile(m));
    const {frames,seek,clips}=compile(m);
    assert.equal(frames,seconds*30);
    assert.equal(seek(frames-1).i,2);
    assert.equal(seek(clips[1].start).i,1);
    assert.equal(seek(0).i,0);
    assert.throws(()=>seek(frames));
});
test('reject injection, gaps and invalid registry entries',()=>{
    const {manifest:m}=input();
    for(const override of [{duration_ms:16000},{style:'../../file'},{composition:'custom'},{digest:''}]){
        assert.throws(()=>compile({...m,...override}));
    }
    m.scenes[0].text='<script>';
    assert.throws(()=>compile(m));
});

import faceless from '../compositions/faceless.mjs';
import cartoon,{act} from '../compositions/cartoon.mjs';
import generative from '../compositions/generative.mjs';
import {checkMix} from '../src/audio.mjs';
import {lintHyperframeHtml} from '@hyperframes/lint';

test('lint all reviewed compositions with HyperFrames',async()=>{
    for(const style of ['faceless','flat_cartoon','generative']){
        const {html}=compile(input(style).manifest);
        const lint=await lintHyperframeHtml(html);
        assert.equal(lint.errorCount,0);
        assert(!html.includes('<script'));
    }
});
test('reject foreign media and asset substitution independently from templates',()=>{
    const {manifest:m}=input();
    for(const assets of [[], [...m.assets,{id:'music'}], [{id:'../file'},m.assets[1]],
        [m.assets[0],{...m.assets[1],sha256:'0'.repeat(64)}]]){
        assert.throws(()=>compile({...m,assets}));
    }
    for (const changes of [{silent:true},{version:0},{topic:'https://picture.invalid'},{accent:'url(file)'},{seed:null}]){
        assert.throws(()=>compile({...m,...changes}));
    }
});
test('numbered diagram advances with claims on rounded frame boundaries',()=>{
    const m=input('faceless').manifest;
    m.scenes[0].duration_ms+=17;
    m.scenes[1].duration_ms-=17;
    const {seek,clips}=compile(m);
    assert.equal(clips[0].stop,151);
    assert.equal(clips[1].stop,300);
    for(const [i,clip] of clips.entries()){
        for(const n of [clip.start,clip.stop-1]){
            const graphic=faceless(seek(n),clips.length);
            assert.match(graphic,new RegExp('cx="'+(60+i*160)+'" cy="1[0-9.]+".*fill="#ffda86"'));
        }
    }
});
test('one guide, anchored prop, palette, poses and voice envelope span three clips',()=>{
    const {seek,clips}=compile(input().manifest);
    const poses=new Set();
    for (const c of clips){
        const frame=seek(c.start+36);
        const art=cartoon(frame,3,44,1,'#eecc99');
        assert.match(art,/data-rig="guide01"/);
        assert.match(art,/M244 260L317 286L354 237[\s\S]*cx="354" cy="237"/);
        assert.match(art,/fill="#eecc99"/);
        assert.match(art,/rx="18" ry="13"/);
        assert.match(cartoon(frame,3,44,0),/rx="18" ry="3"/);
        poses.add(art);
    }
    assert.equal(poses.size,3);
});
test('the guide holds, winds up, acts quickly and holds again without drift',()=>{
    const {seek,clips}=compile(input().manifest);
    const arm=n=>Number(cartoon(seek(n),3,44,0).match(/rotate\(([-\d.]+) 244 260\)/)[1]);
    const at=clips[1].start;
    const track=Array.from({length:70},(_,k)=>arm(at+k));
    assert(track.slice(0,11).every(v=>v===track[0]),'still before the action');
    assert(track.slice(23).every(v=>v===track[69]),'still after the action');
    const step=k=>Math.abs(track[k]-track[k-1]);
    assert(step(19)>4*Math.max(...[12,13,14,15].map(step)),'the action is much faster than the wind-up');
    assert((track[17]-track[0])*(track[69]-track[0])<0,'the wind-up pulls the other way');
    for(let f=0;f<60;f++) assert(act(f,0,10)<=10,'no overshoot');
});
test('pictures change inside a scene and older builds keep one picture',()=>{
    const {manifest:m}=input();
    const {seek,clips}=compile(m);
    assert.deepEqual([0,74,75,149].map(n=>seek(n).visual),[0,0,1,1]);
    assert.deepEqual(clips[1].visuals,[150,225]);
    assert.equal(seek(225).since,0);
    for(const draw of [faceless,generative]) assert.notEqual(draw({...seek(80),visual:0},3,44),draw(seek(80),3,44));
    assert.deepEqual([0,75,150,225,300,375].map(n=>seek(n).shot),[0,1,2,3,4,5]);
    for(const n of [75,150,225]) assert.notEqual(cartoon(seek(n+40),3,44),cartoon(seek(n-1),3,44));
    for(const visuals of [undefined,[[0],[0]],[[0,5000],[0],[0]],[[1],[0],[0]],[[0,100],[0],[0]]]) assert.throws(()=>compile({...m,visuals}));
    assert.throws(()=>compile({...m,voice:'silent'}));
    const old={...m,build:'hf-0.10.40-v2',mix:{lufs:-17,true_peak:-2}};
    delete old.visuals;
    assert.equal(compile(old).seek(149).visual,0);
});
test('music must sit 15 to 19 LU below a voice near -14 LUFS',()=>{
    const voice={lufs:-14.2,true_peak:-1.8,range:3};
    assert.equal(checkMix(voice).music_gap,null);
    assert.equal(checkMix(voice,-31.2).music_gap,17);
    for(const music of [-28,-34]) assert.throws(()=>checkMix(voice,music),/Music sits/);
    assert.throws(()=>checkMix({...voice,lufs:-17}),/Voice measures/);
    assert.throws(()=>checkMix({...voice,true_peak:-.4}),/True peak/);
});
test('seeded direct seeks equal sequential playback and react to sound',()=>{
    const {seek,frames}=compile(input('generative').manifest);
    const track=Array.from({length:frames},(_,n)=>generative(seek(n),3,44));
    for(const n of [449,8,327,0,238,149,150]){
        assert.equal(generative(seek(n),3,44),track[n]);
        assert.notEqual(generative(seek(n),3,45),track[n]);
        assert.notEqual(generative(seek(n),3,44,.8),track[n]);
        assert.equal(track[n].match(/<circle/g).length,42);
    }
});

import {keywordIndex,planCaptions} from '../src/captions.mjs';

test('short phrases follow speech activity and preserve punctuation and word order', () => {
    const clip = {start: 10, stop: 50, i: 1, text: 'Lihat urat daun, kemudian lihat batangnya.'};
    const pcm = Buffer.alloc(clip.stop * 3200);
    for (let byte = 15 * 3200; byte < 25 * 3200; byte += 2) pcm.writeInt16LE(1000, byte);
    for (let byte = 30 * 3200; byte < 35 * 3200; byte += 2) pcm.writeInt16LE(1000, byte);
    const cues = planCaptions(clip, {highlight: 'keyword', max_lines: 2}, pcm);
    assert.deepEqual(cues.map(({start, end, text}) => [start, end, text]), [
        [10, 20, 'Lihat urat daun,'],
        [20, 50, 'kemudian lihat batangnya.'],
    ]);
    const words = planCaptions(clip, {highlight: 'word', max_lines: 1}, pcm);
    assert.deepEqual(words.map(cue => cue.text), clip.text.split(' '));
    assert(words.every((cue, i) => cue.end > cue.start && (!i || cue.start === words[i - 1].end)));
});

test('phrase breaks avoid leaving short connective words at the end when possible', () => {
    const clip = {start: 0, stop: 105, i: 0, text: 'Look at the leaf, then follow its veins.'};
    const cues = planCaptions(clip, {highlight: 'keyword', max_lines: 2}, Buffer.alloc(clip.stop * 3200));
    assert.deepEqual(cues.map(cue => cue.text), ['Look', 'at the leaf,', 'then follow', 'its veins.']);
    assert.equal(keywordIndex(cues[1].text), 2);
});

test('faceless push-ins enlarge only the active marker inside the art boundary',()=>{
    for(let i=0;i<5;i++){
        const svg=faceless({i,t:0.5,visual:1},5);
        assert.ok(svg.startsWith('<g><path'));
        const markers=[...svg.matchAll(/translate\((\d+) [^)]+\) scale\(([\d.]+)\)/g)];
        assert.equal(markers.length,5);
        markers.forEach(([,x,k],j)=>{
            assert.equal(Number(k),i===j?1.35:1);
            assert.ok(x-33*k>=0 && Number(x)+33*k<=440);
        });
    }
});
