// Two things that bring the user back: which days count as kept, and the optional reminder on the phone.
//
// A web page cannot notify by itself while it is closed. The reminder comes from a small sender that the user
// runs in their own Cloudflare account (folder erinnerung-sender). Off until the user enters its address in
// Einstellungen; without that, nothing is sent. The sender learns the push address of this device, the time zone,
// the two times and the last day with an entry. Only if the user switches the notifications of the fasting stopwatch on,
// it also learns when the next one is due. It never gets a value, a note or a name.
(root=>{
'use strict';
const STATE_KEY='ketoErinnerung_v1',DAYS_KEY='ketoProtokoll_v1',MEALS_KEY='ketoEssen_v1';
const CACHE='keto-erinnerung',NOTE=new URL('./erinnerung-stand.json',document.currentScript.src).href; // read by sw.js
const DEFAULTS={morning:'07:00',evening:'20:00'};
const FASTING_LATE_MS=130*60e3; // as in sw.js
const RETRY_MS=60e3,TIMEOUT_MS=15e3;

const TEXT={
 address:'Diese Adresse passt nicht. Bitte die ganze Adresse von der Seite deines Senders kopieren.',
 code:'Der Sender kennt diese Adresse nicht. Bitte die ganze Adresse noch einmal kopieren.',
 times:'Bitte mindestens eine Uhrzeit angeben.',
 denied:'Mitteilungen sind für diese App ausgeschaltet. Auf dem iPhone: Einstellungen → Mitteilungen → Keto.',
 offline:'Der Sender ist gerade nicht erreichbar.',
 push:'Dieses Gerät ließ sich nicht für Mitteilungen anmelden.',
 unsaved:'Die Erinnerung ließ sich auf diesem Gerät nicht speichern.',
 full:'An diesem Sender sind schon fünf Geräte angemeldet. Bitte zuerst eines ausschalten.',
 other:'Der Sender hat die Erinnerung nicht angenommen.'
};
class ReminderError extends Error{constructor(kind){super(kind);this.kind=kind}}
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function read(key){try{const v=JSON.parse(localStorage.getItem(key));return isObject(v)?v:null}catch(e){return null}}
function write(value){try{if(value)localStorage.setItem(STATE_KEY,JSON.stringify(value));else localStorage.removeItem(STATE_KEY);return true}catch(e){return false}}
const getState=()=>read(STATE_KEY)||{};
const isOn=()=>!!getState().endpoint;
const patch=change=>isOn()&&write({...getState(),...change});
const emit=()=>root.dispatchEvent(new CustomEvent('ketoerinnerung:state'));
const pad=n=>String(n).padStart(2,'0');
const today=()=>dateOf(Date.now());

/* ---------- kept days ---------- */
// One entry is enough, whichever it is: a weight, a tick at the plan question, a meal or the start or end of a fast.
const filled=v=>v!=null&&v!==''&&(typeof v!=='object'||Object.values(v).some(filled));
const dayKept=(day,meals)=>filled(day)||(Array.isArray(meals)&&meals.length>0);
const dateOf=ms=>{const d=new Date(ms);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const fasted=(iso,fasts)=>Array.isArray(fasts)&&fasts.some(f=>isObject(f)&&[f.start,f.end].some(t=>Number.isFinite(t)&&dateOf(t)===iso));
function kept(iso,days=read(DAYS_KEY)?.days,food=read(MEALS_KEY)){
 return dayKept(isObject(days)?days[iso]:null,isObject(food?.eaten)?food.eaten[iso]:null)||fasted(iso,food?.fasts);
}

/* ---------- the sender ---------- */
// The page of the sender shows one address: where it is, and after # the code that lets this app in.
function parseAddress(text){
 let url;try{url=new URL(String(text).trim())}catch(e){return null}
 const code=url.hash.slice(1),local=['localhost','127.0.0.1'].includes(url.hostname);
 return (url.protocol==='https:'||local)&&/^[\w-]{16,64}$/.test(code)?{sender:url.origin,code}:null;
}
async function ask(to,path,body){
 const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),TIMEOUT_MS);
 try{
  let response;
  try{response=await fetch(to.sender+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:to.code,...body}),signal:stop.signal,referrerPolicy:'no-referrer'})}
  catch(e){throw new ReminderError('offline')}
  const data=await response.json().catch(()=>null);
  if(response.ok&&data)return data;
  throw new ReminderError(response.status===403?'code':response.status===404?'unknown':response.status===409?'full':response.status>=500?'offline':'other');
 }finally{clearTimeout(timer)}
}
const bytes=text=>Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const sameKey=(buffer,key)=>{const a=buffer&&new Uint8Array(buffer);return !!a&&a.length===key.length&&a.every((v,i)=>v===key[i])};
async function subscribe(to){
 const key=bytes((await ask(to,'/key',{})).key);
 try{
  const manager=(await navigator.serviceWorker.ready).pushManager;
  let sub=await manager.getSubscription();
  if(sub&&!sameKey(sub.options?.applicationServerKey,key)){await sub.unsubscribe();sub=null}
  return (sub||await manager.subscribe({userVisibleOnly:true,applicationServerKey:key})).endpoint;
 }catch(e){throw new ReminderError('push')}
}
const keptToday=()=>kept(today())?today():null;
const zoneNow=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
// When the stopwatch wants to be heard next, in ms, or null. Goal and times of a fast move it (see essen-daten.js).
function moments(s){
 const at=root.KetoPlan?.fastMoments();
 return {eat:s.eat&&at?at.eat:null,fast:s.fast&&at?at.fast:null};
}
// What the sender should know now. `told` is kept to compare with the next time. A sender that never heard of the
// stopwatch is not told about it either, and an older one answers without `fasting`.
function news(s){
 const day=keptToday(),fasting=s.eat||s.fast?JSON.stringify(moments(s)):'';
 return {day,fasting};
}
async function tell(path,s,endpoint){
 const {day,fasting}=news(s),body={endpoint,kept:day};
 if(path==='/on')Object.assign(body,{zone:s.zone,morning:s.morning,evening:s.evening});
 if(fasting||s.told?.fasting)body.fasting=fasting?JSON.parse(fasting):{eat:null,fast:null};
 const reply=await ask(s,path,body);
 return {told:{date:today(),day,...(fasting?{fasting}:{})},...(body.fasting?{knows:reply.fasting===true}:{}),problem:null};
}

