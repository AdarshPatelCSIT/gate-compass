/* Email OTP and automatic private account sync. Appwrite delivers and verifies the code. */
(function(){
'use strict';
const C=GateCloudCore,A=GateEmailAPI,M=Compass,config=window.GATE_CLOUD_CONFIG||{};
const enabled=A.configured(config),ESC=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let hooks=null,api=null,account=null,replica=null,busy=false,loading=false,status='',error='',lastSync=0,dirtyAt=0,nextTry=0,pendingEmail='',tokenId='',resendAt=0,expired=false,loginEmail='';
const key=identity=>C.cacheKey(A.namespace(config),identity.sub);
const cacheKey=()=>account&&key(account);
const labelDate=t=>t?new Date(t).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):'Not yet';
function message(s,err=false){status=s;error=err?s:'';render()}
function codeOf(e){return Number(e?.code||e?.status||0)}
function problem(e,action){const c=codeOf(e);if(c===429)return 'Too many requests. Please wait before retrying.';if(c===401&&action==='verify')return 'Invalid or expired code. Check the email or request a new code.';if(c===401)return 'Session expired. Sign in with your email again.';if(c===403)return 'Account or database access was denied. Contact the website owner.';if(c===404)return 'Cloud configuration is incomplete. Contact the website owner.';if(c===0){const m=String(e?.message||'');if(/failed to fetch|networkerror|network request failed|load failed|network unavailable|connection/i.test(m))return 'Network request failed. Check your connection and try again.';if(/missing required parameter|is not a function|client configuration/i.test(m))return 'Email sign-in client configuration error. Contact the website owner.';if(/invalid|progress|storage|email|workspace|cloud/i.test(m))return m;return 'Could not complete '+(action==='verify'?'OTP verification':action)+'. Please retry; if it persists, contact the website owner.';}return 'Cloud service could not complete this request (HTTP '+c+'). Try again later.'}
function journalKeys(base){const out=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(base+':pending:'))out.push(k)}return out}
function persist(){if(!replica||!account)return true;try{
 const base=cacheKey(),journal=base+':pending:'+replica.actor;
 if(replica.pending.length)localStorage.setItem(journal,JSON.stringify(replica.pending));else localStorage.removeItem(journal);
 localStorage.setItem(base,JSON.stringify(replica.snapshot()));return true;
}catch{message('Browser storage is full or blocked. Keep this tab open until your changes sync.',true);return false}}
function clearAcknowledged(ops){const ids=new Set(ops.map(o=>o.id));try{for(const k of journalKeys(cacheKey())){const list=JSON.parse(localStorage.getItem(k)||'[]');if(!Array.isArray(list)||!list.every(C.validOp))continue;const remaining=list.filter(o=>!ids.has(o.id));if(remaining.length)localStorage.setItem(k,JSON.stringify(remaining));else localStorage.removeItem(k)}}catch{}}
async function pull(rep,identity,canApply=()=>true){
 const unseen=await api.list(rep.seen),batches=[];
 for(let i=0;i<unseen.length;i+=8)batches.push(...await Promise.all(unseen.slice(i,i+8).map(id=>api.read(id,identity.sub))));
 const verified=await api.identity();if(verified.sub!==identity.sub)throw Error('Cloud account changed during sync. Reload to sign in again.');
 if(!canApply())return {deferred:true,changed:false};
 if(batches.length){rep.receive(batches);return {changed:true}}return {changed:false};
}
function fresh(identity,guest){
 const old=guest?.profiles?.find(p=>p.id===guest.active);
 const useful=old&&(old.name!=='Learner'||old.tasks.length||old.sessions.length||old.mocks.length||old.mistakes.length||M.topics(old).some(t=>t.status||t.pyq||t.notes)||old.goal!==50||old.daily!==240);
 let p;
 if(useful&&confirm('This is a new account. Use the current guest learner progress in '+identity.email+'?'))p=C.clone(old);
 else p=M.profile(identity.email.split('@')[0].slice(0,60)||'Learner','CS');
 p.id='email-learner';p.timer={duration:25,remaining:1500,end:0,subject:''};
 return {version:1,active:p.id,theme:guest?.theme==='dark'?'dark':'light',profiles:[p]};
}
function apply(){const s=replica?.state();if(s)hooks.apply(s)}
function drop(){persist();account=null;replica=null;lastSync=0;dirtyAt=0;nextTry=0;expired=false;hooks.signedOut()}
async function openAccount(identity,navigate=true){
 // Cloud account is selected only after server authentication. No email-only identity.
 const k=key(identity);let cached=null;
 try{const str=localStorage.getItem(k);if(str)cached=JSON.parse(str)}catch{}
 let next;
 try{next=new C.Replica(cached)}catch{next=new C.Replica()}
 for(const j of journalKeys(k)){const pending=JSON.parse(localStorage.getItem(j)||'[]');next.absorbPending(pending)}
 await pull(next,identity);
 if(!next.state())next.capture(fresh(identity,hooks.guest()));
 if(account&&account.sub!==identity.sub)drop();
 account=identity;replica=next;expired=false;nextTry=0;lastSync=Date.now();dirtyAt=Date.now();
 persist();apply();status=replica.pending.length?'Signed in. Saving progress…':'Signed in. Progress loaded automatically.';error='';
 if(navigate)hooks.connected();
}
async function restore(){
 if(!api||busy)return;busy=true;status='Checking your saved sign-in…';render();
 try{const u=await api.identity();await openAccount(u,false)}
 catch(e){if(codeOf(e)===401){status='';error=''}else message(problem(e,'restore'),true)}
 finally{busy=false;render();if(account&&!expired)sync()}
}
function loadSDK(){
 if(!enabled||loading||api)return;
 loading=true;render();
 const init=()=>{loading=false;try{api=A.make(config,window.Appwrite);restore()}catch(e){message(problem(e,'load'),true)}};
 if(window.Appwrite){init();return}
 const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/appwrite@29.0.0';script.async=true;script.referrerPolicy='no-referrer';
 script.onload=()=>init();script.onerror=()=>{loading=false;script.remove();message('Sign-in service could not load. Check your connection and retry.',true)};document.head.appendChild(script);
}
async function send(email){
 if(busy||!api)return;
 email=String(email||'').trim().toLowerCase();loginEmail=email;
 if(!A.validEmail(email)){message('Enter a valid email address.',true);return}
 if(pendingEmail===email&&Date.now()<resendAt){message('Please wait 60 seconds before requesting another code.',true);return}
 busy=true;status='Sending verification code…';error='';render();
 try{const t=await api.send(email);pendingEmail=email;tokenId=t;resendAt=Date.now()+60000;message('Code sent to '+email+'. Check your inbox and spam folder.')}
 catch(e){message(problem(e,'send'),true)}
 finally{busy=false;render()}
}
async function verify(secret){
 if(busy||!api||!tokenId)return;
 if(!/^\d{6}$/.test(secret)){message('Enter the six-digit code.',true);return}
 busy=true;status='Verifying code…';error='';render();
 let verified=false;
 try{const u=await api.verify(tokenId,secret);verified=true;
  if(u.email.toLowerCase()!==pendingEmail)throw Error('Verified email did not match the requested email.');
  tokenId='';pendingEmail='';resendAt=0;await openAccount(u);
 }catch(e){if(verified){tokenId='';pendingEmail='';message('Sign-in verified, but progress could not load. Select Retry saved session. '+problem(e,'restore'),true)}else message(problem(e,'verify'),true)}
 finally{busy=false;render();if(account&&!expired)sync()}
}
async function sync(){
 if(busy||!account||expired||!replica||!hooks.canApply()||Date.now()<nextTry)return;
 busy=true;render();
 try{
  const u=await api.identity();
  if(u.sub!==account.sub){drop();message('Account changed in another tab. Sign in again or reload.',true);return}
  if(!persist())throw Error('Browser storage unavailable. Enable storage before syncing.');
  // Push one immutable operation per row. Its ID makes retry idempotent.
  while(replica.pending.length){const op=C.clone(replica.pending[0]);const id=await api.push(op,account.sub);replica.ack([op],id);clearAcknowledged([op]);persist()}
  const result=await pull(replica,account,()=>hooks.canApply());
  if(result.changed){apply();persist()}
  if(!result.deferred){lastSync=Date.now();dirtyAt=0;error='';status=replica.pending.length?'Saving changes…':'All progress synced.'}
 }catch(e){if(codeOf(e)===401)expired=true;nextTry=Date.now()+(codeOf(e)===429?60000:15000);message(problem(e,'sync'),true)}
 finally{busy=false;render()}
}
function changed(state){
 if(!account||!replica)return false;
 try{if(replica.capture(state)){dirtyAt=Date.now()+800;status=expired?'Session expired. Edits saved locally.':'Saving progress…';if(!expired)error=''}const ok=persist();render();return ok}
 catch(e){message(problem(e,'save'),true);return false}
}
async function signOut(){
 if(busy||!api)return;
 if(replica?.pending.length&&!expired){await sync();if(busy)return}
 if(replica?.pending.length&&!confirm('Unsynced progress stays on this device and can upload when the same account signs in here again. Sign out anyway?'))return;
 busy=true;render();
 try{await api.signout()}catch(e){if(codeOf(e)!==401){message('Could not complete sign-out. Connect to the internet and retry.',true);busy=false;render();return}}
 drop();pendingEmail='';tokenId='';loginEmail='';resendAt=0;busy=false;message('Signed out. Your synced progress is saved to your account.');
}
const button=(label,action,cls='',disabled=false)=>'<button type="button" class="btn '+cls+'" data-sync="'+action+'" '+(busy||disabled?'disabled':'')+'>'+ESC(label)+'</button>';
function render(){
 const top=document.getElementById('sync-status-top');
 if(top){top.textContent=!account?'Sign in':expired?'Reconnect':busy?'Syncing…':error?'Check sync':replica?.pending.length?'Saving…':'Synced';top.title='Email account and progress sync'}
 const node=document.getElementById('cloud-panel');if(!node)return;
 const pending=replica?.pending.length||0,connected=!!account&&!expired;
 const feedback=(status||error)?'<p class="cloud-feedback '+(error?'cloud-error':'')+'" role="status">'+ESC(error||status)+'</p>':'';
 let body='';
 if(account)body='<div class="cloud-account"><span class="cloud-avatar">'+ESC(account.email.slice(0,1).toUpperCase())+'</span><div><strong>'+ESC(account.email)+'</strong><small>Private account workspace</small></div></div><div class="cloud-summary"><strong>'+(expired?'Authentication needed':pending?pending+' pending progress change(s)':error?'Sync needs attention':'Up to date')+'</strong><span>Last sync: '+ESC(labelDate(lastSync))+'</span></div><p class="muted">Your changes sync automatically. Sign out on a shared device.</p><div class="cloud-actions">'+button('Sync now','sync','',expired)+button(expired?'Sign out & sign in again':'Sign out','signout')+'</div>';
 else if(!enabled)body='<div class="cloud-summary"><strong>Setup required</strong><span>Email OTP is not active yet</span></div><p class="muted">The site owner must connect the authentication and private database project before codes can be sent. Guest tracking remains available.</p><p><a href="./email-setup.html">Owner setup guide</a></p>';
 else if(loading)body='<p class="muted">Loading email sign-in…</p>';
 else if(!api)body='<div class="cloud-actions">'+button('Retry connection','load','primary')+'</div>';
 else if(tokenId)body='<form id="otp-form" class="cloud-auth"><p class="muted">Enter the six-digit code sent to <strong>'+ESC(pendingEmail)+'</strong>.</p><div class="field"><label for="otp-code">Verification code</label><input id="otp-code" type="text" inputmode="numeric" autocomplete="one-time-code" minlength="6" maxlength="6" pattern="[0-9]{6}" required placeholder="000000" '+(busy?'disabled':'')+'></div><div class="cloud-actions"><button class="btn primary" type="submit" '+(busy?'disabled':'')+'>Verify & sign in</button>'+button('Resend code','resend')+button('Change email','change-email')+'</div></form>';
 else body='<form id="email-form" class="cloud-auth"><div class="field"><label for="login-email">Email address</label><input id="login-email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com" value="'+ESC(loginEmail)+'" required '+(busy?'disabled':'')+'></div><div class="cloud-actions"><button type="submit" class="btn primary" '+(busy?'disabled':'')+'>Send OTP</button>'+button('Retry saved session','restore')+'</div></form><p class="muted">No password required. Your session stays signed in until you sign out or it expires.</p>';
 node.innerHTML='<div class="cloud-head"><div><h3>Email sign-in</h3><p class="muted">Sign in with the same email on any device to continue where you left off.</p></div><span class="pill '+(connected?'green':'gray')+'">'+(connected?'Connected':account?'Reconnect required':'Signed out')+'</span></div>'+feedback+body+'<p class="cloud-privacy muted">Your progress is linked to your verified account, not sent in email. No manual backup or transfer needed. <a href="./privacy.html">Privacy</a></p>';
}
function init(opts){
 hooks=opts;
 document.addEventListener('submit',e=>{if(e.target.id==='email-form'){e.preventDefault();send(document.getElementById('login-email').value)}else if(e.target.id==='otp-form'){e.preventDefault();verify(document.getElementById('otp-code').value.trim())}});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-sync]');if(!b||busy)return;switch(b.dataset.sync){case 'load':loadSDK();break;case 'restore':restore();break;case 'resend':send(pendingEmail);break;case 'change-email':pendingEmail='';tokenId='';resendAt=0;message('Enter an email address.');break;case 'signout':signOut();break;case 'sync':nextTry=0;sync();break}});
 setInterval(()=>{if(account&&!expired&&!busy&&!document.hidden&&hooks.canApply()&&(replica.pending.length?Date.now()>=dirtyAt:Date.now()-lastSync>=60000))sync()},1000);
 window.addEventListener('online',()=>{nextTry=0;if(account)sync();else if(api&&!tokenId)restore()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&account&&!expired){nextTry=0;sync()}});
 if(enabled)loadSDK();render();
}
window.GateCloud={init,render,changed,isAccount:()=>!!account};
})();
