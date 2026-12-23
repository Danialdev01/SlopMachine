// The numbered path represents sequence, never invented quantitative data.
// Zoom only the active marker so both ends stay inside the viewport.
export default ({i,t,visual=0},count,seed,power,accent="#ffc556") => {
    const nodes = Math.min(count,5);
    const step = Math.min(i,nodes-1);
    const place = j => nodes===1?220:60+j*320/(nodes-1);
    const scale = [1,1.35,1.15][visual%3];
    return `<g><path d="M60 280H380" stroke="#153233" stroke-width="5"/>
    ${Array.from({length:nodes},(_,j)=>{
        const x=place(j);
        const y=280-(step===j?125+12*Math.sin(t*Math.PI):0);
        return `<path d="M${x} 280V${y}" stroke="#153233" stroke-width="4"/>
        <g transform="translate(${x} ${y}) scale(${step===j?scale:1}) translate(${-x} ${-y})"><circle cx="${x}" cy="${y}" r="31" fill="${step===j?'#ffda86':'#9ed8bd'}" stroke="#153233" stroke-width="4"/>
        <text fill="#153233" x="${x}" y="${y+9}" text-anchor="middle">${i-step+j+1}</text></g>`;
    }).join('')}</g>`;
};