/* ---------- on, off, times ---------- */
const supported=()=>'serviceWorker' in navigator&&'PushManager' in root&&'Notification' in root;
const validTime=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)?t:'';
async function guarded(work){
 try{return await work()}catch(e){return {ok:false,text:TEXT[e.kind]||TEXT.other,kind:e.kind||'other'}}finally{emit()}
}
// Call it straight from a tap: the phone only asks for permission then.
const turnOn=(address,times)=>guarded(async()=>{
 const to=parseAddress(address),s={...to,zone:zoneNow(),morning:validTime(times.morning),evening:validTime(times.evening)};
 if(!to)throw new ReminderError('address');
 if(!s.morning&&!s.evening)throw new ReminderError('times');
 if(await Notification.requestPermission()!=='granted')throw new ReminderError('denied');
 const endpoint=await subscribe(to),done=await tell('/on',s,endpoint);
 if(!write({...s,endpoint,...done})){ask(s,'/off',{endpoint}).catch(()=>{});throw new ReminderError('unsaved')}
 await note();
 return {ok:true,text:'Erinnerung ist an'};
});
const setTimes=times=>guarded(async()=>{
 const s=getState();if(!s.endpoint)return {ok:false,text:''};
 const next={...s,zone:zoneNow(),morning:validTime(times.morning),evening:validTime(times.evening)};
 if(!next.morning&&!next.evening)throw new ReminderError('times');
 const done=await tell('/on',next,s.endpoint);
 if(!patch({zone:next.zone,morning:next.morning,evening:next.evening,...done}))throw new ReminderError('unsaved');
 await note();
 return {ok:true,text:'Uhrzeiten gespeichert'};
});
// The two notifications of the stopwatch. The switch holds at once; the sender is told right after.
function setFasting({eat,fast}){
 if(!patch({eat:!!eat,fast:!!fast}))return false;
 emit();check();return true;
}
const test=()=>guarded(async()=>{
 const s=getState();
 try{await ask(s,'/test',{endpoint:s.endpoint})}
 catch(e){if(e.kind!=='unknown')throw e;await renew(s);const n=getState();await ask(n,'/test',{endpoint:n.endpoint})}
 return {ok:true,text:'Probe ist unterwegs'};
});
const turnOff=()=>guarded(async()=>{
 const s=getState();let told=true;
 try{await ask(s,'/off',{endpoint:s.endpoint})}catch(e){told=e.kind==='unknown'}
 // Without the subscription nothing arrives any more, even if the sender could not be told.
 try{const sub=await (await navigator.serviceWorker.ready).pushManager.getSubscription();if(sub)await sub.unsubscribe();else told=true}
 catch(e){if(!told)throw new ReminderError('offline')}
 write(null);try{await caches.delete(CACHE)}catch(e){}
 return {ok:true,text:'Erinnerung ist aus'};
});

