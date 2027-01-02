// Waage und Blutdruckgerät im Morgen-Check, Maßband im Wochen-Check-in, Stoppuhr unter Essen → Fasten.
// Die ersten drei sind nur eine andere Art, die Zahl einzugeben:
// Der Wert steht immer im <input> des Geräts, dort liest ihn die App.
// Diese Datei speichert nichts und beurteilt keinen Wert. Aussehen: geraete.css.
(() => {
const calm=matchMedia('(prefers-reduced-motion:reduce)');
const komma=v=>String(v).replace('.',',');
let count=0; // eigene Kennungen je Gerät, für Verläufe und Masken

/* ---------- Ton: ein trockenes Klicken je Schritt ---------- */
let audio=null,ton=true,lastClick=0;
// Safari gibt Ton erst nach einer Berührung frei.
function wake(){if(!ton||!document.querySelector('.geraet'))return;try{audio??=new (window.AudioContext||window.webkitAudioContext)();if(audio.state!=='running')audio.resume().catch(()=>{})}catch(e){}}
for(const e of ['pointerup','touchend','click'])addEventListener(e,wake,{passive:true});
const audible=()=>ton&&audio&&audio.state==='running';
function click(full){
 const now=performance.now();if(!audible()||(!full&&now-lastClick<22))return;lastClick=now;
 const t=audio.currentTime,o=audio.createOscillator(),g=audio.createGain();
 o.type='triangle';o.frequency.setValueAtTime(full?1250:2300,t);o.frequency.exponentialRampToValueAtTime(full?380:900,t+.02);
 g.gain.setValueAtTime(full?.22:.09,t);g.gain.exponentialRampToValueAtTime(.0001,t+(full?.055:.025));
 o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.06);
}
function beep(n){
 if(!audible())return;
 for(let k=0;k<n;k++){const t=audio.currentTime+k*.2,o=audio.createOscillator(),g=audio.createGain();o.frequency.value=1760;
  g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.12,t+.01);g.gain.setValueAtTime(.12,t+.09);g.gain.linearRampToValueAtTime(.0001,t+.11);
  o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.12)}
}

/* ---------- gemeinsam ---------- */
// Tippen ändert um einen Schritt, Halten läuft weiter.
function hold(button,step){
 let wait=0,held=false;
 button.addEventListener('pointerdown',()=>{held=false;clearTimeout(wait);const again=()=>{if(!button.isConnected||button.disabled)return;held=true;step();wait=setTimeout(again,80)};wait=setTimeout(again,420)});
 for(const e of ['pointerup','pointercancel','pointerleave'])button.addEventListener(e,()=>clearTimeout(wait));
 button.addEventListener('contextmenu',e=>e.preventDefault());
 button.addEventListener('click',()=>{if(!held)step();held=false});
}
// Wer das Feld antippt, ersetzt die alte Zahl. Safari setzt nach dem Tippen den Cursor und hebt die Auswahl aus "focus" wieder auf.
function replaceOnTap(input){
 let fresh=false;
 input.addEventListener('focus',()=>{fresh=true});input.addEventListener('input',()=>{fresh=false});
 input.addEventListener('click',()=>setTimeout(()=>{if(fresh&&document.activeElement===input)input.setSelectionRange(0,input.value.length);fresh=false})); // erst danach gilt sie
}
// Geschwindigkeit beim Loslassen, aus den letzten 90 ms der Bewegung.
const speed=(trail,at,pos)=>{const [t0,p0]=trail[0],dt=(at-t0)/1000;return at-trail.at(-1)[0]>70||dt<.01?0:(pos-p0)/dt};
const note=(trail,at,pos)=>{trail.push([at,pos]);while(trail.length>2&&at-trail[0][0]>90)trail.shift()};
const shell=(id,h)=>`<rect class="g-rim" x="4" y="10" width="352" height="${h}" rx="${h>330?62:46}"/><rect x="4" y="2" width="352" height="${h}" rx="${h>330?62:46}" fill="url(#${id}-body)"/>`;
const bodyFill=id=>`<linearGradient id="${id}-body" x1="0" y1="0" x2="0" y2="1"><stop class="g-body-a" offset="0"/><stop class="g-body-b" offset="1"/></linearGradient>`;

/* ---------- Waage ----------
   o.start: Wert, auf dem die Nadel ruht; o.known: es ist der letzte eigene Wert, das Feld zeigt ihn an
   o.days: frühere Werte als Punkte auf der Scheibe, ältester zuerst; o.goal: nächste Etappe; o.change(): Wert geändert */
