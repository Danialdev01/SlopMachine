import {build} from 'esbuild'
import {readFileSync as read, writeFileSync} from 'node:fs'
const words=JSON.parse(read('words.json','utf8'))
for(const [field,count] of [['hook',5],['questions',4],['win',4]]) {
 const a=words[field]
 if(!Array.isArray(a)||a.length!==count||!a.every(x=>typeof x==='string'&&x.trim()))throw Error(field+' needs '+count+' nonempty strings')
}
if(!words.keyword?.trim()||[...words.keyword].length!==4||!words.action?.trim())throw Error('Supply a four-letter keyword and an action.')
const bundled=await build({entryPoints:['film.js'],bundle:true,format:'esm',target:'es2022',write:false,minify:true,legalComments:'inline'})
const fonts=Object.fromEntries(['inter','Anton-Regular'].map(f=>[f,'data:font/ttf;base64,'+read(f+'.ttf').toString('base64')]))
const html=read('player.html','utf8').replace('MUSIC_DATA',()=>read('music.mp3').toString('base64')).replace('FONT_DATA',()=>JSON.stringify(fonts)).replace('BUNDLE_HERE',()=>bundled.outputFiles[0].text.replaceAll('</script','<\\/script'))
writeFileSync('Preview.html',html)
