import {assets} from '../src/compiler.mjs';
export function input(style='flat_cartoon',profile='preview',silent=false){
    return {secret:'contract-test',manifest:{schema:'hyperframes.v1',version:1,assets:assets(style),
        captions:{position:'lower_safe',max_lines:2,highlight:'keyword'},accent:'#ffae3b',safe_area:[48,74,468,780],mix:{lufs:-14,true_peak:-1,music_gap:[15,19]},voice:silent?'silent':'local',visuals:[[0,2500],[0,2500],[0,2500]],job:'test',fence:'test',attempt:1,digest:'a'.repeat(64),build:'hf-0.10.40-v3',
        composition:style+'.v1',style,profile,language:'en',topic:'Look a little closer',silent,seed:44,duration_ms:15000,
        scenes:['Pick a leaf.','Look at the veins.','Trace one to the stem.'].map(text=>({text,duration_ms:5000}))}};
}
if(process.argv[1].endsWith('/input.mjs'))console.log(JSON.stringify(input(...process.argv.slice(2))));
