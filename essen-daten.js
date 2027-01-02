// Wochenplan, Rezepte, Vorkochen, Einkaufsliste und Fasten: gemeinsame Daten für essen/index.html
// und die Karte "Heute auf dem Plan" in index.html. Kein Build-Schritt, keine Abhängigkeiten.
// Dieses Repository ist öffentlich: hier stehen nur allgemeine Rezepte, keine Gesundheitsangaben.
(function(root){
'use strict';
const KEY='ketoEssen_v1';

// kh = Netto-Kohlenhydrate je Portion in g, geschätzt aus üblichen Nährwerttabellen.
const RECIPES=[
 {id:'muffins',name:'Eimuffins',kh:3,yield:'6 Stück, 2 pro Frühstück',
  ingredients:['6 Eier','100 g aufgetauter Blattspinat, gut ausgedrückt','½ rote Paprika, gewürfelt','75 g Feta, zerbröselt','Pfeffer, Oregano, eine kleine Prise Salz'],
  steps:'Alles verquirlen, in 6 gefettete Muffinmulden füllen und bei 180 °C 20 Minuten backen. Kalt essen oder 30 Sekunden in der Mikrowelle wärmen.'},
 {id:'skyr',name:'Skyr-Bowl',kh:10,yield:'1 Portion',
  ingredients:['150 g Skyr natur','50 g TK-Himbeeren','25 g Walnüsse','1 EL Chiasamen','Zimt oder Vanille, bei Bedarf Süßstoff'],
  steps:'Die Himbeeren am Abend vorher in die Schüssel geben, damit sie auftauen.'},
 {id:'haehnchen',name:'Hähnchen-Ofengemüse',kh:10,yield:'3 Portionen',
  ingredients:['600 g Hähnchenbrust in Stücken','2 Zucchini','1 rote Paprika','400 g Brokkoliröschen','3 EL Olivenöl','2 TL Paprika edelsüß','1 TL Oregano','2 Knoblauchzehen','Salz, Pfeffer'],
  steps:'Alles auf einem Blech mit Backpapier mischen und bei 200 °C 25–30 Minuten backen. Beim Essen Zitrone darüber auspressen.'},
 {id:'rind',name:'Rind-Blumenkohlreis-Bowl',kh:10,yield:'3 Portionen',
  ingredients:['500 g mageres Rinderhackfleisch','1 kleine Zwiebel','2 Knoblauchzehen','1 EL Olivenöl','2 TL Paprika edelsüß','1 TL Kreuzkümmel','600 g TK-Blumenkohlreis','200 g TK-Blattspinat','Salz, Pfeffer','½ Avocado pro Portion, frisch dazu'],
  steps:'Hackfleisch mit Zwiebel und Knoblauch anbraten, Gewürze zugeben, dann Blumenkohlreis und Spinat. 8–10 Minuten garen, bis die Flüssigkeit weg ist.'},
 {id:'lachs',name:'Lachs mit grünen Bohnen',kh:6,yield:'2 Portionen',
  ingredients:['2 TK-Lachsfilets','300 g TK-grüne Bohnen','2 EL Olivenöl','Zitrone, Dill'],
  steps:'Den Lachs gefroren bei 200 °C 20–25 Minuten backen oder nach Packungsangabe. Bohnen 6–8 Minuten kochen, mit Öl, Zitrone und Dill anmachen. Kalt essen oder etwa 2 Minuten bei mittlerer Leistung in der Mikrowelle wärmen.'},
 {id:'thunfisch',name:'Thunfisch-Ei-Salat',kh:5,yield:'1 Portion',
  ingredients:['2 große Handvoll Blattsalat','1 Dose Thunfisch im eigenen Saft','1 gekochtes Ei','¼ Gurke','6 Oliven','30 g Feta','1 EL Olivenöl','1 TL Essig'],
  steps:'Nichts zu kochen. Die Box für Dienstag wird am Sonntag ohne Thunfisch, Ei und Dressing gepackt. Den Salat am Freitag frisch zusammenstellen, geschnittener Salat hält keine fünf Tage.'},
 {id:'pute',name:'Puten-Zucchini-Pfanne',kh:5,yield:'2 Portionen',
  ingredients:['300 g Putenbruststreifen','2 Zucchini in halben Scheiben','2 EL Olivenöl','2 Knoblauchzehen','Paprika edelsüß, Oregano'],
  steps:'Die Pute 4 Minuten braten, Zucchini und Gewürze zugeben, weitere 6–8 Minuten garen. Die Zucchini etwas fest lassen, dann übersteht sie das Aufwärmen.'},
 {id:'chia',name:'Chia-Pudding',kh:3,yield:'1 Glas',
  ingredients:['25 g Chiasamen','150 ml ungesüßte Mandelmilch','Zimt','40 g Himbeeren obendrauf'],
  steps:'Verrühren, 5 Minuten warten, noch einmal rühren und über Nacht in den Kühlschrank stellen.'},
 {id:'schoko',name:'Zartbitterschokolade mit Mandeln',kh:5,yield:'1 Portion',
  ingredients:['20 g Zartbitterschokolade mit 85 % Kakao','20 g Mandeln'],steps:''}
];
const RECIPE=Object.fromEntries(RECIPES.map(r=>[r.id,r]));
const SLOTS=[['f','Frühstück'],['m','Mittag'],['a','Abend'],['s','Snack']];

// Index = Date.getDay(), also 0 = Sonntag.
const day=(f,m,a,s,evening=[])=>({meals:{f,m,a,s},evening});
const HIMBEEREN='Himbeeren für die Skyr-Bowl in die Schüssel geben';
const WEEK=[
 {free:{f:'Eimuffins oder Skyr-Bowl',m:'Gemeinsames Essen ohne Stärkebeilage',a:'Ein Abendessen aus der Liste',s:'Einer der beiden Snacks'},khAbout:30,evening:[],prep:true},
 day('muffins','haehnchen','lachs','schoko',[HIMBEEREN]),
 day('skyr','rind','thunfisch','chia'),
 day('muffins','haehnchen','pute','schoko',['Rind-Bowl und Lachs vom Gefrierfach in den Kühlschrank legen',HIMBEEREN]),
 day('skyr','rind','lachs','chia',['Hähnchen und 2 Eimuffins vom Gefrierfach in den Kühlschrank legen']),
 day('muffins','haehnchen','thunfisch','schoko',['Rind-Bowl und Pute vom Gefrierfach in den Kühlschrank legen',HIMBEEREN]),
 day('skyr','rind','pute','schoko')
];

const PREP=[
 'Backofen auf 200 °C vorheizen. Spinat zum Auftauen aus dem Gefrierfach nehmen.',
 'Gemüse für das Ofengemüse schneiden, mit Hähnchen, Öl und Gewürzen mischen und 25–30 Minuten backen.',
 'Die 2 gefrorenen Lachsfilets mit Öl und Dill auf ein zweites Blech legen und 20–25 Minuten mitbacken.',
 'Während der Ofen läuft, die Rind-Blumenkohlreis-Bowl in einer großen Pfanne kochen.',
 'Grüne Bohnen 6–8 Minuten kochen und herausheben, dann 2 Eier 9 Minuten im selben Wasser kochen.',
 'Die Eimuffins anrühren. Wenn die Bleche fertig sind, den Ofen auf 180 °C stellen und die Muffins 20 Minuten backen.',
 'Die Pfanne auswischen und die Puten-Zucchini-Pfanne braten.',
 '2 Gläser Chia-Pudding anrühren und in den Kühlschrank stellen.',
 'Die Salatbox für Dienstag mit Salat, Gurke, Oliven und Feta packen. Thunfisch, Ei und Dressing kommen erst beim Essen dazu.',
 'Alles in Dosen portionieren und mit dem Wochentag beschriften.'
];
const PREP_RESULT='3 Hähnchen-Mittagessen, 3 Rind-Mittagessen, 2 Lachs-Abendessen, 2 Puten-Abendessen, die Salatbox für Dienstag, 6 Eimuffins, 2 gekochte Eier und 2 Chia-Puddings.';
const STORAGE=[
 {where:'Kühlschrank',items:[['Mittag','Hähnchen für Mo und Mi, Rind für Di'],['Abend','Lachs für Mo, Salatbox für Di, Pute für Mi'],['Frühstück, Snacks','4 Eimuffins, gekochte Eier, Chia-Puddings']]},
 {where:'Gefrierfach',items:[['Mittag','Rind für Do und Sa, Hähnchen für Fr'],['Abend','Lachs für Do, Pute für Sa'],['Frühstück, Snacks','2 Eimuffins für Fr']]}
];

const SHOP=[
 {group:'Fleisch, Fisch und Kühlregal',items:[['haehnchenbrust','Hähnchenbrust','600 g'],['rinderhack','Rinderhackfleisch, mager','500 g'],['putenstreifen','Putenbruststreifen','300 g'],['eier','Eier','10'],['skyr','Skyr natur','500 g'],['feta','Feta','1 Packung'],['mandelmilch','Mandelmilch, ungesüßt','1 l']]},
 {group:'Gemüse und Obst',items:[['zucchini','Zucchini','4'],['paprika','Rote Paprika','2'],['brokkoli','Brokkoli','400 g'],['avocado','Avocados','2'],['gurke','Gurke','1'],['salat','Blattsalat','2 Beutel'],['zitronen','Zitronen','2'],['zwiebel','Zwiebel, klein','1'],['knoblauch','Knoblauch','1 Knolle']]},
 {group:'Tiefkühl',items:[['lachs','Lachsfilets','2'],['blumenkohlreis','Blumenkohlreis (oder Röschen, fein gehackt)','600 g'],['spinat','Blattspinat','300 g'],['bohnen','Grüne Bohnen','300 g'],['himbeeren','Himbeeren','250 g']]},
 {group:'Vorrat',items:[['thunfisch','Thunfisch im eigenen Saft','2 Dosen'],['oliven','Oliven','1 Glas'],['walnuesse','Walnüsse','1 Beutel'],['mandeln','Mandeln','1 Beutel'],['chiasamen','Chiasamen','1 Beutel'],['schokolade','Zartbitterschokolade, 85 % Kakao','1 Tafel']]}
];
const AT_HOME=['Olivenöl','Paprika edelsüß','Kreuzkümmel','Oregano','Dill','Zimt','Essig','Salz','Pfeffer'];
const PLAN_ITEMS=SHOP.flatMap(g=>g.items.map(([id,name,amount])=>({id,name,amount,group:g.group})));

/* ---------- state ---------- */
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const isCents=v=>Number.isSafeInteger(v)&&v>=0&&v<=9999999;
const isDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v);
const MAX_OWN=100,MAX_NAME=80;
// Fasten: Beginn und Ende als Zeitpunkte in ms, ohne Ende läuft es noch. Ziel in Stunden.
const FAST_GOALS=[12,14,16,18],FAST_GOAL=16,HOUR=36e5,FAST_MIN=6e4;
const isTime=v=>Number.isSafeInteger(v)&&v>0;
const isGoal=v=>FAST_GOALS.includes(v);
function normalizeFasts(list){
 const out=[],ids=new Set();
 for(const f of Array.isArray(list)?list:[]){
  if(!isObject(f)||typeof f.id!=='string'||!/^f[a-z0-9]+$/.test(f.id)||ids.has(f.id)||!isTime(f.start)||f.end!=null&&!(isTime(f.end)&&f.end>f.start))continue;
  ids.add(f.id);out.push({id:f.id,start:f.start,...(f.end!=null?{end:f.end}:{}),goal:isGoal(f.goal)?f.goal:FAST_GOAL});
 }
 out.sort((a,b)=>a.start-b.start||(a.id<b.id?-1:1));
 // Nur das zuletzt begonnene kann noch laufen. Zwei laufende gibt es, wenn zwei Geräte ohne Abgleich begonnen haben.
 return out.filter((f,i)=>f.end!=null||i===out.length-1);
}
// Accepts anything (missing, damaged or imported data) and returns a complete, safe state.
function normalize(raw){
 const r=isObject(raw)?raw:{},shop=isObject(r.shop)?r.shop:{};
 const eaten={};
 for(const [date,slots] of Object.entries(isObject(r.eaten)?r.eaten:{})){
  if(!isDate(date)||!Array.isArray(slots))continue;
  const kept=SLOTS.map(s=>s[0]).filter(s=>slots.includes(s));
  if(kept.length)eaten[date]=kept;
 }
 const own=[],ids=new Set(PLAN_ITEMS.map(i=>i.id));
 for(const item of Array.isArray(shop.own)?shop.own:[]){
  if(own.length>=MAX_OWN||!isObject(item)||typeof item.id!=='string'||!/^own-[a-z0-9]+$/.test(item.id)||ids.has(item.id)||typeof item.name!=='string'||!item.name.trim())continue;
  ids.add(item.id);own.push({id:item.id,name:item.name.trim().slice(0,MAX_NAME)});
 }
 const prices={};
 for(const [id,cents] of Object.entries(isObject(shop.prices)?shop.prices:{}))if(ids.has(id)&&isCents(cents))prices[id]=cents;
 return {version:1,eaten,
  prep:PREP.map((_,i)=>i).filter(i=>Array.isArray(r.prep)&&r.prep.includes(i)),
  shop:{done:[...ids].filter(id=>Array.isArray(shop.done)&&shop.done.includes(id)),prices,own,budget:isCents(shop.budget)&&shop.budget>0?shop.budget:null},
  fasts:normalizeFasts(r.fasts),fastGoal:isGoal(r.fastGoal)?r.fastGoal:FAST_GOAL};
}
function load(){
 try{return normalize(JSON.parse(localStorage.getItem(KEY)))}catch(e){return normalize(null)}
}
// Reads the newest stored state, applies one change and writes it back. Returns false when storage fails.
function update(change){
 const state=load();change(state);
 try{localStorage.setItem(KEY,JSON.stringify(normalize(state)))}catch(e){return false}
 root.KetoSync?.changed('essen');root.KetoReminder?.changed();return true;
}

/* ---------- plan ---------- */
const parse=iso=>{const [y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d)};
function dayPlan(iso){
 const plan=WEEK[parse(iso).getDay()];
 const meals=SLOTS.map(([slot,label])=>{
  const recipe=plan.meals?RECIPE[plan.meals[slot]]:null;
  return {slot,label,name:recipe?recipe.name:plan.free[slot],kh:recipe?recipe.kh:null,recipe:recipe?recipe.id:null};
 });
 return {meals,evening:plan.evening,prep:!!plan.prep,total:plan.meals?meals.reduce((n,m)=>n+m.kh,0):null,about:plan.khAbout||null};
}
function eatenOn(iso,state=load()){
 const slots=state.eaten[iso]||[],plan=dayPlan(iso);
 return {slots,kh:plan.meals.filter(m=>slots.includes(m.slot)).reduce((n,m)=>n+(m.kh||0),0)};
}
function toggleMeal(iso,slot){
 return update(s=>{const set=new Set(s.eaten[iso]||[]);if(set.has(slot))set.delete(slot);else set.add(slot);s.eaten[iso]=[...set]});
}

/* ---------- Fasten ---------- */
// running: das laufende Fasten; last: das zuletzt beendete; goal: Ziel in Stunden, auch für das nächste
function fasting(state=load()){
 const running=state.fasts.find(f=>f.end==null)||null,done=state.fasts.filter(f=>f.end!=null);
 return {running,last:done.reduce((a,b)=>a&&a.end>b.end?a:b,null),done,goal:running?running.goal:state.fastGoal};
}
// Bis wann Zeit zum Essen ist: ab dem Ende des letzten Fastens die Stunden, die das Ziel vom Tag übrig lässt.
const eatUntil=({last,goal})=>last?last.end+(24-goal)*HOUR:0;
// Die nächsten zwei Zeitpunkte für Mitteilungen. Läuft ein Fasten: wann das Ziel erreicht ist. Sonst: wann die Zeit zum
// Essen endet, und wenn das vorbei ist, um dieselbe Uhrzeit am nächsten Tag.
function fastMoments(now=Date.now(),state=load()){
 const f=fasting(state);
 if(f.running){const at=f.running.start+f.goal*HOUR;return {eat:at>now?at:null,fast:null}}
 if(!f.last)return {eat:null,fast:null};
 const at=new Date(eatUntil(f));
 if(at<=now){const d=new Date(now);d.setHours(at.getHours(),at.getMinutes(),at.getSeconds(),0);if(d<=now)d.setDate(d.getDate()+1);return {eat:null,fast:d.getTime()}}
 return {eat:null,fast:at.getTime()};
}
function startFast(now=Date.now()){
 return update(s=>{if(!fasting(s).running)s.fasts.push({id:'f'+now.toString(36)+Math.random().toString(36).slice(2,6),start:now,goal:s.fastGoal})});
}
// Unter einer Minute war es ein Versehen und wird nicht aufgehoben.
function stopFast(now=Date.now()){
 return update(s=>{const f=fasting(s).running;if(!f)return;if(now-f.start<FAST_MIN)s.fasts=s.fasts.filter(x=>x!==f);else f.end=now});
}
// Nimmt das Beenden zurück, solange noch kein neues läuft.
function resumeFast(id){return update(s=>{const f=s.fasts.find(x=>x.id===id);if(f&&f===s.fasts.at(-1))delete f.end})}
const removeFast=id=>update(s=>{s.fasts=s.fasts.filter(f=>f.id!==id)});
const setFastGoal=goal=>update(s=>{s.fastGoal=goal;const f=fasting(s).running;if(f)f.goal=goal});
// Ändert Beginn oder Ende. Antwort: '' wenn gespeichert, sonst der Grund, warum nicht.
function moveFast(id,change,now=Date.now()){
 const all=load().fasts,f=all.find(x=>x.id===id);if(!f)return 'Dieses Fasten gibt es nicht mehr';
 const next={...f,...change},end=next.end??now;
 if(!isTime(next.start)||!isTime(end))return 'Bitte Datum und Uhrzeit angeben';
 if(next.start>now||end>now)return 'Der Zeitpunkt liegt in der Zukunft';
 if(next.end!=null&&next.end-next.start<FAST_MIN)return 'Das Ende muss nach dem Beginn liegen';
 if(all.some(x=>x.id!==id&&next.start<(x.end??now)&&x.start<end))return 'Das überschneidet sich mit einem anderen Fasten';
 return update(s=>{const x=s.fasts.find(y=>y.id===id);if(x)Object.assign(x,change)})?'':'Speichern nicht möglich';
}
function hoursText(ms){const min=Math.max(0,Math.floor(ms/6e4)),h=Math.floor(min/60),m=min%60;return h?`${h} Std.${m?` ${m} Min.`:''}`:`${m} Min.`}

/* ---------- money: integer cents only ---------- */
// '' → null (no price), unreadable text → NaN.
function parseCents(text){
 const t=String(text).trim().replace(/\s*€$/,'');
 if(!t)return null;
 const m=/^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(t);
 return m?Number(m[1])*100+Number((m[2]||'').padEnd(2,'0')):NaN;
}
const formatCents=c=>(c/100).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
const centsInput=c=>c==null?'':(c/100).toFixed(2).replace('.',',');
function shopItems(state){return [...PLAN_ITEMS,...state.shop.own.map(i=>({...i,amount:'',group:'Eigene Artikel',own:true}))]}
function shopTotals(state){
 const {done,prices,budget}=state.shop,items=shopItems(state);
 const sum=list=>list.reduce((n,i)=>n+(prices[i.id]??0),0),missing=list=>list.filter(i=>prices[i.id]==null).length;
 const cart=items.filter(i=>done.includes(i.id)),cartCents=sum(cart);
 return {count:items.length,doneCount:cart.length,cartCents,cartMissing:missing(cart),knownCents:sum(items),missing:missing(items),
  budget,leftCents:budget==null?null:budget-cartCents};
}

root.KetoPlan={KEY,RECIPES,RECIPE,SLOTS,WEEK,PREP,PREP_RESULT,STORAGE,SHOP,AT_HOME,MAX_NAME,MAX_OWN,normalize,load,update,dayPlan,eatenOn,toggleMeal,parseCents,formatCents,centsInput,shopItems,shopTotals,
 FAST_GOALS,HOUR,fasting,eatUntil,fastMoments,startFast,stopFast,resumeFast,removeFast,setFastGoal,moveFast,hoursText};
})(window);
