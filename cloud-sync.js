/* 雲朵記帳：獨立的雲端帳本。小金庫的資料與權限路徑不在此程式中讀寫。 */
(() => {
 'use strict';
 const cfg={
      apiKey: "AIzaSyAx6o-ShErgtyJF2Dtrm_ZVfY4JyUOowqI",
      authDomain: "little-vault-tyc.firebaseapp.com",
      projectId: "little-vault-tyc",
      storageBucket: "little-vault-tyc.firebasestorage.app",
      messagingSenderId: "150118678621",
      appId: "1:150118678621:web:dc969ae6b5a6991059cdb4"
    };
 const sdk='https://www.gstatic.com/firebasejs/11.0.2/';
 const prefix='cloud-ledger-sync-v1:', activeKey=prefix+'active';
 const sections=['p','f','0','1','2','3','4','5'];
 const subsKey='cloud-ledger-subs',paysKey='cloud-ledger-pays';
 const dbPath='cloudLedgerAccounts';
 const partSize=160000,maxParts=12;
 const storage=localStorage;
  const photoRef=id=>fs.doc(db,dbPath,uid,'photos',id);
  window.cloudLedgerPhotoRemote={
   ready:()=>Boolean(db&&uid&&onlineUser?.uid===uid&&navigator.onLine),
   uid:()=>uid,
   put:(id,data)=>fs.setDoc(photoRef(id),{schema:1,contentType:'image/jpeg',data,updatedAt:fs.serverTimestamp()}),
   get:async id=>{const s=await fs.getDocFromServer(photoRef(id));return s.exists()?s.data().data:null},
   del:id=>fs.deleteDoc(photoRef(id))
  };
 const copy=x=>JSON.parse(JSON.stringify(x));
 const signature=x=>JSON.stringify(x);
 const same=(a,b)=>signature(a)===signature(b);
 const blank=()=>({recs:[],subs:{},pays:[],options:{}});
 const has=d=>Boolean(d.recs.length||d.pays.length||Object.values(d.subs).some(a=>a.length)||Object.keys(d.options).length);
 const validId=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
 const normList=a=>{if(!Array.isArray(a)||a.some(s=>typeof s!=='string'))throw Error('備份的自訂選項格式不正確。');return a.slice()};
 function validate(input){
  if(!input||typeof input!=='object'||!Array.isArray(input.recs))throw Error('帳本格式無法讀取。');
  const data=blank(),ids=new Set();
  for(const row of input.recs){
   if(!row||!Number.isSafeInteger(row.id)||row.id<=0||ids.has(row.id)||!Number.isFinite(row.a)||row.a<0||
      !Number.isInteger(row.c)||row.c<0||row.c>5||!Number.isFinite(row.t)||!Number.isFinite(new Date(row.t).getTime()))
     throw Error('帳本有無效或重複的交易；未同步原始資料。');
   for(const field of ['s','p','f','n']) if(row[field]!=null&&typeof row[field]!=='string')throw Error('交易的文字欄位格式不正確。');
   data.recs.push({id:row.id,a:row.a,c:row.c,t:row.t,s:row.s??null,p:row.p??null,f:row.f??null,n:row.n??'',...(row.ph&&typeof row.ph==='object'?{ph:{...row.ph}}:{})});
   ids.add(row.id);
  }
  data.recs.sort((a,b)=>a.t-b.t||a.id-b.id);
  for(const key of sections){
   if(key!=='p'&&key!=='f'&&Object.hasOwn(input.subs||{},key))data.subs[key]=normList(input.subs[key]);
   if(Object.hasOwn(input.options||{},key)){
    if(!Array.isArray(input.options[key]))throw Error('帳本選項格式不正確。');
    data.options[key]=normalizeOptions(input.options[key]);
   }
  }
  data.pays=normList(input.pays||[]);
  return data;
 }
 const ui=id=>document.getElementById('cloud-ledger-'+id);
 const current=()=>validate({recs,subs:CUS,pays:PAYC,options:optionSettings});
 const parse=(key,fallback)=>{const raw=storage.getItem(key);return raw===null?fallback:JSON.parse(raw)};
 const guest=()=>validate({recs:parse(KEY,[]),subs:parse(subsKey,{}),pays:parse(paysKey,[]),options:parse(OPTION_KEY,{})});
 const keyOf=uid=>prefix+'account:'+uid;
 function load(uid){
  const state=parse(keyOf(uid),null);
  if(!state)return null;
  if(!Number.isSafeInteger(state.rev)||state.rev<0||typeof state.stamp!=='string'||typeof state.dirty!=='boolean')throw Error('本機帳本格式無法讀取。');
  return {...state,data:validate(state.data)};
 }
 let uid=null, cache=null, onlineUser=null, auth=null, api=null, fs=null, db=null, loading=null, authKnown=false;
 window.cloudLedgerIncomeScope=()=>uid;
 window.cloudLedgerDividendIdentity=()=>{const google=onlineUser?.providerData?.find(p=>p.providerId==='google.com');return authKnown&&uid&&onlineUser?.uid===uid&&onlineUser?.emailVerified===true&&typeof google?.uid==='string'&&/^\d{1,80}$/.test(google.uid)?google.uid:null};
 let busy=false, timer, lastTry=0, issue='', collision=false, tabStale=false, freshRead=false, generation=0;
  let stopCloudWatch=null,watchOwner=null,watchToken=0,announced=0,refreshAfter=0;
 const panel=ui('panel'),opener=ui('open');
 function repaint(){
  const title=uid?'雲端帳本':'本機帳本';
  let status=issue;
  if(!status){
   status=busy?'處理中…':uid?(collision?'其他裝置也有修改，兩邊的資料都保留。':
    cache?.dirty?(navigator.onLine?'已存在本機，等待同步。':'離線中，已存在本機，連線後會補同步。'):
    cache?.savedAt?(freshRead?'生活支出已同步：':'生活支出上次確認同步：')+new Date(cache.savedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):
    '雲端帳本尚未完成第一次同步。'):onlineUser?'已登入，但仍在本機帳本。請按「開啟同步」。':'資料只在這個瀏覽器。登入不會自動上傳。';
  }
  ui('badge').textContent=uid?(collision||tabStale?'☁ 請檢查':cache?.dirty||fullPending()||fullReady!==uid?'☁ 待同步':freshRead?'☁ 已同步':'☁ 雲端帳本'):'☁ 本機帳本';
  ui('title').textContent=title+' · 雲端同步';
  ui('identity').textContent=onlineUser?.email|| (uid?'離線使用已啟用的帳本':'尚未登入');
  ui('status').textContent=status;
  ui('login').hidden=Boolean(onlineUser);
  ui('enable').hidden=!onlineUser||Boolean(uid);
  ui('now').hidden=!uid||collision||tabStale;
  ui('resolve').hidden=!uid||!collision||tabStale;
  ui('reload').hidden=!tabStale;
  ui('recover').hidden=!uid||!storage.getItem(prefix+'recovery:'+uid);
  ui('logout').hidden=!(onlineUser||uid);
  for(const name of ['login','enable','now','resolve','logout'])ui(name).disabled=busy;
  const n=document.querySelector('[data-cloud-backup-count]');if(n)n.textContent='目前共 '+recs.length+' 筆支出紀錄';
  window.cloudLedgerRefreshIncome?.();
  window.cloudLedgerCheckRecurring?.();
  repaintFull();
 }
 function view(data){
  // A caller has already stored this snapshot or selected an existing profile.
  if(document.getElementById('voice-dialog')?.open)document.getElementById('voice-dialog').close();
  finishEdit();
  recs=copy(data.recs);CUS=copy(data.subs);PAYC=copy(data.pays);optionSettings=copy(data.options);
  pickDate=null;syncChip();render();settle();
  if(!document.getElementById('sheet').hidden)drawSheet();
  repaint();
 }
 function write(next, expected){
  if(expected&&load(uid)?.stamp!==expected.stamp)throw Error('另一個分頁已修改帳本。請重新整理後再操作。');
  const entry={...next,stamp:crypto.randomUUID()};
  storage.setItem(keyOf(uid),JSON.stringify(entry));
  cache=entry;
  return entry;
 }
 function report(e){
  const code=e?.code||'';
  if(code==='permission-denied')issue='雲端尚無權限，資料仍保留本機。請確認 Firebase 規則已發布。';
  else if(code==='auth/unauthorized-domain')issue='這個網址尚未獲准使用 Google 登入。';
  else if(code==='auth/popup-blocked'||code==='auth/operation-not-supported-in-this-environment')issue='登入視窗被擋住了，請用 Chrome 開啟雲朵記帳後再試。';
  else if(code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request')issue='未完成登入，帳本沒有變更。';
  else if(e?.name==='QuotaExceededError')issue='本機空間不足。請先下載 JSON 備份，不要清除網站資料。';
  else issue=e?.message||'暫時無法連線，請稍後再試。';
  repaint();
 }
 function loadSDK(){
  if(loading)return loading;
  loading=Promise.all([import(sdk+'firebase-app.js'),import(sdk+'firebase-auth.js'),import(sdk+'firebase-firestore.js')]).then(([appAPI,authAPI,firestore])=>{
   const app=appAPI.initializeApp(cfg,'cloud-ledger');
   api=authAPI;fs=firestore;auth=api.getAuth(app);db=fs.getFirestore(app);
   api.onAuthStateChanged(auth,u=>{
    authKnown=true;
    onlineUser=u||null;freshRead=false;issue='';
    if(uid&&u?.uid!==uid)switchToGuest();
    repaint();
    watchCloudHead();
    if(uid&&u?.uid===uid)schedule(100);
   },report);
  }).catch(e=>{loading=null;throw e});
  return loading;
 }
 function refs(id){
  const head=fs.doc(db,dbPath,id);
  return {head,part:i=>fs.doc(db,dbPath,id,'parts',String(i))};
 }
 function version(s){
  if(!s.exists())return null;
  const h=s.data();
  if(h.schema!==1||!Number.isSafeInteger(h.rev)||h.rev<1||!Number.isInteger(h.parts)||h.parts<1||h.parts>maxParts)
   throw Error('雲端備份格式無法確認，沒有覆蓋本機帳本。');
  return h;
 }
 async function remote(id,known){
  const r=refs(id);
  for(let tries=0;tries<3;tries++){
   const head=version(await fs.getDocFromServer(r.head));
   if(!head||head.rev===known)return {head,data:null};
   const pieces=await Promise.all(Array.from({length:head.parts},(_,i)=>fs.getDocFromServer(r.part(i))));
   const again=version(await fs.getDocFromServer(r.head));
   if(again?.rev!==head.rev)continue;
   if(pieces.some(p=>!p.exists()||p.data().rev!==head.rev||typeof p.data().text!=='string'))throw Error('雲端備份不完整，沒有覆蓋本機帳本。');
   return {head,data:validate(JSON.parse(pieces.map(p=>p.data().text).join('')))};
  }
  throw Error('另一個裝置正在同步，請稍後再試。');
 }
 function split(text){
  const parts=[];
  for(let i=0;i<text.length;){
   let j=Math.min(i+partSize,text.length);
   const c=text.charCodeAt(j-1);
   if(j<text.length&&c>=0xd800&&c<=0xdbff)j--;
   parts.push(text.slice(i,j));i=j;
  }
  if(parts.length>maxParts)throw Error('帳本超過雲端備份容量。資料已留在本機，請下載 JSON 備份。');
  return parts;
 }
 async function push(id,sent,isCurrent){
  const data=split(signature(sent.data)),r=refs(id);
  return fs.runTransaction(db,async tx=>{
   const head=version(await tx.get(r.head));
   if(!isCurrent())throw Error('帳本已切換，本次沒有寫入。');
   if((head?.rev||0)!==sent.rev){const e=Error('cloud-conflict');e.code='ledger-conflict';throw e}
   const rev=sent.rev+1;
   data.forEach((text,i)=>tx.set(r.part(i),{rev,text}));
   for(let i=data.length;i<(head?.parts||0);i++)tx.delete(r.part(i));
   tx.set(r.head,{schema:1,rev,parts:data.length,updatedAt:fs.serverTimestamp()});
   return rev;
  });
 }
 function closeCloudWatch(){
  watchToken++;watchOwner=null;announced=0;refreshAfter=0;
  if(stopCloudWatch){stopCloudWatch();stopCloudWatch=null;}
 }
 function watchCloudHead(){
  const id=uid;
  if(!id||!db||!fs||onlineUser?.uid!==id||!navigator.onLine||document.hidden||collision||tabStale){
   if(watchOwner)closeCloudWatch();
   return;
  }
  if(watchOwner===id)return;
  closeCloudWatch();watchOwner=id;
  const token=watchToken;
  stopCloudWatch=fs.onSnapshot(refs(id).head,{includeMetadataChanges:true},snapshot=>{
   if(token!==watchToken||uid!==id||onlineUser?.uid!==id||snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
   try{
    const v=version(snapshot)?.rev||0;
    if(!cache||v<=cache.rev)return;
    announced=Math.max(announced,v);
    if(!busy&&!editing()&&!cache.dirty)schedule(120);
   }catch(e){report(e);}
  },()=>{
   if(token===watchToken)closeCloudWatch(); // Existing full server pulls remain as fallback.
  });
 }
 function editing(){return Boolean(editDraft||buf||document.querySelector('#det input:focus')||
   document.getElementById('voice-dialog')?.open||document.getElementById('manage-options-dialog')?.open);}
 // Keep the extension in a separate part: older expense clients only read and
 // replace the numbered parts and the head; they never erase this document.
 const fullKeys=id=>['cloud-ledger-income-v1:'+id,'cloud-ledger-recurring-v1:'+id];
 const fullMeta=id=>prefix+'full-meta:'+id;
 const fullRef=id=>fs.doc(db,dbPath,id,'parts','full-ledger-v1');
 const normFull=o=>{
  if(!o||!Object.hasOwn(o,'income')||!Object.hasOwn(o,'recurring')||!window.cloudLedgerNormalizeIncomeReplica||!window.cloudLedgerNormalizeRecurringReplica)
   throw Error('完整同步還沒載入，請重新整理。');
  return {income:window.cloudLedgerNormalizeIncomeReplica(o.income),recurring:window.cloudLedgerNormalizeRecurringReplica(o.recurring)};
 };
 function readFull(id){const [income,recurring]=fullKeys(id).map(k=>parse(k,null));return normFull({income,recurring})}
 function writeFull(id,data,meta){
  const pairs=fullKeys(id).map((k,i)=>[k,[data.income,data.recurring][i]]);
  if(meta!==undefined)pairs.push([fullMeta(id),meta]);
  const before=pairs.map(([k])=>storage.getItem(k));
  let i=0;try{
   for(const [k,v] of pairs){if(v===null)storage.removeItem(k);else storage.setItem(k,signature(v));i++}
  }catch(e){
   for(let j=i-1;j>=0;j--){try{if(before[j]===null)storage.removeItem(pairs[j][0]);else storage.setItem(pairs[j][0],before[j])}catch{}}
   throw e;
  }
 }
 const readFullMeta=id=>{const m=parse(fullMeta(id),null);if(!m)return null;if(!Number.isSafeInteger(m.rev)||m.rev<1)throw Error('本機同步版本有誤。');return {rev:m.rev,data:normFull(m.data)}};
 const emptyFull=o=>o.income===null&&(!o.recurring||o.recurring.length===0);
 const editingFull=()=>editing()||Boolean(document.querySelector('.income-dialog[open],#backupDiff[open]'));
 let fullReady=null,fullConflict=null,fullIssue='',fullTime=0;
 function resetFull(){fullReady=null;fullConflict=null;fullIssue='';fullTime=0}
 function fullPending(){if(!uid)return false;try{const base=readFullMeta(uid),here=readFull(uid);return base?!same(base.data,here):!emptyFull(here)}catch{return true}}
 function repaintFull(){
  const p=ui('full-status'),button=ui('full-resolve');if(!p||!button)return;
  p.hidden=!uid;button.hidden=!fullConflict||fullConflict.id!==uid;
  button.disabled=busy;
  p.textContent=fullIssue||(fullPending()?'收入、投資轉出與排程：已保存在本機，待同步。':fullReady===uid&&uid?'收入、投資轉出與排程：已同步。':'收入、投資轉出與排程：等待確認。');
 }
 function decodeFull(s){
  if(!s.exists())return null;
  const o=s.data();if(o.schema!==1||!Number.isSafeInteger(o.rev)||o.rev<1||typeof o.text!=='string'||o.text.length>800000)throw Error('雲端完整備份格式無法確認。');
  return {rev:o.rev,data:normFull(JSON.parse(o.text))};
 }
 function updateFullView(){window.cloudLedgerRefreshIncome?.(true)}
 async function syncFull(id,isCurrent){
  if(fullConflict?.id===id)return;
  try{
   // A long-open browser also rechecks on its normal sync timer.
   const here=readFull(id),base=readFullMeta(id);
   const rawKeys=[...fullKeys(id),fullMeta(id)], before=rawKeys.map(k=>storage.getItem(k));
   const guard=()=>isCurrent()&&!editingFull()&&rawKeys.every((k,i)=>storage.getItem(k)===before[i]);
   let outcome;
   const head=fullRef(id);
   const initial=decodeFull(await fs.getDocFromServer(head));
   if(!guard())return;
   const decide=remote=>{
    if(base&&(!remote||remote.rev<base.rev))return 'missing';
    if(remote&&same(here,remote.data))return 'mark';
    const changed=base?!same(here,base.data):!emptyFull(here);
    const remoteChanged=remote&&(!base||remote.rev!==base.rev);
    if(remoteChanged)return changed?'conflict':'pull';
    if(remote||changed)return changed?'push':'mark';
    return 'empty';
   };
   outcome=decide(initial);
   if(outcome==='push'){
    const encoded=signature(here);
    if(new TextEncoder().encode(encoded).length>750000)throw Error('手動收支與排程超過雲端容量；請使用完整 JSON 備份。');
    outcome=await fs.runTransaction(db,async tx=>{
     const remote=decodeFull(await tx.get(head));
     if(!guard())return {action:'skip'};
     const action=decide(remote);
     if(action!=='push')return {action,remote};
     const next={rev:(remote?.rev||0)+1,data:here};
     tx.set(head,{schema:1,rev:next.rev,text:encoded,updatedAt:fs.serverTimestamp()});
     return {action:'mark',remote:next};
    });
   }else outcome={action:outcome,remote:initial};
   if(!guard()||outcome.action==='skip')return;
   if(outcome.action==='missing'){fullReady=null;fullIssue='找不到原有收入與排程備份，本機資料未改。';return}
   if(outcome.action==='conflict'){
    fullConflict={id,local:here,remote:outcome.remote};
    fullIssue='收入或排程在其他裝置也有變更，先保留兩邊，請處理同步衝突。';fullReady=null;return;
   }
   if(outcome.action==='pull'){
    writeFull(id,outcome.remote.data,outcome.remote);updateFullView();
   }else if(outcome.action==='mark'&&outcome.remote){
    if(!base||base.rev!==outcome.remote.rev)storage.setItem(fullMeta(id),signature(outcome.remote));
   }
   fullReady=id;fullTime=Date.now();fullIssue='';
  }catch(e){
   if(!isCurrent())return;
   fullReady=null;
   fullIssue=e?.code==='permission-denied'?'收入與排程未同步：Firebase 尚未允許存取。資料仍保留本機。':(e.message||'收入與排程未同步，稍後再試。');
  }
 }
 window.cloudLedgerRequestFullSync=()=>{if(uid&&onlineUser?.uid===uid&&!busy&&!fullConflict)schedule(650)};
 ui('full-resolve').onclick=async()=>{
  const c=fullConflict;
  if(!c||busy||uid!==c.id||onlineUser?.uid!==c.id||editingFull())return;
  try{
   if(!same(readFull(uid),c.local)){fullConflict=null;schedule(50);return}
   if(!confirm('下載這台裝置的完整備份，再切換到雲端的收入與排程？支出不會變更。'))return;
   exportBackup(()=>{});
   if(!confirm('確認完整備份已下載。是否改用雲端的收入和排程？未同步的本機資料可從剛下載的檔案帶回。'))return;
   if(!same(readFull(uid),c.local))throw Error('本機帳本已變更。請重新同步。');
   writeFull(uid,c.remote.data,c.remote);
   fullConflict=null;fullReady=null;fullIssue='';updateFullView();schedule(50);
  }catch(e){fullIssue=e.message||'沒有切換，請再試一次。';repaintFull()}
 };

 function schedule(ms=950){
  clearTimeout(timer);
  if(uid&&!collision&&!tabStale)timer=setTimeout(sync,ms);
 }
 async function sync(){
  if(busy||!uid||!cache||!authKnown||onlineUser?.uid!==uid||!navigator.onLine||collision||tabStale)return repaint();
  const id=uid,epoch=generation, sent=cache, isCurrent=()=>uid===id&&onlineUser?.uid===id&&generation===epoch;
  if(load(id)?.stamp!==sent.stamp){markStale();return}
  lastTry=Date.now();busy=true;issue='';repaint();
  try{
   if(sent.dirty){
    const rev=await push(id,sent,isCurrent);
    if(!isCurrent())return;
    const latest=cache;
    write({...latest,rev,dirty:!same(latest.data,sent.data),savedAt:Date.now()},latest);
    freshRead=true;
   }else{
    const peek=await remote(id,sent.rev);
    if(!isCurrent()||cache.stamp!==sent.stamp)return;
    if(load(id)?.stamp!==sent.stamp){markStale();return}
    if(!peek.head&&sent.rev>0){collision=true;issue='找不到原有雲端帳本，本機資料未改。';return}
    if(peek.head?.rev<sent.rev){collision=true;issue='雲端版本異常，本機資料未改。';return}
    if(peek.data){
     if(editing()){issue='雲端有更新；結束目前編輯後會再確認。';return}
     write({data:peek.data,rev:peek.head.rev,dirty:false,savedAt:Date.now()},sent);
     view(peek.data);
    }
    freshRead=Boolean(peek.head);
   }
   if(isCurrent()&&freshRead&&!cache.dirty&&!editingFull())await syncFull(id,isCurrent);
  }catch(e){
   if(!isCurrent())return;
   if(e.code==='ledger-conflict'){
    try{
     const newest=await remote(id);
     if(!isCurrent())return;
     if(newest.head&&same(newest.data,cache.data)){
      write({...cache,rev:newest.head.rev,dirty:false,savedAt:Date.now()},cache);freshRead=true;
     }else collision=true;
    }catch(err){report(err)}
   }else if(load(id)?.stamp!==cache.stamp)markStale();
   else report(e);
  }finally{
   busy=false;repaint();
   if(isCurrent()&&!issue&&cache.dirty&&!collision&&!tabStale)schedule(450);
   else if(isCurrent()&&!issue&&!editing()&&announced>cache.rev&&!collision&&!tabStale&&Date.now()>refreshAfter){
    refreshAfter=Date.now()+3000;schedule(350);
   }
  }
 }
 function markStale(){closeCloudWatch();tabStale=true;freshRead=false;issue='另一個分頁已更新帳本。這個分頁不會覆寫，請重新整理。';repaint()}
 function activate(id,state){
  storage.setItem(activeKey,id);
  resetFull();uid=id;cache=state;generation++;collision=false;tabStale=false;issue='';freshRead=false;view(cache.data);watchCloudHead();
 }
 function switchToGuest(remove=true){
  closeCloudWatch();resetFull();if(remove)storage.removeItem(activeKey);uid=null;cache=null;generation++;collision=false;tabStale=false;freshRead=false;issue='';
  view(guest());
 }
 function snapshotFromPage(){
  try{
   if(!uid)return null; // The original local-only save functions remain the default.
   if(tabStale||load(uid)?.stamp!==cache?.stamp){
    try{storage.setItem(prefix+'recovery:'+uid,signature(current()))}catch{}
    markStale();return false;
   }
   const data=current();
   if(!same(data,cache.data)){
    write({...cache,data,dirty:true},cache);
    freshRead=false;issue='';schedule();
   }
   repaint();return true;
  }catch(e){report(e);return false}
 }
 window.cloudLedgerSave=snapshotFromPage;
 window.cloudLedgerRecurringReady=()=>!uid||Boolean(authKnown&&onlineUser?.uid===uid&&cache?.stamp&&freshRead&&!busy&&!collision&&!tabStale&&!cache.dirty&&fullReady===uid&&Date.now()-fullTime<5000);

  // Independent, explicitly opted-in card-summary document. It is never part of ordinary ledger data.
 function cardContext(){
  if(!uid||!authKnown||onlineUser?.uid!==uid||!fs||!db||!navigator.onLine||!window.cloudLedgerDividendIdentity?.()||!window.cloudLedgerCardCloudOptIn?.(uid))
   throw Error('請先登入並開啟信用卡摘要同步。');
  const id=uid,epoch=generation;
  return {id,ref:fs.doc(db,dbPath,id,'parts','card-summary-v1'),guard:()=>uid===id&&generation===epoch&&authKnown&&onlineUser?.uid===id&&window.cloudLedgerCardCloudOptIn?.(id)};
 }
 function decodeCard(s){
  if(!s.exists())return null;const d=s.data();
  if(![1,2,3,4].includes(d.schema)||!Number.isSafeInteger(d.rev)||d.rev<1||typeof d.text!=='string'||d.text.length>750000)throw Error('雲端信用卡摘要格式無法確認。');
  return {rev:d.rev,data:window.cloudLedgerCardNormalizeSummary(JSON.parse(d.text))};
 }
 window.cloudLedgerCardCloudRead=async()=>{
  const c=cardContext(),snap=await fs.getDocFromServer(c.ref);
  if(!c.guard())throw Error('帳戶或摘要同步同意已變更。');return decodeCard(snap);
 };
 window.cloudLedgerCardCloudWrite=async(expectedRev,raw)=>{
  const c=cardContext(),data=window.cloudLedgerCardNormalizeSummary(raw),encoded=JSON.stringify(data);
  if(!Number.isSafeInteger(expectedRev)||expectedRev<0||new TextEncoder().encode(encoded).length>750000)throw Error('信用卡摘要超過雲端容量或版本無法確認。');
  return fs.runTransaction(db,async tx=>{
   const remote=decodeCard(await tx.get(c.ref));if(!c.guard())throw Error('帳戶或摘要同步同意已變更。');
   if((remote?.rev||0)!==expectedRev)throw Error('其他裝置剛更新信用卡摘要，請重新同步。');
   const rev=expectedRev+1;tx.set(c.ref,{schema:4,rev,text:encoded,updatedAt:fs.serverTimestamp()});return {rev,data};
  });
 };

 window.cloudLedgerViewEpoch=()=>generation;
 window.cloudLedgerRecentBackup=()=>uid&&cache?.savedAt||0;
 function jsonDownload(data,name){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify({app:'cloud-ledger',v:1,exported:new Date().toISOString(),...data},null,1)],{type:'application/json'}));
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 }
 window.openLedgerCloud=()=>{repaint();if(!panel.open)panel.showModal();if(navigator.onLine&&!authKnown)loadSDK().catch(report);if(uid&&!cache?.dirty&&Date.now()-lastTry>3500)schedule(50)};
 opener.onclick=window.openLedgerCloud;
 ui('close').onclick=()=>panel.close();
 ui('login').onclick=async()=>{
  if(busy)return;
  busy=true;issue='';repaint();
  try{
   await loadSDK();
   const provider=new api.GoogleAuthProvider();
   provider.setCustomParameters({prompt:'select_account'});
   await api.signInWithPopup(auth,provider);
  }catch(e){report(e)}finally{busy=false;repaint()}
 };
 ui('enable').onclick=async()=>{
  if(!onlineUser||uid||busy||!navigator.onLine)return;
  const id=onlineUser.uid;
  if(!validId(id))return;
  if(editing()){issue='請先完成或取消目前的記帳／編輯，再開啟同步。';repaint();return}
  busy=true;issue='';repaint();
  try{
   const old=load(id), device=guest();
   const found=await remote(id);
   if(onlineUser?.uid!==id||uid||!same(device,guest())||load(id)?.stamp!==old?.stamp)
    throw Error('本機帳本或登入狀態已變更，請重新開啟同步。');
   let state=old;
   if(old){
    if(!confirm('開啟這個 Google 帳號在本機的雲端帳本？訪客帳本仍保留。'))return;
   }else if(found.head){
    if(has(device)&&!same(found.data,device)&&!confirm('雲端已有 '+found.data.recs.length+' 筆，本機訪客有 '+device.recs.length+' 筆。切換到雲端帳本？訪客資料仍保留，不會自動合併或上傳。'))return;
    state={data:found.data,rev:found.head.rev,dirty:false,savedAt:Date.now(),stamp:crypto.randomUUID()};
    storage.setItem(keyOf(id),signature(state));
   }else{
    const additional=readFull('guest'), hasExtras=Boolean(additional.income||additional.recurring?.length);
    if((has(device)||hasExtras)&&!confirm('把本機支出、手動收入、投資轉出、記帳選項及定期排程複製到這個 Google 帳號？原本的訪客帳本會保留。'))return;
    if(hasExtras&&!fullKeys(id).some(k=>storage.getItem(k)!==null))writeFull(id,additional);
    state={data:device,rev:0,dirty:true,savedAt:0,stamp:crypto.randomUUID()};
    storage.setItem(keyOf(id),signature(state));
   }
   activate(id,state);
   schedule(150);
  }catch(e){report(e)}finally{busy=false;repaint()}
 };
 ui('now').onclick=()=>{clearTimeout(timer);if(!navigator.onLine){issue='目前離線，資料仍保存在本機。';repaint()}else sync()};
 ui('logout').onclick=async()=>{
  if(busy)return;
  if((cache?.dirty||fullPending())&&!confirm('有變更還沒同步，登出後會留在這台裝置。下次用同一個帳號再繼續。確定登出？'))return;
  busy=true;issue='';repaint();
  try{
   if(auth)await api.signOut(auth);
   else if(uid&&navigator.onLine){await loadSDK();await api.signOut(auth)}
   else if(uid)throw Error('請連線後登出。');
   switchToGuest();
  }catch(e){report(e)}finally{busy=false;repaint()}
 };
 ui('resolve').onclick=async()=>{
  if(!uid||!collision||busy||!navigator.onLine||editing())return;
  const id=uid,stamp=cache.stamp;
  busy=true;issue='';repaint();
  try{
   const newest=await remote(id);
   if(!newest.head)throw Error('目前沒有可讀取的雲端帳本，已保留本機版本。');
   if(uid!==id||cache.stamp!==stamp||load(id)?.stamp!==stamp)throw Error('帳本已變更，請重新檢查。');
   if(!confirm('先下載本機版本的 JSON，再決定是否切換到雲端？雲端有 '+newest.data.recs.length+' 筆；不會把本機變更自動蓋到雲端。'))return;
   jsonDownload(cache.data,'雲朵記帳_同步衝突_本機備份.json');
   if(!confirm('確認備份已下載完成後，切換到雲端帳本？未同步的版本會保留在復原下載區。'))return;
   storage.setItem(prefix+'recovery:'+id,signature(cache.data));
   write({data:newest.data,rev:newest.head.rev,dirty:false,savedAt:Date.now()},cache);
   collision=false;freshRead=true;view(cache.data);
  }catch(e){report(e)}finally{busy=false;repaint()}
 };
 ui('recover').onclick=()=>{
  if(!uid)return;
  try{const d=parse(prefix+'recovery:'+uid,null);if(!d)throw Error('目前沒有另外保留的復原檔。');jsonDownload(validate(d),'雲朵記帳_復原備份.json')}catch(e){report(e)}
 };
 ui('reload').onclick=()=>location.reload();
 addEventListener('storage',e=>{
  if(uid&&e.key===keyOf(uid)&&load(uid)?.stamp!==cache?.stamp)markStale();
  if(uid&&e.key===activeKey&&e.newValue!==uid)switchToGuest(false);
 });
 addEventListener('online',()=>{issue='';if(uid&&!authKnown)loadSDK().catch(report);watchCloudHead();schedule(120);repaint()});
 addEventListener('offline',()=>{closeCloudWatch();freshRead=false;repaint()});
 addEventListener('focus',()=>{watchCloudHead();if(!busy&&Date.now()-lastTry>1200)schedule(150);});
 document.addEventListener('visibilitychange',()=>{watchCloudHead();if(!document.hidden&&!busy)schedule(150);});
 function pullAfterInput(){
  if(!busy&&uid&&cache&&announced>cache.rev&&!editing()&&!cache.dirty&&!document.hidden&&!issue.startsWith('雲端尚無權限'))schedule(130);
 }
 document.addEventListener('click',()=>setTimeout(pullAfterInput,0),true);
 document.addEventListener('focusout',()=>setTimeout(pullAfterInput,0),true);
 setInterval(()=>{if(!document.hidden&&Date.now()-lastTry>25000)sync()},30000);
 try{
  const selected=storage.getItem(activeKey);
  if(validId(selected)){
   const saved=load(selected);
   if(saved){activate(selected,saved);if(navigator.onLine)loadSDK().catch(report)}
  }
 }catch(e){report(e)}
 repaint();
})();
