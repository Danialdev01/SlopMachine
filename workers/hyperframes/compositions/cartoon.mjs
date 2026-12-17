// Original guide rig. The character holds still, winds up, moves quickly, then holds the new pose.
const poses=[{arm:-12,head:-3,scale:1},{arm:16,head:4,scale:1.14},{arm:-30,head:0,scale:1.06}];
const ease=x=>x*x*(3-2*x);
const WAIT=10, WIND=8, MOVE=5;

// The face changes at once. The arm follows: a small slow pull back, then the action, and no overshoot.
export function act(frame,from,to){
    const back=from-(to-from)*.18;
    const f=frame-WAIT;
    if(f<=0) return from;
    if(f<WIND) return from+(back-from)*ease(f/WIND);
    if(f<WIND+MOVE) return back+(to-back)*(1-(1-(f-WIND)/MOVE)**3);
    return to;
}
const pose=shot=>poses[shot%poses.length];

export default ({shot=0,since=0,n=0},count,seed,power=0,accent="#ffc556") => {
    const now=pose(shot);
    const last=shot ? pose(shot-1) : now;
    const arm=act(since,last.arm,now.arm).toFixed(2);
    const blink=(n+seed)%101<3;
    return `<g data-rig="guide01" transform="translate(220 380) scale(${now.scale}) translate(-220 -380)" stroke="#153233" stroke-width="8" stroke-linecap="round" fill="#79cba9">
<path d="M120 369V255Q190 160 260 255V369Z"/>
<g transform="rotate(${arm} 244 260)">
<path d="M244 260L317 286L354 237" fill="none" stroke-width="24"/>
<path d="M354 243V172" stroke-width="16"/>
<circle cx="354" cy="149" r="45" fill="#eefcff"/><circle cx="354" cy="237" r="17" fill="${accent}"/></g>
<g transform="rotate(${now.head} 175 185)">
<rect x="58" y="57" width="224" height="177" rx="79" fill="${accent}"/>
<path d="M135 ${blink?130:122}v${blink?1:15}M215 ${blink?130:122}v${blink?1:15}M120 105l26 ${now.head>0?4:-5}M203 105l26 ${now.head>0?-4:5}"/>
<ellipse cx="176" cy="176" rx="18" ry="${3+10*power}" fill="#153233"/></g></g>`;
};
