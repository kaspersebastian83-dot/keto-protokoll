// Keeps the data of all four areas the same on every device, through one file in the user's own
// Dropbox. Off until the user connects Dropbox in Einstellungen; without that, nothing is sent.
//
// Pages only need two things: call KetoSync.changed(area) after saving, and listen for the window
// event 'ketosync:applied' ({areas}) to show data that came in. sync-merge.js does the merging.
(root=>{
'use strict';
const M=root.KetoMerge;
if(!M)return;

// The public name of the Dropbox app used for signing in. Not a password: the sign-in (PKCE) needs no secret.
const APP_KEY='vgkfcbvnnth4g82';
const FILE='/keto-protokoll.json';
const DATA_VERSION=8; // keep in sync with DATA_VERSION in index.html
// The version of the file itself. 2: Essen keeps fasts. An app that only knows 1 would drop them, and its next sync would
// delete them everywhere, so it has to stop. The data version alone is not enough: only index.html raises it in the data.
const FILE_VERSION=2;
const KEYS={protokoll:'ketoProtokoll_v1',essen:'ketoEssen_v1',gym:'gymlog.v1',mahlzeit:'mahlzeit.v1'};
const NAMES={protokoll:'Tage im Protokoll',essen:'Einträge in Essen',gym:'Einheiten im Training',mahlzeit:'Einträge in Mahlzeit'};
const STATE_KEY='ketoSync_v1',BASE_KEY='ketoSyncBase_v1',SIGN_IN_KEY='ketoSyncSignIn_v1',RECOVERY_KEY='ketoProtokoll_recovery_v1';
const SIGN_IN_MS=20*60e3,CHANGE_DELAY_MS=2500,RECHECK_MS=180e3,RETRY_MS=45e3,QUIET_MS=15e3,STALE_MS=3*864e5;
const HOME=new URL('./',document.currentScript.src).href; // also the address Dropbox returns to

const TEXT={
 offline:'Keine Verbindung zu Dropbox. Der Abgleich läuft weiter, sobald du wieder online bist.',
 busy:'Dropbox antwortet gerade nicht. Der Abgleich wird gleich noch einmal versucht.',
 auth:'Die Anmeldung bei Dropbox gilt nicht mehr. Bitte neu verbinden.',
 scope:'Der Dropbox-App fehlen Berechtigungen: In der Dropbox-App-Konsole unter „Permissions“ files.content.read und files.content.write einschalten, dann hier trennen und neu verbinden.',
 full:'In deiner Dropbox ist kein Platz mehr.',
 unsaved:'Die Daten ließen sich auf diesem Gerät nicht speichern. Bitte ein Backup speichern.',
 unreadable:'Die Datei in Dropbox lässt sich nicht lesen. Sie wurde nicht verändert.',
 newer:'Ein anderes Gerät nutzt schon eine neuere App-Version. Bitte die App hier schließen und neu öffnen.',
 cancelled:'Die Anmeldung bei Dropbox wurde nicht abgeschlossen.',
 other:'Der Abgleich hat nicht geklappt.'
};
const NEEDS_USER=['auth','scope','full','unsaved','unreadable','newer'];

class SyncError extends Error{constructor(kind,detail=''){super(detail||kind);this.kind=kind}}
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function read(key){try{const v=JSON.parse(localStorage.getItem(key));return isObject(v)?v:null}catch(e){return null}}
function write(key,value){try{if(value==null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value));return true}catch(e){return false}}
const getState=()=>read(STATE_KEY)||{};
const patchState=change=>write(STATE_KEY,{...getState(),...change});
const connected=()=>!!getState().refreshToken;
const deviceId=()=>{const s=getState();if(!s.device)patchState({device:randomToken(8)});return getState().device};
const emit=(type,detail)=>root.dispatchEvent(new CustomEvent('ketosync:'+type,{detail}));
const now=()=>new Date().toISOString();
const sinceSync=()=>{const at=Date.parse(getState().syncedAt||'');return isNaN(at)?Infinity:Date.now()-at};

/* ---------- Dropbox ---------- */
const base64Url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const randomToken=n=>base64Url(crypto.getRandomValues(new Uint8Array(n)));
const headerJson=v=>JSON.stringify(v).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
async function send(url,options){try{return await fetch(url,options)}catch(e){throw new SyncError('offline')}}
async function errorText(response){
 const text=await response.text().catch(()=>'');
 try{const d=JSON.parse(text);return String(d.error_summary||d.error_description||d.error||text).slice(0,300)}catch(e){return text.slice(0,300)}
}
async function requestToken(fields){
 const response=await send('https://api.dropboxapi.com/oauth2/token',{method:'POST',body:new URLSearchParams({...fields,client_id:APP_KEY})});
 if(!response.ok)throw new SyncError(response.status===400||response.status===401?'auth':response.status===429||response.status>=500?'busy':'other',await errorText(response));
 const d=await response.json();
 return {accessToken:d.access_token,expiresAt:Date.now()+Math.max(60,Number(d.expires_in)||0)*1000,...(d.refresh_token?{refreshToken:d.refresh_token}:{})};
}
async function accessToken(renew=false){
 const s=getState();
 if(!s.refreshToken)throw new SyncError('auth');
 if(!renew&&s.accessToken&&s.expiresAt-Date.now()>60e3)return s.accessToken;
 const token=await requestToken({grant_type:'refresh_token',refresh_token:s.refreshToken});
 // Disconnected or signed in again meanwhile: do not bring the old sign-in back.
 if(getState().refreshToken!==s.refreshToken)throw new SyncError('auth');
 patchState(token);return token.accessToken;
}
async function call(url,headers,body){
 const attempt=async renew=>send(url,{method:'POST',headers:{Authorization:'Bearer '+await accessToken(renew),...headers},body});
 let response=await attempt(false),text=response.ok?'':await errorText(response);
 if(response.status===401&&!/missing_scope/.test(text)){response=await attempt(true);text=response.ok?'':await errorText(response)}
 if(response.ok)return response;
 const kind=/missing_scope/.test(text)?'scope':response.status===401?'auth':response.status===429||response.status>=500?'busy':
  response.status===409&&/not_found/.test(text)?'not_found':response.status===409&&/conflict/.test(text)?'conflict':response.status===409&&/insufficient_space/.test(text)?'full':'other';
 throw new SyncError(kind,text);
}
const noFile=e=>{if(e.kind==='not_found')return null;throw e};
const content='https://content.dropboxapi.com/2/files/';
async function download(){
 const response=await call(content+'download',{'Dropbox-API-Arg':headerJson({path:FILE})}).catch(noFile);
 return response&&{text:await response.text(),rev:JSON.parse(response.headers.get('dropbox-api-result')||'{}').rev};
}
// The version of the file, or null if there is none. Without the metadata permission the file itself tells.
async function currentRev(){
 try{return (await (await call('https://api.dropboxapi.com/2/files/get_metadata',{'Content-Type':'application/json'},JSON.stringify({path:FILE}))).json()).rev}
 catch(e){if(e.kind!=='scope')return noFile(e);const file=await download();return file&&file.rev}
}
// Writes only if the file is still at `rev`, or without a rev only if there is no file yet.
async function upload(text,rev){
 const arg={path:FILE,mode:rev?{'.tag':'update',update:rev}:'add',autorename:false,mute:true,strict_conflict:true};
 return (await (await call(content+'upload',{'Content-Type':'application/octet-stream','Dropbox-API-Arg':headerJson(arg)},text)).json()).rev;
}

/* ---------- the file ---------- */
// Same shape as a backup file, so it can also be loaded with "Backup laden".
// `seen` names the last upload of each device that is part of the file.
function serialize(areas,edited,seen){
 const {protokoll,...bereiche}=areas;
 for(const id of Object.keys(bereiche))if(!bereiche[id])delete bereiche[id];
 return JSON.stringify({...(protokoll||{}),bereiche,abgleich:{version:FILE_VERSION,edited,seen}});
}
function parse(text){
 let data;try{data=JSON.parse(text)}catch(e){}
 if(!isObject(data)||!isObject(data.abgleich))throw new SyncError('unreadable');
 if(![1,FILE_VERSION].includes(data.abgleich.version))throw new SyncError('newer');
 const {bereiche,abgleich,...protokoll}=data;
 if((protokoll.dataVersion||0)>DATA_VERSION)throw new SyncError('newer');
 const areas={...(isObject(bereiche)?bereiche:{}),protokoll:Object.keys(protokoll).length?protokoll:null},out={};
 for(const id of M.AREAS){
  if(areas[id]!=null&&!M.valid(id,areas[id]))throw new SyncError('unreadable');
  out[id]=M.clean(id,areas[id]);
 }
 return {areas:out,edited:isObject(abgleich.edited)?abgleich.edited:{},seen:isObject(abgleich.seen)?abgleich.seen:{}};
}

/* ---------- this device ---------- */
const lastRaw={}; // what this page last saw, to tell a real change from saving the same again
const rawOf=id=>{try{return localStorage.getItem(KEYS[id])}catch(e){return null}};
// null: nothing stored. undefined: stored, but damaged. Damaged data is left alone and not sent.
function readArea(id){
 const raw=localStorage.getItem(KEYS[id]);
 if(raw===null)return null;
 const data=read(KEYS[id]);
 return M.valid(id,data)?data:undefined;
}
const readAll=()=>Object.fromEntries(M.AREAS.map(id=>{const data=readArea(id);return [id,data&&M.clean(id,data)]}));
const getBase=()=>{const b=read(BASE_KEY);return b&&b.rev&&isObject(b.areas)?b:null};
// The last common version of a missing or damaged area says nothing any more. Without this, the empty
// data that replaces it would look like "everything was deleted here".
function forgetLostAreas(){
 const base=getBase();if(!base)return;
 const lost=M.AREAS.filter(id=>base.areas[id]&&!readArea(id));
 if(lost.length)write(BASE_KEY,{...base,lost:[...new Set([...(base.lost||[]),...lost])]});
}
function keepBase(base){
 if(!write(BASE_KEY,base)){write(BASE_KEY,null);throw new SyncError('unsaved')}
 forgetLostAreas();
}
function isDirty(){
 const base=getBase(),local=readAll();
 return !base||M.AREAS.some(id=>local[id]!==undefined&&!M.same(id,local[id],base.areas[id]));
}
// Writes all areas or none.
function apply(areas){
 const ids=Object.keys(areas),before=ids.map(id=>localStorage.getItem(KEYS[id]));
 try{
  for(const id of ids){
   const data=id==='gym'?{...areas.gym,draft:readArea('gym')?.draft??null}:areas[id];
   localStorage.setItem(KEYS[id],JSON.stringify(data));lastRaw[id]=rawOf(id);
  }
 }catch(e){
  ids.forEach((id,i)=>{try{if(before[i]===null)localStorage.removeItem(KEYS[id]);else localStorage.setItem(KEYS[id],before[i])}catch(e){}});
  throw new SyncError('unsaved');
 }
}
// The copy that Einstellungen → Backup offers for going back.
function keepRecovery(ids){
 const data=readArea('protokoll');if(!data)return;
 const bereiche=Object.fromEntries(ids.filter(id=>id!=='protokoll').map(id=>[id,localStorage.getItem(KEYS[id])]));
 if(!write(RECOVERY_KEY,{createdAt:now(),data,bereiche}))throw new SyncError('unsaved');
}

/* ---------- one sync ---------- */
function mergeAll(base,remote){
 const local=readAll(),edited=getState().edited||{},result={},changes={};let risky=false;
 for(const id of M.AREAS){
  if(local[id]===undefined){result[id]=remote.areas[id];continue}
  const sides={base:base&&!(base.lost||[]).includes(id)?base.areas[id]:null,local:local[id],remote:remote.areas[id],localEdited:edited[id],remoteEdited:remote.edited[id]};
  let p=M.plan(id,sides);
  const ask=(n,text)=>n&&!confirm(`${n} ${NAMES[id]} ${text}`);
  if(ask(p.there,'fehlen auf diesem Gerät, sind aber noch in Dropbox.\n\nOK: auch in Dropbox und auf den anderen Geräten löschen.\nAbbrechen: auf dieses Gerät zurückholen.')||
   ask(p.here,'wurden auf einem anderen Gerät gelöscht.\n\nOK: auch hier löschen.\nAbbrechen: behalten.'))p=M.plan(id,{...sides,base:null});
  else if(p.here)risky=true;
  result[id]=p.merged;
  if(!M.same(id,p.merged,local[id])){changes[id]=p.merged;if(local[id]&&!sides.base)risky=true}
 }
 const times={};
 for(const id of M.AREAS){const t=[edited[id]||'',remote.edited[id]||''].sort()[1];if(t)times[id]=t}
 return {result,changes,risky,times};
}
async function runOnce(){
 for(let round=0;round<4;round++){
  let base=getBase(),remote={areas:{},edited:{},seen:{}};
  let rev=await currentRev();
  if(rev&&base&&base.rev===rev)remote={areas:base.areas,edited:base.edited||{},seen:base.seen||{}};
  else if(rev){
   const file=await download();
   if(!file)continue;
   rev=file.rev||rev;remote=parse(file.text);
   // Our own last upload arrived, only its answer got lost: then that upload is the common version,
   // even if another device has built on it since.
   if(base&&base.pending&&base.pending.id===remote.seen[deviceId()])base={rev,areas:base.pending.areas,lost:base.lost};
  }else base=null; // no file (yet), or it was removed in Dropbox: write it again, delete nothing here
  if(!connected())return null;

  // From here to the upload nothing waits, so no entry can slip in between reading and writing.
  const {result,changes,risky,times}=mergeAll(base,remote);
  if(risky)keepRecovery(Object.keys(changes));
  if(Object.keys(changes).length)apply(changes);
  const common=rev?{rev,...remote}:null;
  keepBase(common);
  if(Object.keys(changes).length)emit('applied',{areas:Object.keys(changes)});
  if(M.AREAS.every(id=>M.same(id,result[id],remote.areas[id])))return Object.keys(changes);

  const id=randomToken(8),seen={...remote.seen,[deviceId()]:id};
  if(common&&!write(BASE_KEY,{...getBase(),pending:{id,areas:result}}))throw new SyncError('unsaved');
  let written;
  try{written=await upload(serialize(result,times,seen),rev)}catch(e){if(e.kind==='conflict')continue;throw e}
  if(!connected())return null;
  keepBase({rev:written,areas:result,edited:times,seen});
  return Object.keys(changes);
 }
 throw new SyncError('busy');
}

let running=false,again=false,changeTimer=0,retryTimer=0,lastTry=0;
async function syncNow(){
 clearTimeout(changeTimer);changeTimer=0;
 if(!connected())return;
 if(running){again=true;return}
 running=true;lastTry=Date.now();clearTimeout(retryTimer);emit('state');
 try{
  // Another tab may already be syncing the same data.
  const locks=navigator.locks;
  const result=locks&&locks.request?await locks.request('keto-dropbox-sync',{ifAvailable:true},lock=>lock?runOnce():false):await runOnce();
  if(result===false)retryTimer=setTimeout(syncNow,CHANGE_DELAY_MS);
  if(result&&connected())patchState({syncedAt:now(),problem:null});
 }catch(e){
  const kind=TEXT[e.kind]?e.kind:'other';
  if(connected())patchState({problem:{kind,detail:kind==='other'?String(e.message||'').slice(0,200):''}});
  if(kind==='offline'||kind==='busy')retryTimer=setTimeout(syncNow,RETRY_MS);
 }finally{
  running=false;emit('state');
  if(again){again=false;setTimeout(syncNow,0)}
 }
}
// Called by a page after it saved. A burst of entries becomes one upload.
function changed(id){
 if(!connected()||rawOf(id)===lastRaw[id])return;
 lastRaw[id]=rawOf(id);
 const base=getBase(),data=readArea(id);
 if(base&&data&&M.same(id,M.clean(id,data),base.areas[id]))return;
 patchState({edited:{...(getState().edited||{}),[id]:now()}});
 clearTimeout(changeTimer);
 changeTimer=setTimeout(()=>{changeTimer=0;if(isDirty())syncNow()},CHANGE_DELAY_MS);
}

/* ---------- connect, disconnect, status ---------- */
async function connect(){
 const verifier=randomToken(48),state=randomToken(16);
 const challenge=base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 if(!write(SIGN_IN_KEY,{verifier,state,createdAt:Date.now()})){emit('signin',{ok:false,text:TEXT.unsaved});return}
 location.assign('https://www.dropbox.com/oauth2/authorize?'+new URLSearchParams({client_id:APP_KEY,response_type:'code',redirect_uri:HOME,
  token_access_type:'offline',code_challenge:challenge,code_challenge_method:'S256',state}));
}
// Back from the Dropbox page: the address carries a code that works once.
async function finishSignIn(){
 const params=new URLSearchParams(location.search),pending=read(SIGN_IN_KEY);
 if(!pending||!params.get('state')||params.get('state')!==pending.state)return;
 write(SIGN_IN_KEY,null);
 history.replaceState(null,'',location.pathname+location.hash);
 const code=params.get('code');
 if(!code||Date.now()-pending.createdAt>SIGN_IN_MS){emit('signin',{ok:false,text:TEXT.cancelled});return}
 try{
  const token=await requestToken({grant_type:'authorization_code',code,redirect_uri:HOME,code_verifier:pending.verifier});
  if(!token.refreshToken)throw new SyncError('auth');
  if(!patchState({...token,problem:null}))throw new SyncError('unsaved');
  emit('signin',{ok:true,text:'Mit Dropbox verbunden'});
 }catch(e){emit('signin',{ok:false,text:e.kind==='auth'?TEXT.cancelled:TEXT[e.kind]||TEXT.other})}
}
// Leaves the data here and the file in Dropbox as they are.
async function disconnect(){
 clearTimeout(changeTimer);clearTimeout(retryTimer);changeTimer=0;
 const s=getState();
 write(STATE_KEY,null);write(BASE_KEY,null);write(SIGN_IN_KEY,null);emit('state');
 if(!s.refreshToken)return;
 try{
  const token=s.accessToken&&s.expiresAt-Date.now()>60e3?s.accessToken:(await requestToken({grant_type:'refresh_token',refresh_token:s.refreshToken})).accessToken;
  await send('https://api.dropboxapi.com/2/auth/token/revoke',{method:'POST',headers:{Authorization:'Bearer '+token}});
 }catch(e){}
}
function status(){
 const s=getState(),problem=s.refreshToken&&s.problem;
 return {connected:!!s.refreshToken,syncing:running,syncedAt:s.syncedAt||null,problem:problem?problem.kind:null,
  text:problem?TEXT[problem.kind]+(problem.detail?` Dropbox meldet: ${problem.detail}`:''):'',
  // Worth interrupting for: only the user can solve it, or nothing has been synced for days.
  urgent:!!problem&&(NEEDS_USER.includes(problem.kind)||sinceSync()>STALE_MS)};
}

root.KetoSync={changed,connect,disconnect,syncNow,status,FILE,DATA_VERSION};

forgetLostAreas();
for(const id of M.AREAS)lastRaw[id]=rawOf(id);
async function start(){
 await finishSignIn();
 // Moving between the areas loads a new page each time; that alone is no reason to ask Dropbox again.
 if(connected()&&(isDirty()||getState().problem||sinceSync()>QUIET_MS))syncNow();
}
const visible=()=>document.visibilityState==='visible';
const soon=()=>{if(visible()&&Date.now()-lastTry>QUIET_MS)syncNow()};
document.addEventListener('visibilitychange',()=>{if(visible())soon();else if(changeTimer)syncNow()});
root.addEventListener('focus',soon);
root.addEventListener('online',()=>{if(visible())syncNow()});
root.addEventListener('storage',e=>{if(e.key===STATE_KEY||e.key===null)emit('state')});
setInterval(()=>{if(visible())syncNow()},RECHECK_MS);
// After the page's own script, so that it already listens.
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else setTimeout(start,0);
})(window);
