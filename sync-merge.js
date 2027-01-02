// Brings two copies of the app data together: the one on this device and the one in Dropbox.
// Nothing here touches the network or the browser, so it can be tested directly.
//
// Both copies are compared with the version at the last successful sync ("base"). That tells apart
// "changed here", "changed there" and "deleted", which two copies alone cannot. Values that were
// changed on one side only are taken from that side, so entries of the same day are combined too.
(root=>{
'use strict';
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));

/* ---------- what the parts of the data mean ---------- */
// set: order does not matter. list: records with a key. whole: never mixed from two sides.
// max/min: the larger or smaller value. count: a running total, both increases are kept.
const byDate=(a,b)=>a.date<b.date?-1:a.date>b.date?1:a.id-b.id;
const byHour=(a,b)=>a.d<b.d?-1:a.d>b.d?1:(a.h||0)-(b.h||0);
const byStart=(a,b)=>a.start-b.start||(a.id<b.id?-1:1);
const RULES={
 protokoll:{
  'dataVersion':{max:true},'days.*.sym':{set:true},
  'settings.meds':{list:m=>m.id},'settings.carbGoalHistory':{list:e=>e.date},'settings.alertHistory':{list:e=>e.date},
  'settings.measurementSchedule.*':{whole:true},'settings.goal':{whole:true},
  'settings.lastBackup':{max:true},'settings.backupWarnDismissed':{max:true},
  'labs':{list:r=>r.name},'doseChanges':{list:c=>c.medId+'|'+c.date},'archive':{list:a=>a.archivedAt+'|'+a.label}
 },
 essen:{'eaten.*':{set:true},'prep':{set:true},'shop.done':{set:true},'shop.own':{list:i=>i.id},'fasts':{list:f=>f.id,sort:byStart}},
 gym:{'sessions':{list:s=>s.id,sort:byDate}},
 mahlzeit:{
  'log':{list:e=>JSON.stringify(stable(e)),sort:byHour},'relapses':{set:true},'msDone':{set:true},
  'saves':{count:true},'kcalAvoided':{count:true},'euroSaved':{count:true},'record':{max:true},'start':{min:true}
 }
};
const AREAS=Object.keys(RULES);
function ruleFor(area,path){
 // An archived round has the same shape as the protocol itself.
 if(area==='protokoll'&&path[0]==='archive'&&path[2]==='data')path=path.slice(3);
 const rules=RULES[area];
 return rules[path.join('.')]||(path.length>1&&rules[[...path.slice(0,-1),'*'].join('.')])||
  (path.length>2&&rules[[...path.slice(0,-2),'*',path.at(-1)].join('.')])||{};
}

/* ---------- comparing ---------- */
function stable(v){
 if(Array.isArray(v))return v.map(stable);
 if(!isObject(v))return v;
 const out={};
 for(const key of Object.keys(v).sort())if(v[key]!==undefined)out[key]=stable(v[key]);
 return out;
}
function canonical(area,v,path=[]){
 if(Array.isArray(v)){
  const items=v.map((x,i)=>canonical(area,x,[...path,i]));
  return ruleFor(area,path).set?items.map(x=>JSON.stringify(x)).sort():items;
 }
 if(!isObject(v))return v;
 const out={};
 for(const key of Object.keys(v).sort())if(v[key]!==undefined)out[key]=canonical(area,v[key],[...path,key]);
 return out;
}
const sameAt=(area,a,b,path)=>a===b||JSON.stringify(canonical(area,a,path))===JSON.stringify(canonical(area,b,path));
const same=(area,a,b)=>sameAt(area,a??null,b??null,[]);

// What takes part in the sync. A running gym session stays on its device, and a day that was only
// looked at is not an entry.
function clean(area,data){
 if(!isObject(data))return null;
 const out=clone(data);
 if(area==='gym')delete out.draft;
 if(area==='protokoll')for(const part of ['days','weeks'])if(isObject(out[part]))
  for(const [key,value] of Object.entries(out[part]))if(isObject(value)&&!Object.keys(value).length)delete out[part][key];
 return out;
}

