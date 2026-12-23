import {writeFileSync,readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';

export default async function deadline({page,base,visible,check,capture,php,env,tmp}) {
    await visible("header .new-video");
    const code=readFileSync('workers/film3d/tests/fixtures/explainer-scene.js','utf8');
    writeFileSync(tmp+'/reply',JSON.stringify({type:'result',subtype:'success',is_error:false,result:code}));
    writeFileSync(tmp+'/claude',`#!/usr/bin/env php
<?php
stream_get_contents(STDIN);
touch(__DIR__.'/writing');
for ($i=0;$i<450 && !file_exists(__DIR__.'/release');$i++) usleep(100000);
readfile(__DIR__.'/reply');
`,{mode:0o700});
    const id=php(String.raw`
use App\Services\Films\Films;
$b=DB::table('brands')->first();
$writer=(string) Str::uuid();
DB::table('studio_connections')->insert(['id'=>$writer,'brand_id'=>$b->id,'platform'=>'claude-code','label'=>'Fixture','secret'=>Crypt::encryptString('sk-ant-oat01-example-token-example'),'created_at'=>now(),'updated_at'=>now()]);
$id=Films::save($b,null,['writer'=>$writer,'model'=>'claude-sonnet-5-5','style'=>'stick-qa-history','template'=>'explainer','links'=>[],'language'=>'en','seconds'=>60,'title'=>'A spare key','description'=>'A drawing deadline test'],[]);
$f=Films::find($b,$id);
$p=App\Services\Films\FilmContract::check(require 'tests/Fixtures/deadline.php');
Films::plan($b,$f,$p,$f->version);
Process::fake();
Films::start($b,Films::find($b,$id),'designs');
DB::table('film_jobs')->update(['created_at'=>now()->subSeconds(230)]);
echo $id;`).toString();
    const worker=spawn('php',['artisan','studio:film-worker','preview'],{env:{...env,CLAUDE_BINARY:tmp+'/claude'},stdio:'inherit'});
    const row=()=>JSON.parse(php("echo json_encode(DB::table('film_jobs')->sole());"));
    try {
        for(let i=0;i<50 && !php("echo (int)file_exists(dirname(getenv('DB_DATABASE')).'/writing');").equals(Buffer.from('1'));i++){
            if(worker.exitCode!==null) throw Error(JSON.stringify(row()));
            await pause(100);
        }
        php("DB::table('film_jobs')->update(['created_at'=>now()->subSeconds(310)]);");
        const status=()=>page.waitForResponse(r=>r.url()===base+'/v1/films/'+id+'/status',{timeout:90000}).then(async r=>(await r.json()).film);
        const first=status();
        await page.goto(base+'/create/'+id+'?part=cast');
        for(let n=1;n<=2;n++){
            const film=await (n===1?first:status());
            const job=row();
            check('poll '+n+' running with live lease',film.plan.shots.length===16 && film.job.state==='running' && !film.job.error && Date.parse(job.created_at+'Z')<Date.now()-240000 && Date.parse(job.lease_until+'Z')>Date.now());
        }
        await visible('.create-cast .create-progress');
        await capture('running');
        writeFileSync(tmp+'/release','');
        let film;
        do {film=await status()} while(film.job.state==='running');
        check('successful job '+(film.job.error||''),film.job.state==='succeeded');
        await visible('.create-cast img');
        for(const image of await page.$$('.create-cast img')){
            await image.scrollIntoView();
            await image.evaluate(i=>i.decode());
        }
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.waitForFunction(()=>[...document.querySelectorAll('.create-cast img')].filter(i=>i.naturalWidth>0).length===10);
        check('ten custom fixture designs',php(`$f=DB::table('films')->sole();
            $code=json_decode($f->scene,true)['code'];
            $images=json_decode($f->designs,true)['images'];
            echo (int)(str_contains($code,"id: 'fixture'") && count($images)===10 && collect($images)->every(fn($i)=>$i['scene']===substr(hash('sha256',$code),0,16)));`).toString()==='1');
        await capture('completed');
        for(const [label,width] of [['desktop',1440],['tablet',768],['phone',390]]){
            await page.setViewport({width,height:900});
            await page.waitForNetworkIdle();
            check(label+' fits',await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
            await capture(label);
        }
    } finally {
        writeFileSync(tmp+'/release','');
        if(worker.exitCode===null)worker.kill();
    }
}
