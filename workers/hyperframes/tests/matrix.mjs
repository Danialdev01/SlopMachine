import {input} from './input.mjs';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHmac,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const outputs=new Map();
for(const [style,profile,silent] of [['faceless','master',false],['flat_cartoon','preview',false],['generative','preview',true],['generative','preview',true],['generative','preview',false]]){
    const cwd=mkdtempSync(resolve('.matrix-'));
    const request=input(style,profile,silent);
    if(style==='faceless'){
        request.manifest.language='ms';
        request.manifest.topic='Daun hijau';
        ['Pilih satu daun.','Lihat urat daun.','Ikuti hingga ke batang.'].forEach((text,i)=>request.manifest.scenes[i].text=text);
    }
    try{
        const {result,signature}=JSON.parse(execFileSync('python3',['-I',resolve('src/limits.py')],{cwd,input:JSON.stringify(request),timeout:150000}));
        assert.equal(signature,createHmac('sha256',request.secret).update(result).digest('hex'));
        const report=JSON.parse(result);
        assert.equal(report.audio,!silent);
        assert.equal(report.video,createHash('sha256').update(readFileSync(cwd+'/out.mp4')).digest('hex'));
        if(silent && outputs.has(style))assert.equal(report.video,outputs.get(style));
        outputs.set(style,report.video);
        console.log(style,profile,report);
    }finally{rmSync(cwd,{recursive:true,force:true})}
}
