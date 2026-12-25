/* Credit-card review: all source documents and parsing stay in this browser tab. */
(()=>{
'use strict';
const BASE=new URL('./',document.baseURI), url=n=>new URL(n,BASE).href, key=()=> 'cloud-ledger-card-local-v1:'+(window.cloudLedgerIncomeScope?.()||'guest');
const E=(tag,cl,txt)=>{const e=document.createElement(tag);if(cl)e.className=cl;if(txt!=null)e.textContent=txt;return e};
const makeBtn=(txt,fn,cl='card-btn')=>{const b=E('button',cl,txt);b.type='button';b.onclick=fn;return b};
const formField=(label,el)=>{const l=E('label','card-field');l.append(E('span','',label),el);return l};
const input=(type,value='',attrs={})=>{const i=E('input');i.type=type;i.value=value??'';Object.assign(i,attrs);return i};
const select=(rows,value)=>{const s=E('select');for(const [v,t] of rows){const o=E('option','',t);o.value=v;s.append(o)}s.value=value??'';return s};
const blank=()=>({cards:[],history:[],splits:[]}), clone=x=>JSON.parse(JSON.stringify(x)), day=t=>ymd(new Date(t)), days=(a,b)=>Math.round((new Date(a+'T12:00:00')-new Date(b+'T12:00:00'))/864e5), round=x=>Math.round(Number(x)*100)/100, amount=x=>fmt(round(x));
const localDay=d=>new Date(d+'T12:00:00').getTime(), id=()=>crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2), num=v=>v!==''&&Number.isFinite(+v)?round(+v):null;
let expandedMonths=new Set(), scope=null, data=blank(), run=null, viewMode='home', serial=0, ocrWorker=null, pdfTask=null, passwordPending=null, reading=false;
function read(){const raw=localStorage.getItem(key());if(raw==null)return blank();const v=JSON.parse(raw);if(!v||!Array.isArray(v.cards)||!Array.isArray(v.history))throw Error('信用卡資料格式不正確。');return v}
function store(next){if(!sameScope())throw Error('帳本已切換，未儲存。');next=localSummary(next);localStorage.setItem(scope,JSON.stringify(next));data=next;scheduleCardSync()}
let splitCacheKey='',splitCacheText=null,splitCacheRows=[],splitCacheMap=new Map();
function splitRows(){const k=key(),raw=localStorage.getItem(k);if(k!==splitCacheKey||raw!==splitCacheText){const obj=raw==null?blank():JSON.parse(raw);splitCacheRows=Array.isArray(obj?.splits)?obj.splits:[];splitCacheMap=new Map(splitCacheRows.map(x=>[x.record,x.total]));splitCacheKey=k;splitCacheText=raw}return splitCacheRows}
function savedSplit(id){splitRows();return splitCacheMap.get(id)??null}
const splitDrafts=new WeakMap();
function getSplit(r){if(!r)return null;return splitDrafts.has(r)?splitDrafts.get(r).total:savedSplit(r.id)}
function charged(r){const total=savedSplit(r.id);return total!=null&&total>=r.a?total:r.a}
function splitTotal(value,personal){if(value==null||value==='')return null;const n=Number(value);if(!Number.isFinite(n)||!Number.isFinite(personal)||personal<=0||n<personal||n>1000000000)throw Error('實際刷卡總額不可低於自己的支出。');return round(n)===round(personal)?null:round(n)}
function upsertSplit(rows,id,total){const a=(rows||[]).filter(x=>x.record!==id);if(total!=null)a.push({record:id,total});return a}
function writeOutside(next,scopeKey,expected){if(key()!==scopeKey||localStorage.getItem(scopeKey)!==expected)throw Error('帳本或信用卡資料已變動，請重新開啟。');const v=localSummary(next);localStorage.setItem(scopeKey,JSON.stringify(v));if(dialog.open&&scope===scopeKey)data=v;scheduleCardSync();return v}
window.cloudLedgerGetSplitTotal=getSplit;
window.cloudLedgerSetSplitTotal=(r,value)=>{if(!r||!Number.isSafeInteger(r.id)||r.id<=0)throw Error('請先記好這筆支出。');const total=splitTotal(value,r===editDraft?Number(buf):r.a);if(r===editDraft){const prior=splitDrafts.get(r);splitDrafts.set(r,{total,original:prior?prior.original:savedSplit(r.id),key:prior?.key||key()});return total}if(!recOf(r.id))throw Error('原支出不存在。');const k=key(),raw=localStorage.getItem(k),next=read();next.splits=upsertSplit(next.splits,r.id,total);writeOutside(next,k,raw);return total};
window.cloudLedgerPlanSplitEdit=(draft,updated)=>{const pending=splitDrafts.get(draft),k=key(),raw=localStorage.getItem(k),current=read(),old=savedSplit(updated.id);if(pending&&(pending.key!==k||pending.original!==old))throw Error('代刷資料已變動，請重新開啟此筆紀錄。');const total=splitTotal(pending?pending.total:old,updated.a);if(total===old)return null;const next=clone(current);next.splits=upsertSplit(current.splits,updated.id,total);return {write:()=>writeOutside(next,k,raw),rollback:()=>{if(key()===k){if(raw===null)localStorage.removeItem(k);else localStorage.setItem(k,raw);scheduleCardSync()}}}};
window.cloudLedgerCardBackup=()=>localSummary(read());
window.cloudLedgerPlanCardRestore=raw=>{const k=key(),snap=localStorage.getItem(k),here=localSummary(read()),incoming=localSummary(raw),next=clone(here);let conflicts=0;
 const addedCards=[];for(const c of incoming.cards){const old=next.cards.find(x=>x.id===c.id);if(old){if(JSON.stringify(old)!==JSON.stringify(c))conflicts++;continue}if(next.cards.some(x=>x.name===c.name||matchOverlap(x,c))){conflicts++;continue}next.cards.push(c);addedCards.push(c)}
 const addedHistory=[];for(const h of incoming.history){const old=next.history.find(x=>x.id===h.id);if(old){if(JSON.stringify(old)!==JSON.stringify(h))conflicts++;continue}if(next.history.some(x=>memberIds(x).some(id=>memberIds(h).includes(id))&&x.start<=h.end&&x.end>=h.start)){conflicts++;continue}next.history.push(h);addedHistory.push(h)}
 const addedSplits=[];for(const x of incoming.splits){const old=next.splits.find(p=>p.record===x.record);if(old){if(old.total!==x.total)conflicts++;continue}addedSplits.push(x)}
 return {addedCards,addedHistory,addedSplits,conflicts,changed:!!(addedCards.length||addedHistory.length||addedSplits.length),guard(){if(key()!==k||localStorage.getItem(k)!==snap)throw Error('信用卡資料已變動，請重新匯入。')},write(finalRecords){this.guard();for(const x of addedSplits){const rec=finalRecords.find(r=>r.id===x.record);if(rec&&x.total>rec.a)next.splits.push(x)}writeOutside(next,k,snap)},rollback(){if(key()===k){if(snap===null)localStorage.removeItem(k);else localStorage.setItem(k,snap);scheduleCardSync()}}}
};
function stamp(){return JSON.stringify([[...recs].sort((a,b)=>a.id-b.id),splitRows()])}
function sameScope(){return scope===key()&&dialog.open}
function demand(){if(!sameScope())throw Error('帳本已切換，請重新開啟對帳。')}
function clean(){serial++;if(passwordPending){passwordPending.cancel();passwordPending=null}if(ocrWorker){ocrWorker.terminate().catch(()=>{});ocrWorker=null}if(pdfTask){pdfTask.destroy().catch(()=>{});pdfTask=null}run=null;reading=false;scope=null;body.replaceChildren()}
function guard(token){if(token!==serial||!sameScope())throw Error('已取消讀取。')}
const style=E('style');style.textContent=`
#card-reconcile-dialog{box-sizing:border-box;position:fixed;inset:8px 0 auto;margin:0 auto;width:min(96%,480px);max-width:96%;max-height:calc(94dvh - env(safe-area-inset-top));border:1px solid #e8d9c3;background:#fffdf8;color:#827262;border-radius:22px;padding:0;overflow:auto;box-shadow:0 8px 30px #725d4840}
#card-reconcile-dialog::backdrop{background:#6b5a4e55}
#card-reconcile-dialog .card-head{position:sticky;top:0;background:#fffdf8;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:14px 15px;border-bottom:1px solid #eee1cd}
#card-reconcile-dialog .card-body{padding:12px;display:grid;gap:10px}
#card-reconcile-dialog .card-box{border:1px solid #e9dbc6;border-radius:16px;background:#fffaf0;padding:11px;display:grid;gap:9px;min-width:0;overflow-wrap:anywhere}
#card-reconcile-dialog .card-line{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
#card-reconcile-dialog .card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#card-reconcile-dialog .card-field{min-width:0;display:grid;gap:4px;font-size:13px}
#card-reconcile-dialog input:not([type=checkbox]),#card-reconcile-dialog select,#card-reconcile-dialog textarea{box-sizing:border-box;min-width:0;width:100%;min-height:40px;border:1px solid #e5d5c0;border-radius:11px;background:#fffefb;padding:6px;font:inherit;font-size:16px;color:#6f6155}
#card-reconcile-dialog input[type=checkbox]{width:18px;height:18px;accent-color:#93bcb2}
#card-reconcile-dialog .card-btn,#card-entry{border:1px solid #d0e0e9;border-radius:13px;padding:9px 12px;background:#e9f1f7;color:#807568;font:inherit;min-height:39px}
#card-reconcile-dialog button:disabled{opacity:.45}
#card-reconcile-dialog .card-quiet{font-size:12px;color:#a08c79;line-height:1.6}
#card-reconcile-dialog .card-ok{color:#527b69;background:#e2efe4}
#card-reconcile-dialog .card-warn{color:#a66d45;background:#f7ebd9}
#card-reconcile-dialog .card-danger{color:#a46660}
#card-reconcile-dialog .card-message{min-height:0;font-size:13px;color:#a46660;white-space:pre-wrap}
#card-reconcile-dialog .card-rows{display:grid;gap:8px}
#card-reconcile-dialog .card-check{display:flex;gap:7px;align-items:flex-start;font-size:13px;line-height:1.5}
#card-entry{width:100%;margin:3px 0;padding:5px 10px;min-height:36px;font-size:14px;line-height:1.45;background:#e5f0ec;border-color:#cfe3d9}
#card-reconcile-dialog .card-detail-back{justify-self:start;padding:5px 11px;min-height:34px;font-size:13px}
#card-reconcile-dialog .card-period-caption{font-size:14px;line-height:1.4;color:#827262;overflow-wrap:anywhere}
#card-reconcile-dialog .card-detail-totals{border:1px solid #e9dbc6;border-radius:12px;background:#fffaf0;padding:8px 10px;display:grid;gap:4px}
#card-reconcile-dialog .card-detail-totalrow{display:flex;justify-content:space-between;align-items:baseline;gap:7px;flex-wrap:wrap;font-size:13px;line-height:1.45}
#card-reconcile-dialog .card-detail-totalrow>strong{font-weight:600}
#card-reconcile-dialog .card-txn-list{border:1px solid #e6ddd0;border-radius:13px;overflow:hidden;min-width:0;background:#fffdf9}
#card-reconcile-dialog .card-txn{min-width:0;border-bottom:1px solid #eee3d5;padding:0;background:#fffdf9}
#card-reconcile-dialog .card-txn:last-child{border-bottom:0}
#card-reconcile-dialog .card-txn>summary{box-sizing:border-box;cursor:pointer;list-style:none;display:grid;grid-template-columns:minmax(0,1fr) auto 12px;column-gap:7px;row-gap:4px;align-items:start;padding:9px 10px;min-height:53px;line-height:1.25}
#card-reconcile-dialog .card-txn>summary::-webkit-details-marker{display:none}
#card-reconcile-dialog .card-txn>summary::marker{content:''}
#card-reconcile-dialog .card-txn-name{font-size:14px;font-weight:600;color:#776858;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#card-reconcile-dialog .card-txn[open] .card-txn-name{white-space:normal;overflow-wrap:anywhere}
#card-reconcile-dialog .card-txn-money{font-size:16px;font-weight:700;color:#4f7b69;white-space:nowrap}
#card-reconcile-dialog .card-txn-arrow{color:#a99681;font-size:14px;line-height:1.4;text-align:center;transition:transform .12s ease}
#card-reconcile-dialog .card-txn[open] .card-txn-arrow{transform:rotate(90deg)}
#card-reconcile-dialog .card-txn-meta{grid-column:1/-1;display:flex;align-items:center;gap:4px 7px;min-width:0;white-space:nowrap;overflow:hidden;font-size:11.5px;line-height:1.35}
#card-reconcile-dialog .card-txn-meta>*{min-width:0;overflow:hidden;text-overflow:ellipsis}
#card-reconcile-dialog .card-txn-meta .card-txn-date,#card-reconcile-dialog .card-txn-meta .card-txn-fx,#card-reconcile-dialog .card-txn-meta .card-txn-ref{flex:none}
#card-reconcile-dialog .card-txn-date{color:#998570}
#card-reconcile-dialog .card-txn-fx{font-size:12px;color:#557d91;font-weight:500}
#card-reconcile-dialog .card-txn-ref{font-size:11.5px;color:#927a60}
#card-reconcile-dialog .card-txn-context{color:#9a8874;max-width:100%;flex:1 1 auto}
#card-reconcile-dialog .card-txn-flag{color:#a66d45;font-size:11.5px;flex:none}
#card-reconcile-dialog .card-txn[open]>summary{background:#edf3ed}
#card-reconcile-dialog .card-txn-expand{display:grid;gap:6px;padding:8px 11px 10px;background:#f9fbf6;border-top:1px solid #e0e8dc;min-width:0;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
#card-reconcile-dialog .card-txn-expand .card-link-edit{min-height:34px;justify-self:end}
#card-reconcile-dialog .card-txn-expand .card-box{gap:6px}
@media(max-width:350px){#card-reconcile-dialog .card-txn>summary{padding:8px 8px;column-gap:5px}#card-reconcile-dialog .card-txn-name{font-size:13px}#card-reconcile-dialog .card-txn-money{font-size:15px}#card-reconcile-dialog .card-txn-meta{gap:4px 5px;font-size:11px}#card-reconcile-dialog .card-txn-fx,#card-reconcile-dialog .card-txn-ref{font-size:11px}}
#card-reconcile-dialog .card-collapse{border:1px solid #e9dbc6;border-radius:14px;padding:10px 11px;background:#fffaf0;min-width:0}
#card-reconcile-dialog .card-collapse>summary{cursor:pointer;font-weight:600;line-height:1.6}
#card-reconcile-dialog .card-collapse[open]>summary{margin-bottom:9px}
#card-reconcile-dialog .card-small{min-height:34px;padding:6px 10px;font-size:13px}
#card-reconcile-dialog .card-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
#card-reconcile-dialog .card-actions>button{padding:8px 3px;font-size:14px;min-width:0}
#card-reconcile-dialog .card-total{font-size:20px;color:#527b69}
#card-reconcile-dialog .card-money{color:#527b69;font-weight:600}
#card-reconcile-dialog .card-subtle{border-top:1px solid #eee1cd;padding-top:8px}
#card-reconcile-dialog .card-linked{border-radius:12px;background:#edf3e9;border:1px solid #dce6d5;padding:10px;display:grid;gap:4px}
#card-reconcile-dialog .card-btn:focus-visible,#card-reconcile-dialog summary:focus-visible{outline:2px solid #8fb7c7;outline-offset:2px}
#card-reconcile-dialog .card-mini-row{display:flex;gap:8px;justify-content:space-between;align-items:flex-start}
#card-reconcile-dialog .card-mini-row>*:first-child{min-width:0;overflow-wrap:anywhere}
#card-reconcile-dialog .card-mini-row>strong:last-child{flex:none}
#card-reconcile-dialog .card-link-edit{justify-self:end;min-width:88px}
#card-reconcile-dialog .card-empty{color:#a08c79;font-size:13px;padding:10px 0}
`;document.head.append(style);
const dialog=E('dialog');dialog.id='card-reconcile-dialog';dialog.setAttribute('aria-labelledby','card-title');
const head=E('div','card-head'), title=E('strong','','信用卡帳單');title.id='card-title';
head.append(title,makeBtn('×',()=>dialog.close()));const body=E('div','card-body');dialog.append(head,body);document.body.append(dialog);
// Match the existing in-dialog return controls, including draft confirmation.
dialog.cloudLedgerBack=()=>{
 if(!sameScope()){dialog.close();return}
 if(passwordPending){passwordPending.cancel();return}
 if(viewMode==='home'){dialog.close();return}
 if(viewMode==='edit-card'){if(confirm('尚未儲存信用卡設定，確定返回管理？'))manage();return}
 if(viewMode==='edit-summary'||viewMode==='begin'){if(confirm('尚未儲存這次設定，確定返回帳單？'))home();return}
 if(run){back();return}
 home();
};
dialog.addEventListener('close',()=>{if(!dialog.open)clean()});dialog.addEventListener('cancel',()=>{});setInterval(()=>{if(dialog.open&&!sameScope())dialog.close()},350);
function open(){if(dialog.open)return;clean();scope=key();try{data=localSummary(read())}catch(e){scope=null;alert('信用卡資料格式無法確認，原資料仍保留。'+e.message);return}run=null;expandedMonths=new Set([overviewMonth]);dialog.showModal();home();scheduleCardSync(50)}
function clear(titleText){demand();title.textContent=titleText;body.replaceChildren();dialog.scrollTop=0}
function warn(el,msg){el.textContent=String(msg?.message||msg)}
function back(){if(run&&!confirm('離開這次對帳？尚未確認的帳單明細不會留存。'))return;serial++;if(pdfTask){pdfTask.destroy().catch(()=>{});pdfTask=null}if(ocrWorker){ocrWorker.terminate().catch(()=>{});ocrWorker=null}run=null;reading=false;home()}
function cardBy(id){return data.cards.find(c=>c.id===id)}
const modeOf=c=>['source','payment','both'].includes(c?.mode)?c.mode:(c?.matchSource?'both':'payment');
const hasP=c=>modeOf(c)!=='source',hasF=c=>modeOf(c)!=='payment';
const matchSourceOf=c=>c?.matchF??(c?.matchSource?c.f:'')??'';
function payName(c){return [hasP(c)?'付款方式：'+c.p:'',hasF(c)?'扣款來源：'+matchSourceOf(c):''].filter(Boolean).join(' · ')}
function onCard(r,c){return !!c&&(!hasP(c)||!!c.p&&r.p===c.p)&&(!hasF(c)||!!matchSourceOf(c)&&r.f===matchSourceOf(c))}
function matchingCards(rec,cards=run?.cards||[]){return cards.filter(c=>onCard(rec,c))}
function matchOverlap(a,b){const sameP=hasP(a)&&hasP(b)&&a.p===b.p,sameF=hasF(a)&&hasF(b)&&matchSourceOf(a)===matchSourceOf(b),diffP=hasP(a)&&hasP(b)&&a.p!==b.p,diffF=hasF(a)&&hasF(b)&&matchSourceOf(a)!==matchSourceOf(b);return (sameP||sameF)&&!diffP&&!diffF}
function matchLabel(c){return hasF(c)&&hasP(c)?'付款方式與扣款來源':hasF(c)?'扣款來源':'付款方式'}
function applyCardFields(r,c){if(hasP(c))r.p=c.p;if(hasF(c))r.f=matchSourceOf(c);return r}
const memberIds=h=>Array.isArray(h.cardIds)&&h.cardIds.length?h.cardIds:[h.cardId];
const sameMembers=(a,b)=>a.length===b.length&&a.every(v=>b.includes(v));
function statementSpec(cards){
 const ids=cards.map(c=>c.id).sort(),old=data.history.find(h=>sameMembers(memberIds(h),ids)),primary=cards[0],name=cards.length===1?primary.name:((primary.bank||primary.name)+'・合併帳單').slice(0,24);
 return {cardId:cards.length===1?primary.id:(old?.cardId||'group-'+id()),cardIds:ids,name,cardNames:cards.map(c=>({id:c.id,name:c.name}))}
}
function overlappingStatement(spec,start,end,exceptId=null,replaceSame=false){return data.history.find(h=>h.id!==exceptId&&memberIds(h).some(x=>spec.cardIds.includes(x))&&h.start<=end&&h.end>=start&&!(replaceSame&&sameMembers(memberIds(h),spec.cardIds)&&h.start===start&&h.end===end))}
function groupPicker(primarySelect,onChange=()=>{}){
 const holder=E('details','card-collapse'),title=E('summary','','合併同一份帳單（選填）'),list=E('div','card-rows');holder.append(title,E('div','card-quiet','同一家銀行若多張卡共用一份帳單，勾選其他卡。只填一份消費、應繳及回饋。'),list);let selected=new Set();
 function refresh(){selected=new Set();list.replaceChildren();const c=cardBy(primarySelect.value);if(!c)return;const other=data.cards.filter(x=>x.id!==c.id&&(!c.bank||!x.bank||x.bank===c.bank));holder.hidden=!other.length;title.textContent='合併同一份帳單（選填）';holder.open=false;
 for(const x of other){const ck=input('checkbox'),label=E('label','card-check');label.append(ck,E('span','',x.name+(x.bank?' · '+x.bank:'')));ck.onchange=()=>{if(ck.checked)selected.add(x.id);else selected.delete(x.id);title.textContent=selected.size?'合併帳單 · 共 '+(selected.size+1)+' 張卡':'合併同一份帳單（選填）';onChange()};list.append(label)}}
 function cards(){return [cardBy(primarySelect.value),...Array.from(selected).map(cardBy)].filter(Boolean)}
 refresh();return {holder,refresh,cards}
}
const effectiveDate=h=>(h.auto?(h.debitDate||h.dueDate):(h.dueDate||h.debitDate))||h.end;
const monthOf=h=>effectiveDate(h).slice(0,7);
const dateLabel=auto=>auto?'扣款日':'繳款截止日';
const periodText=h=>dateLabel(h.auto)+' '+rocDisplay((h.auto?(h.debitDate||h.dueDate):(h.dueDate||h.debitDate))||'未填');
const payMethod=auto=>auto?'自動扣繳':'手動繳費';
const matchLine=h=>h.complete?'已核對 '+h.count+' 筆':'待核對';
function compactHistory(h){
 const box=E('div','card-box'),line=E('div','card-mini-row');line.append(E('strong','',h.name),E('strong','card-money',amount(h.due)));box.append(line,E('div','card-quiet',rocDisplay(h.start)+' ～ '+rocDisplay(h.end)),E('div','','消費 '+amount(h.consumption)+(h.reward?'　｜　回饋折抵 '+amount(h.reward):'')),E('div','card-quiet',periodText(h)+' · '+(h.source||'未指定扣款來源')+' · '+matchLine(h)+' · '+(h.paid?'已繳':'待繳')));
 const actions=E('div','card-actions');actions.append(makeBtn(h.paid?'改為待繳':'標為已繳',()=>{try{const n=clone(data);n.history.find(x=>x.id===h.id).paid=!h.paid;store(n);home()}catch(e){alert(e.message)}}),makeBtn('編輯',()=>editHistory(h)),makeBtn('刪除摘要',()=>{if(!confirm('刪除這期帳單摘要與核對連結？若已開啟同步，雲端資料也會更新；不會刪除生活支出。確定？'))return;const n=clone(data);n.history=n.history.filter(x=>x.id!==h.id);try{store(n);home()}catch(e){alert(e.message)}}));box.append(actions);
 if(h.links!==null)box.append(makeBtn('查看本期消費（'+h.links.length+' 筆）',()=>linkedView(h),'card-btn card-small'));
 else if(h.complete) box.append(E('div','card-quiet','舊版摘要尚無逐筆核對連結，可重新對帳補上。'));
 return box;
}
function home(){clear('信用卡帳單');viewMode='home';
 body.append(monthlyOverview());
 const actions=E('div','card-actions');actions.append(makeBtn('＋ 開始對帳',()=>begin()),makeBtn('管理卡片',()=>manage()),makeBtn('手動摘要',()=>editHistory()));body.append(actions);
 const cards=E('details','card-collapse'),cs=E('summary','','我的信用卡（'+data.cards.length+' 張）');cards.append(cs);cards.open=!data.cards.length;
 if(!data.cards.length)cards.append(E('div','card-empty','先建立一張信用卡，再開始對帳。'));
 for(const c of data.cards){const box=E('div','card-box'),line=E('div','card-line');line.append(E('strong','',c.name),makeBtn('對帳',()=>begin(c.id),'card-btn card-small'));box.append(line,E('div','card-quiet','結帳每月 '+c.close+' 日 · '+dateLabel(c.auto)+'每月 '+(c.auto?(c.debitDay||c.due):c.due)+' 日'),E('div','card-quiet',(c.f||'未選扣款來源')+' · '+payMethod(c.auto)));cards.append(box)}
 body.append(cards,syncPanel());
 const histHead=E('div','card-line');histHead.append(E('strong','','歷史帳單'),makeBtn('搜尋消費',()=>linkedView(null),'card-btn card-small'));body.append(histHead);
 const grouped=new Map();for(const h of [...data.history].sort((a,b)=>effectiveDate(b).localeCompare(effectiveDate(a))||b.saved-a.saved)){const k=monthOf(h);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(h)}
 for(const [month,rows] of grouped){const sec=E('details','card-collapse'),total=round(rows.reduce((a,h)=>a+h.due,0)),summary=E('summary','',(Number(month.slice(0,4))-1911)+'年'+Number(month.slice(5))+'月'+'　'+rows.length+' 期 · '+amount(total));sec.append(summary);sec.open=expandedMonths.has(month);sec.ontoggle=()=>{if(sec.open)expandedMonths.add(month);else expandedMonths.delete(month)};const grid=E('div','card-rows');for(const h of rows)grid.append(compactHistory(h));sec.append(grid);body.append(sec)}
 if(!grouped.size)body.append(E('div','card-empty','目前沒有保存的帳單摘要。'));
 if(cloudEnabled(currentUid()))scheduleCardSync();
}
function monthlyOverview(){
 const box=E('div','card-box'),h=E('div','card-line'),month=input('month',overviewMonth);month.style.width='145px';month.onchange=()=>{if(month.value){overviewMonth=month.value;expandedMonths.add(overviewMonth);home()}};
 h.append(E('strong','','信用卡當月總覽'),month);box.append(h);
 const rows=data.history.filter(x=>monthOf(x)===overviewMonth),total=round(rows.reduce((s,x)=>s+x.due,0)),paid=round(rows.filter(x=>x.paid).reduce((s,x)=>s+x.due,0)),reward=round(data.history.filter(x=>x.end.slice(0,7)===overviewMonth).reduce((s,x)=>s+x.reward,0)),year=overviewMonth.slice(0,4),yr=data.history.filter(x=>x.end.startsWith(year+'-')),annual=round(yr.reduce((s,x)=>s+x.reward,0));
 box.append(E('div','card-quiet','本月應繳合計（不重複列入生活支出）'),E('strong','card-total',amount(total)),E('div','','已繳 '+amount(paid)+'　｜　待繳 '+amount(round(total-paid))));
 for(const x of rows.sort((a,b)=>effectiveDate(a).localeCompare(effectiveDate(b)))){const line=E('div','card-mini-row');line.append(E('span','card-quiet',effectiveDate(x).slice(5).replace('-','/')+' '+dateLabel(x.auto)+' · '+x.name+' · '+(x.source||'未指定扣款來源')),E('strong','',amount(x.due)+(x.paid?' ✓':'')));box.append(line)}
 if(!rows.length)box.append(E('div','card-quiet','本月尚無帳單摘要。'));
 const savings=E('div','card-subtle'),header=E('div','card-mini-row');header.append(E('span','', '本月回饋折抵'),E('strong','card-money',amount(reward)));savings.append(header);const annualLine=E('div','card-mini-row');annualLine.append(E('span','',(Number(year)-1911)+'年累計回饋'),E('strong','card-money',amount(annual)));savings.append(annualLine);
 const more=E('details'),sm=E('summary','card-quiet','查看各卡回饋');more.append(sm);const sums=new Map();for(const x of yr){const a=sums.get(x.cardId)||{name:x.name,y:0,m:0};a.y+=x.reward;if(x.end.slice(0,7)===overviewMonth)a.m+=x.reward;sums.set(x.cardId,a)}
 for(const a of sums.values())more.append(E('div','card-quiet',a.name+' · 本月 '+amount(round(a.m))+' · 本年 '+amount(round(a.y))));if(!sums.size)more.append(E('div','card-quiet','尚無回饋紀錄。'));savings.append(more,E('div','card-quiet','回饋依帳單結帳月份統計（不追溯消費）。'));box.append(savings);
 return box
}
function isOverseasFee(l){return !!l.refCode||/(?:海外|跨國|國外|跨境|國際).*(?:手續費|服務費)/.test(l.merchant||'')}
function overseasTotals(links){
 const fx=new Map();let fees=0,feeCount=0;
 for(const l of links||[]){if(isOverseasFee(l)){fees+=l.amount;feeCount++;continue}if(l.currency&&l.foreignAmount!=null)fx.set(l.currency,(fx.get(l.currency)||0)+l.foreignAmount)}
 return {fx,fees:round(fees),feeCount};
}
function shortForeign(code,value){return code+' '+window.cloudLedgerDisplayAmount(Number(round(value)).toLocaleString('en-US',{minimumFractionDigits:['JPY','KRW','VND','IDR'].includes(code)?0:2,maximumFractionDigits:2}))}
function linkedView(period){clear(period?'本期消費明細':'搜尋信用卡消費');viewMode='linked';
 const periodId=period?.id||null,header=E('div','card-line'),backBtn=makeBtn('‹ 返回帳單',home,'card-btn card-detail-back');header.append(backBtn);if(period)header.append(E('span','card-period-caption',period.name));body.append(header);
 if(period){body.append(E('div','card-quiet',rocDisplay(period.start)+' ～ '+rocDisplay(period.end)));const {fx,fees,feeCount}=overseasTotals(period.links),box=E('div','card-detail-totals');
  function totalRow(label,value,cl='card-money'){const row=E('div','card-detail-totalrow');row.append(E('span','',label),E('strong',cl,value));box.append(row)}
  totalRow('本期台幣消費',amount(period.consumption));totalRow('本期應繳',amount(period.due));
  if(fx.size)totalRow('原幣合計',[...fx].map(([c,v])=>shortForeign(c,v)).join(' · '),'card-txn-fx');
  if(feeCount)totalRow('海外手續費合計（已含於消費）',amount(fees),'card-txn-ref');
  body.append(box);
 }
 const search=input('search','',{placeholder:'搜尋商店、商品備註、日期'}),opts=[['','全部信用卡'],...Array.from(new Map([...data.cards.map(c=>[c.id,c.name]),...data.history.flatMap(h=>[[h.cardId,h.name],...(h.cardNames||[]).map(x=>[x.id,x.name])])]).entries())],which=select(opts,period?.cardId||''),results=E('div','card-rows');
 body.append(formField('搜尋消費',search));if(!period)body.append(formField('信用卡',which));body.append(results);
 const currentPeriod=()=>data.history.find(h=>h.id===periodId);
 function renderLinks(keepKey=null,keepScroll=null){
  demand();results.replaceChildren();const q=hanCompact(search.value).toLocaleLowerCase(),rows=(periodId?[currentPeriod()].filter(Boolean):data.history.filter(h=>!which.value||h.cardId===which.value||memberIds(h).includes(which.value))).flatMap(h=>(h.links||[]).map((l,index)=>({h,l,index,key:h.id+':'+index})).filter(({l})=>periodId||!which.value||h.cardId===which.value||l.cardId===which.value)).sort((a,b)=>b.l.date.localeCompare(a.l.date));
  const found=rows.filter(({h,l})=>{const r=l.external?null:recOf(l.record);return !q||[h.name,l.cardName,l.merchant,l.date,l.note,l.currency,l.refCode,r?.n,r?.s].some(v=>hanCompact(v).toLocaleLowerCase().includes(q))});
  const cap=E('div','card-line');cap.append(E('span','card-quiet',found.length+' 筆消費'),E('span','card-quiet','點單筆展開備註'));results.append(cap);
  if(!found.length){results.append(E('div','card-empty','沒有符合的已核對消費。'));return}
  const list=E('div','card-txn-list');results.append(list);let openRow=null;
  for(const {h,l,index,key} of found){
   const r=l.external?null:recOf(l.record),changed=!!r&&(round(r.a)!==round(l.personalAmount??l.amount)||round(charged(r))!==round(l.amount)||day(r.t)!==l.ledgerDate||((l.payment??h.payment)&&r.p!==(l.payment??h.payment))||((l.matchF??h.matchF)&&r.f!==(l.matchF??h.matchF))),missing=!l.external&&!r,fee=isOverseasFee(l);
   const item=E('details','card-txn'),sm=E('summary'),meta=E('div','card-txn-meta'),arrow=E('span','card-txn-arrow','›'),name=E('strong','card-txn-name',l.merchant),money=E('strong','card-txn-money',amount(l.amount));arrow.setAttribute('aria-hidden','true');
   sm.append(name,money,arrow);meta.append(E('span','card-txn-date',periodId?l.date.slice(5).replace('-','/'):rocDisplay(l.date)));
   if(l.currency&&l.foreignAmount!=null&&!fee)meta.append(E('span','card-txn-fx',foreignText(l.currency,l.foreignAmount)));
   if(l.personalAmount!=null&&l.personalAmount<l.amount)meta.append(E('span','card-txn-fx','個人 '+amount(l.personalAmount)));if(l.refCode&&l.refAmount!=null)meta.append(E('span','card-txn-ref',feeText(l.refCode,l.refAmount).replace('原交易參考','參考')));
   if(missing||changed)meta.append(E('span','card-txn-flag','待核對'));
   const context=[(!periodId||memberIds(h).length>1)?(l.cardName||h.name):'',l.external?'其他帳本':'',q?(l.external?l.note:[r?.s,r?.n].filter(Boolean).join(' · ')):'' ].filter(Boolean).join(' · ');
   if(context)meta.append(E('span','card-txn-context',context));sm.append(meta);item.append(sm);
   const panel=E('div','card-txn-expand');item.append(panel);list.append(item);
   function fillDetail(){demand();panel.replaceChildren();panel.append(E('div','card-quiet',rocDisplay(l.date)+' · '+(l.cardName||h.name)));
    if(l.currency&&l.foreignAmount!=null&&!fee)panel.append(E('div','card-txn-fx',foreignText(l.currency,l.foreignAmount)));
    if(l.personalAmount!=null&&l.personalAmount<l.amount)panel.append(E('div','card-txn-fx','實際刷卡 '+amount(l.amount)+' · 個人 '+amount(l.personalAmount)+' · 他人分攤 '+amount(round(l.amount-l.personalAmount))));if(l.refCode&&l.refAmount!=null)panel.append(E('div','card-txn-ref',feeText(l.refCode,l.refAmount)+'（僅參考）'));
    if(l.external){panel.append(E('div','card-quiet','其他帳本 · 不列入生活支出'));panel.append(E('div','','備註：'+(l.note||'未填')));
     panel.append(makeBtn('修改備註',()=>{demand();if(panel.querySelector('.card-edit-link-note'))return;const edit=E('div','card-box card-edit-link-note'),note=input('text',l.note||'',{maxLength:60,placeholder:'其他帳本備註（選填）'});edit.append(formField('備註',note),makeBtn('儲存備註',()=>{try{demand();const next=clone(data),target=next.history.find(x=>x.id===h.id);if(!target?.links?.[index])throw Error('原帳單已變更，請重新開啟。');target.links[index].note=safeShort(note.value,60);const scroll=dialog.scrollTop;store(next);renderLinks(key,scroll)}catch(e){alert(e.message)}}),makeBtn('取消',()=>edit.remove(),'card-btn card-small'));panel.append(edit);note.focus()},'card-btn card-small card-link-edit'))}
    else if(missing)panel.append(E('div','card-warn','原支出已刪除或尚未同步；帳單紀錄保留。'));
    else {panel.append(E('div','','備註：'+([r.s,r.n].filter(Boolean).join(' · ')||'未填')));if(changed)panel.append(E('div','card-warn','原支出日期、金額或付款方式已變更，請重新核對。'))}
    if(r)panel.append(makeBtn('查看原支出',()=>{demand();const d=new Date(r.t);dialog.close();openSheet('detail',{y:d.getFullYear(),m:d.getMonth(),cat:null,today:false,paymentFilters:r.p?{p:r.p}:{}});const el=document.querySelector('[data-record-id="'+r.id+'"]');if(el){el.scrollIntoView({block:'center'});el.style.outline='2px solid #93bcb2';setTimeout(()=>{el.style.outline=''},2500)}},'card-btn card-small card-link-edit'));
   }
   item.addEventListener('toggle',()=>{if(item.open){if(!sameScope()){dialog.close();return}if(openRow&&openRow!==item)openRow.open=false;openRow=item;fillDetail()}else {if(openRow===item)openRow=null;panel.replaceChildren()}});
   if(keepKey===key){item.open=true;openRow=item;fillDetail()}
  }
  if(keepScroll!=null)requestAnimationFrame(()=>{dialog.scrollTop=keepScroll});
 }
 search.oninput=()=>renderLinks();which.onchange=()=>renderLinks();renderLinks();
}

function editHistory(h){
 if(!h&&!data.cards.length){manage();return}
 clear(h?'編輯帳單摘要':'手動新增帳單摘要');viewMode='edit-summary';const box=E('div','card-box'),c=cardBy(h?.cardId)||data.cards[0];
 const opts=data.cards.map(x=>[x.id,x.name]);if(h&&!opts.some(x=>x[0]===h.cardId))opts.push([h.cardId,h.name+'（舊卡片）']);
 const card=select(opts,h?.cardId||c?.id),start=input('date',h?.start||''),end=input('date',h?.end||''),payDate=input('date',h?(h.auto?h.debitDate||h.dueDate:h.dueDate||h.debitDate):''),cons=input('number',h?.consumption??'',{min:0,step:'.01'}),due=input('number',h?.due??'',{min:0,step:'.01'}),reward=input('number',h?.reward??'',{min:0,step:'.01',placeholder:'選填；實際折抵'}),paid=input('checkbox');paid.checked=h?.paid===true;
 let auto=h?h.auto:!!c?.auto;
 const sources=[...new Set([...optionsFor('f').filter(x=>!x.hidden).map(x=>x.name),...(h?.source?[h.source]:[]),...(c?.f?[c.f]:[])])],source=select([['','未指定'],...sources.map(x=>[x,x])],h?h.source||'':c?.f||'');
 if(!h&&c){const ds=cycle(c);[start.value,end.value]=ds;payDate.value=auto?ds[3]:ds[2]}
 const dateField=formField(dateLabel(auto),payDate),gp=!h?groupPicker(card):null;if(h&&memberIds(h).length>1)card.disabled=true;
 card.onchange=()=>{const v=cardBy(card.value);if(v){auto=v.auto;dateField.firstChild.textContent=dateLabel(auto);if(!h){const ds=cycle(v);[start.value,end.value]=ds;payDate.value=auto?ds[3]:ds[2]}}if(v&&v.f){if(!Array.from(source.options).some(o=>o.value===v.f)){const opt=E('option','',v.f);opt.value=v.f;source.append(opt)}source.value=v.f}else source.value='';gp?.refresh()};
 const grid=E('div','card-grid');grid.append(formField('帳單起日',start),formField('帳單迄日',end),formField('本期消費',cons),formField('本期應繳',due),dateField,formField('本期回饋折抵（選填）',reward));
 box.append(formField('信用卡',card));if(gp)box.append(gp.holder);box.append(grid,formField('本期帳單扣繳銀行（暱稱）',source));
 const pc=E('label','card-check');pc.append(paid,E('span','','已繳款'));box.append(pc,E('div','card-quiet','手動摘要不會新增支出。回饋只記本期實際折抵，不另計收入或扣減生活支出。修改卡片、消費金額或期間需重新核對。'));
 const msg=E('div','card-message');box.append(msg);box.append(makeBtn('儲存摘要',()=>{try{
  demand();if(!start.value||!end.value||start.value>end.value||!payDate.value||num(cons.value)==null||num(cons.value)<0||num(due.value)==null||num(due.value)<0||reward.value!==''&&(num(reward.value)==null||num(reward.value)<0))throw Error('請填寫有效帳單期間、繳費日期及金額。');
  const spec=h&&h.cardId===card.value?{cardId:h.cardId,cardIds:memberIds(h),name:h.name,cardNames:h.cardNames||[]}:statementSpec(gp?gp.cards():[cardBy(card.value)]);
  if(overlappingStatement(spec,start.value,end.value,h?.id))throw Error('這段期間已有包含同卡的帳單摘要，請編輯既有紀錄，避免重複。');
  const changed=!h||h.cardId!==spec.cardId||h.start!==start.value||h.end!==end.value||h.consumption!==num(cons.value);
  if(changed&&h?.links?.length&&!confirm('修改消費或期間後需重新核對，將移除這期舊核對連結（不刪除原支出）。確定？'))return;
  const n=clone(data),v={id:h?.id||id(),...spec,start:start.value,end:end.value,auto,dueDate:auto?'':payDate.value,debitDate:auto?payDate.value:'',source:source.value||null,consumption:num(cons.value),due:num(due.value),reward:num(reward.value)||0,count:changed?0:h.count,complete:!changed&&h.complete,paid:paid.checked,saved:Date.now(),links:changed?null:h.links,payment:changed?'':h.payment,matchF:changed?'':h.matchF};
  if(h)n.history[n.history.findIndex(x=>x.id===h.id)]=v;else n.history.push(v);store(n);overviewMonth=monthOf(v);expandedMonths.add(overviewMonth);home();
 }catch(e){warn(msg,e)}}));body.append(makeBtn('返回帳單',home),box);
}

function manage(){clear('信用卡管理');viewMode='manage';body.append(makeBtn('返回帳單',home),makeBtn('＋ 新增信用卡',()=>editCard()));
 for(const c of data.cards){const box=E('div','card-box');box.append(E('strong','',c.name),E('div','card-quiet','對帳：'+payName(c)+'｜帳單扣繳銀行：'+(c.f||'未指定')));const a=E('div','card-line');a.append(makeBtn('編輯',()=>editCard(c)),makeBtn('刪除',()=>{if(!confirm('只刪除信用卡設定；帳單摘要及支出保留。確定？'))return;try{const n=clone(data);n.cards=n.cards.filter(x=>x.id!==c.id);store(n);manage()}catch(e){alert(e.message)}}));box.append(a);body.append(box)}
}
function editCard(c){clear(c?'編輯信用卡':'新增信用卡');viewMode='edit-card';body.append(makeBtn('返回管理',manage));
 const box=E('div','card-box'),name=input('text',c?.name||'',{maxLength:24,placeholder:'例：信用卡 A'}),bank=input('text',c?.bank||'',{maxLength:24,placeholder:'同銀行合併帳單請填相同銀行暱稱'});
 const mode=select([['source','扣款來源（建議）'],['payment','付款方式'],['both','付款方式＋扣款來源']],c?modeOf(c):'source');
 const existing=[...new Set([...optionsFor('p').filter(x=>!x.hidden).map(x=>x.name),...recs.map(r=>r.p).filter(Boolean),...(c?.p?[c.p]:[])])],p=select([['','請選擇'],...existing.map(x=>[x,x]),['__new__','＋ 建立同名付款方式']],c?.p||'');
 const sources=[...new Set([...optionsFor('f').filter(x=>!x.hidden).map(x=>x.name),...recs.map(r=>r.f).filter(Boolean),...(c?.f?[c.f]:[]),...(matchSourceOf(c)?[matchSourceOf(c)]:[])])],mf=select([['','請選擇信用卡來源'],...sources.map(x=>[x,x]),['__new__','＋ 建立同名扣款來源']],matchSourceOf(c));
 const debit=input('text',c?.f||'',{maxLength:24,placeholder:'例：薪轉銀行（選填）'}),suggestions=E('datalist');suggestions.id='card-debit-aliases';for(const v of sources){const o=E('option');o.value=v;suggestions.append(o)}debit.setAttribute('list',suggestions.id);
 const close=input('number',c?.close||15,{min:1,max:31}),payDay=input('number',c?(c.auto?c.debitDay||c.due:c.due):25,{min:1,max:31}),auto=input('checkbox');auto.checked=c?.auto??false;
 const fp=formField('雲朵付款方式',p),ff=formField('對帳用扣款來源（信用卡暱稱）',mf),help=E('div','card-quiet');
 function modeRender(){fp.hidden=mode.value==='source';ff.hidden=mode.value==='payment';fp.style.display=fp.hidden?'none':'grid';ff.style.display=ff.hidden?'none':'grid';help.textContent=mode.value==='source'?'同一張卡可透過 LINE Pay、台灣 Pay 或實體卡付款，只要來源相同即可配對。':mode.value==='both'?'只有付款方式與扣款來源都符合才配對。':'只依付款方式配對，可能漏掉經其他支付工具刷卡的紀錄。'}
 mode.onchange=modeRender;modeRender();
 box.append(formField('卡片暱稱（不用卡號）',name),formField('發卡銀行（選填）',bank),formField('對帳依據',mode),fp,ff,help,formField('帳單扣繳銀行帳戶暱稱（選填）',debit),suggestions,E('div','card-quiet','銀行帳戶僅為帳單扣款註記，不參與消費配對。'));
 const a=E('label','card-check');a.append(auto,E('span','','自動扣繳'));box.append(a);const grid=E('div','card-grid'),dateField=formField('每月'+dateLabel(auto.checked),payDay);grid.append(formField('每月結帳日',close),dateField);auto.onchange=()=>{dateField.firstChild.textContent='每月'+dateLabel(auto.checked)};box.append(grid);const msg=E('div','card-message');box.append(msg);
 box.append(makeBtn('儲存卡片',()=>{try{
  demand();const nm=name.value.trim(),kind=mode.value;if(!nm)throw Error('請填寫卡片暱稱。');
  if(!Number.isInteger(+close.value)||+close.value<1||+close.value>31||!Number.isInteger(+payDay.value)||+payDay.value<1||+payDay.value>31)throw Error('日期請輸入 1～31。');
  const method=kind==='source'?'':p.value==='__new__'?nm:p.value,matchF=kind==='payment'?'':mf.value==='__new__'?nm:mf.value;
  if(kind!=='source'&&!method||kind!=='payment'&&!matchF)throw Error('請選擇對帳依據所需的付款方式或扣款來源。');
  const v={id:c?.id||id(),name:nm,bank:bank.value.trim(),mode:kind,p:method,f:debit.value.trim()||null,matchF,matchSource:kind!=='payment',close:+close.value,due:+payDay.value,debitDay:auto.checked?+payDay.value:null,auto:auto.checked};
  if(data.cards.some(x=>x.id!==c?.id&&(x.name===nm||matchOverlap(x,v))))throw Error('卡片名稱或對帳條件重複。請選能區分卡片的扣款來源。');
  const n=clone(data);if(c)n.cards[n.cards.findIndex(x=>x.id===c.id)]=v;else n.cards.push(v);localSummary(n);
  for(const [key,selected,val] of [['p',p.value,method],['f',mf.value,matchF]])if(selected==='__new__'&&val&&!optionsFor(key).some(x=>x.name===val)){if(!confirm('新增一般記帳'+(key==='p'?'付款方式':'扣款來源')+'「'+val+'」？'))return;if(!storeOptions(key,[...optionsFor(key),{name:val,pin:false,hidden:false}]))throw Error('無法建立選項。')}
  store(n);manage();
 }catch(e){warn(msg,e)}}));body.append(box)
}

function monthDay(y,m,d){return new Date(y,m,Math.min(d,new Date(y,m+1,0).getDate()),12)}
function cycle(c){const n=new Date(),a=monthDay(n.getFullYear(),n.getMonth(),c.close),end=n>=a?a:monthDay(n.getFullYear(),n.getMonth()-1,c.close),prior=monthDay(end.getFullYear(),end.getMonth()-1,c.close);prior.setDate(prior.getDate()+1);const d=c.auto?(c.debitDay||c.due):c.due;let pay=monthDay(end.getFullYear(),end.getMonth(),d);if(pay<=end)pay=monthDay(end.getFullYear(),end.getMonth()+1,d);return [ymd(prior),ymd(end),c.auto?'':ymd(pay),c.auto?ymd(pay):'']}
function begin(cardId){if(!data.cards.length){manage();return}clear('開始信用卡對帳');viewMode='begin';let c=cardBy(cardId)||data.cards[0];const card=select(data.cards.map(x=>[x.id,x.name]),c.id),start=input('date'),end=input('date'),payDate=input('date'),source=select([['','未指定'],...optionsFor('f').filter(x=>!x.hidden).map(x=>[x.name,x.name])],c.f||''),cons=input('number','',{min:0,step:'.01',placeholder:'本期正向消費合計'}),due=input('number','',{min:0,step:'.01',placeholder:'應繳金額'}),reward=input('number','',{min:0,step:'.01',placeholder:'選填；實際折抵'});
 const dateField=formField(dateLabel(c.auto),payDate),gp=groupPicker(card);
 function defaults(){c=cardBy(card.value);const ds=cycle(c);[start.value,end.value]=ds;payDate.value=c.auto?ds[3]:ds[2];dateField.firstChild.textContent=dateLabel(c.auto);if(c.f&&!Array.from(source.options).some(o=>o.value===c.f)){const opt=E('option','',c.f);opt.value=c.f;source.append(opt)}source.value=c.f||''}defaults();card.onchange=()=>{defaults();gp.refresh()};
 const msg=E('div','card-message');body.append(makeBtn('返回帳單',home),formField('選擇要核對的信用卡',card),gp.holder);const dates=E('div','card-grid');dates.append(formField('帳單起日',start),formField('帳單迄日',end),formField('本期消費總額（不含折抵）',cons),formField('本期應繳金額',due),dateField,formField('本期回饋折抵（選填）',reward));body.append(dates,formField('本期帳單扣繳銀行（暱稱）',source),E('div','card-quiet','回饋只記本期實際折抵；帳單應繳可能含前期、分期或回饋，消費與應繳分開填。'),msg,makeBtn('下一步：匯入明細',()=>{try{demand();if(!start.value||!end.value||start.value>end.value||!payDate.value||num(cons.value)==null||num(cons.value)<0||num(due.value)==null||num(due.value)<0||reward.value!==''&&(num(reward.value)==null||num(reward.value)<0))throw Error('請確認日期及金額。');const selected=gp.cards(),spec=statementSpec(selected);if(overlappingStatement(spec,start.value,end.value,null,true))throw Error('這段期間已有包含相同卡片的其他帳單摘要。請先確認期別或刪除舊摘要（不刪支出），避免重複計算。');run={card:clone(c),cards:clone(selected),statement:spec,cardTags:{},start:start.value,end:end.value,auto:c.auto,dueDate:c.auto?'':payDate.value,debitDate:c.auto?payDate.value:'',source:source.value||null,consumption:num(cons.value),due:num(due.value),reward:num(reward.value)||0,rows:[],raw:'',ledger:stamp()};importView()}catch(e){warn(msg,e)}}))
}

function normalizedDate(s,start,end){
 s=s.trim().replace(/[年月]/g,'/').replace(/日/g,'').replace(/[-.]/g,'/');let a=s.split('/').map(Number),y,m,d;
 if(a.length===3){[y,m,d]=a;if(y<1911&&y>=100)y+=1911;if(y<100)y+=2000}
 else if(a.length===2){[m,d]=a;const base=new Date(end+'T12:00:00').getFullYear();const candidates=[base-1,base,base+1].map(y=>ymd(new Date(y,m-1,d,12)));const found=candidates.filter(t=>days(t,start)>=-50&&days(end,t)>=-50);if(found.length!==1)return null;y=Number(found[0].slice(0,4))}
 else return null;
 if(m<1||m>12||d<1||d>31||y<2000||y>2100)return null;
 const z=new Date(y,m-1,d,12);return z.getMonth()===m-1&&z.getDate()===d?ymd(z):null;
}
const dateRE=/^(\d{2,4}[\/\-.年]\d{1,2}[\/\-.月]\d{1,2}日?|\d{1,2}[\/\-.月]\d{1,2}日?)(?=\s|$)/;
const hanCompact=s=>String(s??'').normalize('NFKC').replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu,'$1').replace(/\s+/g,' ').trim();
const currencyCode='(?:USD|JPY|EUR|GBP|HKD|CNY|RMB|KRW|AUD|CAD|SGD|THB|MYR|PHP|VND|IDR|CHF|NZD|SEK|NOK|DKK|INR|AED|MOP|TWD|NTD)';
const foreignCode='(?:USD|JPY|EUR|GBP|HKD|CNY|RMB|KRW|AUD|CAD|SGD|THB|MYR|PHP|VND|IDR|CHF|NZD|SEK|NOK|DKK|INR|AED|MOP)';
const amountNumber='(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?';
const localAmountRE=new RegExp('(?:\\s|^)(?:(?:NT\\$|TWD|NTD|新臺幣|新台幣|\\$)\\s*)?((?:[+-]\\s*)?'+amountNumber+'|\\(\\s*'+amountNumber+'\\s*\\))\\s*(?:元)?$','i');
const fPairBefore=new RegExp('(?:\\s|^)('+foreignCode+')\\s+('+amountNumber+')$','i'),fPairAfter=new RegExp('(?:\\s|^)('+amountNumber+')\\s+('+foreignCode+')$','i'),fOnly=new RegExp('(?:\\s|^)'+foreignCode+'$','i');
const layoutTail=new RegExp('(?:\\s|^)(?:[*＊]{2,})?(\\d{4})\\s+('+currencyCode+')\\s+\\d{2,4}[\\/.-]\\d{1,2}[\\/.-]\\d{1,2}\\s+('+amountNumber+')$','i');
const feeTail=new RegExp('^(.*?(?:跨國交易手續費|國外交易手續費|國外交易服務費|海外交易手續費|海外刷卡手續費|跨境交易手續費|國際交易手續費))\\s*([A-Z]{3})\\s*\\$?\\s*('+amountNumber+')$','i');
function parseRows(text,start,end){
 const out=[];for(const raw of text.split(/\r?\n/)){
  let line=raw.normalize('NFKC').replace(/\s*\|\s*/g,' ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/g,'').trim().replace(/\s+/g,' ').replace(/(\d)\s*([/年月])\s*(?=\d)/g,'$1$2').replace(/(\d)\s*,\s*(?=\d{3}(?:\D|$))/g,'$1,').replace(/[−–]/g,'-').replace(/(^|[\s$])[—‐‑﹣－](?=\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*元?$)/g,'$1-');
  const d=line.match(dateRE);if(!d)continue;
  const date=normalizedDate(d[1],start,end);if(!date||days(date,start)<-60||days(date,end)>30)continue;
  line=line.slice(d[0].length).trim().replace(/^[“”"'|]+\s*(?=\d)/,'');const date2=line.match(dateRE);if(date2)line=line.slice(date2[0].length).trim();
  const match=line.match(localAmountRE);if(!match)continue;let merchant=line.slice(0,match.index).trim(),a=Number(match[1].replace(/[\s,]/g,'').replace(/\((.*)\)/,'-$1')),currency='',foreignAmount=null,refCode='',refAmount=null,cardTag='';
  // Never assume a single amount labelled foreign currency is TWD.
  const earlyFee=hanCompact(merchant).replace(/^[“”"'|]+\s*/,'').match(feeTail),full=merchant.match(layoutTail),fb=merchant.match(fPairBefore),fa=merchant.match(fPairAfter);
  if(earlyFee){merchant=earlyFee[1];refCode=earlyFee[2].toUpperCase();refAmount=Number(earlyFee[3].replace(/,/g,''))}
  else if(full){cardTag=full[1];const c=full[2].toUpperCase();if(c!=='TWD'&&c!=='NTD'){currency=c;foreignAmount=Number(full[3].replace(/,/g,''))}merchant=merchant.slice(0,full.index).trim()}
  else if(fb||fa){const f=fb||fa;currency=(fb?f[1]:f[2]).toUpperCase();foreignAmount=Number((fb?f[2]:f[1]).replace(/,/g,''));merchant=merchant.slice(0,f.index).trim()}
  else if(fOnly.test(merchant))continue;
  if(/\d,\s*$/.test(merchant))continue;
  merchant=hanCompact(merchant).replace(/^[“”"'|]+\s*/,'');
  const fee=merchant.match(feeTail);if(!refCode&&fee){merchant=fee[1].trim();refCode=fee[2].toUpperCase();refAmount=Number(fee[3].replace(/,/g,''))}
  if(!merchant||!Number.isFinite(a)||a===0||Math.abs(a)>100000000)continue;
  const other=a<0||/繳款|前期|上期|回饋|紅利|折抵|退款|退刷|調整|應繳|總額|小計/.test(merchant);
  out.push({id:id(),date,merchant:merchant.slice(0,100),amount:round(a),kind:other?'other':'expense',currency,foreignAmount,refCode,refAmount,cardTag,decision:null});
 }
 return out;
}
async function ocr(image,token,status){
 guard(token);if(!ocrWorker){
  if(!window.Tesseract){await new Promise((res,rej)=>{const s=E('script');s.src=url('card-ocr.js');s.onload=res;s.onerror=()=>rej(Error('本機辨識元件未載入，請確認 App 已完整下載。'));document.head.append(s)})}
  guard(token);const worker=await Tesseract.createWorker('chi_tra+eng',1,{workerPath:url('card-ocr-worker.js'),corePath:url('card-ocr-core.wasm.js'),langPath:BASE.href,workerBlobURL:false,cacheMethod:'none',logger:m=>{if(token===serial&&sameScope())status.textContent='手機辨識中… '+Math.round((m.progress||0)*100)+'%'}});
  try{guard(token)}catch(e){await worker.terminate();throw e}ocrWorker=worker;
 }
 let bmp=null,prepared=null,source=image;
 try{
  if(typeof createImageBitmap==='function'){try{bmp=await createImageBitmap(image);guard(token);const w=bmp.width,h=bmp.height,scale=Math.min(3,Math.max(1,1700/w),3200/Math.max(w,h),Math.sqrt(7000000/(w*h)));prepared=E('canvas');prepared.width=Math.max(1,Math.round(w*scale));prepared.height=Math.max(1,Math.round(h*scale));const c=prepared.getContext('2d');c.fillStyle='white';c.fillRect(0,0,prepared.width,prepared.height);c.imageSmoothingQuality='high';c.filter='grayscale(1) contrast(1.15)';c.drawImage(bmp,0,0,prepared.width,prepared.height);source=prepared}catch(e){guard(token);source=image}}
  let best='',bestScore=-1;
  const first=bmp&&bmp.width>=1000&&bmp.width<=2600?image:source,second=first===image?source:image;for(const [src,mode] of [[first,'6'],[second,'6'],[source,'3'],[source,'11']]){
   if(bestScore>=1000)break;
   guard(token);await ocrWorker.setParameters({tessedit_pageseg_mode:mode});const blob=src instanceof Blob?src:src?.tagName==='CANVAS'?await new Promise((resolve,reject)=>src.toBlob(v=>v?resolve(v):reject(Error('無法讀取圖片。')),'image/png')):null;
   const payload=blob?new Uint8Array(await blob.arrayBuffer()):src;guard(token);
   const res=await ocrWorker.recognize(payload);guard(token);
   const value=res.data.text||'',count=parseRows(value,run.start,run.end).length,score=count*1000+(res.data.confidence||0);
   if(score>bestScore){best=value;bestScore=score}
   if(count>0&&mode==='6')break;
  }return best;
 }finally{if(bmp)bmp.close();if(prepared)prepared.width=prepared.height=1}
}
let resPromise;
const resources=()=>resPromise||(resPromise=fetch(url('card-pdf-resources.json'),{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('本機 PDF 資源未下載。');return r.json()}));
function bytes(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
async function pdfText(file,token,status){
 const pdfjs=await import(url('card-pdf.mjs'));guard(token);pdfjs.GlobalWorkerOptions.workerSrc=url('card-pdf-worker.mjs');
 class CMapFactory{async fetch({name}){const obj=await resources(),v=obj.cmaps[name+'.bcmap'];if(!v)throw Error('不支援此 PDF 字碼表');return {cMapData:bytes(v),compressionType:1}}}
 class FontFactory{async fetch({filename}){const obj=await resources(),v=obj.standard_fonts[filename];if(!v)throw Error('不支援此 PDF 字型');return bytes(v)}}
 const buffer=new Uint8Array(await file.arrayBuffer());guard(token);
 const task=pdfjs.getDocument({data:buffer,isEvalSupported:false,disableAutoFetch:true,disableStream:true,disableRange:true,useWorkerFetch:false,cMapPacked:true,CMapReaderFactory:CMapFactory,StandardFontDataFactory:FontFactory,useSystemFonts:true});
 pdfTask=task;task.onPassword=(update,reason)=>{
  if(token!==serial||!sameScope())return;const box=E('div','card-box'),inp=input('password','',{placeholder:'帳單 PDF 密碼',autocomplete:'off'}),msg=E('div','card-quiet',reason===2?'密碼不正確，請再試一次。':'這份 PDF 已加密，密碼只在本機使用。');
  const cancel=()=>{inp.value='';box.remove();task.destroy().catch(()=>{});passwordPending=null};
  passwordPending={cancel};box.append(msg,inp,makeBtn('解鎖',()=>{const pw=inp.value;inp.value='';box.remove();passwordPending=null;update(pw)}),makeBtn('取消這份 PDF',cancel));status.after(box);inp.focus();
 };
 try{const pdf=await task.promise;guard(token);if(pdf.numPages>30)throw Error('這份帳單超過 30 頁，請先選擇所需頁面。');let all=[];
  for(let i=1;i<=pdf.numPages;i++){guard(token);status.textContent='本機讀取 PDF '+i+'／'+pdf.numPages+' 頁…';const pg=await pdf.getPage(i),content=await pg.getTextContent(),lines=[];
   for(const t of content.items){if(!t.str)continue;const x=t.transform[4],y=t.transform[5];let line=lines.find(l=>Math.abs(l.y-y)<2.5);if(!line){line={y,items:[]};lines.push(line)}line.items.push({x,s:t.str})}
   let txt=lines.sort((a,b)=>b.y-a.y).map(l=>l.items.sort((a,b)=>a.x-b.x).map(t=>t.s).join(' ')).join('\n');
   const usable=txt.replace(/[\u0000-\u001f\u007f\ufffd]/g,' ').replace(/\s/g,'');
   if(usable.length<30||usable.length<txt.replace(/\s/g,'').length*.6||(!parseRows(txt,run.start,run.end).length&&/\d{1,2}\s*[/月-]\s*\d{1,2}/.test(txt))){const orig=pg.getViewport({scale:1}),scale=Math.min(3,2800/Math.max(orig.width,orig.height)),viewport=pg.getViewport({scale}),canvas=E('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);try{await pg.render({canvasContext:canvas.getContext('2d'),viewport}).promise;const recognized=await ocr(canvas,token,status);if(parseRows(recognized,run.start,run.end).length||usable.length<30||usable.length<txt.replace(/\s/g,'').length*.6)txt=recognized}finally{canvas.width=canvas.height=1}}
   txt=txt.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/g,'').trim();
   if(!txt)txt='〔第 '+i+' 頁未能辨識文字；請改用清楚截圖或手動新增明細。〕';
   all.push(txt);pg.cleanup()
  }return all.join('\n')
 }finally{try{await task.destroy()}catch{}if(pdfTask===task)pdfTask=null;try{buffer.fill(0)}catch{}}
}
function importView(){clear('匯入帳單明細');viewMode='import';body.append(makeBtn('返回帳單',back),E('strong','',run.statement.name+' · '+rocDisplay(run.start)+' ～ '+rocDisplay(run.end)),E('div','card-quiet','選擇 PDF（可輸入密碼）或一張／多張截圖。檔案只在本次頁面記憶體，不會傳送。辨識可能有缺漏，請確認每列及消費總額。'));
 const picker=input('file','',{accept:'.pdf,application/pdf,image/*',multiple:true}),status=E('div','card-message');body.append(picker,status);
 const raw=E('textarea');raw.rows=5;raw.autocomplete='off';raw.spellcheck=false;raw.placeholder='亦可貼上帳單文字，或直接手動新增明細';raw.value=run.raw||'';
 body.append(formField('辨識文字（關閉即清除，可修正）',raw));
 const go=makeBtn('擷取明細／開始核對',()=>{if(reading)return;demand();run.raw=raw.value;run.rows=parseRows(raw.value,run.start,run.end);run.ledger=stamp();review()});body.append(go,makeBtn('不匯入，手動輸入明細',()=>{if(reading)return;run.rows=[];run.ledger=stamp();review()}));
 picker.onchange=async()=>{if(reading)return;const files=Array.from(picker.files||[]);if(!files.length)return;if(files.length>20){status.textContent='一次最多 20 個檔案。';picker.value='';return}const token=serial;reading=true;go.disabled=true;picker.disabled=true;
  try{let out=[];for(const file of files){guard(token);if(file.size>30*1024*1024)throw Error('單一檔案超過 30 MB，請分開處理。');const isPdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);if(!isPdf&&!file.type.startsWith('image/'))throw Error('僅支援 PDF 或圖片。');out.push(isPdf?await pdfText(file,token,status):await ocr(file,token,status))}guard(token);raw.value=[raw.value,...out].filter(Boolean).join('\n');run.raw=raw.value;status.textContent=parseRows(raw.value,run.start,run.end).length?'本機讀取完成，請先檢查辨識文字，再擷取明細。':'本機未找到可核對的消費列；請改用清楚截圖、修正文字或手動新增。';}
  catch(e){if(token===serial&&sameScope())warn(status,e)}finally{if(token===serial&&ocrWorker){await ocrWorker.terminate().catch(()=>{});ocrWorker=null}if(token===serial&&sameScope()){reading=false;go.disabled=false;picker.disabled=false;picker.value=''}}
 };
}
function priorLinkedIds(){return new Set(data.history.filter(h=>!(sameMembers(memberIds(h),run.statement.cardIds)&&h.start===run.start&&h.end===run.end)).flatMap(h=>(h.links||[]).map(x=>x.record)))}
function usedIds(except){return new Set(run.rows.filter(r=>r!==except&&r.decision?.record).map(r=>r.decision.record))}
function safeShort(value,max=80){return hanCompact(String(value??'').normalize('NFKC').replace(/https?:\/\/\S+|\S+@\S+/gi,'〔已遮蔽〕').replace(/(?:\d[\s.()\-–—／/]*){8,}/g,'〔已遮蔽〕').replace(/[\u0000-\u001f\u007f]/g,' ')).slice(0,max)}
function merchantSafe(value){return safeShort(value)||'未命名商店'}
function foreignText(currency,value){return currency&&value!=null?'原幣 '+currency+' '+window.cloudLedgerDisplayAmount(Number(value).toLocaleString('en-US',{maximumFractionDigits:2})):''}
function feeText(code,value){return code&&value!=null?'原交易參考 '+code+' '+window.cloudLedgerDisplayAmount(Number(value).toLocaleString('en-US',{maximumFractionDigits:2})):''}
function checkedFee(code,value){const c=String(code??'').trim().toUpperCase();if(!c&&(value==null||value===''))return {};if(!/^[A-Z]{3}$/.test(c)||value==null||value===''||!Number.isFinite(+value)||+value<=0||+value>1000000000)throw Error('請確認手續費參考資料，或留空。');return {refCode:c,refAmount:round(+value)}}
function checkedForeign(currency,value){const code=String(currency??'').trim().toUpperCase();if(!code&&(value==null||value===''))return {currency:'',foreignAmount:null};if(!new RegExp('^'+foreignCode+'$','i').test(code)||value==null||value===''||!Number.isFinite(+value)||+value<=0||+value>1000000000)throw Error('請確認原幣幣別及金額，或兩欄皆留空。');return {currency:code,foreignAmount:round(+value)}}
function rowMappedCard(row){return run.cards.find(c=>c.id===run.cardTags?.[row.cardTag])||null}
function rowCards(row){const c=rowMappedCard(row);return c?[c]:run.cards}
function candidates(row){const used=usedIds(row),prior=priorLinkedIds();return recs.filter(r=>!prior.has(r.id)&&!used.has(r.id)&&r.a>0&&(round(charged(r))===round(row.amount)&&(day(r.t)>=run.start&&day(r.t)<=run.end||Math.abs(days(day(r.t),row.date))<=7)||Math.abs(days(day(r.t),row.date))<=1&&Math.abs(charged(r)-row.amount)<=Math.max(10,Math.min(100,row.amount*.025)))).map(r=>({r,exact:round(charged(r))===round(row.amount),matches:matchingCards(r,rowCards(row)),correct:matchingCards(r,rowCards(row)).length>0,dist:Math.abs(days(day(r.t),row.date)),merchant:row.merchant&&String(r.n||'').includes(row.merchant.slice(0,6))})).sort((a,b)=>Number(b.exact)-Number(a.exact)||a.dist-b.dist||Number(b.correct)-Number(a.correct)||Number(b.merchant)-Number(a.merchant)).slice(0,10)}
function rowValid(r){return !!r.date&&Number.isFinite(r.amount)&&r.amount>0&&r.merchant.trim()}
function uniqueExact(row){if(run.cards.length>1&&!rowMappedCard(row))return null;if(row.currency||row.refCode||/海外|國外交易|跨境|跨國交易|國際交易/.test(row.merchant))return null;const all=candidates(row).filter(x=>x.exact&&x.correct&&x.dist===0);if(all.length!==1||all[0].matches.length!==1||matchingCards(all[0].r,data.cards).length!==1)return null;const same=run.rows.filter(x=>x.kind==='expense'&&x.date===row.date&&round(x.amount)===round(row.amount));return same.length===1?all[0]:null}
function resetReview(){run.ledger=stamp();for(const r of run.rows)r.decision=null;review()}
function review(){clear('核對信用卡明細');viewMode='review';const r=run,tot=round(r.rows.filter(x=>x.kind==='expense'&&x.amount>0).reduce((s,x)=>s+x.amount,0)),pending=r.rows.filter(x=>!x.decision).length;
 body.append(makeBtn('返回帳單',back),E('strong','',r.statement.name+' · '+rocDisplay(r.start)+' ～ '+rocDisplay(r.end)),E('div','card-box','帳單消費 '+amount(r.consumption)+'｜擷取合計 '+amount(tot)+'｜差額 '+amount(round(tot-r.consumption))+'｜待核 '+pending+' 筆'));
 if(r.cards.length>1){const tags=[...new Set(r.rows.map(x=>x.cardTag).filter(Boolean))];if(tags.length){const mapBox=E('details','card-collapse'),caption=E('summary','','本次分卡辨識（不保存末碼）');mapBox.append(caption,E('div','card-quiet','帳單上的末碼只在本次手機記憶體，用來選對卡片；不保存、不同步。沒有末碼或尚未指定的交易請逐筆確認。'));mapBox.open=tags.some(t=>!r.cardTags[t]);for(const t of tags){const sel=select([['','尚未指定'],...r.cards.map(c=>[c.id,c.name])],r.cardTags[t]||'');sel.onchange=()=>{r.cardTags[t]=sel.value;for(const x of r.rows)if(x.cardTag===t)x.decision=null;review()};mapBox.append(formField('帳單末碼 '+(window.cloudLedgerPrivacyOn?.()?'****':t),sel))}body.append(mapBox)}else body.append(E('div','card-quiet','合併帳單未辨識到可分卡的欄位，請逐筆確認卡片，避免錯配。'))}
 if(stamp()!==r.ledger)body.append(E('div','card-warn card-box','雲朵帳本有變動，請重新比對。'),makeBtn('重新比對（保留帳單列）',resetReview));
 const a=E('div','card-line');a.append(makeBtn('＋ 手動新增一列',()=>{r.rows.push({id:id(),date:r.end,merchant:'',amount:0,kind:'expense',decision:null});review()}),makeBtn('一鍵確認精準配對',()=>{for(const x of r.rows){if(x.decision||x.kind!=='expense'||!rowValid(x))continue;const y=uniqueExact(x);if(y)x.decision={type:'match',record:y.r.id,cardId:y.matches[0].id}}review()}));body.append(a,E('div','card-quiet','精準配對確認唯一符合日期、金額與指定卡片的紀錄；合併帳單需先指認卡片，海外交易留待你核對。'));
 if(r.raw){const details=E('details'),sum=E('summary','','查看原始辨識文字（僅本次）'),pre=E('pre','card-quiet',r.raw);pre.style.whiteSpace='pre-wrap';details.append(sum,pre);body.append(details)}
 const list=E('div','card-rows');for(const row of r.rows){
 if(row.decision){
  const box=E('div','card-box card-ok'),d=row.decision,header=E('div','card-line');
  header.append(E('strong','',rocDisplay(row.date)+' · '+amount(row.amount)),makeBtn('取消確認',()=>{row.decision=null;review()}));
  box.append(header,E('div','card-quiet',row.merchant+' · '+(d.type==='match'?'已確認配對':d.type==='correct'?'待確認更正對帳來源':d.type==='add'?'待新增支出':d.type==='external'?'已記在其他帳本':'已確認非消費')+(row.currency&&row.foreignAmount!=null?' · '+foreignText(row.currency,row.foreignAmount):'')+(row.refCode&&row.refAmount!=null?' · '+feeText(row.refCode,row.refAmount):'')+(d.cardId?' · '+(cardBy(d.cardId)?.name||'信用卡'):'')+(d.type==='external'&&d.note?' · '+d.note:'')));
  list.append(box);continue
 }
 const box=E('div','card-box'),line=E('div','card-grid'),dt=input('date',row.date),am=input('number',row.amount,{step:'.01'}),merchant=input('text',row.merchant,{maxLength:100,placeholder:'店家／說明'}),kind=select([['expense','消費（計入合計）'],['other','非生活消費／折抵'] ],row.kind);
 function changed(){row.date=dt.value;row.amount=num(am.value)??0;row.merchant=merchant.value.trim();row.kind=kind.value;row.decision=null;review()}
 for(const e of [dt,am,merchant,kind])e.onchange=changed;
 line.append(formField('消費日期',dt),formField('帳單折合台幣',am));box.append(line,formField('商店名稱（確認後留入信用卡明細）',merchant),formField('種類',kind));
 const fx=E('details'),fxsum=E('summary','card-quiet',row.currency?'原幣資料 · '+foreignText(row.currency,row.foreignAmount):'原幣資料（海外交易時填寫）'),fxgrid=E('div','card-grid'),curr=input('text',row.currency||'',{placeholder:'例 JPY',maxLength:3}),orig=input('number',row.foreignAmount??'',{min:0,step:'.01'});fxgrid.append(formField('原幣幣別',curr),formField('原幣金額',orig));fx.append(fxsum,fxgrid);fx.open=!!row.currency;
 function fxChange(){row.currency=curr.value.trim().toUpperCase();row.foreignAmount=orig.value===''?null:num(orig.value);fxsum.textContent=row.currency?'原幣資料 · '+foreignText(row.currency,row.foreignAmount):'原幣資料（海外交易時填寫）'}curr.oninput=orig.oninput=fxChange;box.append(fx);
 if(row.refCode){const ref=E('details'),refLabel=E('summary','card-quiet',feeText(row.refCode,row.refAmount)),rg=E('div','card-grid'),rc=input('text',row.refCode,{maxLength:3}),ra=input('number',row.refAmount,{min:0,step:'.01'});rg.append(formField('銀行交易參考代碼',rc),formField('原交易參考金額',ra));ref.append(refLabel,rg,E('div','card-quiet','此為銀行手續費說明中的參考金額，不是另一筆刷卡金額，不參與加總。'));rc.oninput=ra.oninput=()=>{row.refCode=rc.value.trim().toUpperCase();row.refAmount=ra.value===''?null:num(ra.value);refLabel.textContent=feeText(row.refCode,row.refAmount)||'原交易參考'};box.append(ref)}
 if(row.decision){const d=row.decision;box.append(E('div','card-box card-ok',d.type==='match'?'已確認配對':d.type==='correct'?'待確認更正對帳來源':d.type==='add'?'待新增支出':'已確認非消費'),makeBtn('取消確認',()=>{row.decision=null;review()}))}
 else if(row.kind==='other'){box.append(makeBtn('確認不列入生活支出',()=>{row.decision={type:'exclude'};review()}))}
 else if(rowValid(row)){
  const target=select([['','請選擇卡片'],...r.cards.map(c=>[c.id,c.name])],r.cards.length===1?r.cards[0].id:rowMappedCard(row)?.id||'');
  const chooseTarget=()=>r.cards.find(c=>c.id===target.value);
  if(r.cards.length>1)box.append(formField('這筆消費屬於哪張卡（需要時選擇）',target));
  const cand=candidates(row);
  if(cand.length){box.append(E('div','card-quiet','相似紀錄（同區間同額／日期相近；不同付款方式也會顯示）：'));
   for(const x of cand){const z=x.r,t=E('div','card-line');t.append(E('span','',rocDisplay(day(z.t))+' '+amount(charged(z))+(charged(z)!==z.a?'（個人 '+amount(z.a)+'）':'')+' · '+(z.p||'未填付款方式')+' · '+(z.f||'未填來源')+' · '+(z.s||CATS[z.c][0])+(z.n?' · '+z.n.slice(0,30):'')));
    if(x.exact)t.append(makeBtn(x.matches.length===1?'確認同一筆 · '+x.matches[0].name:x.matches.length>1?'確認並指定卡片':'確認記錯卡，改為選定卡',()=>{const c=(r.cards.length>1&&chooseTarget())||(x.matches.length===1?x.matches[0]:chooseTarget());if(!c){alert('請先選擇這筆消費的信用卡。');return}row.decision={type:onCard(z,c)?'match':'correct',record:z.id,cardId:c.id};review()}));else t.append(E('span','card-quiet','金額不同，請手動核對'));box.append(t)
   }
  }else box.append(E('div','card-quiet','沒找到相同或相似金額。'));
  const shared=E('details'),sharedTitle=E('summary','','代刷分攤：連結自己的支出');shared.append(sharedTitle,E('div','card-quiet','找不到同額紀錄時，選擇同張卡、日期相近且金額較小的個人支出。確認後將本筆帳單總額補到原紀錄，不新增朋友的支出。'));
  const unavailable=priorLinkedIds(),taken=usedIds(row),small=recs.filter(x=>!unavailable.has(x.id)&&!taken.has(x.id)&&x.a>0&&x.a<row.amount&&Math.abs(days(day(x.t),row.date))<=3&&matchingCards(x,rowCards(row)).length>0&&savedSplit(x.id)==null).sort((a,b)=>Math.abs(days(day(a.t),row.date))-Math.abs(days(day(b.t),row.date))).slice(0,30);
  for(const z of small){const line=E('div','card-line'),matches=matchingCards(z,rowCards(row));line.append(E('span','',rocDisplay(day(z.t))+' 個人 '+amount(z.a)+' · '+(z.p||'')+' · '+(z.f||'')+' · '+(z.n||z.s||CATS[z.c][0])),makeBtn('確認代刷分攤',()=>{const c=chooseTarget()||(matches.length===1?matches[0]:null);if(!c||!onCard(z,c)){alert('請選擇這筆個人支出對應的卡片。');return}row.decision={type:'match',record:z.id,cardId:c.id,splitAdd:true};review()}));shared.append(line)}
  if(!small.length)shared.append(E('div','card-quiet','沒有合適的較小金額紀錄。可以從漏記功能只新增自己的部分。'));box.append(shared);
  const cat=select(CATS.map((x,i)=>[String(i),x[0]]),'5'),note=input('text','',{maxLength:300,placeholder:'選填（不自動儲存原帳單店名）'});
  const sub=select([['','不填'],...optionsFor('5').filter(x=>!x.hidden).map(x=>[x.name,x.name])],'');cat.onchange=()=>{sub.replaceChildren(...[E('option','','不填'),...optionsFor(cat.value).filter(x=>!x.hidden).map(x=>{const o=E('option','',x.name);o.value=x.name;return o})]);sub.options[0].value='';sub.value=''};
  const addBox=E('details'),summ=E('summary','','確實漏記：新增一筆生活支出'),own=input('number',row.amount,{min:.01,max:row.amount,step:'.01'}),pchoice=select([['','不確定（先不填）'],...Array.from(new Set([...optionsFor('p').filter(x=>!x.hidden).map(x=>x.name),...recs.map(r=>r.p).filter(Boolean)])).map(x=>[x,x])],'');
  const pField=formField('原付款方式（選填）',pchoice);function updatePField(){const c=chooseTarget();pField.hidden=!!c&&hasP(c);pField.style.display=pField.hidden?'none':'grid'}target.onchange=updatePField;updatePField();addBox.append(summ,formField('我的支出（代刷時可改小）',own),formField('大分類',cat),formField('細項',sub),formField('備註（選填）',note),pField,makeBtn('確認是漏記',()=>{const c=chooseTarget();if(!c){alert('請先選擇這筆消費的信用卡。');return}const personal=num(own.value);if(personal==null||personal<=0||personal>row.amount){alert('自己的支出應大於 0 且不超過刷卡總額。');return}row.decision={type:'add',cardId:c.id,cat:+cat.value,sub:sub.value||null,note:note.value.trim(),pay:pchoice.value||null,personal,splitAdd:personal<row.amount};review()}));box.append(addBox);
  const ext=E('details'),extSummary=E('summary','','已記在其他帳本／僅留信用卡紀錄'),extNote=input('text','',{maxLength:60,placeholder:'例：旅程空間・日本旅行（選填）'});
  ext.append(extSummary,formField('其他帳本備註（選填）',extNote),E('div','card-quiet','仍計入帳單消費總額，不新增雲朵生活支出。'),makeBtn('確認僅留信用卡紀錄',()=>{try{checkedForeign(row.currency,row.foreignAmount);row.decision={type:'external',cardId:chooseTarget()?.id||'',note:safeShort(extNote.value,60)};review()}catch(e){alert(e.message)}}));box.append(ext);
 }
 box.append(makeBtn('移除辨識錯誤列',()=>{if(!confirm('移除這列帳單辨識結果？不會變更雲朵支出。'))return;r.rows=r.rows.filter(x=>x!==row);review()}));list.append(box)
 }body.append(list);
 const matched=usedIds(null),extras=recs.filter(x=>matchingCards(x,r.cards).length&&day(x.t)>=r.start&&day(x.t)<=r.end&&!matched.has(x.id));
 if(extras.length){const ds=E('details'),su=E('summary','', '雲朵本卡期間內尚未配到的 '+extras.length+' 筆（可能跨結帳日）');ds.append(su);for(const x of extras)ds.append(E('div','card-quiet',rocDisplay(day(x.t))+' '+amount(x.a)+' '+(x.n||x.s||CATS[x.c][0])));body.append(ds)}
 const check=input('checkbox'),lab=E('label','card-check');lab.append(check,E('span','','我已逐項確認原帳單，沒有漏辨識的消費；尚未配到的紀錄也已核對（如跨結帳日）。'));body.append(lab);
 const msg=E('div','card-message');body.append(msg);
 const done=makeBtn('確認對帳及保存本機摘要',()=>{try{apply(check.checked)}catch(e){warn(msg,e)}});done.disabled=(!r.rows.length&&r.consumption!==0)||pending>0||tot!==r.consumption||stamp()!==r.ledger;body.append(done);
 body.append(E('div','card-quiet','僅已確認漏記或更正的普通支出會寫入現有帳本；若已開啟雲端同步，這些普通記帳資料會照原設定同步。原始帳單不會同步；僅另外同意後同步摘要、已核對的商店、日期、金額、支出連結及選填的其他帳本備註。'))
}
function apply(checked){
 demand();const r=run;if(!checked)throw Error('請確認已逐項核對原帳單。');
 if(stamp()!==r.ledger)throw Error('帳本已變更，請重新比對。');
 const rows=r.rows;if((!rows.length&&r.consumption!==0)||rows.some(x=>!x.decision||x.kind==='expense'&&!rowValid(x))||round(rows.filter(x=>x.kind==='expense').reduce((s,x)=>s+x.amount,0))!==r.consumption)throw Error('仍有未確認或金額不符的帳單列。');
 const prior=priorLinkedIds(),ids=new Set(),adds=rows.filter(x=>x.decision.type==='add'),fixes=rows.filter(x=>x.decision.type==='correct');for(const x of rows.filter(x=>x.kind==='expense')){checkedForeign(x.currency,x.foreignAmount);checkedFee(x.refCode,x.refAmount)}
 if(overlappingStatement(r.statement,r.start,r.end,null,true))throw Error('已有重疊的帳單摘要，請先核對。');
 const chosen=x=>r.cards.find(c=>c.id===x.decision.cardId);
 for(const x of rows){if(x.kind==='expense'&&x.decision.type!=='external'&&!chosen(x))throw Error('仍有未選擇信用卡的消費。');if(x.decision.record){const z=recOf(x.decision.record);if(!z||prior.has(z.id)||ids.has(z.id)||(!x.decision.splitAdd&&round(charged(z))!==round(x.amount)||x.decision.splitAdd&&(!(z.a>0&&z.a<x.amount)||savedSplit(z.id)!=null&&round(savedSplit(z.id))!==round(x.amount)))||(x.decision.type==='match'&&!onCard(z,chosen(x))))throw Error('配對已變更或重複。');ids.add(z.id)}}
 if(!confirm('保存本期帳單及已核對的商店名稱、消費日期、金額和支出連結？新增 '+adds.length+' 筆；更正卡片對帳依據 '+fixes.length+' 筆；其他已記支出不重複加入。'))return;
 const before=clone(recs);
 try{
  for(const x of fixes){const z=recOf(x.decision.record);applyCardFields(z,chosen(x))}
  for(const x of adds){const d=x.decision,newRec=applyCardFields({id:newLedgerId(),a:d.personal??x.amount,c:d.cat,t:localDay(x.date),s:d.sub,p:d.pay||null,f:null,n:d.note||''},chosen(x));recs.push(newRec);x.newId=newRec.id}
  if((adds.length||fixes.length)&&!save())throw Error('帳本儲存未成功，未完成對帳。');
 }catch(e){recs=before;throw e}
 // Even if local summary storage is full, never write the same expenses twice.
 for(const x of adds)x.decision={type:'match',record:x.newId,cardId:x.decision.cardId,splitAdd:x.decision.splitAdd};for(const x of fixes)x.decision={type:'match',record:x.decision.record,cardId:x.decision.cardId,splitAdd:x.decision.splitAdd};
 r.ledger=stamp();render();if(!$('sheet').hidden)drawSheet();
 const links=rows.filter(x=>x.kind==='expense').map(x=>{const fx=checkedForeign(x.currency,x.foreignAmount),c=chosen(x),common={cardId:c?.id||'',cardName:c?.name||'',payment:c&&hasP(c)?c.p:'',matchF:c&&hasF(c)?matchSourceOf(c):'',date:x.date,merchant:merchantSafe(x.merchant),amount:x.amount,...(fx.currency?fx:{}),...checkedFee(x.refCode,x.refAmount)};return x.decision.type==='external'?{...common,record:null,external:true,note:safeShort(x.decision.note,60)}:{...common,record:x.decision.record,ledgerDate:day(recOf(x.decision.record).t),...(recOf(x.decision.record).a!==x.amount?{personalAmount:recOf(x.decision.record).a}:{})}});
 const next=clone(data),old=next.history.find(h=>sameMembers(memberIds(h),r.statement.cardIds)&&h.start===r.start&&h.end===r.end),v={id:old?.id||id(),...r.statement,start:r.start,end:r.end,auto:r.auto,dueDate:r.dueDate,debitDate:r.debitDate,source:r.source,consumption:r.consumption,due:r.due,reward:r.reward,count:links.length,complete:true,paid:old?.paid||false,saved:Date.now(),links,payment:r.cards.length===1&&hasP(r.card)?r.card.p:'',matchF:r.cards.length===1&&hasF(r.card)?matchSourceOf(r.card):''};
 if(old)next.history[next.history.indexOf(old)]=v;else next.history.push(v);for(const x of rows)if(x.kind==='expense'&&x.decision.splitAdd&&x.decision.record)next.splits=upsertSplit(next.splits,x.decision.record,x.amount);
 try{store(next)}catch(e){review();alert('已確認的普通支出已保存，但摘要儲存失敗。可再按保存摘要，不會重複入帳。');return}
 overviewMonth=monthOf(v);expandedMonths.add(overviewMonth);run=null;home()
}
/* Card metadata sync is independent of ordinary ledger and source document data. */
const syncPrefix='cloud-ledger-card-sync-optin-v4:',basePrefix='cloud-ledger-card-sync-base:';
const currentUid=()=>window.cloudLedgerIncomeScope?.()||null;
const syncStatus=new Map(),conflicts=new Map();let syncTimer=0,syncBusy=false,overviewMonth=ymd(new Date()).slice(0,7);
const cloudEnabled=uid=>!!uid&&localStorage.getItem(syncPrefix+uid)==='yes';
window.cloudLedgerCardCloudOptIn=uid=>currentUid()===uid&&cloudEnabled(uid);
function validDate(s,optional=false){return optional&&(!s)?'':typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&ymd(new Date(s+'T12:00:00'))===s?s:(()=>{throw Error('帳單日期格式不正確。')})()}
function localSummary(raw){
 if(!raw||!Array.isArray(raw.cards)||!Array.isArray(raw.history)||raw.cards.length>100||raw.history.length>3000)throw Error('信用卡摘要格式不正確。');
 // No arbitrary properties are copied; raw rows, filenames, passwords and statement text cannot enter this object.
 const str=(x,max=24,allowEmpty=true)=>{if((x==null||x==='')&&allowEmpty)return '';if(typeof x!=='string'||!x.trim()||x.length>max)throw Error('信用卡註記格式不正確。');return x.trim()};
 const alias=x=>{const a=str(x);if(/(?:\d[\s.()\-–—／/]*){8,}/.test(a))throw Error('卡片或扣款暱稱不得填入完整卡號或銀行帳號；請改用簡短註記。');return a};
 const ident=x=>{if(typeof x!=='string'||!/^[A-Za-z0-9_.-]{1,100}$/.test(x))throw Error('信用卡識別格式錯誤。');return x};
 const n=(x,min,max,integer=false)=>{if(!Number.isFinite(x)||x<min||x>max||(integer&&!Number.isInteger(x)))throw Error('信用卡金額或日期設定格式不正確。');return x};
 const cards=raw.cards.map(c=>({id:ident(c.id),name:alias(c.name),bank:alias(c.bank),mode:modeOf(c),p:hasP(c)?alias(c.p):'',f:alias(c.f)||null,matchF:hasF(c)?alias(matchSourceOf(c)):'',matchSource:hasF(c),close:n(c.close,1,31,true),due:n(c.due,1,31,true),debitDay:c.debitDay==null?null:n(c.debitDay,1,31,true),auto:c.auto===true}));
 if(cards.some(c=>!c.name||hasP(c)&&!c.p||hasF(c)&&!c.matchF)||new Set(cards.map(c=>c.id)).size!==cards.length)throw Error('信用卡設定無效或重複。');
 const history=raw.history.map(h=>{
  const cardIds=memberIds(h).map(ident);if(!cardIds.length||cardIds.length>100||new Set(cardIds).size!==cardIds.length)throw Error('合併帳單卡片格式無效。');
  const cardNames=(Array.isArray(h.cardNames)&&h.cardNames.length?h.cardNames:cardIds.map(id=>({id,name:cardIds.length===1?h.name:(cards.find(c=>c.id===id)?.name||h.name)}))).map(x=>({id:ident(x.id),name:alias(x.name)}));
  if(cardNames.length!==cardIds.length||cardNames.some(x=>!cardIds.includes(x.id))||new Set(cardNames.map(x=>x.id)).size!==cardNames.length)throw Error('帳單卡片名稱格式無效。');
  const links=h.links==null?null:(()=>{if(!Array.isArray(h.links)||h.links.length>3000)throw Error('信用卡核對明細格式無效。');const a=h.links.map(l=>{const fx=checkedForeign(l.currency,l.foreignAmount),c={cardId:l.cardId?ident(l.cardId):cardIds.length===1?cardIds[0]:'',cardName:alias(l.cardName??(cardIds.length===1?h.name:'')),payment:alias(l.payment??h.payment),matchF:alias(l.matchF??h.matchF),date:validDate(l.date),merchant:merchantSafe(l.merchant),amount:n(l.amount,0.01,1000000000),...(fx.currency?fx:{}),...checkedFee(l.refCode,l.refAmount)};if(c.cardId&&!cardIds.includes(c.cardId))throw Error('核對明細卡片不屬於該期帳單。');if(l.external===true&&l.record===null)return {...c,record:null,external:true,note:safeShort(l.note,60)};return {...c,record:n(l.record,1,Number.MAX_SAFE_INTEGER,true),ledgerDate:validDate(l.ledgerDate),...(l.personalAmount!=null?{personalAmount:n(l.personalAmount,.01,c.amount)}:{})}});const ids=a.filter(x=>x.record!==null).map(x=>x.record);if(new Set(ids).size!==ids.length)throw Error('核對明細連結重複。');return a})();
  const v={id:ident(h.id),cardId:ident(h.cardId),cardIds,cardNames,name:alias(h.name),start:validDate(h.start),end:validDate(h.end),auto:typeof h.auto==='boolean'?h.auto:!!h.debitDate,dueDate:validDate(h.dueDate,true),debitDate:validDate(h.debitDate,true),source:alias(h.source)||null,consumption:n(h.consumption,0,1000000000),due:n(h.due,0,1000000000),reward:n(h.reward??0,0,1000000000),count:n(h.count??0,0,1000000,true),complete:h.complete===true,paid:h.paid===true,saved:n(h.saved,0,9e15,true),links,payment:alias(h.payment),matchF:alias(h.matchF)};
  if(v.complete&&links&&(links.length!==v.count||round(links.reduce((s,x)=>s+x.amount,0))!==v.consumption))throw Error('核對明細金額與摘要不符。');return v;
 });
 if(history.some(h=>!h.name||h.start>h.end)||new Set(history.map(h=>h.id)).size!==history.length)throw Error('帳單摘要無效或重複。');
 const src=raw.splits??[];if(!Array.isArray(src)||src.length>10000)throw Error('代刷分攤資料格式無效。');const splits=src.map(x=>({record:n(x.record,1,Number.MAX_SAFE_INTEGER,true),total:n(x.total,.01,1000000000)})).sort((a,b)=>a.record-b.record);if(new Set(splits.map(x=>x.record)).size!==splits.length)throw Error('代刷分攤資料重複。');
 return {cards,history,splits};
}
window.cloudLedgerCardNormalizeSummary=localSummary;
const signature=v=>JSON.stringify(v);
function readCloudLocal(uid){const raw=localStorage.getItem('cloud-ledger-card-local-v1:'+uid);return localSummary(raw?JSON.parse(raw):blank())}
function readCloudBase(uid){const raw=localStorage.getItem(basePrefix+uid);if(!raw)return null;const b=JSON.parse(raw);if(!Number.isSafeInteger(b.rev)||b.rev<1)throw Error('摘要同步版本格式不正確。');return {rev:b.rev,data:localSummary(b.data)}}
const emptySummary=d=>!d.cards.length&&!d.history.length&&!d.splits.length;
function decideCardSync(local,base,remote){
 if(base&&(!remote||remote.rev<base.rev))return 'missing';
 if(remote&&signature(remote.data)===signature(local))return 'mark';
 const dirty=base?signature(local)!==signature(base.data):!emptySummary(local);
 const changed=!!remote&&(!base||remote.rev!==base.rev);
 if(changed)return dirty?'conflict':'pull';
 return dirty?'push':remote?'mark':'empty';
}
window.cloudLedgerCardSyncDecision=decideCardSync;
function saveCloudLocal(uid,remote,replace){
 const k='cloud-ledger-card-local-v1:'+uid,m=basePrefix+uid,prev=localStorage.getItem(k),prior=localStorage.getItem(m);try{
 if(replace)localStorage.setItem(k,signature(remote.data));
 localStorage.setItem(m,signature(remote));
 }catch(e){try{if(prev==null)localStorage.removeItem(k);else localStorage.setItem(k,prev);if(prior==null)localStorage.removeItem(m);else localStorage.setItem(m,prior)}catch{}throw e}
 if(replace&&dialog.open&&scope===key()&&viewMode==='home'){data=read();home()}
}
function syncNotice(uid,msg,refresh=true){syncStatus.set(uid,msg);if(refresh&&dialog.open&&scope===key()&&viewMode==='home'){const el=$('card-cloud-status');if(el)el.textContent=msg;const c=$('card-cloud-conflict');if(c)c.hidden=!conflicts.has(uid);if(conflicts.has(uid)&&c)c.closest('details').open=true}}
function scheduleCardSync(ms=800){clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncCard(),ms)}
async function syncCard(){
 const uid=currentUid();if(!uid||!cloudEnabled(uid)||syncBusy||document.hidden||dialog.open&&viewMode!=='home'||!navigator.onLine)return;
 if(conflicts.has(uid))return;
 const k='cloud-ledger-card-local-v1:'+uid,m=basePrefix+uid,before=localStorage.getItem(k),prior=localStorage.getItem(m);
 const guard=()=>currentUid()===uid&&cloudEnabled(uid)&&(!dialog.open||viewMode==='home')&&localStorage.getItem(k)===before&&localStorage.getItem(m)===prior;
 syncBusy=true;syncNotice(uid,'正在確認摘要同步…');
 try{
  const here=readCloudLocal(uid),base=readCloudBase(uid),remote=await window.cloudLedgerCardCloudRead();if(!guard())return;
  const action=decideCardSync(here,base,remote);
  if(action==='missing'){syncNotice(uid,'雲端摘要不存在或版本較舊；本機資料保留，未覆蓋。');return}
  if(action==='conflict'){conflicts.set(uid,{local:here,remote});syncNotice(uid,'其他裝置的摘要不同，請先確認差異；兩邊資料都保留。');return}
  if(action==='push'){
   const next=await window.cloudLedgerCardCloudWrite(remote?.rev||0,here);if(!guard())return;saveCloudLocal(uid,next,false);
  }else if(action==='pull'){saveCloudLocal(uid,remote,true)}
  else if(action==='mark'){saveCloudLocal(uid,remote,false)}
  syncNotice(uid,'信用卡摘要已同步：'+new Date().toLocaleString('zh-TW'));
 }catch(e){if(currentUid()===uid&&cloudEnabled(uid))syncNotice(uid,e?.code==='permission-denied'?'Firebase 尚未允許信用卡摘要同步；本機資料保留。':(e.message||'摘要暫未同步，資料仍在本機。'))}
 finally{syncBusy=false}
}
function jsonCardDownload(v,filename){const u=URL.createObjectURL(new Blob([JSON.stringify(v,null,2)],{type:'application/json'}));const a=E('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function syncPanel(){
 const uid=currentUid(), box=E('details','card-collapse'),line=E('div','card-line');const summary=E('summary','','雲端同步與隱私');summary.id='card-sync-caption';box.append(summary);line.append(E('strong','','信用卡摘要與確認明細'));
 box.append(E('div','card-quiet','PDF、截圖、密碼、辨識原文不備份、不上傳。只保存已確認的摘要、消費連結、代刷總額與你選填的其他帳本備註。'));if(!uid){box.append(line,E('div','card-quiet','登入並啟用雲朵帳本同步後，可以自行開啟。'));return box}
 const enabled=cloudEnabled(uid);summary.textContent='雲端同步與隱私 · '+(enabled?'已開啟':'本機保存');line.append(makeBtn(enabled?'停止同步':'開啟摘要同步',()=>{
  demand();if(!enabled){if(!confirm('同意以目前 Google 帳戶同步卡片設定、帳單摘要、回饋及已核對的商店名稱、日期、台幣／原幣金額、支出連結、代刷總額及你選填的其他帳本備註？原始 PDF、截圖、密碼及辨識原文不會上傳。'))return;try{localSummary(read());localStorage.setItem(syncPrefix+uid,'yes');conflicts.delete(uid);home();scheduleCardSync(0)}catch(e){alert(e.message)}}
  else{if(!confirm('停止這台裝置的摘要同步？本機與先前已同步的雲端摘要都會保留。'))return;localStorage.removeItem(syncPrefix+uid);conflicts.delete(uid);syncStatus.delete(uid);home()}
 }));
 if(enabled&&conflicts.has(uid))box.open=true;const status=E('div','card-quiet',enabled?(syncStatus.get(uid)||(!navigator.onLine?'離線，本機保留。':'等待同步確認。')):'尚未同意，僅保存在本機。');status.id='card-cloud-status';box.append(line,status);
 if(enabled){const actions=E('div','card-line');actions.append(makeBtn('立即同步',()=>syncCard()));const conflict=makeBtn('處理摘要差異',()=>resolveCardConflict(uid));conflict.id='card-cloud-conflict';conflict.hidden=!conflicts.has(uid);actions.append(conflict);box.append(actions)}
 return box
}
function resolveCardConflict(uid){
 const c=conflicts.get(uid);if(!c||!c.remote||currentUid()!==uid)return;clear('信用卡摘要同步差異');viewMode='conflict';
 const summary=d=>d.cards.length+' 張卡片、'+d.history.length+' 期帳單';
 const describe=d=>d.history.slice().sort((a,b)=>b.end.localeCompare(a.end)).slice(0,10).map(h=>h.name+' '+rocDisplay(h.start)+'～'+rocDisplay(h.end)+' 應繳 '+amount(h.due)).join('\n');
 body.append(E('div','card-box','本機 '+summary(c.local)),E('div','card-quiet',describe(c.local)),E('div','card-box','雲端 '+summary(c.remote.data)),E('div','card-quiet',describe(c.remote.data)),E('p','card-quiet','兩邊各有變更；請先下載兩份摘要備份，再決定採用哪一份。原始帳單與支出不包含在內。'));
 let exported=false;body.append(makeBtn('下載兩份摘要備份',()=>{jsonCardDownload({local:c.local,cloud:c.remote.data},'信用卡摘要_衝突備份.json');exported=true}));
 const msg=E('div','card-message');body.append(msg);
 const choose=async useCloud=>{try{demand();if(!exported)throw Error('請先下載兩份摘要備份。');if(!confirm(useCloud?'採用雲端摘要，取代本機卡片及帳單摘要？':'保留本機摘要，取代雲端卡片及帳單摘要？'))return;if(signature(readCloudLocal(uid))!==signature(c.local))throw Error('本機摘要已改變，請重新核對。');const latest=await window.cloudLedgerCardCloudRead();if(!latest||latest.rev!==c.remote.rev)throw Error('雲端已變更，請返回重新同步。');if(currentUid()!==uid||!cloudEnabled(uid)||!dialog.open)throw Error('帳戶或同意狀態已變更。');const target=useCloud?latest:await window.cloudLedgerCardCloudWrite(latest.rev,c.local);if(currentUid()!==uid||!cloudEnabled(uid)||signature(readCloudLocal(uid))!==signature(c.local))throw Error('本機已變更，未取代。');saveCloudLocal(uid,target,useCloud);conflicts.delete(uid);data=read();syncNotice(uid,'摘要已同步。',false);home()}catch(e){warn(msg,e)}};
 body.append(makeBtn('採用雲端摘要',()=>choose(true)),makeBtn('保留本機摘要',()=>choose(false)),makeBtn('稍後再處理',home));
}
addEventListener('online',()=>scheduleCardSync(50));document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleCardSync(50)});setInterval(()=>scheduleCardSync(0),45000);

const priorDraw=drawSheet;drawSheet=function(){if(dialog.open&&!sameScope())dialog.close();priorDraw();if(S.mode==='detail'){const b=makeBtn('信用卡帳單／對帳',open);b.id='card-entry';document.querySelector('#sb .tabs')?.after(b)}};
window.cloudLedgerCardReview={parseRows,normalizedDate};
})();
