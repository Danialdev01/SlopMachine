import './build.mjs'
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
const [width='360',samples='2',mode='2.08',out='shot-']=process.argv.slice(2)
const w=Number(width),n=Number(samples)
if(!Number.isInteger(w)||(process.env.WIDE?w%32:w%18)||w<90||w>2160||!Number.isInteger(n)||n<1||n>64)throw Error('Use multiples of 18 portrait or 32 landscape, samples 1–64.')
const video=mode==='film'
if(video && (fs.existsSync(out+'.mp4')||spawnSync('ffmpeg',['-version']).status!==0))throw Error('Choose an unused output name and install FFmpeg.')
let b,ff
try{
 b=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),headless:true,args:['--enable-gpu','--force-color-profile=srgb',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
 const page=await b.newPage()
 page.on('pageerror',e=>console.error(e))
 await page.goto(new URL('Preview.html?render&w='+w+(process.env.WIDE?'&wide':''),import.meta.url).href)
 await page.waitForFunction('window.ready',{timeout:45000})
 const grab=async t=>Buffer.from(await page.evaluate(({t,n,video})=>window.frame(t,n,video),{t,n,video}),'base64')
 if(!video){
  for(const time of mode.split(',')){
   const t=Number(time)
   if(!(t>=0&&t<12.7))throw Error('Frame outside the film')
   fs.writeFileSync(out+t+'.png',await grab(t))
  }
 }else{
  ff=spawn('ffmpeg',['-n','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','pipe:0','-i','music.mp3','-map','0:v','-map','1:a','-vf','scale=out_color_matrix=bt709:in_range=pc:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-preset','fast','-threads','4','-crf','17','-c:a','aac','-b:a','192k','-af','apad','-t','12.7','-movflags','+faststart',out+'.mp4'],{stdio:['pipe','inherit','inherit']})
  const done=once(ff,'close')
  for(let i=0;i<381;i++){
   const data=await grab(i/30)
   if(!ff.stdin.write(data))await once(ff.stdin,'drain')
   if(i%60===0)console.log(i,'/ 381')
  }
  ff.stdin.end()
  if((await done)[0]!==0)throw Error('FFmpeg failed')
 }
}finally{
 if(ff&&ff.exitCode===null)ff.kill()
 if(b){const child=b.process();await Promise.race([b.close(),new Promise(r=>setTimeout(r,8000).unref())]);if(child&&child.exitCode===null&&!child.signalCode)child.kill('SIGTERM')}
}
process.exit(0)
