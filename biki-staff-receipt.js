
(function(){
const el=id=>document.getElementById(id);
const admin=()=>sessionStorage.getItem('biki_active_role')==='admin'&&sessionStorage.getItem('biki_logged_in')==='yes'&&el('bikiCloudGate')?.style.display==='none';
// Staff billing mode is read-only for cash settlement, even inside the owner's cloud session.
const canReceive=()=>admin()&&window.bikiBillingOperator?.()!=='staff';
const amount=s=>s.staffCashCollection===true?Math.max(0,Number(s.amount)||0):(String(s.mode||'').toLowerCase()==='cash'||(String(s.mode||'').toLowerCase()==='due'&&s.billingOperatorVerified===true))?Math.max(0,Number(s.paidAmount??(String(s.mode).toLowerCase()==='due'?0:s.total))||0):0;
const settlementRows=()=>[...data.sales,...(data.proV2?.payments||[]).filter(p=>p.staffCashCollection===true)];
window.bikiStaffPendingRows=settlementRows;
const auto=s=>s.billingOperatorVerified===true&&s.billingRole==='admin'&&amount(s)>0;
const valid=s=>s.staffReceipt?.received===true&&Math.round((Number(s.staffReceipt.amount)+partial(s))*100)===Math.round(amount(s)*100);

const partial=s=>Math.max(0,Math.min(amount(s),(s.staffPartialPayments||[]).filter(p=>!p.undoneAt).reduce((n,p)=>n+Number(p.amount||0),0)));
const remaining=s=>auto(s)||valid(s)?0:Math.max(0,Math.round((amount(s)-partial(s))*100)/100);
window.bikiStaffRemaining=remaining;
window.bikiPartialReceive=async function(){
 if(!canReceive()||busy)return;
 const security=data.staffPaymentSecurity;if(!security)return alert('Set Staff Payment PIN first.');
 busy=true;
 try{
 const d=document.createElement('dialog');d.style.cssText='border:1px solid #ccd9e8;border-radius:16px;padding:24px;width:min(520px,90vw);color:#17345b;background:white';
 const heading=document.createElement('h3');heading.textContent='Operator Payment — Kausar Ali';d.append(heading);
 const total=()=>Math.round(settlementRows().reduce((n,s)=>n+remaining(s),0)*100);
 const balance=document.createElement('p');balance.textContent='Pending: '+money(total()/100);d.append(balance);
 const history=document.createElement('div');history.style.cssText='max-height:220px;overflow:auto';
 const groups=new Map();for(const s of settlementRows())for(const p of s.staffPartialPayments||[]){if(!groups.has(p.id))groups.set(p.id,[]);groups.get(p.id).push({s,p});}
 let undoId=null;
 for(const [id,entries] of Array.from(groups).reverse()){if(entries.every(e=>e.p.undoneAt))continue;const row=document.createElement('p');row.textContent=new Date(entries[0].p.at).toLocaleString('en-IN')+' • '+money(entries.reduce((n,e)=>n+e.p.amount,0))+(entries[0].p.undoneAt?' • Undone':'')+(entries[0].p.remarks?' • '+entries[0].p.remarks:'');if(entries.every(e=>!e.p.undoneAt&&!valid(e.s))){const b=document.createElement('button');b.textContent='Undo';b.className='outline';b.onclick=()=>{undoId=id;d.close('undo')};row.append(' ',b)}history.append(row)}d.append(history);
 const input=document.createElement('input');input.type='number';input.min='0.01';input.step='0.01';input.max=String(total()/100);input.placeholder='Received amount (₹)';input.style.cssText='width:100%;padding:10px;margin:10px 0';d.append(input);const remarks=document.createElement('textarea');remarks.placeholder='Remarks (e.g. Customer Refund / Cash Received)';remarks.maxLength=300;remarks.rows=2;remarks.style.cssText='width:100%;padding:10px;margin:0 0 10px;border:1px solid #ccd9e8;border-radius:8px';d.append(remarks);
 const preview=document.createElement('p');input.oninput=()=>{preview.textContent='Remaining: '+money(Math.max(0,total()/100-Number(input.value||0)))};d.append(preview);
 const ok=document.createElement('button');ok.textContent='Confirm Receive';ok.className='primary';ok.onclick=()=>{if(input.checkValidity()&&Number(input.value)>0)d.close('receive');else input.reportValidity()};d.append(ok);
 const cancel=document.createElement('button');cancel.textContent='Cancel';cancel.className='outline';cancel.onclick=()=>d.close('cancel');d.append(cancel);document.body.append(d);
 const action=await new Promise(resolve=>{d.onclose=()=>resolve(d.returnValue);d.showModal()});const cents=Math.round(Number(input.value)*100);const remark=remarks.value.trim();d.remove();if(!['receive','undo'].includes(action))return;
 if(action==='undo'||window.bikiBillingOperator?.()!=='admin'){const pin=await dialog('Verify operator payment',[['Payment PIN','password']]);if(!pin||!canReceive()||data.staffPaymentSecurity!==security)return;if(await hash(pin[0],security.salt)!==security.hash)return alert('Incorrect PIN');if(!canReceive()||data.staffPaymentSecurity!==security)return;}if(!canReceive()||data.staffPaymentSecurity!==security)return;
 if(action==='undo'){const entries=settlementRows().flatMap(s=>(s.staffPartialPayments||[]).filter(p=>p.id===undoId).map(p=>({s,p})));if(!entries.length||entries.some(e=>e.p.undoneAt||valid(e.s)))return alert('Payment changed or fully received. Undo full receipt first.');const at=new Date().toISOString();entries.forEach(e=>e.p.undoneAt=at);}
 else{if(!Number.isSafeInteger(cents)||cents<=0||cents>total())return alert('Amount exceeds current pending balance.');let left=cents;const id=crypto.randomUUID(),at=new Date().toISOString();for(const s of settlementRows().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')))){const take=Math.min(left,Math.round(remaining(s)*100));if(take<=0)continue;(s.staffPartialPayments||(s.staffPartialPayments=[])).push({id,at,amount:take/100,remarks:remark});left-=take;if(!left)break;}}
 save();alert(action==='undo'?'Payment undone.':'Payment received.');
 }catch(e){alert('Payment failed: '+e.message)}finally{busy=false}
};

const hex=a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('');
async function hash(p,salt){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:210000,hash:'SHA-256'},k,256))}
function dialog(title,fields){return new Promise(resolve=>{const d=document.createElement('dialog');d.style.cssText='border:1px solid #ccd9e8;border-radius:16px;padding:24px;width:min(420px,90vw);color:#17345b;background:white';const f=document.createElement('form');f.method='dialog';const head=document.createElement('h3');head.textContent=title;f.append(head);const inputs=fields.map(([label,type])=>{const l=document.createElement('label');l.textContent=label;l.style.display='block';const i=document.createElement(type==='staff'?'select':'input');if(type==='staff'){for(const name of ['SELF (ADMIN)','KAUSAR ALI']){const o=document.createElement('option');o.value=name;o.textContent=name;i.append(o)}}else i.type=type;if(type==='password'){i.inputMode='numeric';if(label.includes('New PIN')||label.includes('Confirm new PIN')){i.maxLength=6;i.pattern='[0-9]{4,6}'}}i.required=true;i.autocomplete='off';i.style.cssText='display:block;width:100%;padding:10px;margin:6px 0 14px';l.append(i);f.append(l);return i});const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.className='outline';cancel.onclick=()=>d.close('cancel');const ok=document.createElement('button');ok.className='primary';ok.textContent='Confirm';ok.style.marginLeft='8px';f.append(cancel,ok);if(title==='Select Billing Operator'){d.style.cssText='box-sizing:border-box;border:1px solid #dce4ff;border-radius:24px;padding:28px;width:min(440px,92vw);color:#192b65;background:#f1f4ff;box-shadow:0 24px 80px #14234b55';d.classList.add('bikiUltraOperator');const style=document.createElement('style');style.textContent='.bikiUltraOperator::backdrop{background:rgba(15,25,55,.42);backdrop-filter:blur(4px)}';d.append(style);const icon=document.createElement('div');icon.style.cssText='width:52px;height:52px;display:grid;place-items:center;background:#244bc5;color:white;border-radius:15px;margin:0 auto 14px;box-shadow:0 8px 20px #244bc533';icon.innerHTML='<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3 3 4 .5.5 4 2.5 2.5-2.5 2.5-.5 4-4 .5-3 3-3-3-4-.5-.5-4L2 12l2.5-2.5.5-4L9 5z"/><path d="m8 12 3 3 5-6"/></svg>';f.prepend(icon);head.style.cssText='text-align:center;font-size:21px;font-weight:800;margin:0 0 24px;color:#192b65';inputs.forEach(input=>{input.parentElement.style.cssText='display:block;color:#192b65;font-size:13px;font-weight:600';input.style.cssText='box-sizing:border-box;display:block;width:100%;padding:12px;margin:8px 0 20px;border:1px solid #244bc5;border-radius:10px;background:#fff;color:#172b45;font-size:14px;font-weight:600'});const actions=document.createElement('div');actions.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:10px';cancel.style.cssText='padding:12px;border:1px solid #244bc5;border-radius:10px;background:transparent;color:#192b65;font-weight:700';ok.style.cssText='padding:12px;border:0;border-radius:10px;background:#244bc5;color:white;font-weight:700;margin:0;box-shadow:0 5px 14px #244bc533';actions.append(cancel,ok);f.append(actions);}d.append(f);document.body.append(d);f.onsubmit=e=>{e.preventDefault();d.close('ok')};f.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!e.repeat&&e.target!==cancel){e.preventDefault();f.requestSubmit(ok);}});d.onclose=()=>{const v=d.returnValue==='ok'?inputs.map(i=>i.value):null;d.remove();resolve(v)};d.showModal()})}
let busy=false;
async function changePassword(){if(!canReceive()||busy)return;busy=true;try{const old=data.staffPaymentSecurity;const fields=old?[['Current payment PIN','password'],['New PIN (4–6 digits)','password'],['Confirm new PIN','password']]:[['New PIN (4–6 digits)','password'],['Confirm new PIN','password']];const v=await dialog('Staff Payment Security',fields);if(!v||!canReceive())return;if(old&&await hash(v[0],old.salt)!==old.hash)return alert('Incorrect current password');const p=v[v.length-2];if(!/^\d{4,6}$/.test(p)||p!==v[v.length-1])return alert('Enter matching PINs of 4–6 digits');const salt=hex(crypto.getRandomValues(new Uint8Array(16)));const digest=await hash(p,salt);if(!canReceive()||data.staffPaymentSecurity!==old)return;data.staffPaymentSecurity={salt,hash:digest};save();alert('Payment password saved. Wait for Saved online status.')}catch(e){alert('Password setup failed: '+e.message)}finally{busy=false}}
async function receive(id){if(!canReceive()||busy)return;const s=data.sales.find(x=>String(x.id)===id);if(!s||!amount(s)||auto(s)||(!valid(s)&&!remaining(s)))return;const security=data.staffPaymentSecurity;if(!security)return alert('First set Staff Payment Password in Settings.');busy=true;try{const undo=valid(s),a=undo?Number(s.staffReceipt.amount):remaining(s);const verified=!undo&&window.bikiBillingOperator?.()==='admin';const v=verified?['SELF (ADMIN)']:await dialog((undo?'Undo received: ':'Confirm received: ')+s.receiptNo+' • ₹'+a,undo?[['Payment PIN','password']]:[['Collected by','staff'],['Payment PIN','password']]);if(!v||!canReceive())return;if(verified){if(window.bikiBillingOperator?.()!=='admin')return alert('Admin verification expired. Try again.')}else if(await hash(v[v.length-1],security.salt)!==security.hash)return alert('Incorrect payment password');if(!canReceive()||data.staffPaymentSecurity!==security||!data.sales.includes(s)||(undo?Number(s.staffReceipt.amount):remaining(s))!==a||valid(s)!==undo)return alert('Data changed. Try again.');const at=new Date().toISOString();s.staffReceipt=undo?{...s.staffReceipt,received:false,undoneAt:at}:{received:true,amount:a,staff:v[0],verifiedBy:'ADMIN',at};save();if(!undo&&typeof bikiNotifyVoice==='function')bikiNotifyVoice('টাকা গ্রহণ করা হয়েছে।','Payment received.')}catch(e){alert('Verification failed: '+e.message)}finally{busy=false}}

/* Bulk Staff Received: current Sales History filter only. */
const bulkSelected=new Map();
let bulkFilter='',bulkVisible=[],bulkChecks=[],bulkWasAdmin=false;
const bulkBar=document.createElement('div');
bulkBar.id='bikiStaffBulkActions';
bulkBar.style.cssText='display:none;flex-wrap:wrap;align-items:center;gap:12px;padding:10px 12px;margin:0 0 12px;border:1px solid #ccd9e8;border-radius:10px';
const bulkLabel=document.createElement('label');
bulkLabel.style.cssText='display:inline-flex;align-items:center;gap:7px;cursor:pointer;font-weight:600';
const bulkAll=document.createElement('input');bulkAll.type='checkbox';bulkAll.style.cssText='width:18px;height:18px;min-width:18px;margin:0;cursor:pointer';
bulkLabel.append(bulkAll,'Select All Pending');
const bulkStatus=document.createElement('span');bulkStatus.setAttribute('aria-live','polite');
const bulkButton=document.createElement('button');bulkButton.type='button';bulkButton.className='primary';bulkButton.textContent='Receive Selected';
bulkBar.append(bulkLabel,bulkStatus,bulkButton);
el('salesRows').closest('.tablewrap').before(bulkBar);
const bulkEligible=s=>!!s&&s.id!=null&&amount(s)>0&&!auto(s)&&!valid(s)&&Number.isSafeInteger(Math.round(remaining(s)*100))&&remaining(s)>0;
const bulkScope=()=>['historyFilterType','historyDay','historyMonth','historyYear','historyFrom','historyTo','historySearch'].map(id=>el(id)?.value||'').join('|');
function bulkRefresh(){
 const active=canReceive();bulkBar.style.display=active?'flex':'none';
 const partialButton=el('v2OperatorPending')?.parentElement?.querySelector('button');if(partialButton)partialButton.style.display=active?'':'none';
 if(!active)bulkSelected.clear();
 const visible=new Set(bulkVisible);
 for(const [s,cents] of bulkSelected)if(!visible.has(s)||!bulkEligible(s)||Math.round(remaining(s)*100)!==cents)bulkSelected.delete(s);
 const count=bulkSelected.size,total=[...bulkSelected.values()].reduce((a,b)=>a+b,0);
 bulkAll.checked=bulkVisible.length>0&&count===bulkVisible.length;
 bulkAll.indeterminate=count>0&&count<bulkVisible.length;
 bulkAll.disabled=!active||busy||!bulkVisible.length;
 bulkButton.disabled=!active||busy||!count;
 bulkStatus.textContent=count+' selected • '+money(total/100)+' pending cash';
 for(const {s,box} of bulkChecks){box.checked=bulkSelected.has(s);box.disabled=!active||busy;}
}
bulkAll.onchange=()=>{if(!canReceive()||busy)return;if(bulkAll.checked){for(const s of bulkVisible)if(bulkEligible(s))bulkSelected.set(s,Math.round(remaining(s)*100));}else bulkSelected.clear();bulkRefresh();};
async function receiveSelected(){
 if(!canReceive()||busy||!bulkSelected.size)return;
 const security=data.staffPaymentSecurity;if(!security)return alert('First set Staff Payment Password in Settings.');
 const batch=[...bulkSelected];const total=batch.reduce((sum,[,cents])=>sum+cents,0);
 if(!Number.isSafeInteger(total)||total<=0)return alert('Invalid pending amount.');
 const scope=bulkScope();busy=true;bulkRefresh();
 try{
  const verified=window.bikiBillingOperator?.()==='admin';
  const title='Receive '+batch.length+' selected bills • '+money(total/100);
  const v=verified?(confirm(title+'? Confirm only if this cash has been collected.')?['SELF (ADMIN)']:null):await dialog(title,[['Collected by','staff'],['Payment PIN','password']]);
  if(!v||!canReceive())return;
  if(verified){if(window.bikiBillingOperator?.()!=='admin')return alert('Admin verification expired. Try again.');}
  else if(await hash(v[v.length-1],security.salt)!==security.hash)return alert('Incorrect payment password');
  const filtered=historySales();const current=new Set(filtered.sales);
  if(!canReceive()||data.staffPaymentSecurity!==security||bulkScope()!==scope||filtered.invalid||batch.some(([s,cents])=>!data.sales.includes(s)||!current.has(s)||!bulkEligible(s)||Math.round(remaining(s)*100)!==cents))return alert('Data changed. Please select the bills again.');
  const at=new Date().toISOString();
  for(const [s,cents] of batch)s.staffReceipt={received:true,amount:cents/100,staff:v[0],verifiedBy:'ADMIN',at};
  bulkSelected.clear();save();
  if(typeof bikiNotifyVoice==='function')bikiNotifyVoice('টাকা গ্রহণ করা হয়েছে।','Payment received.');
  alert(batch.length+' bills received • '+money(total/100));
 }catch(e){alert('Verification failed: '+e.message);}finally{busy=false;bulkRefresh();}
}
bulkButton.onclick=receiveSelected;
function bulkRender(sales){
 const scope=bulkScope();
 if(scope!==bulkFilter){bulkSelected.clear();bulkFilter=scope;}
 bulkVisible=canReceive()?sales.filter(bulkEligible):[];bulkChecks=[];
 const eligible=new Set(bulkVisible);
 Array.from(el('salesRows').rows).forEach((row,i)=>{
  const s=sales[i];if(!eligible.has(s))return;
  const box=document.createElement('input');box.type='checkbox';box.style.cssText='width:18px;height:18px;min-width:18px;margin:0 7px 0 0;vertical-align:middle;cursor:pointer';box.setAttribute('aria-label','Select pending cash for '+(s.receiptNo||s.id));
  box.onchange=()=>{if(!canReceive()||busy||!bulkEligible(s))return;if(box.checked)bulkSelected.set(s,Math.round(remaining(s)*100));else bulkSelected.delete(s);bulkRefresh();};
  row.cells[row.cells.length-1].prepend(box);bulkChecks.push({s,box});
 });
 bulkRefresh();
}
const original=renderSalesHistory;renderSalesHistory=function(){original();try{const {sales,invalid}=historySales();if(invalid){el('staffReceiptSummary').textContent='';bulkRender([]);return;}const eligible=sales.filter(s=>amount(s)>0);const self=eligible.filter(auto).reduce((n,s)=>n+amount(s),0),got=eligible.filter(s=>!auto(s)).reduce((n,s)=>n+amount(s)-remaining(s),0),pending=eligible.reduce((n,s)=>n+remaining(s),0);if(!el('staffReceiptSummary'))return;const duePending=settlementRows().filter(s=>s.staffCashCollection===true).reduce((n,s)=>n+remaining(s),0);el('staffReceiptSummary').textContent='Admin Self: '+money(self)+' • Staff Received: '+money(got)+' • Staff Pending: '+money(pending)+(duePending?' • Due cash pending (all dates): '+money(duePending):'');Array.from(el('salesRows').rows).forEach((row,i)=>{const s=sales[i];if(!s)return;const cell=row.insertCell();if(s.billingOperatorVerified===true&&s.billingRole==='admin'&&Number(s.paidAmount??s.total)>0){cell.textContent='✓ Self (Admin) — Auto Received';cell.style.color='#078443';return;}if(!amount(s)){const paid=Number(s.paidAmount??(String(s.mode).toLowerCase()==='due'?0:s.total))||0;const role=s.billingOperatorVerified===true?(s.billingRole==='admin'?'Self (Admin)':'Kausar Ali'):'Operator not recorded';cell.textContent=role+' — '+(paid<=0?'Due / Unpaid':'Digital Payment');return}if(!valid(s)&&remaining(s)===0){cell.textContent='✓ Received via operator payment';cell.style.color='#078443';return;}const yes=valid(s);if(canReceive()){const btn=document.createElement('button');btn.type='button';btn.className='outline';btn.style.cssText='white-space:nowrap;color:'+(yes?'#078443':'#b45309');btn.textContent=yes?'✓ Received / Undo':'☐ Receive';btn.onclick=()=>receive(String(s.id));cell.append(btn);}else{const status=document.createElement('span');status.style.cssText='font-weight:600;color:'+(yes?'#078443':'#b45309');status.textContent=yes?'✓ Received':'Pending';cell.append(status);}const info=document.createElement('small');info.style.display='block';info.textContent=yes?s.staffReceipt.staff+' • '+new Date(s.staffReceipt.at).toLocaleString('en-IN'):'Pending: '+money(remaining(s));cell.append(info)});bulkRender(sales)}catch(e){console.error('Staff receipt display:',e)}};
const edit=editSale;editSale=function(id){const s=data.sales.find(x=>x.id===id);if(s&&(valid(s)||partial(s)>0))return alert('Undo Staff Received before modifying this invoice.');return edit(id)};
const del=deleteSale;deleteSale=function(id){const s=data.sales.find(x=>x.id===id);if(s&&(valid(s)||partial(s)>0))return alert('Undo Staff Received before deleting this invoice.');return del(id)};
let operator=null, choosing=false, selectedSecurity=null, operatorGeneration=0;
const logged=()=>sessionStorage.getItem('biki_logged_in')==='yes'&&el('bikiCloudGate')?.style.display==='none';
// Cloud sync replaces accounting objects with fresh JSON objects. Verify credential
// values, not object identity, and retain authorization only in this live session.
const sameSecurity=(a,b)=>!!a&&!!b&&typeof a.salt==='string'&&a.salt.length>0&&typeof a.hash==='string'&&a.hash.length>0&&a.salt===b.salt&&a.hash===b.hash;
const securitySnapshot=s=>({salt:s.salt,hash:s.hash});
window.bikiClearBillingOperator=()=>{operator=null;selectedSecurity=null;operatorGeneration++;};
window.bikiBillingOperator=()=>{
 if(!logged()){window.bikiClearBillingOperator();return null;}
 if(operator==='admin'&&(!admin()||!sameSecurity(selectedSecurity,data.staffPaymentSecurity))){window.bikiClearBillingOperator();return null;}
 return operator;
};
const switcher=document.createElement('button');switcher.type='button';switcher.className='outline';switcher.style.cssText='margin:8px 0;display:block';switcher.textContent='Select Billing Operator';el('clearBillBtn').before(switcher);
function refreshReceiptPermission(){const allowed=canReceive();if(allowed!==bulkWasAdmin){bulkWasAdmin=allowed;bulkSelected.clear();renderSalesHistory();}}
let lastPermissionRole=null;function refreshOperator(){const role=window.bikiBillingOperator();switcher.textContent=(role==='admin'?'SELF (ADMIN)':role==='staff'?'KAUSAR ALI':'Select Billing Operator')+' • Switch Operator';refreshReceiptPermission();if(role!==lastPermissionRole){lastPermissionRole=role;if(typeof bikiApplyStaffPermissions==='function')bikiApplyStaffPermissions();}}
async function chooseOperator(){if(!logged()||choosing)return;choosing=true;const attempt=operatorGeneration;try{const v=await dialog('Select Billing Operator',[['Who is billing?','staff']]);if(!v||!logged()||attempt!==operatorGeneration)return;if(v[0]==='SELF (ADMIN)'){const current=data.staffPaymentSecurity;if(!admin()||!sameSecurity(current,current)){alert('Admin login and existing Staff Payment PIN required.');return;}const security=securitySnapshot(current);const p=await dialog('Verify Admin',[['Payment PIN','password']]);if(!p||!admin()||!logged()||attempt!==operatorGeneration)return;if(await hash(p[0],security.salt)!==security.hash||!sameSecurity(data.staffPaymentSecurity,security)||!admin()||!logged()||attempt!==operatorGeneration){alert('Incorrect PIN or session changed');return;}operator='admin';selectedSecurity=security;}else{operator='staff';selectedSecurity=null;}refreshOperator();}catch(e){alert('Operator selection failed: '+e.message)}finally{choosing=false;}}
switcher.onclick=chooseOperator;
window.bikiChooseBillingOperator=chooseOperator;
let wasLogged=false,wasSales=false;
setInterval(()=>{const active=logged();refreshOperator();if(!active){window.bikiClearBillingOperator();refreshOperator();}else if(el('sales')?.classList.contains('active')&&!window.bikiBillingOperator()&&!wasSales){chooseOperator();}wasLogged=active;wasSales=active&&!!el('sales')?.classList.contains('active');},700);
document.addEventListener('click',e=>{if(e.target.closest?.('[data-page="sales"]')&&logged()&&!window.bikiBillingOperator())chooseOperator();});
el('staffPaymentPasswordBtn').onclick=changePassword;renderSalesHistory();if(typeof bikiRenderV2==='function')bikiRenderV2(bikiLocalToday());
})();
