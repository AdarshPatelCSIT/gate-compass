/* Account-private, append-only operation sync. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./model.js'));
 else root.GateCloudCore=factory(root.Compass);
})(typeof globalThis==='object'?globalThis:this,function(M){
'use strict';
const MAX=48*1024;
const clone=v=>JSON.parse(JSON.stringify(v));
const bytes=v=>new TextEncoder().encode(typeof v==='string'?v:JSON.stringify(v)).length;
const ident=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s);
const fields={
 p:['name','paper','exam','daily','goal'],
 s:['name','code','color'],
 t:['name','status','level','due','revisions','pyq','notes'],
 a:['title','date','subject','priority','done'],
 l:['subject','date','minutes','notes'],
 m:['title','subject','date','max','score','correct','wrong','skipped','notes'],
 e:['title','subject','lesson','type','resolved','date']
};
const lengths={p:2,s:3,t:4,a:3,l:3,m:3,e:3};
const types={tasks:'a',sessions:'l',mocks:'m',mistakes:'e'};
const select=(o,ks)=>Object.fromEntries(ks.map(k=>[k,o[k]]));
const key=(...parts)=>parts.join('/');
function parts(k){if(typeof k!=='string')return null;const a=k.split('/'),t=a[0];return lengths[t]===a.length&&a.slice(1).every(ident)?a:null}
function flatten(state){
 if(!M.validate(state))throw Error('Invalid local study data.');
 const map=new Map();
 function add(k,obj,i){map.set(k,{v:select(obj,fields[k.split('/')[0]]),o:i})}
 state.profiles.forEach((p,i)=>{
  add(key('p',p.id),p,i);
  p.subjects.forEach((s,j)=>{
   add(key('s',p.id,s.id),s,j);
   s.topics.forEach((t,z)=>add(key('t',p.id,s.id,t.id),t,z));
  });
  for(const [list,t] of Object.entries(types))p[list].forEach((r,j)=>add(key(t,p.id,r.id),r,j));
 });
 return map;
}
function validValue(type,v){
 if(v===null)return true;
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const ks=Object.keys(v),allowed=fields[type];if(ks.length!==allowed.length||!allowed.every(k=>Object.hasOwn(v,k)))return false;
 return ks.every(k=>{let x=v[k];return typeof x==='string'?x.length<=4000:typeof x==='boolean'||(typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1000000)});
}
function validRec(r){
 const a=r&&parts(r.k);
 return !!a&&Number.isSafeInteger(r.c)&&r.c>=1&&r.c<1e12&&ident(r.a)&&Number.isSafeInteger(r.o)&&r.o>=0&&r.o<=100000&&validValue(a[0],r.v);
}
function validOp(op){return !!op&&op.v===3&&ident(op.id)&&Array.isArray(op.records)&&op.records.length>0&&op.records.length<=250000&&op.records.every(validRec)}
function same(x,y){return JSON.stringify(x)===JSON.stringify(y)}
function newer(x,y){return !y||x.c>y.c||(x.c===y.c&&x.a>y.a)}
function timer(old){return old&&old.duration>=1&&old.duration<=180?clone(old):{duration:25,remaining:1500,end:0,subject:''}}
function materialize(cells,prefs={}){
 const groups={p:[],s:[],t:[],a:[],l:[],m:[],e:[]};
 for(const [k,r] of cells){if(r.v!==null)groups[k.split('/')[0]].push(r)}
 Object.values(groups).forEach(arr=>arr.sort((x,y)=>x.o-y.o||x.k.localeCompare(y.k)));
 const profileMap=new Map(),subjectMap=new Map(),profiles=[];
 for(const r of groups.p){const [,id]=parts(r.k),p={id,...select(r.v,fields.p),subjects:[],tasks:[],sessions:[],mocks:[],mistakes:[],timer:timer(prefs.timers?.[id])};profiles.push(p);profileMap.set(id,p)}
 for(const r of groups.s){const [,id,sid]=parts(r.k),p=profileMap.get(id);if(!p)continue;const s={id:sid,...select(r.v,fields.s),topics:[]};p.subjects.push(s);subjectMap.set(id+'/'+sid,s)}
 for(const r of groups.t){const [,id,sid,tid]=parts(r.k),s=subjectMap.get(id+'/'+sid);if(s)s.topics.push({id:tid,...select(r.v,fields.t)})}
 for(const [list,t] of Object.entries(types))for(const r of groups[t]){const [,id,rid]=parts(r.k),p=profileMap.get(id);if(p)p[list].push({id:rid,...select(r.v,fields[t])})}
 if(!profiles.length)return null;
 const result={version:1,active:profileMap.has(prefs.active)?prefs.active:profiles[0].id,theme:prefs.theme==='dark'?'dark':'light',profiles};
 if(!M.validate(result))throw Error('Cloud study data did not pass validation. Local changes remain safe.');
 return result;
}
function view(state){return {active:state.active,theme:state.theme,timers:Object.fromEntries(state.profiles.map(p=>[p.id,clone(p.timer)]))}}
class Replica{
 constructor(saved=null,actor=M.uid()){
  if(!ident(actor))throw Error('Invalid device identity.');
  this.actor=actor;this.clock=0;this.cells=new Map();this.pending=[];this.seen=new Set();this.prefs={};
  if(saved){
   if(saved.v!==3||!Array.isArray(saved.cells)||saved.cells.length>250000||!saved.cells.every(validRec)||!Array.isArray(saved.pending)||!saved.pending.every(validOp)||!Array.isArray(saved.seen)||!saved.seen.every(ident)||!Number.isSafeInteger(saved.clock)||saved.clock<0||saved.clock>=1e12)throw Error('Local account cache is invalid.');
   this.clock=saved.clock;for(const r of saved.cells)this.cells.set(r.k,clone(r));this.pending=clone(saved.pending);this.seen=new Set(saved.seen);this.prefs=saved.prefs||{};
   for(const r of this.cells.values())this.clock=Math.max(this.clock,r.c);
   // Reapply pending to guarantee the local cache contains every unsent edit.
   this.merge(this.pending);
  }
 }
 snapshot(){return {v:3,clock:this.clock,cells:Array.from(this.cells.values()),pending:this.pending,seen:Array.from(this.seen),prefs:this.prefs}}
 state(prefs=this.prefs){return materialize(this.cells,prefs)}
 capture(state){
  const next=flatten(state);this.prefs=view(state);
  const changed=[];for(const [k,r] of next){let old=this.cells.get(k);if(!old||!same(old.v,r.v))changed.push({k,v:clone(r.v),o:old?.v!==null&&old?old.o:r.o})}
  for(const [k,old] of this.cells){if(old.v!==null&&!next.has(k))changed.push({k,v:null,o:old.o})}
  if(!changed.length)return false;
  const c=++this.clock;const records=changed.map(r=>({...r,c,a:this.actor}));
  // Split oversized batches without dropping any record. Logical clock stays shared.
  let chunk=[],sz=0;for(const r of records){let n=bytes(r)+8;if(chunk.length&&sz+n>MAX-10000){this.pending.push({v:3,id:M.uid(),records:chunk});chunk=[];sz=0}chunk.push(r);sz+=n}if(chunk.length)this.pending.push({v:3,id:M.uid(),records:chunk});
  for(const r of records)this.cells.set(r.k,r);return true;
 }
 merge(ops){
  if(!Array.isArray(ops)||!ops.every(validOp))throw Error('Invalid cloud sync operation.');
  for(const op of ops)for(const r of op.records){this.clock=Math.max(this.clock,r.c);if(newer(r,this.cells.get(r.k)))this.cells.set(r.k,clone(r))}
 }
 receive(batches){
  // Transactional remote validation; bad data must never replace local work.
  const tmp=new Replica(this.snapshot(),this.actor);
  for(const b of batches){
   if(!b||!ident(b.id)||!Array.isArray(b.ops)||!b.ops.every(validOp))throw Error('Invalid cloud sync file.');
   if(!tmp.seen.has(b.id)){tmp.merge(b.ops);tmp.seen.add(b.id)}
  }
  const state=tmp.state();
  if(tmp.cells.size&&!state)throw Error('Cloud sync contained no usable learner data.');
  this.cells=tmp.cells;this.clock=tmp.clock;this.seen=tmp.seen;return state;
 }
 absorbPending(ops){
  if(!Array.isArray(ops)||!ops.every(validOp))throw Error('Invalid local pending journal.');
  const ids=new Set(this.pending.map(o=>o.id));
  for(const op of ops)if(!ids.has(op.id)){this.pending.push(clone(op));ids.add(op.id)}
  this.merge(ops);
 }
 outgoing(){
  let out=[],size=128;for(const op of this.pending){let n=bytes(op)+8;if(size+n>MAX){if(!out.length)throw Error('A sync operation is too large.');break}out.push(clone(op));size+=n}return out;
 }
 ack(ops,fileId){
  const ids=new Set(ops.map(o=>o.id));this.pending=this.pending.filter(o=>!ids.has(o.id));if(ident(fileId))this.seen.add(fileId);
 }
}
function validateBatch(raw){if(typeof raw!=='string'||bytes(raw)>MAX)throw Error('Sync file too large.');let v;try{v=JSON.parse(raw)}catch{throw Error('Invalid sync file.')}if(v?.version!==3||!Array.isArray(v.ops)||!v.ops.length||!v.ops.every(validOp))throw Error('Invalid sync file.');return v.ops}
const cacheKey=(namespace,sub)=>'gate-compass-otp-account:'+namespace+':'+sub;
return {MAX,Replica,validOp,flatten,view,materialize,clone,cacheKey,validateBatch};
});
