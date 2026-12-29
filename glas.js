// Glas: was CSS allein nicht kann. Nur Darstellung: liest und speichert keine Daten.
// Vorbild ist https://github.com/rdev/liquid-glass-react (MIT); hier ohne React und ohne deren Code.
(()=>{
const NS='http://www.w3.org/2000/svg',calm=matchMedia('(prefers-reduced-motion:reduce)');
const panes=[...document.querySelectorAll('.glass')];

// 1. Die Linse der Reiter liegt unter dem gewählten Reiter.
document.querySelectorAll('.tabs').forEach(tabs=>{
 let shown=false;
 function place(slide){
  const on=tabs.querySelector('[aria-selected="true"]');if(!on||!on.offsetWidth){shown=false;return}
  slide=slide&&shown;shown=true;
  tabs.classList.toggle('still',!slide);
  tabs.style.setProperty('--x',on.offsetLeft+'px');tabs.style.setProperty('--w',on.offsetWidth+'px');
  if(!slide){void tabs.offsetWidth;tabs.classList.remove('still')}
 }
 new MutationObserver(()=>place(true)).observe(tabs,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-selected']});
 new ResizeObserver(()=>place(false)).observe(tabs);
 document.fonts?.ready.then(()=>place(false));
});

// 2. Das Licht auf dem Rand wandert beim Scrollen ein wenig mit.
let queued=false;
function light(){queued=false;const a=(125+Math.sin(scrollY/240)*50).toFixed(1)+'deg';panes.forEach(p=>p.style.setProperty('--lg-angle',a))}
addEventListener('scroll',()=>{if(!queued&&!calm.matches){queued=true;requestAnimationFrame(light)}},{passive:true});

// 3. Der Rand bricht den Hintergrund. Das kann nur Chromium; Safari und Firefox zeigen bei url() gar kein Glas mehr,
//    dort bleibt es bei Unschärfe und Licht.
if(!/Chrome\//.test(navigator.userAgent))return;
const svg=document.createElementNS(NS,'svg');svg.setAttribute('aria-hidden','true');svg.style.cssText='position:absolute;width:0;height:0';
document.body.append(svg);
// Bild, das für jeden Punkt sagt, von wo er sein Licht holt: am Rand von weiter innen, in der Mitte unverändert.
function map(w,h,r){
 const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),img=g.createImageData(w,h),d=img.data,band=Math.min(18,h/2);
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
  const px=x+.5-w/2,py=y+.5-h/2,qx=Math.abs(px)-w/2+r,qy=Math.abs(py)-h/2+r,ox=Math.max(qx,0),oy=Math.max(qy,0),len=Math.hypot(ox,oy);
  const depth=r-len-Math.min(Math.max(qx,qy),0); // Abstand zum Rand
  const t=Math.max(0,Math.min(1,1-depth/band)),pull=t*t;
  const nx=len?ox/len:qx>qy?1:0,ny=len?oy/len:qx>qy?0:1;
  d[i]=127.5-Math.sign(px)*nx*pull*127;d[i+1]=127.5-Math.sign(py)*ny*pull*127;d[i+2]=128;d[i+3]=255;
 }
 g.putImageData(img,0,0);return c.toDataURL();
}
panes.forEach((p,n)=>{
 let size='';
 new ResizeObserver(()=>{
  const w=p.offsetWidth,h=p.offsetHeight;if(!w||!h||size===w+'x'+h)return;size=w+'x'+h;
  const r=Math.min(parseFloat(getComputedStyle(p).borderTopLeftRadius)||0,w/2,h/2),id=`glas-${n}-${size}`;
  document.getElementById(p.dataset.bend)?.remove();p.dataset.bend=id;
  svg.insertAdjacentHTML('beforeend',`<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}" color-interpolation-filters="sRGB"><feImage href="${map(w,h,r)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="34" xChannelSelector="R" yChannelSelector="G"/></filter>`);
  p.style.setProperty('--lg-bend',`url(#${id})`);p.classList.add('bends');
 }).observe(p);
});
})();