/* ---------- merging ---------- */
const empty=v=>v===undefined||v===null||v==='';
// Two records with the same key keep their own identity: the second one becomes "key#1".
function keyed(list,rule){
 const map=new Map(),seen=new Map();
 for(const item of Array.isArray(list)?list:[]){
  const key=String(isObject(item)?rule.list(item):JSON.stringify(item)),n=seen.get(key)||0;
  seen.set(key,n+1);map.set(n?`${key}#${n}`:key,item);
 }
 return map;
}
// ctx: {area, first: no common version is known, later: 'local' or 'remote' wins when both changed a value}
function merge3(ctx,base,local,remote,path=[]){
 const {area,first,later}=ctx,equal=(a,b)=>sameAt(area,a,b,path),rule=ruleFor(area,path);
 if(!first){
  if(equal(local,base))return remote;
  if(equal(remote,base))return local;
 }
 // The same running total on both sides can still be two separate increases.
 const counts=!first&&(rule.count||area==='mahlzeit'&&!path.length);
 if(!counts&&equal(local,remote))return local;
 // Deleted on one side and changed on the other: the entry stays.
 if(local===undefined)return remote;
 if(remote===undefined)return local;
 if(rule.count&&Number.isFinite(local)&&Number.isFinite(remote))
  return !first&&Number.isFinite(base)?Math.max(0,Math.round((local+remote-base)*100)/100):Math.max(local,remote);
 if((rule.max||rule.min)&&!empty(local)&&!empty(remote))return (local>remote)===!!rule.max?local:remote;
 if(rule.set&&Array.isArray(local)&&Array.isArray(remote)){
  const was=new Set(first||!Array.isArray(base)?[]:base),here=new Set(local),there=new Set(remote);
  return [...new Set([...local,...remote])].filter(x=>here.has(x)&&there.has(x)||!was.has(x)).sort((a,b)=>a<b?-1:a>b?1:0);
 }
 if(rule.list&&Array.isArray(local)&&Array.isArray(remote)){
  const b=first?new Map():keyed(base,rule),l=keyed(local,rule),r=keyed(remote,rule);
  // Keep the order of the side that rearranged it, then add what only the other side has.
  const reordered=[...l.keys()].join('\n')!==[...b.keys()].join('\n');
  const keys=[...new Set(first&&later==='remote'||!reordered?[...r.keys(),...l.keys()]:[...l.keys(),...r.keys()])];
  const out=keys.map(key=>merge3(ctx,b.get(key),l.get(key),r.get(key),[...path,key])).filter(x=>x!==undefined);
  return rule.sort?out.sort(rule.sort):out;
 }
 if(isObject(local)&&isObject(remote)&&!rule.whole){
  const out={},b=isObject(base)?base:{};
  for(const key of new Set([...Object.keys(local),...Object.keys(remote)])){
   const value=merge3(ctx,b[key],local[key],remote[key],[...path,key]);
   if(value!==undefined)out[key]=value;
  }
  return out;
 }
 if(first&&empty(local)!==empty(remote))return empty(local)?remote:local;
 return later==='local'?local:remote;
}

const DAY=864e5,time=iso=>Date.parse(iso+'T00:00:00Z');
const archiveKey=RULES.protokoll.archive.list;
const ROUND=['settings','days','weeks','labs','labDates','doseChanges'];
const pick=(data,keys)=>Object.fromEntries(keys.filter(k=>data[k]!==undefined).map(k=>[k,data[k]]));
// One side started a new round while the other still wrote into the old one: what was written there
// goes into the archived round. Only days from the new start on belong to the new round.
function divertToArchive(ctx,base,started,other,startedIs){
 const start=started.settings.start;
 if(start===base.settings.start||other.settings.start!==base.settings.start)return null;
 const known=new Set((base.archive||[]).map(archiveKey));
 const entry=(started.archive||[]).find(a=>!known.has(archiveKey(a))&&isObject(a.data)&&isObject(a.data.settings)&&a.data.settings.start===base.settings.start);
 if(!entry)return null;
 const old=pick(other,ROUND),sides=startedIs==='local'?[entry.data,old]:[old,entry.data];
 const data={...entry.data,...merge3(ctx,pick(base,ROUND),...sides)};
 return {
  started:{...started,archive:started.archive.map(a=>a===entry?{...a,data}:a)},
  other:{...other,...pick(base,['weeks','labs','labDates','doseChanges']),
   days:{...base.days,...Object.fromEntries(Object.entries(other.days).filter(([date])=>date>=start))}}
 };
}
// Weeks are numbered from the start of the round. Two devices that never synced can have different starts.
function renumberWeeks(data,start){
 const weeks={};
 for(const [n,week] of Object.entries(data.weeks||{})){
  const to=Math.floor((time(data.settings.start)+(n-1)*7*DAY-time(start))/(7*DAY))+1;
  if(to>=1)weeks[to]=week;
 }
 return {...data,weeks};
}

