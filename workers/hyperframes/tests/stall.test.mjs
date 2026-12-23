import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {input} from './input.mjs';

const chromium='/usr/lib/chromium/chromium';
// Draws one eighth of a film, freezing its first browser when asked, and returns the signed frame file's hash.
async function part(freeze){
    const cwd=mkdtempSync(join(tmpdir(),'hf-stall-'));
    try{
        const child=spawn(process.execPath,[resolve('workers/hyperframes/src/render.mjs')],{cwd,
            env:{PATH:process.env.PATH,HOME:cwd,TMPDIR:cwd,HF_PART_INDEX:'0',HF_PART_COUNT:'8',HF_STALL_MS:freeze?'10000':'60000'}});
        let errors='';
        child.stderr.on('data',d=>errors+=d);
        child.stdin.end(JSON.stringify(input('faceless','preview')));
        const closed=new Promise(done=>child.on('close',done));
        if(freeze){
            const file=join(cwd,'hf-0.bin');
            for(let i=0;i<600 && !(existsSync(file) && statSync(file).size);i++) await new Promise(r=>setTimeout(r,50));
            const pid=execFileSync('pgrep',['-P',String(child.pid),'-f','chromium'],{encoding:'utf8'}).trim().split('\n')[0];
            process.kill(Number(pid),'SIGSTOP');
        }
        assert.equal(await closed,0,errors);
        assert.equal(errors.includes('Chromium stalled at frame'),freeze,errors);
        return createHash('sha256').update(readFileSync(join(cwd,'hf-0.bin'))).digest('hex');
    }finally{rmSync(cwd,{recursive:true,force:true})}
}
test('a frozen browser is replaced and the frames stay identical',{skip:!existsSync(chromium) && 'Chromium is not installed',timeout:240000},async()=>{
    assert.equal(await part(true),await part(false));
});
