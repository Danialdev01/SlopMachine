// Offline HTML canvas fixture. Frame indices, never wall time, drive the drawing.
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
const {default:puppeteer}=await import(process.env.PUPPETEER_MODULE || 'puppeteer')
const browser=await puppeteer.launch({
 executablePath:process.env.CHROMIUM_PATH,
 args:process.env.CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[],
})
try {
 const page=await browser.newPage()
 await page.setOfflineMode(true)
 await page.setContent('<canvas width="1080" height="1920">Oyen at the roti stall</canvas>')
 await page.evaluate(async()=>{
  const canvas=document.querySelector('canvas')
  const c=canvas.getContext('2d',{alpha:false})
  const ink='#352324',cream='#fff2ce',fur='#ed8334',stripe='#ac461d',green='#126457'
  const fill=(color)=>{c.fillStyle=color;c.fill()}
  const box=(x,y,w,h,col,r=0)=>{c.beginPath();c.roundRect(x,y,w,h,r);fill(col)}
  const oval=(x,y,w,h,col,a=0)=>{c.beginPath();c.ellipse(x,y,w,h,a,0,Math.PI*2);fill(col)}
  const line=(x,y,X,Y,col,w)=>{c.strokeStyle=col;c.lineWidth=w;c.lineCap='round';c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()}
  const triangle=(x,y,X,Y,u,v,col)=>{c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineTo(u,v);c.closePath();fill(col)}
  const label=(value,x,y,size,color)=>{c.font='900 '+size+'px "Noto Sans", sans-serif';c.textAlign='center';c.fillStyle=color;c.fillText(value,x,y)}
  await document.fonts.load('900 24px "Noto Sans"')
  window.frame=(index,caption,alternate)=>{
   const t=index/30
   const bounce= Math.sin(t*Math.PI*2)
   const staring=t>=5&&t<8
   const progress=Math.min(1,Math.max(0,(t-2)/3))
   const retreat=Math.min(1,Math.max(0,(t-8)/1.4))
   c.setTransform(3,0,0,3,0,0)
   if(alternate){c.translate(-10,-18);c.scale(1.056,1.056)}
   box(0,0,360,640,'#ffcf80')
   for(let i=0;i<10;i++)box(i*40,115,39,360,i%2?'#ffdf9e':'#ffdfaa')
   box(0,0,360,115,green)
   label('KEDAI  OYEN',180,84,29,cream)
   for(let i=0;i<10;i++){const col=i%2?'#c64730':cream;box(i*36,110,36,25,col);oval(i*36+18,134,18,14,col)}
   for(const side of [-1,1]){
    const x=180+side*146
    line(x,148,x,218,ink,2)
    oval(x,228,17,25,'#e25032')
    box(x-10,200,20,8,green,3)
    box(x-10,249,20,6,green,3)
    line(x,253,x,270,'#c64730',3)
   }
   box(0,402,360,238,'#98422c')
   box(0,412,360,16,'#bd5b35')
   oval(178,396,98,102,fur)
   box(120,347,120,91,green,20)
   label('OYEN',180,391,18,cream)
   c.save()
   c.translate(180,278+(staring?bounce*2: bounce*3))
   c.rotate(staring?0.02*bounce:0.035*Math.sin(Math.PI*t))
   for(const s of [-1,1]){
    triangle(s*98,-9,s*96,-102,s*19,-63,fur)
    triangle(s*85,-41,s*85,-81,s*48,-56,'#f9ac86')
   }
   oval(0,0,104,85,fur)
   for(const s of [-1,1]){
    for(let j=0;j<2;j++)line(s*96,1+j*16,s*80,8+j*11,stripe,7)
    line(32*s,-74,24*s,-49,stripe,9)
    const eyeH=staring?22:Math.abs(t-4.9)<0.07?2:15
    oval(s*42,-4,17,eyeH,ink)
    if(eyeH>2)oval(s*42+4,-9,4,4,cream)
    oval(s*17,31,26,19,cream)
    for(let i=0;i<3;i++)line(s*60,24+i*6,s*113,14+i*16,ink,1.8)
   }
   line(0,-79,0,-50,stripe,10)
   triangle(-8,17,8,17,0,25,ink)
   if(staring)oval(0,41,6,8,ink)
   c.restore()
   oval(180,490,161,45,'#6d301f')
   oval(180,476,160,47,ink)
   oval(180,471,150,38,'#584344')
   const flip=t<2?t/2:t>=10?(t-10)/2:0
   const lift=4*flip*(1-flip)
   c.save();c.translate(158+24*Math.cos(Math.PI*2*flip),467-270*lift);c.rotate(2*Math.PI*flip)
   oval(0,0,73,23,'#c47028')
   oval(0,-4,73,22,'#ffc464')
   for(let j=0;j<11;j++)oval(54*Math.sin(j*4),-5+12*Math.cos(j*7),5+j%4,2,'#cf772b',j*.22)
   c.restore()
   if(progress>0&&retreat<1){
    c.save();c.translate(248+150*retreat,452-240*progress)
    c.rotate(.05+retreat*.25)
    box(-3,4,94,40+200*progress,'#ad693d',4)
    box(0,0,94,40+200*progress,cream,4)
    label('ORDER',47,20,12,ink)
    for(let j=0;j<Math.floor(12*progress);j++){
     box(10,33+j*16,7,7,green,2)
     line(22,36+j*16,75-j%3*9,36+j*16,ink,2)
    }
    c.restore()
   }
   oval(87,408-28*lift,31,24,fur,-.3)
   oval(262+65*retreat*(1-retreat)*4,409-35*Math.sin(retreat*Math.PI),31,24,fur,.3)
   if(caption){
    box(28,536,304,44,ink,12)
    c.font='900 15px "Noto Sans", sans-serif';c.textAlign='center';c.fillStyle=cream;c.fillText(caption,180,564,282)
   }
   return canvas.toDataURL('image/png').split(',')[1]
  }
 })
 const beats=JSON.parse(process.argv[3])
 for(const [i,beat] of beats.entries()){
  if(beat.reuse)continue
  for(let f=0;f<beat.frames+2;f++){
   const frame=await page.evaluate((n,caption,alternate)=>window.frame(n,caption,alternate),beat.start+Math.min(f,beat.frames-1),beat.caption,beat.alternate)
   await writeFile(join(process.argv[2],i+'-'+String(f).padStart(3,'0')+'.png'),Buffer.from(frame,'base64'))
  }
 }
} finally {await browser.close()}