// The entries of an area, used to tell how much a sync would add or remove.
function entries(area,data){
 if(!isObject(data))return new Set();
 if(area==='protokoll')return new Set([data,...(data.archive||[]).map(a=>a&&a.data)].flatMap(d=>isObject(d)&&isObject(d.days)?Object.keys(d.days):[]));
 if(area==='gym')return new Set((data.sessions||[]).map(s=>String(s.id)));
 if(area==='essen'){
  const shop=isObject(data.shop)?data.shop:{};
  return new Set([...Object.keys(data.eaten||{}),...(shop.own||[]).map(i=>i.id),...Object.keys(shop.prices||{}),...(data.fasts||[]).map(f=>f.id)]);
 }
 return new Set([...(data.relapses||[]),...(data.log||[]).map((e,i)=>'log'+i)]);
}
const missing=(from,to)=>[...from].filter(id=>!to.has(id)).length;
// Losing much at once is far more often a wiped device or an old backup than a real clear-out.
const isLarge=(removed,total)=>total>=3&&removed>=total||removed>=10&&removed>=total*.2;

// Merges one area. `base` is null when no common version is known: then nothing is deleted and the
// side with more entries decides about single values. Times are ISO strings of the last change.
function mergeArea(area,{base=null,local=null,remote=null,localEdited='',remoteEdited=''}){
 if(!local||!remote)return local||remote;
 const first=!base;
 const more=entries(area,local).size-entries(area,remote).size;
 const ctx={area,first,later:first?(more>0?'local':'remote'):(localEdited||'')>(remoteEdited||'')?'local':'remote'};
 let l=local,r=remote;
 if(area==='protokoll'){
  if(first){
   if(ctx.later==='local')r=renumberWeeks(r,l.settings.start);else l=renumberWeeks(l,r.settings.start);
  }else{
   const here=divertToArchive(ctx,base,l,r,'local'),there=here?null:divertToArchive(ctx,base,r,l,'remote');
   if(here){l=here.started;r=here.other}
   if(there){r=there.started;l=there.other}
  }
 }
 return clean(area,merge3(ctx,base||undefined,l,r));
}
// Returns the merged area and how many entries would disappear on each side, when that is a lot.
function plan(area,sides){
 const merged=mergeArea(area,sides),kept=entries(area,merged),out={merged,here:0,there:0};
 for(const [name,data] of [['here',sides.local],['there',sides.remote]]){
  const had=entries(area,data),gone=missing(had,kept);
  if(isLarge(gone,had.size))out[name]=gone;
 }
 return out;
}

const isDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(time(v));
const VALID={
 protokoll:d=>isObject(d.settings)&&isDate(d.settings.start)&&isObject(d.days)&&Object.values(d.days).every(isObject)&&
  ['weeks','labDates','refRead'].every(k=>d[k]===undefined||isObject(d[k]))&&['labs','doseChanges','archive'].every(k=>d[k]===undefined||Array.isArray(d[k])&&d[k].every(isObject))&&
  ['meds','carbGoalHistory','alertHistory'].every(k=>d.settings[k]===undefined||Array.isArray(d.settings[k])),
 essen:d=>{
  const shop=d.shop===undefined?{}:d.shop,list=(v,ok=()=>true)=>v===undefined||Array.isArray(v)&&v.every(ok);
  return d.version===1&&isObject(shop)&&[d.eaten,shop.prices].every(v=>v===undefined||isObject(v))&&list(d.prep)&&list(shop.done)&&list(shop.own,isObject)&&list(d.fasts,isObject);
 },
 gym:d=>Array.isArray(d.sessions)&&d.sessions.every(s=>isObject(s)&&Number.isFinite(s.id)&&typeof s.date==='string'&&isObject(s.entries)),
 mahlzeit:d=>['log','relapses','msDone'].every(k=>d[k]===undefined||Array.isArray(d[k]))&&(d.log||[]).every(isObject)
};
const valid=(area,data)=>isObject(data)&&VALID[area](data);

const api={AREAS,clean,same,mergeArea,plan,valid};
root.KetoMerge=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
