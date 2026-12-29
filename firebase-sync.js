/* BIKI Firebase sync adapter: existing features remain in index.html.
 * One trusted owner account, Firestore documents per localStorage key.
 * IMPORTANT: data is loaded from cloud BEFORE dashboard access is granted.
 */
(()=>{'use strict';
const syncKeys=['biki_accounting_v1','biki_business_name','biki_business_address','biki_business_mobile','biki_business_mobile2','biki_business_logo','biki_upi_qr_image','biki_bg_mode','biki_bg_overlay','biki_bg_image','biki_invoice_design_v2','biki_theme_v2'];
const keySet=new Set(syncKeys);
const originalSet=Storage.prototype.setItem;
const originalRemove=Storage.prototype.removeItem;
const config=window.BIKI_FIREBASE_CONFIG||{};
const configured=!!(config.apiKey&&!config.apiKey.startsWith('PASTE_')&&config.projectId&&!config.projectId.startsWith('PASTE_')&&config.appId&&!config.appId.startsWith('PASTE_'));
let auth,db,uid=null,ready=false,unsub=null,applying=false,writeChain=Promise.resolve(),pending=new Map(),lastCloud=new Map(),blocked=new Set(),busy=false;
// Thirty-minute Firebase session timeout; independent of legacy PIN activity timestamps.
const IDLE_LIMIT=30*60*1000, IDLE_KEY='biki_firebase_activity_v2';
let loginAttempt=false, closing=false, signoutTask=null, generation=0, loadingUid=null;
function idleRecord(){try{return JSON.parse(localStorage.getItem(IDLE_KEY)||'null')}catch{return null}}
function idleValid(user,now=Date.now()){const r=idleRecord();return !!(user&&r&&r.uid===user.uid&&Number.isFinite(r.at)&&r.at<=now&&now-r.at<IDLE_LIMIT)}
function touchIdle(user,now=Date.now()){originalSet.call(localStorage,IDLE_KEY,JSON.stringify({uid:user.uid,at:now}))}
function clearIdle(){originalRemove.call(localStorage,IDLE_KEY)}
function clearAuthUi(message){
 window.bikiClearBillingOperator?.();
 sessionStorage.removeItem('biki_logged_in');sessionStorage.removeItem('biki_active_role');sessionStorage.removeItem('biki_last_activity');sessionStorage.removeItem('biki_screen_locked_v1');
 const pin=document.getElementById('bikiPinOverlay');if(pin)pin.hidden=true;
 setRestoring(false);gate.style.display='grid';tools.style.display='none';msg(message||'');state('Login required');
}
function checkIdle(){
 if(closing||loginAttempt||!auth||!auth.currentUser)return false;
 if(!idleValid(auth.currentUser)){void signout('30 minutes inactive. Please sign in again.');return false}
 return true;
}
function realActivity(e){
 if(!e.isTrusted||document.hidden||!ready||closing||loginAttempt)return;
 const home=document.getElementById('bikiPublicHome'),pin=document.getElementById('bikiPinOverlay');
 if((home&&!home.hidden)||(pin&&!pin.hidden)||gate.style.display!=='none')return;
 if(!checkIdle()){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();return}
 const now=Date.now(),r=idleRecord();if(!r||now-r.at>=1000)touchIdle(auth.currentUser,now);
}
const css=document.createElement('style');css.textContent=`#bikiCloudGate{position:fixed;inset:0;z-index:2147483647;background:linear-gradient(110deg,rgba(3,20,55,.48),rgba(4,34,76,.16)),url("login-travel-background.jpg") center center / cover no-repeat;display:grid;place-items:center;padding:18px;font-family:Arial,sans-serif}#bikiCloudGate *{box-sizing:border-box}#bikiCloudCard{width:min(470px,100%);background:white;border-radius:20px;padding:26px;box-shadow:0 18px 70px #001e5477;color:#17345b}#bikiCloudCard h2{margin:0 0 8px;font-size:22px}#bikiCloudCard p{line-height:1.5}#bikiCloudCard input{width:100%;padding:12px;border:1px solid #bbd0e5;border-radius:9px;margin:6px 0 13px;font-size:15px}#bikiCloudCard button,.bikiCloudBtn{padding:11px 13px;border:0;border-radius:9px;background:#0759d8;color:#fff;font-weight:700;cursor:pointer}#bikiCloudCard button:disabled{opacity:.55;cursor:wait}#bikiCloudCard .secondary{background:#eaf1ff;color:#164786}#bikiCloudCard small{color:#556b82}#bikiCloudMsg{white-space:pre-wrap;font-size:13px;margin-top:10px;color:#9d2a22}#bikiCloudStatus{position:fixed;right:14px;bottom:12px;z-index:999999;background:#102b58;color:white;padding:9px 14px;border-radius:10px;font:12px Arial;box-shadow:0 5px 18px #0003;max-width:280px}#bikiCloudTools{position:fixed;bottom:60px;right:14px;z-index:999999;display:flex;gap:6px;flex-wrap:wrap;max-width:360px;justify-content:flex-end}#bikiCloudTools button{padding:8px 10px;border:0;border-radius:8px;background:#e9f2ff;color:#103d7c;cursor:pointer;box-shadow:0 2px 10px #0002}#credentialsForm,#staffAddForm,#staffAccountsList,#pinSettingsForm,#removePinBtn,#bikiRecoverySetupForm{display:none!important}`;document.head.append(css);
const gate=document.createElement('div');gate.id='bikiCloudGate';gate.innerHTML=`<div id="bikiCloudCard"><h2>☁ BIKI ONLINE SERVICE CENTER</h2><p id="bikiCloudIntro">Firebase Cloud Login · আপনার সব PC-তে একই ডেটা</p><form id="bikiCloudForm"><label>Email (Firebase Authentication)</label><input id="bikiCloudEmail" type="email" autocomplete="username" required placeholder="owner@example.com"><label>Password</label><input id="bikiCloudPassword" type="password" autocomplete="current-password" required placeholder="Firebase password"><button id="bikiCloudLogin" type="submit" style="width:100%">Secure Login</button></form><div id="bikiCloudMsg" role="alert"></div><p><small>পুরোনো admin / 1234 আর কাজ করবে না। Firebase Console-এ Email/Password User তৈরি করুন।</small></p></div>`;document.body.append(gate); 
const restoreStyle=document.createElement('style');restoreStyle.textContent='#bikiCloudGate.biki-restoring{background:#f1f5fa!important}#bikiCloudGate.biki-restoring #bikiCloudCard{background:transparent!important;box-shadow:none!important;border:0!important;color:#17345b!important;text-align:center}#bikiCloudGate.biki-restoring #bikiCloudCard>*:not(#bikiRestoreNotice){display:none!important}#bikiRestoreNotice{font:600 15px Arial;color:#174ba0;padding:24px}#bikiRestoreNotice[hidden]{display:none!important}';document.head.append(restoreStyle);
const notice=document.createElement('div');notice.id='bikiRestoreNotice';notice.setAttribute('role','status');notice.textContent='Restoring dashboard…';notice.hidden=true;document.getElementById('bikiCloudCard').append(notice);
function setRestoring(on){gate.classList.toggle('biki-restoring',on);notice.hidden=!on;}
setRestoring(sessionStorage.getItem('biki_view_v1')==='billing'&&sessionStorage.getItem('biki_logged_in')==='yes');

const status=document.createElement('div');status.id='bikiCloudStatus';status.textContent='☁ Cloud: connecting…';document.body.append(status);
const tools=document.createElement('div');tools.id='bikiCloudTools';tools.style.display='none';tools.innerHTML='<button id="bikiCloudExport">⬇ Local Backup</button><button id="bikiCloudImport">⬆ Import Old PC Data</button><button id="bikiCloudRefresh">↻ Refresh Cloud Data</button><button id="bikiCloudTest">☁ Test Cloud Write</button><button id="bikiCloudSignout">Sign out</button><input type="file" id="bikiCloudFile" accept="application/json,.json" style="display:none">';document.body.append(tools);
const msg=s=>document.getElementById('bikiCloudMsg').textContent=s;
const state=s=>{const bytes=new Blob([localStorage.getItem('biki_accounting_v1')||'']).size;status.textContent='☁ '+s+(bytes>=750000?' · ⚠ Accounting storage '+Math.round(bytes/1024)+' KB — expansion needed':'');};
const backupDB=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('BIKI_Automatic_Backups',1);r.onupgradeneeded=()=>r.result.createObjectStore('snapshots',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const backupDay=()=>typeof bikiLocalToday==='function'?bikiLocalToday():new Date().toISOString().slice(0,10);
function backupPayload(){const storage={};for(const k of syncKeys){const value=localStorage.getItem(k);if(value!==null)storage[k]=value;}return {version:'BIKI_FIREBASE_MIGRATION_V1',exportedAt:new Date().toISOString(),storage};}
async function saveVersionedBackup(kind='daily',owner=uid){
 if(!owner)return;const payload=backupPayload();if(!payload.storage.biki_accounting_v1)return;
 const db=await backupDB();try{await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots');const key=owner+':'+(kind==='daily'?'daily:'+backupDay():kind==='conflict-latest'?'conflict-latest':kind+':'+Date.now()+'-'+crypto.randomUUID());store.put({key,owner,kind,at:payload.exportedAt,payload});if(kind==='daily'){const cutoff=new Date(Date.now()-30*86400000).toISOString();const cursor=store.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){if(c.value.owner===owner&&c.value.kind==='daily'&&c.value.at<cutoff)c.delete();c.continue();}};}tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}
}
async function listBackups(){const db=await backupDB();try{return await new Promise((resolve,reject)=>{const r=db.transaction('snapshots').objectStore('snapshots').getAll();r.onsuccess=()=>resolve(r.result.filter(x=>x.owner===uid).sort((a,b)=>b.at.localeCompare(a.at)));r.onerror=()=>reject(r.error);});}finally{db.close();}}
function downloadPayload(payload,name){const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
const autoBackupBtn=document.createElement('button');autoBackupBtn.type='button';autoBackupBtn.textContent='Automatic backup history';tools.append(autoBackupBtn);
autoBackupBtn.onclick=async()=>{if(!ready||!uid||window.bikiBillingOperator?.()==='staff')return;try{const list=await listBackups();if(!list.length)return alert('No automatic backups saved on this device yet.');const shown=list.slice(0,30),choice=prompt('Choose backup to download:\n'+shown.map((x,i)=>(i+1)+'. '+new Date(x.at).toLocaleString('en-IN')+' · '+x.kind).join('\n'),'1');if(choice===null)return;const item=shown[Number(choice)-1];if(item)downloadPayload(item.payload,'BIKI-BACKUP-'+item.at.slice(0,10)+'-'+item.kind+'.json');}catch(e){alert('Backup history unavailable: '+e.message);}};
const preserve=(kind,owner=uid)=>saveVersionedBackup(kind,owner).catch(e=>{console.error('Auto backup failed',e);state('⚠ Local backup failed — download manual backup');});
function downloadBackup(){const payload=backupPayload();for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('biki_')&&!Object.hasOwn(payload.storage,k))payload.storage[k]=localStorage.getItem(k);}downloadPayload(payload,'BIKI-OLD-PC-BACKUP-'+backupDay()+'.json')}
document.getElementById('bikiCloudExport').onclick=()=>{if(ready&&window.bikiBillingOperator?.()!=='staff')downloadBackup();};
document.getElementById('bikiCloudImport').onclick=()=>{if(ready&&window.bikiBillingOperator?.()!=='staff')document.getElementById('bikiCloudFile').click();};
document.getElementById('bikiCloudFile').onchange=async e=>{const f=e.target.files[0];if(!f||!ready||pending.size||window.bikiBillingOperator?.()==='staff')return;if(f.size>15*1024*1024)return alert('Backup too large (15 MB limit).');let payload;try{payload=JSON.parse(await f.text())}catch{return alert('Invalid JSON backup')}const records=payload.storage||payload.localStorage;if(!records||typeof records!=='object'||!records.biki_accounting_v1)return alert('Not a valid BIKI backup.');const keys=syncKeys.filter(k=>typeof records[k]==='string');if(!confirm('WARNING: This will OVERWRITE '+keys.length+' cloud data fields for every PC. First download a backup. Continue?'))return;busy=true;state('Importing…');try{const x=JSON.parse(records.biki_accounting_v1);if(!x||!['sales','transactions','dues','products','customers','services'].every(k=>Array.isArray(x[k])))throw Error('Invalid accounting records');await saveVersionedBackup('pre-restore');for(const k of keys){await writeKey(k,records[k],true)}alert('Cloud import complete. Reloading latest data.');location.reload()}catch(err){alert('Import failed: '+err.message)}finally{busy=false}};
function setLocal(k,v){if(k==='biki_accounting_v1'){try{const x=JSON.parse(v);if(!x||!Array.isArray(x.transactions)||!Array.isArray(x.sales))throw Error('Invalid accounting data')}catch(e){state('Cloud accounting data missing — local data protected');return}}applying=true;try{if(v===null)originalRemove.call(localStorage,k);else originalSet.call(localStorage,k,v)}finally{applying=false}}
function docRef(k){return db.collection('owners').doc(uid).collection('settings').doc(k)}
async function writeKey(k,v,force=false){
 if(!ready&&!force)throw Error('Cloud not ready');
 const bytes=new Blob([v||'']).size;if(bytes>=900000)throw Error('Cloud storage limit reached. Local data retained; export backup before continuing.');
 const ref=docRef(k),base=lastCloud.has(k)?lastCloud.get(k):null;
 await db.runTransaction(async tx=>{
  const snap=await tx.get(ref),remote=snap.exists?snap.data().value:null;
  if(!force&&remote!==base&&remote!==v){const error=new Error('Another PC saved newer data. Local changes kept; review conflict before replacing.');error.code='biki-conflict';throw error;}
  if(v===null){if(snap.exists)tx.delete(ref);}else if(remote!==v)tx.set(ref,{value:v,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),deviceId:deviceId});
 });
 lastCloud.set(k,v);
}
const deviceId='biki-'+Math.random().toString(36).slice(2);
function queue(k,v){
 pending.set(k,v);
 if(blocked.has(k)){state('⚠ Sync conflict — local changes retained, backup required');void preserve('conflict-latest');return;}
 state('Saving…');const owner=uid;
 writeChain=writeChain.catch(()=>{}).then(async()=>{
   if(!ready||!uid||uid!==owner||blocked.has(k))return;
   const val=pending.get(k);if(val===undefined)return;
   await writeKey(k,val);
   if(pending.get(k)===val)pending.delete(k);
   if(k==='biki_accounting_v1'&&!pending.has(k))void preserve('daily',owner);
   state(pending.size?'Saving / pending changes…':'Saved online ✓');
 }).catch(e=>{console.error('Firebase write failed',e);if(e.code==='biki-conflict'){blocked.add(k);void preserve('conflict',owner);state('⚠ Sync conflict — export local backup; do not overwrite');alert('Another PC saved newer data. Your local changes remain here; export a backup before resolving the conflict.');}else{void preserve('unsynced',owner);state('SYNC ERROR — '+e.message);alert('Cloud save failed for '+k+': '+e.message+'\nData is still on this PC. Export a backup.');}});
}
// Intercept only explicitly synced keys; private legacy passwords are never uploaded.
Storage.prototype.setItem=function(k,v){const result=originalSet.call(this,k,v);if(this===localStorage&&keySet.has(k)&&!applying&&ready&&!closing)queue(k,String(v));return result};
Storage.prototype.removeItem=function(k){const result=originalRemove.call(this,k);if(this===localStorage&&keySet.has(k)&&!applying&&ready&&!closing)queue(k,null);return result};
function repaint(){try{const s=localStorage.getItem('biki_accounting_v1');if(s){const next=JSON.parse(s);if(next&&Array.isArray(next.transactions)){window.data=next;data=next;data.sales=data.sales||[]}}if(typeof render==='function')render();if(typeof loadBusinessSettings==='function')loadBusinessSettings();if(typeof bikiApplyAppearance==='function')bikiApplyAppearance();if(typeof bikiRefreshLogos==='function')bikiRefreshLogos();if(typeof proRender==='function')proRender();if(typeof window.bikiRefreshCashHistory==='function')window.bikiRefreshCashHistory();if(typeof window.bikiRefreshBalanceHistory==='function')window.bikiRefreshBalanceHistory();}catch(e){console.error('Cloud refresh error',e)}}
async function startCloud(user){
if(closing||!idleValid(user)){await signout('Session expired. Please sign in again.');return}
if(loadingUid===user.uid)return;
const myGeneration=++generation;loadingUid=user.uid;if(unsub){unsub();unsub=null}
uid=user.uid;ready=false;gate.style.display='grid';msg('Cloud data loading…');state('Loading online data…');
try{
// No automatic file downloads during login. Manual Local Backup remains available.
const snap=await db.collection('owners').doc(uid).collection('settings').get({source:'server'});
if(myGeneration!==generation||closing||!auth.currentUser||auth.currentUser.uid!==user.uid)return;
if(!idleValid(user)){await signout('Session expired. Please sign in again.');return}
const docs=new Map(snap.docs.map(d=>[d.id,d.data().value]));
const incoming=docs.get('biki_accounting_v1');const localAccounting=localStorage.getItem('biki_accounting_v1');
function validAccounting(v){try{const x=JSON.parse(v);return !!x&&Array.isArray(x.transactions)&&Array.isArray(x.sales)}catch{return false}}
if(!validAccounting(incoming)){throw Error('Cloud accounting data missing or invalid. Existing local data preserved. Contact admin for recovery.')}
if(localAccounting&&localAccounting!==incoming){try{await saveVersionedBackup('pre-cloud-refresh',user.uid);}catch(e){originalSet.call(localStorage,'biki_recovery_before_cloud_'+user.uid,localAccounting);}}
let changed=false;for(const k of syncKeys){const v=docs.has(k)?docs.get(k):null;if(localStorage.getItem(k)!==v){setLocal(k,v);changed=true}lastCloud.set(k,v)}
// Discard the legacy local username/password and legacy staff credentials; Firebase is authoritative.
originalRemove.call(localStorage,'biki_login_credentials');originalRemove.call(localStorage,'biki_staff_accounts_v1');originalRemove.call(localStorage,'biki_screen_lock_pin');originalRemove.call(localStorage,'biki_recovery_verifier_v1');
repaint();sessionStorage.setItem('biki_active_role','admin');sessionStorage.setItem('biki_logged_in','yes');if(typeof bikiUnlock==='function')bikiUnlock();sessionStorage.setItem('biki_last_activity',String(idleRecord().at));
ready=true;blocked.clear();gate.style.display='none';void preserve('daily',user.uid);setRestoring(false);document.getElementById('loginOverlay').style.display='none';tools.style.display='flex';state('Live Sync connected ✓');
unsub=db.collection('owners').doc(uid).collection('settings').onSnapshot({includeMetadataChanges:true},snapshot=>{if(!ready||busy||closing||myGeneration!==generation)return;if(snapshot.metadata.fromCache){state('Offline / cached — changes not verified online');return;}let changed=false;for(const ch of snapshot.docChanges()){const k=ch.doc.id;if(!keySet.has(k))continue;const value=ch.type==='removed'?null:ch.doc.data().value;if(pending.has(k))continue;if(value===lastCloud.get(k))continue;lastCloud.set(k,value);setLocal(k,value);changed=true}if(changed){repaint();void preserve('daily',user.uid);state(pending.size?'⚠ Local changes pending':'Updated from cloud ✓')}},e=>{state('Listener error: '+e.message);console.error(e)});
}catch(e){if(myGeneration!==generation||closing)return;ready=false;setRestoring(false);msg('Cloud load failed: '+e.message+'\nCheck Firestore rules, connection, and project configuration.');state('Connection failed');}finally{if(myGeneration===generation)loadingUid=null}}
async function signout(reason){
 if(signoutTask)return signoutTask;
 const message=typeof reason==='string'?reason:'';
 closing=true;generation++;loadingUid=null;clearIdle();clearAuthUi(message);
 if(unsub){unsub();unsub=null}
 const button=document.getElementById('bikiCloudLogin');button.disabled=true;
 signoutTask=(async()=>{
   try{
     if(pending.size)await Promise.race([writeChain,new Promise(resolve=>setTimeout(resolve,15000))]);
     if(pending.size){await preserve('unsynced-signout');downloadBackup();pending.clear();blocked.clear();alert('Some changes could not be confirmed online. A local backup was requested before sign-out. Keep it for recovery.');}
     ready=false;if(auth)await auth.signOut();uid=null;
     clearAuthUi(message+(pending.size?' Cloud save may be pending; local records were not deleted.':''));
   }catch(e){ready=false;clearAuthUi('Signed out locally. Firebase sign-out could not complete. Please retry.');console.error('Firebase signout failed',e)}
   finally{closing=false;signoutTask=null;button.disabled=false}
 })();
 return signoutTask;
}
document.getElementById('bikiCloudRefresh').onclick=async()=>{
 if(!ready||!uid)return alert('Login required');
 if(window.bikiBillingOperator?.()==='staff')return alert('Admin only.');
 if(pending.size){if(!blocked.size)return alert('Cloud save is still pending. Wait for Saved online first.');if(!confirm('Sync conflict: download and preserve local data first, then explicitly reload server data? Local unsynced records will require manual reconciliation.'))return;try{await saveVersionedBackup('conflict-before-server-refresh');downloadBackup();}catch(e){return alert('Backup failed. Server refresh cancelled.');}if(!confirm('Backup saved. Replace local view with server data? Unsynced records are not automatically merged.'))return;pending.clear();blocked.clear();location.reload();return;}
 state('Checking server…');
 try{
   const snap=await db.collection('owners').doc(uid).collection('settings').get({source:'server'});
   const d=snap.docs.find(x=>x.id==='biki_accounting_v1');
   if(!d){state('No accounting data on server');return alert('Firestore has no accounting data yet. Save a test customer on PC 1, then check the cloud status.');}
   const val=d.data().value;
   const parsed=JSON.parse(val);
   const local=localStorage.getItem('biki_accounting_v1');
   if(local!==val){
     if(!confirm('Newer/different server data found ('+(parsed.customers||[]).length+' customers). Replace this PC view with server data? Download Local Backup first if this PC has unsynced data.')){state('Cloud refresh cancelled');return;}
     setLocal('biki_accounting_v1',val);lastCloud.set('biki_accounting_v1',val);repaint();
   }
   state('Server verified ✓');alert('Firestore server reachable. Server customer count: '+(parsed.customers||[]).length+'. Current PC view refreshed.');
 }catch(e){state('Server read failed: '+e.message);alert('Cloud refresh failed: '+e.message)}
};
document.getElementById('bikiCloudTest').onclick=async()=>{
 if(!ready||!uid||window.bikiBillingOperator?.()==='staff')return alert('Admin login required');
 state('Testing Firestore write…');
 try{
   const ref=db.collection('owners').doc(uid).collection('diagnostics').doc('connection');
   const stamp=new Date().toISOString();
   await ref.set({lastTest:stamp,owner:uid},{merge:true});
   const snap=await ref.get({source:'server'});
   if(!snap.exists||snap.data().lastTest!==stamp)throw Error('Server read-back did not match');
   state('Firestore read/write OK ✓');alert('Firebase Firestore READ + WRITE successful. Now save a test customer and check PC 2.');
 }catch(e){state('Firestore test failed: '+e.message);alert('Firestore test failed: '+e.message)}
};
document.getElementById('bikiCloudSignout').onclick=signout;
// Prevent legacy lock/password bypass. Lock and logout require Firebase sign-in again.
window.logout=signout;window.bikiManualLock=signout;window.bikiLockScreen=()=>{void signout()};window.bikiCheckInactivity=checkIdle;
['pointerdown','pointermove','keydown','touchstart','touchmove','wheel','input'].forEach(event=>document.addEventListener(event,realActivity,{capture:true,passive:false}));
setInterval(checkIdle,1000);
setInterval(()=>{if(ready&&uid&&!closing&&!pending.size)void preserve('daily');},15*60*1000);
window.addEventListener('offline',()=>{if(ready)state('Offline — local changes may be pending');});window.addEventListener('online',()=>{if(ready){state(pending.size?'Connection restored — retrying pending changes':'Connection restored');for(const [k,v] of [...pending])if(!blocked.has(k))queue(k,v);}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkIdle()});
window.addEventListener('focus',checkIdle);window.addEventListener('pageshow',checkIdle);
window.addEventListener('storage',e=>{if(e.key===IDLE_KEY||e.key===null)checkIdle()});
const originalOpenBilling=window.bikiPublicOpenBilling;
if(typeof originalOpenBilling==='function')window.bikiPublicOpenBilling=function(...args){checkIdle();return originalOpenBilling.apply(this,args);};
const loginForm=document.getElementById('bikiCloudForm');loginForm.onsubmit=async e=>{
 e.preventDefault();if(!auth||closing||loginAttempt)return;
 const b=document.getElementById('bikiCloudLogin');b.disabled=true;loginAttempt=true;msg('Signing in…');
 try{
   const credential=await auth.signInWithEmailAndPassword(document.getElementById('bikiCloudEmail').value.trim(),document.getElementById('bikiCloudPassword').value);
   document.getElementById('bikiCloudPassword').value='';
   if(!credential.user||closing)throw Error('Sign-in interrupted');
   touchIdle(credential.user);loginAttempt=false;await startCloud(credential.user);
 }catch(err){clearAuthUi('Login failed: '+err.message)}
 finally{loginAttempt=false;b.disabled=false}
};
if(!configured){setRestoring(false);msg('Firebase configuration missing. Open firebase-config.js and paste your project config. See README_BN.md.');state('Setup required');return}
if(typeof firebase==='undefined'){setRestoring(false);msg('Firebase SDK could not load. Check internet connection or content blocker.');state('SDK unavailable');return}
try{firebase.initializeApp(config);auth=firebase.auth();db=firebase.firestore();auth.onAuthStateChanged(user=>{
 if(closing||loginAttempt)return;
 if(user){if(!idleValid(user)){void signout('Session expired. Please sign in again.');return}if(uid!==user.uid||!ready)void startCloud(user)}
 else{generation++;loadingUid=null;uid=null;ready=false;if(unsub){unsub();unsub=null}clearIdle();clearAuthUi('')}
})}catch(e){setRestoring(false);msg('Firebase initialization failed: '+e.message);state('Setup error')}
})();
