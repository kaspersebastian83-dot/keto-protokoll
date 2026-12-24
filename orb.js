// The ribbed orb used at the top of every area. Lit ribs show how much is done.
// Decoration around existing numbers only: it reads and stores no data.
(() => {
const RIBS=13,R=99,C=100;
const mix=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t));
const tone=(stops,t)=>`rgb(${t<.5?mix(stops[0],stops[1],t*2):mix(stops[1],stops[2],t*2-1)})`;
// left, middle and right colour of the orb at the top, centre and bottom
const TOP=[[142,212,250],[52,152,230],[10,104,128]],MID=[[178,234,246],[46,190,214],[10,112,104]],LOW=[[186,246,220],[36,222,148],[8,138,88]];
let count=0;
function svg(share){
 const id='orb'+(++count),step=2*R/RIBS;let defs='',paths='';
 for(let i=0;i<RIBS;i++){
  const x=C-R+step*(i+.5),h=R*Math.sqrt(1-((x-C)/R)**2),w=step*(.3+.4*h/R),t=i/(RIBS-1),n=v=>v.toFixed(1);
  defs+=`<linearGradient id="${id}-${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone(TOP,t)}" stop-opacity="0"/><stop offset=".16" stop-color="${tone(TOP,t)}"/><stop offset=".52" stop-color="${tone(MID,t)}"/><stop offset=".84" stop-color="${tone(LOW,t)}"/><stop offset="1" stop-color="${tone(LOW,t)}" stop-opacity="0"/></linearGradient>`;
  paths+=`<path${i<lit(share)?' class="on"':''} style="transition-delay:${i*25}ms" fill="url(#${id}-${i})" d="M${n(x)} ${n(C-h)}C${n(x+w)} ${n(C-h*.72)} ${n(x+w)} ${n(C+h*.72)} ${n(x)} ${n(C+h)}C${n(x-w)} ${n(C+h*.72)} ${n(x-w)} ${n(C-h*.72)} ${n(x)} ${n(C-h)}Z"/>`;
 }
 return `<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false"><defs>${defs}</defs>${paths}</svg>`;
}
const clean=share=>Number.isFinite(share)?Math.max(0,Math.min(1,share)):0;
// Anything started lights at least one rib; only a finished day lights all of them.
function lit(share){const s=clean(share);return s===0?0:s===1?RIBS:Math.max(1,Math.min(RIBS-1,Math.round(s*RIBS)))}
// Fills a <div class="orb">, or moves an orb that is already there to its new share.
function show(el,{share,label,value,text}){
 if(!el.querySelector('svg'))el.innerHTML=`${svg(share)}<span class="orb-pill" aria-hidden="true"><small></small><b></b></span>`;
 else el.querySelectorAll('path').forEach((p,i)=>p.classList.toggle('on',i<lit(share)));
 el.setAttribute('role','img');el.setAttribute('aria-label',text);
 el.querySelector('small').textContent=label;el.querySelector('b').textContent=value;
}
window.Orb={show,lit};
})();