function waage(host,o){
 const id='g'+(++count),MIN=30,MAX=250,DEG=24,X=180,Y=190,SPAN=9,FRICTION=4;
 const moon=r=>`M${X-r} ${r>165?204:196}V${Y}A${r} ${r} 0 0 1 ${X+r} ${Y}V${r>165?204:196}Z`;
 const pads=[26,184].map((x,p)=>`<clipPath id="${id}-p${p}"><rect x="${x}" y="219" width="150" height="135" rx="32"/></clipPath>`).join('');
 const ribs=[26,184].map((x,p)=>`<g clip-path="url(#${id}-p${p})"><rect class="base" x="${x}" y="219" width="150" height="135"/>${Array.from({length:7},(_,i)=>`<rect class="rib" x="${x+8+i*20}" y="219" width="13" height="135" style="transition-delay:${(p*7+i)*35}ms"/>`).join('')}</g>`).join('');
 host.innerHTML=`<div class="geraet waage${o.known?' idle':''}"><svg viewBox="0 0 360 372"><defs>${bodyFill(id)}
  <linearGradient id="${id}-face" x1="0" y1="0" x2="0" y2="1"><stop class="g-face-a" offset="0"/><stop class="g-face-b" offset="1"/></linearGradient>
  <clipPath id="${id}-moon"><path d="${moon(160)}"/></clipPath><clipPath id="${id}-lens"><circle cx="180" cy="42" r="27"/></clipPath>${pads}</defs>
  ${shell(id,362)}<path class="g-shine" d="M20 66A46 46 0 0 1 66 16"/><g class="g-ribs">${ribs}</g>
  <g class="g-dial" role="slider" tabindex="0" aria-label="Scheibe der Waage" aria-valuemin="${MIN}" aria-valuemax="${MAX}">
   <path class="g-rim" d="${moon(168)}"/><path class="g-focus" d="${moon(168)}"/><path d="${moon(160)}" fill="url(#${id}-face)"/>
   <g clip-path="url(#${id}-moon)"><g class="g-disc"></g></g>
   <circle class="g-rim" cx="180" cy="42" r="31"/><circle cx="180" cy="42" r="27" style="fill:var(--g-face)"/>
   <g clip-path="url(#${id}-lens)"><g transform="translate(180 42) scale(1.5) translate(-180 -43)"><g class="g-disc"></g></g></g>
   <path class="g-needle" d="M180 16V68"/></g></svg>
  <label class="g-read"><input id="mc_w" data-mc="w" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" aria-label="Gewicht"><span>kg</span></label>
  <button class="g-pad less" type="button" aria-label="0,1 kg weniger"><span>−0,1</span></button><button class="g-pad more" type="button" aria-label="0,1 kg mehr"><span>+0,1</span></button></div>`;
 const el=host.firstElementChild,dial=el.querySelector('.g-dial'),input=el.querySelector('input'),discs=el.querySelectorAll('.g-disc');
 const clamp=v=>Math.min(MAX,Math.max(MIN,v)),round=v=>Math.round(v*10)/10,snap=v=>clamp(round(v));
 const home=snap(o.start);
 let pos=home,target=home,vel=0,mode='rest',stiff=16,damp=.6,base=null,raf=0,then=0,tick=Math.round(home*10),touched=false,typed=false,today=null,grab=null;

 const at=(v,r)=>{const a=(v-base)*DEG*Math.PI/180;return [X+r*Math.sin(a),Y-r*Math.cos(a)].map(n=>+n.toFixed(2))};
 // Gezeichnet werden nur die Kilos um die Nadel herum, danach dreht sich die fertige Zeichnung.
 function build(fresh){
  base=Math.round(pos);let g='';
  for(let i=-SPAN*10;i<=SPAN*10;i++){
   const v=base+i/10;if(v<MIN-.01||v>MAX+.01)continue;
   const kind=i%10===0?'full':i%5===0?'half':'',[x1,y1]=at(v,149),[x2,y2]=at(v,{full:131,half:137}[kind]||141);
   g+=`<path class="g-t ${kind}" d="M${x1} ${y1}L${x2} ${y2}"/>`;
   if(kind==='full'){const [x,y]=at(v,109);g+=`<text class="g-num" x="${x}" y="${y}" transform="rotate(${(v-base)*DEG} ${x} ${y})">${v}</text>`}
  }
  if(o.goal!=null&&Math.abs(o.goal-base)<7){const turn=((o.goal-base)*DEG).toFixed(1),[a,b]=at(o.goal,157),[x,y]=at(o.goal,92);
   g+=`<path class="g-flag" d="M-7 -4H7L0 8Z" transform="translate(${a} ${b}) rotate(${turn})"/><text class="g-flagtext" x="${x}" y="${y}" transform="rotate(${turn} ${x} ${y})">Etappe</text>`}
  const dots=o.days.map((v,i)=>[v,(.3+i*.1).toFixed(1),3.6,'']);if(today!=null)dots.push([today,1,4.6,fresh?' now':'']);
  for(const [v,opacity,r,cls] of dots)if(v!=null&&Math.abs(v-base)<7){const [x,y]=at(v,155);g+=`<circle class="g-day${cls}" cx="${x}" cy="${y}" r="${r}" opacity="${opacity}"/>`}
  discs.forEach(d=>d.innerHTML=g);
 }
 const value=()=>mode==='drag'?round(pos):target;
 function paint(){
  if(base===null||Math.abs(pos-base)>SPAN-5)build();
  discs.forEach(d=>d.setAttribute('transform',`rotate(${(-(pos-base)*DEG).toFixed(3)} ${X} ${Y})`));
  const now=Math.round(pos*10);
  if(now!==tick){if(touched)click(Math.floor(now/10)!==Math.floor(tick/10));tick=now}
  dial.setAttribute('aria-valuenow',value());dial.setAttribute('aria-valuetext',komma(value().toFixed(1))+' kg');
 }
 const write=v=>{input.value=komma(v.toFixed(1))};
 function rest(){pos=target;vel=0;mode='rest';paint()}
 function run(){if(!raf){then=performance.now();raf=requestAnimationFrame(frame)}}
 function frame(now){
  raf=0;if(!el.isConnected)return;
  const dt=Math.min(.04,Math.max(0,(now-then)/1000));then=now;
  if(mode==='coast'){pos=target+(pos-target)*Math.exp(-FRICTION*dt);if(Math.abs(target-pos)<.012)rest();if(document.activeElement!==input){write(round(pos));o.change()}} // der Knopf nennt immer den Wert auf der Scheibe
  else if(mode==='spring'){for(let n=0;n<4;n++){const h=dt/4;vel+=(stiff*stiff*(target-pos)-2*damp*stiff*vel)*h;pos+=vel*h}
   if(Math.abs(target-pos)<.002&&Math.abs(vel)<.02)rest()}
  paint();if(mode==='spring'||mode==='coast')run();
 }
 function spring(to,s=16,d=.6){target=to;if(calm.matches)return rest();stiff=s;damp=d;mode='spring';run()}
 function touch(){touched=true;el.classList.remove('idle','saved');if(today!=null){today=null;build();paint()}}
 function nudge(d){const v=snap(value()+d);touch();spring(v,26,.55);write(v);o.change()}

 const angle=e=>{const r=el.getBoundingClientRect(),k=r.width/360;return Math.atan2((e.clientX-r.left)/k-X,Math.max(Y-(e.clientY-r.top)/k,22))*180/Math.PI};
 // Wer während des Einschwingens zugreift, beginnt beim letzten Wert, nicht auf halbem Weg dorthin.
 dial.addEventListener('pointerdown',e=>{if(e.button||grab)return;input.blur();dial.setPointerCapture(e.pointerId);touch();if(mode==='spring')pos=target;mode='drag';vel=0;grab={id:e.pointerId,a:angle(e),trail:[[e.timeStamp,pos]]};write(round(pos));paint();o.change()});
 dial.addEventListener('pointermove',e=>{if(!grab||e.pointerId!==grab.id)return;const a=angle(e);pos=clamp(pos-(a-grab.a)/DEG);grab.a=a;note(grab.trail,e.timeStamp,pos);target=round(pos);write(target);paint();o.change()});
 const drop=e=>{if(!grab||e.pointerId!==grab.id)return;const v=speed(grab.trail,e.timeStamp,pos),far=Math.abs(v)>=.6;grab=null;
  target=snap(pos+(far&&!calm.matches?v/FRICTION:0));if(far&&!calm.matches){mode='coast';run()}else{write(target);spring(target,22,.7)}o.change()};
 dial.addEventListener('pointerup',drop);dial.addEventListener('pointercancel',drop);
 dial.addEventListener('touchmove',e=>e.preventDefault(),{passive:false}); // die Seite bleibt stehen, nur die Scheibe dreht sich
 dial.addEventListener('keydown',e=>{
  const d={ArrowRight:.1,ArrowUp:.1,ArrowLeft:-.1,ArrowDown:-.1,PageUp:1,PageDown:-1}[e.key];
  if(d){e.preventDefault();nudge(d)}
  else if(e.key==='Enter'){e.preventDefault();input.form.requestSubmit()}
  else if(/^\d$/.test(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){typed=true;input.value='';input.focus()} // eine Ziffer landet gleich im Feld
 });
 hold(el.querySelector('.less'),()=>nudge(-.1));hold(el.querySelector('.more'),()=>nudge(.1));
 replaceOnTap(input);input.addEventListener('focus',()=>{if(mode!=='rest')settle();if(!typed)input.select();typed=false});
 // Getipptes bleibt, wie es ist; die Scheibe folgt nur.
 input.addEventListener('input',()=>{touch();const v=Number(input.value.trim().replace(',','.'));if(input.value.trim()&&v>=MIN&&v<=MAX)spring(v,12,.7);o.change()});
 // Wer während des Drehens speichert, bekommt den Wert, der gerade dasteht.
 function settle(){if(grab)grab=null;if(mode==='coast'||mode==='drag'){target=snap(pos);write(target)}if(mode!=='rest')rest()}

 if(o.known)write(home);
 if(!calm.matches&&o.known){pos=home-7;tick=Math.round(pos*10);spring(home,7,.38)} // schwingt ein, als wäre man gerade daraufgestiegen
 paint();
 return {
  focus:()=>dial.focus({preventScroll:true}),settle,touched:()=>touched,
  saved(v){settle();touched=false;today=v;pos=target=clamp(v);el.classList.remove('idle');el.classList.add('saved');build(true);
   if(!calm.matches){vel=5;stiff=17;damp=.16;mode='spring';run()}paint()}, // die Scheibe zittert nach, wie beim Absteigen
  stop(){cancelAnimationFrame(raf);mode='rest'}
 };
}

/* ---------- Blutdruckgerät ----------
   o.rows: [{f,label,name,unit,value,known,from,min,max}] für SYS, DIA und, wenn vorgesehen, PULS; value null = leer, from = Startpunkt beim Ziehen */
const SEG=['M5 0H29L24 6H10Z','M31 2V28L25 24V8Z','M31 32V58L25 52V36Z','M5 60H29L24 54H10Z','M3 32V58L9 52V36Z','M3 2V28L9 24V8Z','M9 27H25L28 30L25 33H9L6 30Z'];
const LIT={0:'012345',1:'12',2:'01346',3:'01236',4:'1256',5:'02356',6:'023456',7:'012',8:'0123456',9:'012356','-':'6'};
const PLACE=[[62,66],[144,66],[226,46]],HIGH=324,PX=8;
function druck(host,o){
 const id='g'+(++count),pct=v=>(v/HIGH*100).toFixed(2)+'%';
 host.innerHTML=`<div class="geraet druck" tabindex="-1" role="group" aria-label="Blutdruckgerät"><svg viewBox="0 0 360 ${HIGH}" aria-hidden="true"><defs>${bodyFill(id)}</defs>${shell(id,314)}
  <rect class="g-rim" x="16" y="16" width="224" height="286" rx="30"/><rect class="g-lcd" x="21" y="21" width="214" height="276" rx="25"/>
  <text class="g-title" x="64" y="45"></text><path class="g-heart" d="M213 47C199 38 202 29 208 29Q212 29 213 33Q214 29 218 29C224 29 227 38 213 47Z"/>
  <g>${Array.from({length:33},(_,i)=>`<rect class="g-bar" x="34" y="${(280-i*7.5).toFixed(1)}" width="${i%4===0?18:13}" height="5" rx="1"/>`).join('')}</g>
  <g class="g-rows">${o.rows.map((r,i)=>{const [y,h]=PLACE[i],small=i===2;return `<g><text x="64" y="${y+11}">${r.label}</text><g transform="translate(${small?127:102} ${y}) skewX(-5) scale(${h/60})">${[0,1,2].map(d=>`<g transform="translate(${d*40} 0)">${SEG.map(p=>`<path class="g-seg" d="${p}"/>`).join('')}</g>`).join('')}</g><rect class="g-line" x="${small?124:97}" y="${y+h+3}" width="${small?92:118}" height="2.5"/></g>`}).join('')}</g></svg>
  ${o.rows.map((r,i)=>{const [y,h]=PLACE[i],kh=i===2?50:58,key=(d,x)=>`<button class="g-key" type="button" data-d="${d}" style="left:${x}%;top:${pct(y+(h-kh)/2)};height:${pct(kh)}" aria-label="${r.name} 1 ${d<0?'weniger':'mehr'}">${d<0?'−':'+'}</button>`;
   return `<div class="g-swipe" style="top:${pct(y-8)};height:${pct(h+16)}"><input id="mc_${r.f}" data-mc="${r.f}" type="text" inputmode="numeric" autocomplete="off" maxlength="3" enterkeyhint="next" aria-label="${r.name} in ${r.unit}"></div>${key(-1,68.2)}${key(1,83.4)}`}).join('')}</div>`;
 const el=host.firstElementChild,rows=o.rows,val=rows.map(r=>r.value),all=s=>[...el.querySelectorAll(s)];
 const inputs=all('input'),keys=all('.g-key'),swipes=all('.g-swipe'),bars=all('.g-bar'),title=el.querySelector('.g-title'),groups=[...el.querySelector('.g-rows').children];
 const segs=groups.map(g=>[...g.querySelector('g').children].map(d=>[...d.children]));
 let touched=false,open=true,pump=0,timer=0,shown=null;const own=rows.map(r=>r.value==null); // own: selbst eingestellt, nicht nur vorgeschlagen
 const rolls=rows.map(()=>0);
 const lim=(i,v)=>Math.min(rows[i].max,Math.max(rows[i].min,v));
 const digits=(i,t)=>{t=String(t).slice(-3).padStart(3,' ');segs[i]?.forEach((d,n)=>d.forEach((p,k)=>p.classList.toggle('on',(LIT[t[n]]||'').includes(k))))};
 const column=(lo,hi)=>bars.forEach((b,i)=>{const v=40+i*5;b.classList.toggle('on',v>=lo&&v<=hi)}); // 40 bis 200 mmHg
 const blank=()=>{rows.forEach((_,i)=>digits(i,''));column(1,0)};
 function paint(){
  if(pump)return;
  const v=shown||val;groups.forEach((g,i)=>g.classList.toggle('hint',open&&!own[i]));
  rows.forEach((_,i)=>digits(i,open&&document.activeElement===inputs[i]?inputs[i].value||'---':v[i]==null?'---':Math.round(v[i])));
  if(v[0]!=null&&v[1]!=null)column(Math.round(v[1]),Math.round(v[0]));else column(1,0);
 }
 const write=i=>{inputs[i].value=val[i]==null?'':Math.round(val[i])};
 function endPump(){cancelAnimationFrame(pump);pump=0}
 function touch(){endPump();shown=null;touched=true;open=true;el.classList.remove('saved')}
 function set(i,v){own[i]=true;const a=Math.round(val[i]??v),b=Math.round(v=lim(i,v));val[i]=v;if(a!==b)click(Math.floor(a/10)!==Math.floor(b/10));write(i);paint();o.change()}
 const from=i=>val[i]??rows[i].from;
 function lock(on){open=!on;[...keys,...inputs].forEach(n=>n.disabled=on);if(on)inputs.forEach(n=>n.blur())}

 swipes.forEach((area,i)=>{
  let g=null,slid=false;
  area.addEventListener('pointerdown',e=>{if(e.button||g||!open)return;slid=false;cancelAnimationFrame(rolls[i]);area.setPointerCapture(e.pointerId);g={id:e.pointerId,y:e.clientY,moved:false,trail:[[e.timeStamp,from(i)]]}});
  area.addEventListener('pointermove',e=>{if(!g||e.pointerId!==g.id)return;
   if(!g.moved){if(Math.abs(e.clientY-g.y)<6)return;g.moved=slid=true;g.y=e.clientY;inputs.forEach(n=>n.blur());touch()}
   set(i,from(i)+(g.y-e.clientY)/PX);g.y=e.clientY;note(g.trail,e.timeStamp,val[i])});
  const up=e=>{if(!g||e.pointerId!==g.id)return;const {moved,trail}=g;g=null;if(!moved)return;
   const v=speed(trail,e.timeStamp,val[i]),to=lim(i,Math.round(val[i]+(Math.abs(v)<6||calm.matches?0:v/6)));let last=performance.now();
   const roll=now=>{rolls[i]=0;if(!el.isConnected)return;const k=Math.exp(-6*Math.min(.04,Math.max(0,(now-last)/1000)));last=now;const n=to+(val[i]-to)*k;
    if(Math.abs(n-to)<.3)set(i,to);else{set(i,n);rolls[i]=requestAnimationFrame(roll)}};
   rolls[i]=requestAnimationFrame(roll)};
  area.addEventListener('pointerup',up);area.addEventListener('pointercancel',up);
  area.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
  area.addEventListener('click',()=>{if(!slid&&open)inputs[i].focus()});
 });
 keys.forEach((k,n)=>{const i=n>>1,d=+k.dataset.d;hold(k,()=>{cancelAnimationFrame(rolls[i]);inputs.forEach(x=>x.blur());touch();set(i,val[i]==null?rows[i].from:Math.round(val[i])+d)})});
 // Tippen: Sobald eine Zahl vollständig ist, ist die nächste an der Reihe. Ab 30 folgt keine dritte Ziffer, Geräte messen bis 299.
 inputs.forEach((input,i)=>{
  input.addEventListener('focus',()=>{cancelAnimationFrame(rolls[i]);touch();input.value='';groups[i].classList.add('typing');paint();o.change()});
  input.addEventListener('blur',()=>{groups[i].classList.remove('typing');write(i);paint();o.change()});
  input.addEventListener('input',()=>{
   input.value=input.value.replace(/\D/g,'');if(input.value){val[i]=+input.value;own[i]=true}
   if(input.value.length===3||+input.value>=30){click(true);if(inputs[i+1])inputs[i+1].focus();else input.blur()}
   paint();o.change()});
  input.addEventListener('keydown',e=>{const d={ArrowUp:1,ArrowDown:-1}[e.key];if(d){e.preventDefault();set(i,Math.round(from(i))+d)}else if(e.key==='Enter'){e.preventDefault();input.form.requestSubmit()}});
 });
 el.addEventListener('keydown',e=>{if(e.target!==el)return;
  if(e.key==='Enter'){e.preventDefault();inputs[0].form.requestSubmit()}
  else if(/^\d$/.test(e.key)&&open&&!e.ctrlKey&&!e.metaKey&&!e.altKey)inputs[0].focus()});
 function settle(){endPump();inputs.forEach(n=>n.blur());rolls.forEach((r,i)=>{if(r){cancelAnimationFrame(r);rolls[i]=0;val[i]=Math.round(val[i])}});rows.forEach((_,i)=>write(i));paint()}
 // Die Manschette pumpt auf und lässt los, dann ruht die Anzeige auf den letzten Werten.
 function inflate(){
  const t0=performance.now(),peak=Math.min(200,Math.round(val[0]))+30;let beat=-1;blank();
  const f=now=>{if(!el.isConnected)return;const t=(now-t0)/1000;if(t>1.9){pump=0;paint();return}
   const p=t<.95?40+(peak-40)*Math.max(0,t)/.95:peak-(peak-val[1])*(t-.95)/.95;digits(0,Math.round(p));column(40,p);
   const n=Math.floor(t/.12);if(n!==beat&&t<.95){beat=n;click(false)}pump=requestAnimationFrame(f)};
  pump=requestAnimationFrame(f);
 }
 title.textContent=o.title;rows.forEach((_,i)=>write(i));
 const known=val[0]!=null&&val[1]!=null;
 paint();if(known&&!calm.matches)inflate();
 return {
  focus:()=>el.focus({preventScroll:true}),settle,touched:()=>touched,suggested:()=>rows.filter((_,i)=>!own[i]).map(r=>r.name),
  // Pause bis zur zweiten Messung: zählt die Sekunden herunter, dann weiter mit done().
  pause(seconds,done){settle();lock(true);el.classList.add('paused');title.textContent='Pause';beep(1);
   const end=Date.now()+seconds*1000,show=()=>{const s=Math.ceil((end-Date.now())/1000);if(s<=0){clearInterval(timer);beep(3);done();return}blank();digits(1,s);column(40,40+160*s/seconds)};
   timer=setInterval(show,250);show()},
  saved(mean){settle();lock(true);shown=mean;touched=false;title.textContent='Mittel';el.classList.add('saved');if(mean[2])el.style.setProperty('--beat',(60/Math.max(30,mean[2])).toFixed(2)+'s');beep(2);paint()},
  stop(){clearInterval(timer);endPump();rolls.forEach(cancelAnimationFrame)}
 };
}
/* ---------- Maßband ----------
   Das Band liegt um einen Bauch, der Messinganfang bleibt stehen; die Zahl an seiner Kante ist der Umfang.
   o.start, o.known: wie bei der Waage; o.last: letzter eigener Wert, für die Figur; o.first: erster Wert, später als Umriss
   o.weeks: frühere Werte als Punkte auf dem Band, ältester zuerst; o.change(): Wert geändert */
function band(host,o){
 const id='g'+(++count),MIN=40,MAX=200,X=180,Y=150,R=640,CM=44,DEG=CM/R*180/Math.PI,SPAN=7,FRICTION=5;
 const at=(a,r)=>[X+r*Math.sin(a*Math.PI/180),Y-R+r*Math.cos(a*Math.PI/180)].map(n=>+n.toFixed(2));
 const strip=(a,b)=>{const p=(x,r)=>at(x,r).join(' '),i=R-29,u=R+29;return `M${p(a,i)}A${i} ${i} 0 0 0 ${p(b,i)}L${p(b,u)}A${u} ${u} 0 0 1 ${p(a,u)}Z`};
 function marks(from,to,zero,dots=[]){ // Striche und Zahlen eines Stücks Band, zero liegt an der Messingkante
  let g='';
  for(let i=Math.round(from*10);i<=Math.round(to*10);i++){
   const a=(i/10-zero)*DEG,full=i%10===0,[x1,y1]=at(a,R-29),[x2,y2]=at(a,R-29+(full?24:i%5===0?17:10));
   g+=`<path class="g-cm${full?' full':''}" d="M${x1} ${y1}L${x2} ${y2}"/>`;
   if(full&&i>0){const [x,y]=at(a-.45,R+15);g+=`<text class="${i%100===0?'ten':''}" x="${x}" y="${y}" transform="rotate(${(-a).toFixed(2)} ${x} ${y})">${i/10}</text>`}
  }
  for(const [v,opacity,r,cls] of dots)if(v!=null&&v>=from&&v<=to){const [x,y]=at((v-zero)*DEG,R+22);g+=`<circle class="g-day${cls}" cx="${x}" cy="${y}" r="${r}" opacity="${opacity}"/>`}
  return g;
 }
 const clamp=v=>Math.min(MAX,Math.max(MIN,v)),round=v=>Math.round(v*10)/10,half=v=>Math.round(v*2)/2,snap=v=>clamp(round(v));
 const home=snap(o.start),mid=o.last??home;
 const figure=v=>{const w=112+Math.max(-26,Math.min(26,(v-mid)*5)),l=X-w,r=X+w; // folgt dem Band
  return `M${X-104} -10C${X-108} 50 ${l} 84 ${l} 150C${l} 190 ${X-112} 210 ${X-116} 320H${X+116}C${X+112} 210 ${r} 190 ${r} 150C${r} 84 ${X+108} 50 ${X+104} -10Z`};
 const line=(d,u)=>`M${at(d,R-u).join(' ')}L${at(d,R+u).join(' ')}`,rivet=(x,y)=>`<circle class="g-rivet" cx="${x}" cy="${y}" r="2.6"/>`;
 host.innerHTML=`<div class="geraet band${o.known?' idle':''}"><svg viewBox="0 0 360 310"><defs>
  <clipPath id="${id}-frame"><rect x="4" y="2" width="352" height="306" rx="46"/></clipPath><clipPath id="${id}-round"><path class="g-body"/></clipPath>
  <linearGradient id="${id}-shirt"><stop class="g-body-b" offset="0"/><stop class="g-body-a" offset=".3"/><stop class="g-body-a" offset=".72"/><stop class="g-body-b" offset="1"/></linearGradient>
  <linearGradient id="${id}-turn"><stop offset="0" stop-color="#07323b" stop-opacity=".5"/><stop offset=".14" stop-color="#07323b" stop-opacity="0"/><stop offset=".86" stop-color="#07323b" stop-opacity="0"/><stop offset="1" stop-color="#07323b" stop-opacity=".5"/></linearGradient></defs>
  <g clip-path="url(#${id}-frame)"><rect class="g-room" width="360" height="310"/>
   <path class="g-arm" d="M70 -10C40 40 26 100 22 170C20 214 18 250 14 320H-20V-10ZM290 -10C320 40 334 100 338 170C340 214 342 250 346 320H380V-10Z"/>
   <path class="g-body" fill="url(#${id}-shirt)"/>
   <g clip-path="url(#${id}-round)">
    <path class="g-jeans" d="M0 226Q180 254 360 226V320H0Z"/><path class="g-belt" d="M0 226Q180 254 360 226V240Q180 268 0 240Z"/><path class="g-seam" d="M180 254V320"/><circle class="g-rivet" cx="180" cy="247" r="5"/>
    <g class="g-tape" role="slider" tabindex="0" aria-label="Maßband" aria-valuemin="${MIN}" aria-valuemax="${MAX}">
     <path class="g-cloth" d="${strip(-20,20)}"/><g class="g-run"></g>
     <path class="g-shade" d="${strip(0,20)}" transform="translate(0 3)"/><path class="g-cloth" d="${strip(0,20)}"/>${marks(1,8,0)}
     <path class="g-brass" d="${strip(0,2.1)}"/><path class="g-edge" d="${line(.35,24)}"/>${rivet(...at(1.25,R-14))}${rivet(...at(1.25,R+14))}
     <rect y="100" width="360" height="92" fill="url(#${id}-turn)"/></g></g>
   <path class="g-ghost" d="${o.first==null?'':figure(o.first)}"/></g></svg>
  <label class="g-print"><input id="band_cm" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" aria-label="Bauchumfang in Zentimetern"><span>cm</span></label>
  <button class="g-pocket less" type="button" aria-label="0,1 cm weniger">−0,1</button><button class="g-pocket more" type="button" aria-label="0,1 cm mehr">+0,1</button></div>`;
 const el=host.firstElementChild,tape=el.querySelector('.g-tape'),input=el.querySelector('input'),cloth=el.querySelector('.g-run'),bodies=el.querySelectorAll('.g-body');
 let pos=home,target=home,vel=0,mode='rest',base=null,raf=0,then=0,tick=Math.round(home*2),touched=false,typed=false,now=null,grab=null;
 function build(){
  base=Math.round(pos);
  const dots=o.weeks.map((v,i,all)=>[v,(.85-(all.length-1-i)*.1).toFixed(2),3.6,'']);if(now!=null)dots.push([now,1,5,' now']);
  cloth.innerHTML=marks(Math.max(MIN,base-SPAN),Math.min(MAX,base+SPAN),base,dots);
 }
 const value=()=>mode==='drag'||mode==='coast'?half(pos):target;
 const write=v=>{input.value=komma(v.toFixed(1))};
 function paint(){
  if(base===null||Math.abs(pos-base)>SPAN-5)build();
  cloth.setAttribute('transform',`rotate(${((pos-base)*DEG).toFixed(3)} ${X} ${Y-R})`);
  const d=figure(pos);bodies.forEach(b=>b.setAttribute('d',d));
  const n=Math.round(pos*2);if(n!==tick){if(touched)click(n%2===0);tick=n}
  tape.setAttribute('aria-valuenow',value());tape.setAttribute('aria-valuetext',komma(value().toFixed(1))+' Zentimeter');
 }
 function rest(){pos=target;vel=0;mode='rest';paint()}
 function run(){if(!raf){then=performance.now();raf=requestAnimationFrame(frame)}}
 function frame(t){
  raf=0;if(!el.isConnected)return;
  const dt=Math.min(.04,Math.max(0,(t-then)/1000));then=t;
  if(mode==='coast'){pos=target+(pos-target)*Math.exp(-FRICTION*dt);if(Math.abs(target-pos)<.02)rest();write(value());o.change()}
  else if(mode==='spring'){for(let n=0;n<4;n++){const h=dt/4;vel+=(324*(target-pos)-21.6*vel)*h;pos+=vel*h}
   if(Math.abs(target-pos)<.005&&Math.abs(vel)<.03)rest()}
  paint();if(mode==='spring'||mode==='coast')run();
 }
 function spring(to){target=to;if(calm.matches)return rest();mode='spring';run()}
 function touch(){touched=true;el.classList.remove('idle','saved');if(now!=null){now=null;build()}}
 function nudge(d){const v=snap(value()+d);touch();spring(v);write(v);o.change()}
 // Nach rechts gezogen wird das Band enger. Ein Zug rastet auf halbe Zentimeter, die Hosentaschen gehen in Zehnteln.
 tape.addEventListener('pointerdown',e=>{if(e.button||grab)return;input.blur();tape.setPointerCapture(e.pointerId);touch();if(mode==='spring')pos=target;vel=0;
  target=value();mode='hold';grab={id:e.pointerId,x:e.clientX,trail:[[e.timeStamp,pos]]};write(target);paint();o.change()});
 tape.addEventListener('pointermove',e=>{if(!grab||e.pointerId!==grab.id)return;
  if(mode==='hold'){if(Math.abs(e.clientX-grab.x)<3)return;mode='drag'}
  pos=clamp(pos-(e.clientX-grab.x)*360/el.getBoundingClientRect().width/CM);grab.x=e.clientX;note(grab.trail,e.timeStamp,pos);target=half(pos);write(target);paint();o.change()});
 const drop=e=>{if(!grab||e.pointerId!==grab.id)return;const v=mode==='drag'?speed(grab.trail,e.timeStamp,pos):0;grab=null;
  if(Math.abs(v)>1.5&&!calm.matches){target=clamp(half(pos+v/FRICTION));mode='coast';run()}else spring(target);o.change()};
 tape.addEventListener('pointerup',drop);tape.addEventListener('pointercancel',drop);
 tape.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
 tape.addEventListener('keydown',e=>{
  const d={ArrowRight:.1,ArrowUp:.1,ArrowLeft:-.1,ArrowDown:-.1,PageUp:1,PageDown:-1}[e.key];
  if(d){e.preventDefault();nudge(d)}
  else if(e.key==='Enter'){e.preventDefault();input.form.requestSubmit()}
  else if(/^\d$/.test(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){typed=true;input.value='';input.focus()}
 });
 hold(el.querySelector('.less'),()=>nudge(-.1));hold(el.querySelector('.more'),()=>nudge(.1));
 replaceOnTap(input);input.addEventListener('focus',()=>{settle();if(!typed)input.select();typed=false});
 input.addEventListener('input',()=>{touch();const v=Number(input.value.trim().replace(',','.'));if(input.value.trim()&&v>=MIN&&v<=MAX)spring(v);o.change()});
 function settle(){grab=null;if(mode==='coast'){target=half(pos);write(target)}if(mode!=='rest')rest()}

 if(o.known)write(home);
 if(!calm.matches&&o.known){pos=clamp(home+3);tick=Math.round(pos*2);spring(home)} // das Band zieht sich zu
 paint();
 return {
  focus:()=>tape.focus({preventScroll:true}),settle,touched:()=>touched,min:MIN,max:MAX,
  saved(v){settle();touched=false;now=v;pos=target=clamp(v);el.classList.remove('idle');el.classList.add('saved');build();
   if(!calm.matches){vel=-9;mode='spring';run()}paint()}, // ein letzter kurzer Zug
  stop(){cancelAnimationFrame(raf);mode='rest'}
 };
}

/* ---------- Stoppuhr ----------
   Ein Umlauf des roten Zeigers sind 24 Stunden, die kleinen Zifferblätter zeigen Minuten und Sekunden.
   Sie rechnet immer aus Beginn und Ende, deshalb stimmt sie auch, wenn die App zwischendurch zu war.
   o.press(): Drücker betätigt; o.second(): eine Sekunde ist vergangen */
function stoppuhr(host,o){
 const id='g'+(++count),X=180,Y=232,DAY=864e5,SUB=54;
 const at=(deg,r,y=Y)=>{const a=deg*Math.PI/180;return `${(X+r*Math.sin(a)).toFixed(2)} ${(y-r*Math.cos(a)).toFixed(2)}`};
 const circle=r=>`M${X} ${Y-r}A${r} ${r} 0 0 1 ${X} ${Y+r}A${r} ${r} 0 0 1 ${X} ${Y-r}`;
 const ticks=Array.from({length:96},(_,i)=>`<path class="g-t ${i%4?i%2?'':'half':'full'}" d="M${at(i*3.75,131)}L${at(i*3.75,i%4?i%2?126:124:119)}"/>`).join('');
 const numbers=Array.from({length:12},(_,i)=>{const [x,y]=at((i+1)*30,103).split(' ');return `<text class="g-num" x="${x}" y="${(+y+6.5).toFixed(2)}">${(i+1)*2}</text>`}).join('');
 const small=(y,label,hand)=>`<circle class="g-sub" cx="${X}" cy="${y}" r="37"/>${Array.from({length:12},(_,i)=>`<path class="g-t ${i%3?'':'full'}" d="M${at(i*30,34,y)}L${at(i*30,i%3?30:27,y)}"/>`).join('')}<text class="g-sublabel" x="${X}" y="${y+20}">${label}</text><g class="${hand}"><path d="M${X} ${y+8}V${y-29}"/><circle cx="${X}" cy="${y}" r="3.4"/></g>`;
 host.innerHTML=`<div class="geraet uhr"><svg viewBox="0 0 360 404" aria-hidden="true" focusable="false"><defs>
  <linearGradient id="${id}-steel" x1="0" y1="0" x2="1" y2="1"><stop class="g-st-a" offset="0"/><stop class="g-st-b" offset=".34"/><stop class="g-st-a" offset=".55"/><stop class="g-st-c" offset="1"/></linearGradient>
  <linearGradient id="${id}-bezel" x1="0" y1="0" x2="1" y2="1"><stop class="g-st-c" offset="0"/><stop class="g-st-b" offset=".5"/><stop class="g-st-a" offset="1"/></linearGradient>
  <linearGradient id="${id}-cap" x1="0" y1="0" x2="1" y2="0"><stop class="g-st-c" offset="0"/><stop class="g-st-a" offset=".3"/><stop class="g-st-b" offset=".65"/><stop class="g-st-c" offset="1"/></linearGradient>
  <linearGradient id="${id}-face" x1="0" y1="0" x2="0" y2="1"><stop class="g-face-a" offset="0"/><stop class="g-face-b" offset="1"/></linearGradient></defs>
  <circle cx="180" cy="42" r="33" fill="none" stroke="url(#${id}-bezel)" stroke-width="7"/>
  <g class="g-cap"><rect x="171" y="36" width="18" height="34" fill="url(#${id}-cap)"/><rect class="g-capedge" x="149" y="12" width="62" height="30" rx="7" fill="url(#${id}-cap)"/>${Array.from({length:9},(_,i)=>`<path class="g-knurl" d="M${156+i*6} 17V37"/>`).join('')}</g>
  <rect x="160" y="56" width="40" height="22" rx="4" fill="url(#${id}-cap)"/>
  <circle class="g-steelrim" cx="180" cy="238" r="163"/><circle cx="180" cy="232" r="163" fill="url(#${id}-steel)"/><circle cx="180" cy="232" r="150" fill="url(#${id}-bezel)"/>
  <circle cx="180" cy="232" r="145" fill="url(#${id}-face)"/>
  <path class="g-track" d="${circle(138)}"/><path class="g-aim" d="${circle(138)}" pathLength="24"/><path class="g-gone" d="${circle(138)}" pathLength="24"/>
  ${ticks}${numbers}<path class="g-mark" d="M-8 -145H8L0 -129Z"/>
  ${small(Y-SUB,'Min','g-min')}${small(Y+SUB,'Sek','g-sec')}
  <g class="g-hour"><path d="M178.2 262L177 232L179.2 100H180.8L183 232L181.8 262Z"/><circle cx="180" cy="262" r="6.5"/><circle cx="180" cy="232" r="9"/></g><circle class="g-hub" cx="180" cy="232" r="3.6"/>
  <path class="g-glint" d="M44 156A156 156 0 0 1 104 96"/></svg>
  <button class="g-crown" type="button" tabindex="-1" aria-hidden="true"></button></div>`; // doppelt zum Knopf darunter, deshalb nicht für Screenreader
 const el=host.firstElementChild,$=s=>el.querySelector(s),hands=[[$('.g-hour'),Y],[$('.g-min'),Y-SUB],[$('.g-sec'),Y+SUB]];
 const mark=$('.g-mark'),aim=$('.g-aim'),gone=$('.g-gone'),crown=$('.g-crown');
 let fast=null,turn=[0,0,0],timer=0,raf=0,last=-1;
 const elapsed=()=>fast?Math.max(0,(fast.end??Date.now())-fast.start):0;
 const turns=ms=>[ms/DAY*360,ms%36e5/36e5*360,Math.floor(ms%6e4/200)*200/6e4*360]; // fünf Schläge je Sekunde, wie ein Uhrwerk
 function paint(){
  hands.forEach(([hand,y],i)=>hand.setAttribute('transform',`rotate(${(turn[i]%360).toFixed(2)} ${X} ${y})`));
  gone.setAttribute('stroke-dasharray',`${Math.min(24,turn[0]/15).toFixed(3)} 24.1`);
 }
 function beat(){
  if(!el.isConnected)return stop();
  const ms=elapsed(),second=Math.floor(ms/1000);
  if(!raf&&!(calm.matches&&second===last)){turn=turns(ms);paint()}
  el.classList.toggle('reached',ms>=(fast?.goal||Infinity)*36e5);
  if(second!==last){last=second;o.second?.()}
 }
 // Die Zeiger fliegen zum neuen Stand, zum Beispiel beim Start zurück auf null.
 function fly(){
  cancelAnimationFrame(raf);const from=turn,t0=performance.now();
  const step=now=>{raf=0;if(!el.isConnected)return;const k=Math.min(1,Math.max(0,(now-t0)/520)),e=1-(1-k)**3,to=turns(elapsed());
   turn=to.map((v,i)=>from[i]+(v-from[i])*e);paint();if(k<1)raf=requestAnimationFrame(step)};
  raf=requestAnimationFrame(step);
 }
 function stop(){clearInterval(timer);timer=0;cancelAnimationFrame(raf);raf=0}
 // next: {start,end,goal}, ohne end läuft sie, null steht auf null; goal: Ziel, das die Marke zeigt
 function show(next,goal,move){
  clearInterval(timer);timer=0;last=-1;fast=next&&{...next,goal};
  mark.setAttribute('transform',`translate(${X} ${Y}) rotate(${goal*15})`);aim.setAttribute('stroke-dasharray',`${goal} 24.1`);
  if(move&&!calm.matches)fly();else{cancelAnimationFrame(raf);raf=0;turn=turns(elapsed());paint()}
  beat();if(fast&&fast.end==null)timer=setInterval(beat,200);
 }
 crown.addEventListener('click',()=>o.press());
 return {show,stop,
  press(){el.classList.remove('pressed');void el.offsetWidth;el.classList.add('pressed');wake();
   if(audible())click(true);else if(ton)audio?.resume().then(()=>click(true)).catch(()=>{})}}; // der erste Druck weckt den Ton erst
}

window.Geraete={waage,druck,band,stoppuhr,setSound(on){ton=on;if(on)wake()}};
})();