/* ---------- staying right ---------- */
// What the service worker may read while the app is closed, to pick the words of a notification.
async function note(){
 if(!isOn()||!root.caches)return;
 const s=getState(),value={kept:keptToday(),evening:s.evening};
 try{
  const cache=await caches.open(CACHE);
  if((s.eat||s.fast)&&s.knows){
   // A moment that has just passed stays until its push is here: the phone may have been offline.
   const now=Date.now(),old=await (await cache.match(NOTE))?.json().catch(()=>null);
   const waiting=Array.isArray(old?.fasting)?old.fasting.filter(([,at])=>at<=now&&now-at<FASTING_LATE_MS):[];
   value.fasting=[...waiting,...Object.entries(moments(s)).filter(([,at])=>at)];
  }
  await cache.put(NOTE,new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
 }catch(e){}
}
// The phone or the sender may have dropped the subscription; then this device signs in again.
async function renew(s){
 const zone=zoneNow(),endpoint=await subscribe(s);
 patch({zone,endpoint,...await tell('/on',{...s,zone},endpoint)});
}
let running=false,again=false,timer=0,looked=false;
async function check(){
 const s=getState();if(!s.endpoint)return;
 if(running){again=true;return}
 running=true;clearTimeout(timer);
 try{
  await note();
  if(!supported())return;
  if(Notification.permission!=='granted')throw new ReminderError('denied');
  const sub=looked?null:await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  // After a journey the sender must learn the new time zone, or it rings in the middle of the night.
  if(!looked&&sub?.endpoint!==s.endpoint||s.zone!==zoneNow())await renew(s);
  else{
   const {day,fasting}=news(s),last=s.told?.date===today()?s.told.day:null; // a new day starts empty, here and at the sender
   // A sender without the stopwatch is asked again each time: the user may have updated it.
   if(day!==last||fasting!==(s.told?.fasting||'')||fasting&&!s.knows){
    try{patch(await tell('/kept',s,s.endpoint))}catch(e){if(e.kind!=='unknown')throw e;await renew(s)}
   }
   if(s.problem)patch({problem:null});
  }
  looked=true;
  if(getState().knows!==s.knows)await note();
 }catch(e){
  const kind=TEXT[e.kind]?e.kind:'other';
  patch({problem:kind});
  if(kind==='offline')timer=setTimeout(check,RETRY_MS);
 }finally{
  running=false;const now=getState();if(now.problem!==s.problem||now.knows!==s.knows)emit();
  if(again){again=false;setTimeout(check,0)}
 }
}
let changeTimer=0;
// Called by a page after it saved. A burst of entries becomes one message.
function changed(){if(!isOn())return;clearTimeout(changeTimer);changeTimer=setTimeout(check,800)}
function status(){
 const s=getState();
 return {supported:supported(),on:!!s.endpoint,morning:s.morning??DEFAULTS.morning,evening:s.evening??DEFAULTS.evening,text:s.endpoint&&s.problem?TEXT[s.problem]:'',
  eat:!!s.eat,fast:!!s.fast,outdated:!!(s.eat||s.fast)&&s.knows===false};
}
root.KetoReminder={kept,dayKept,parseAddress,status,turnOn,turnOff,setTimes,setFasting,test,changed,check};

document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check();else if(changeTimer){clearTimeout(changeTimer);changeTimer=0;check()}});
root.addEventListener('online',check);
root.addEventListener('ketosync:applied',changed);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check);else setTimeout(check,0);
})(window);
