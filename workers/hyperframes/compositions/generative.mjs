// Each picture change turns and tightens the arrangement; motion inside a picture stays continuous.
export default ({t,i,visual=0},count,seed,power=0,accent='#ffae3b') => Array.from({length:42},(_,j)=>{
    const angle = j*2.39996 + seed%360 + (i+t)*1.6 + visual*1.1;
    const radius = (26+Math.sqrt(j)*23)*(visual%2 ? .76 : 1) + power*15;
    return `<circle cx="${220+Math.cos(angle)*radius}" cy="${210+Math.sin(angle)*radius}" r="${6+j*.32}" fill="${['#137a73',accent,'#19383a'][j%3]}"/>`;
}).join('');
