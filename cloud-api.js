/* Appwrite public Web SDK. Authentication and permissions are enforced by Appwrite. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./cloud-core.js'));
 else root.GateEmailAPI=factory(root.GateCloudCore);
})(typeof globalThis==='object'?globalThis:this,function(C){
'use strict';
const ident=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(s);
const validEmail=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
function configured(c){
 try{const u=new URL(c.endpoint);return u.protocol==='https:'&&/(^|\.)cloud\.appwrite\.io$/.test(u.hostname)&&u.pathname==='/v1'&&!u.search&&!u.hash&&!u.username&&!u.password&&[c.projectId,c.databaseId,c.tableId].every(ident)}catch{return false}
}
const namespace=c=>[new URL(c.endpoint).hostname,c.projectId,c.databaseId,c.tableId].join(':');
function make(config,SDK){
 if(!configured(config))throw Error('The website owner has not enabled email sign-in.');
 const client=new SDK.Client().setEndpoint(config.endpoint).setProject(config.projectId);
 const auth=new SDK.Account(client), db=new SDK.TablesDB(client), where={databaseId:config.databaseId,tableId:config.tableId};
 async function send(email){
  if(!validEmail(email))throw Error('Enter a valid email address.');
  const t=await auth.createEmailToken({userId:SDK.ID.unique(),email});
  const tokenId=t.userId||t.$id;if(!ident(tokenId))throw Error('Email service did not confirm a code.');
  return tokenId;
 }
 async function verify(tokenId,secret){
  if(!ident(tokenId)||!/^\d{6}$/.test(secret))throw Error('Enter the six-digit code.');
  // Web SDK 29.x expects the legacy userId parameter (the OTP token ID).
  // SDK 30.x renamed this argument to tokenId. Keep the contract pinned to 29.0.0.
  try{await auth.createSession({userId:tokenId,secret});}
  catch(e){if(/missing required parameter/i.test(e?.message||''))throw Error('Email verification client configuration error. Contact the website owner.');throw e;}
  return identity();
 }
 async function identity(){
  const u=await auth.get();
  if(!ident(u.$id)||!validEmail(u.email)||u.emailVerification!==true)throw Error('A verified email account is required.');
  // The server separately restricts row creation to verified users.
  return {sub:u.$id,email:u.email};
 }
 const signout=()=>auth.deleteSession({sessionId:'current'});
 async function list(seen){
  // List IDs first; fetch payload only for unseen operations. Row-level permissions
  // are authoritative. No table-level READ/UPDATE/DELETE permissions.
  const files=[];let cursor=null,iterations=0;
  do{
   const queries=[SDK.Query.limit(100),SDK.Query.orderAsc('$id'),SDK.Query.select(['$id'])];
   if(cursor)queries.push(SDK.Query.cursorAfter(cursor));
   const res=await db.listRows({...where,queries,total:false});
   if(!Array.isArray(res.rows))throw Error('Unexpected progress response.');
   for(const row of res.rows){if(!ident(row.$id))throw Error('Invalid progress record.');if(!seen.has(row.$id))files.push(row.$id)}
   if(res.rows.length<100)break;
   cursor=res.rows.at(-1).$id;
   if(++iterations>500)throw Error('Progress history is too large.');
  }while(cursor);
  return files;
 }
 async function read(id,sub){
  if(!ident(id)||!ident(sub))throw Error('Invalid row ID.');
  const row=await db.getRow({...where,rowId:id});
  const permission=SDK.Permission.read(SDK.Role.user(sub));
  if(row.$id!==id||!Array.isArray(row.$permissions)||row.$permissions.length!==1||row.$permissions[0]!==permission)throw Error('Progress record is not private to the current account.');
  return {id,ops:C.validateBatch(row.payload)};
 }
 async function push(op,sub){
  if(!C.validOp(op)||!ident(op.id)||!ident(sub))throw Error('Invalid progress operation.');
  const raw=JSON.stringify({version:3,ops:[op]});
  if(new TextEncoder().encode(raw).length>C.MAX)throw Error('Progress operation is too large.');
  const rowId=op.id;
  try{
   const row=await db.createRow({...where,rowId,data:{payload:raw},permissions:[SDK.Permission.read(SDK.Role.user(sub))]});
   if(row.$id!==rowId)throw Error('Cloud did not confirm the save.');
  }catch(e){
   if(e.code!==409&&e.status!==409)throw e;
   // A retry after response loss is safe only if the existing private row matches.
   const row=await db.getRow({...where,rowId});
   if(row.payload!==raw||row.$permissions?.length!==1||row.$permissions[0]!==SDK.Permission.read(SDK.Role.user(sub)))throw Error('Progress record conflict. Local changes retained.');
  }
  return rowId;
 }
 return {send,verify,identity,signout,list,read,push};
}
return {configured,namespace,validEmail,make};
});
