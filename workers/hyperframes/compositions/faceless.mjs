// The numbered path represents sequence, never invented quantitative data.
// Every second picture in a scene moves in on the active step.
export default ({i,t,visual=0},count,seed,power,accent="#ffc556") => {
    const nodes = Math.min(count,5);
    const step = Math.min(i,nodes-1);
    const place = j => nodes===1?220:60+j*320/(nodes-1);
    const scale = [1,1.35,1.15][visual%3];
    return `<g transform="translate(${place(step)} 190) scale(${scale}) translate(${-place(step)} -190)"><path d="M60 280H380" stroke="#153233" stroke-width="5"/>
    ${Array.from({length:nodes},(_,j)=>{
        const x=place(j);
        const y=280-(step===j?125+12*Math.sin(t*Math.PI):0);
        return `<path d="M${x} 280V${y}" stroke="#153233" stroke-width="4"/>
        <circle cx="${x}" cy="${y}" r="31" fill="${step===j?'#ffda86':'#9ed8bd'}" stroke="#153233" stroke-width="4"/>
        <text fill="#153233" x="${x}" y="${y+9}" text-anchor="middle">${i-step+j+1}</text>`;
    }).join('')}</g>`;
};
