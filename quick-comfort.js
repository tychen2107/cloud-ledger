(() => {
'use strict';
const style=mk('style');
style.textContent=`
.cloud-privacy-toggle{display:grid;place-items:center;flex:none;width:42px;min-height:40px;border:2px solid var(--line);border-radius:16px;background:var(--card);color:#927b67}
.cloud-privacy-toggle svg{width:21px;height:21px}
.cloud-privacy-toggle[aria-pressed=true]{background:#edf5f8;border-color:#cfdfeb}
/* Compact sync status, attached to the speech bubble instead of a full page row. */
.cloud-speech-stack{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.cloud-speech-stack .bubble{flex:none;min-width:0;overflow-wrap:anywhere}
.cloud-speech-stack .cloud-sync-entry{margin:0 3px;text-align:right;line-height:1}
.cloud-speech-stack #cloud-ledger-open,.quick-head #cloud-ledger-open{font-size:10px;padding:2px 5px;border-radius:8px;line-height:1.2;min-height:0;white-space:normal}
.quick-head .cloud-sync-entry{margin:0 2px;min-width:0}
/* Four compact controls in a single row, shortcuts directly beneath it. */
.income-mode{position:relative;justify-content:center!important;gap:8px!important;margin:5px 0 5px!important;align-items:center;flex-wrap:nowrap}
.income-mode .chip{white-space:nowrap}
.income-mode .cloud-shortcut-toggle{position:absolute;left:0;top:50%;transform:translateY(-50%);min-width:0!important;padding:3px 0;font-size:11px;display:inline-flex;align-items:center;gap:2px;flex:none;border:0;background:transparent;color:#85705f;border-radius:0;box-shadow:none}
.income-mode .cloud-shortcut-toggle.on{background:transparent;border:0;color:#715d4d}.income-mode .cloud-shortcut-toggle:focus-visible{outline:1px dashed #85705f;outline-offset:2px}.cloud-shortcut-toggle .shortcut-chevron{font-size:10px;line-height:1}
@media(max-width:375px){.income-mode{gap:6px!important}.income-mode .cloud-shortcut-toggle{font-size:10px;gap:1px}.cloud-shortcut-toggle .shortcut-chevron{font-size:8px}}
@media(max-width:350px){.income-mode{gap:5px!important}.income-mode .chip:not(.cloud-shortcut-toggle){min-width:0!important;padding:3px 7px;font-size:13px}}
@media(max-width:300px){.income-mode .cloud-shortcut-toggle .shortcut-full{display:none}.income-mode .cloud-shortcut-toggle .shortcut-short{display:inline}}
@media(min-width:301px){.income-mode .cloud-shortcut-toggle .shortcut-short{display:none}}
.cloud-shortcuts{margin:0 0 7px;font-size:12px}
.cloud-shortcuts:not([open]),.cloud-shortcuts[hidden],.cloud-shortcuts [hidden],.cloud-shortcuts>summary{display:none!important}
.cloud-shortcut-buttons{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;align-items:stretch}
.cloud-shortcut-buttons button{width:100%;min-height:28px;padding:4px 6px;font-size:12px;line-height:1.3;max-width:100%;overflow-wrap:anywhere;border-radius:10px}
.cloud-shortcut-buttons .shortcut-manage{background:#f7f4ec;color:var(--soft);font-size:11px}
.cloud-shortcut-buttons .option-label{grid-column:1/-1;margin:4px 0;font-size:12px}
.cloud-shortcut-card{background:#f4f7f9;border:1px solid #dce8ee;border-radius:11px;padding:6px;margin-top:5px;overflow-wrap:anywhere}
.cloud-shortcut-card p{margin:0 0 4px;font-size:12px}
.cloud-shortcut-card button{width:auto;min-height:30px;padding:4px 10px;margin:0 4px 0 0;font-size:12px}
.cloud-shortcuts>p:empty{display:none}
.cloud-shortcut-pin{margin:0}
.cloud-extra-actions{display:grid;grid-template-columns:1fr 1.65fr;gap:5px;margin:4px 0 2px;min-width:0;align-items:stretch}
.cloud-extra-actions.editing-split{grid-template-columns:minmax(0,1fr) auto auto}
.cloud-extra-actions>.option-button{padding:4px 5px;min-height:28px;font-size:12px;line-height:1.2;border-radius:10px;min-width:0;white-space:normal}
.cloud-extra-actions>.split-action{color:#597b70;background:#edf4ee;border-color:#d3e4d9}
#det .cloud-extra-actions input{width:100%;min-width:0;min-height:30px;margin:0;padding:4px 8px;font-size:14px;border-radius:10px}
#det .cloud-extra-actions input::placeholder{color:#b6a99a;opacity:1}
.cloud-extra-actions.single{grid-template-columns:1fr}
.cloud-extra-actions .split-error{grid-column:1/-1;color:#a76a5f;font-size:11px}
@media(max-width:350px){.cloud-extra-actions>.option-button{font-size:11px}.cloud-extra-actions{grid-template-columns:1fr 1.8fr}}
`;
document.head.append(style);
const speech=$('say'),syncBadge=$('cloud-ledger-open')?.closest('.cloud-sync-entry');
if(speech&&syncBadge){
 if(document.body.hasAttribute('data-quick'))document.querySelector('.quick-head')?.append(syncBadge);
 else{const speechStack=mk('div','cloud-speech-stack');speech.before(speechStack);speechStack.append(speech,syncBadge);}
}
const eye=mk('button','cloud-privacy-toggle');eye.type='button';
const eyeArt=(closed)=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12c2.4-4 5.9-6.2 9.5-6.2s7.2 2.2 9.5 6.2c-2.4 4-5.9 6.2-9.5 6.2S4.9 16 2.5 12Z"/><circle cx="12" cy="12" r="2.6"/>'+(closed?'<path d="M3 3l18 18" stroke="#edf5f8" stroke-width="4"/><path d="M3 3l18 18"/>':'')+'</svg>';
const updateEye=()=>{
 const hidden=window.cloudLedgerPrivacyOn();eye.setAttribute('aria-pressed',String(hidden));eye.setAttribute('aria-label',hidden?'顯示金額':'隱藏金額');eye.title=eye.getAttribute('aria-label');eye.innerHTML=eyeArt(hidden);
};
$('sbtn').after(eye);updateEye();
eye.onclick=()=>{
 window.cloudLedgerTogglePrivacy();updateEye();render();
 if(detId!==null){const header=$('det').querySelector('.t'),r=recOf(detId);if(header&&r&&editId!==detId)header.textContent=CATS[r.c][0]+' '+fmt(r.a)+(r.c===5?'，其他是什麼呢？寫個備註吧':'，以下都可不填')}
 $('det').querySelector('.cloud-extra-actions')?._refreshSplit?.();
 if(!$('sheet').hidden)drawSheet();
};
const shelf=mk('details','cloud-shortcuts'), summary=mk('summary','','常用快記'), list=mk('div','cloud-shortcut-buttons'), card=mk('div','cloud-shortcut-card'),notice=mk('p','option-label');
card.hidden=true;notice.setAttribute('role','status');shelf.id='cloud-shortcut-shelf';shelf.append(summary,list,card,notice);
const modeBar=document.querySelector('.income-mode'),expenseButton=modeBar?.firstElementChild;
const toggleShortcut=mk('button','chip cloud-shortcut-toggle');toggleShortcut.type='button';toggleShortcut.append(mk('span','shortcut-full','常用快記'),mk('span','shortcut-short','快記'),mk('span','shortcut-chevron','▾'));toggleShortcut.setAttribute('aria-label','常用快記');toggleShortcut.setAttribute('aria-controls',shelf.id);toggleShortcut.setAttribute('aria-expanded','false');
if(expenseButton){expenseButton.before(toggleShortcut);modeBar.after(shelf)}else{$('cats').before(toggleShortcut,shelf)}
function updateShelfState(){toggleShortcut.setAttribute('aria-expanded',String(shelf.open));toggleShortcut.classList.toggle('on',shelf.open);toggleShortcut.lastElementChild.textContent=shelf.open?'▴':'▾';}
toggleShortcut.onclick=()=>{if(editDraft)return;if($('cats').style.display==='none')window.cloudLedgerUseExpense?.();shelf.open=!shelf.open;shelf.hidden=false;updateShelfState();};
const key=()=> 'cloud-ledger-shortcuts-v1:'+(window.cloudLedgerIncomeScope?.()||'guest');
const info=r=>({c:r.c,s:typeof r.s==='string'?r.s.slice(0,24):null,p:typeof r.p==='string'?r.p.slice(0,24):null,f:typeof r.f==='string'?r.f.slice(0,24):null,n:typeof r.n==='string'?r.n.slice(0,40):''});
const isTemplate=r=>r&&Number.isInteger(r.c)&&r.c>=0&&r.c<CATS.length;
const read=()=>{try{const src=JSON.parse(localStorage.getItem(key()));return Array.isArray(src)?src.filter(isTemplate).slice(0,6).map(info):[]}catch{return []}};
const write=rows=>{try{localStorage.setItem(key(),JSON.stringify(rows));return true}catch{return false}};
const label=r=>r.n.trim()||r.s||CATS[r.c][0];
let active=null,activeKey=key(),saveButton=null,signature='';
const button=(label,click,cls='option-button')=>{const b=mk('button',cls,label);b.type='button';b.onclick=click;return b};
function choose(item){if(editDraft)return;
 active=item;activeKey=key();card.hidden=false;card.replaceChildren(mk('p','',label(item)+' · '+[CATS[item.c][0],item.s,item.p,item.f].filter(Boolean).join(' ／ ')));
 saveButton=button('記這一筆',()=>saveShortcut(item),'option-button on');
 card.append(saveButton,button('取消',clear));
 saveButton.disabled=!(Number(buf)>0);
 if(!buf)$('keys').firstElementChild?.focus({preventScroll:true});
}
function clear(){active=null;saveButton=null;card.hidden=true;card.replaceChildren()}
function saveShortcut(item){
 if(active!==item||activeKey!==key()||editDraft||$('cats').style.display==='none'||!Number(buf))return;
 const before=recs,nid=newLedgerId();recs=before.concat({id:nid,a:Number(buf),t:recTime(),...item});
 if(!save()){recs=before;notice.textContent='這筆還沒存好，金額已保留。';return}
 clearTimeout(baseTimer);clear();shelf.open=false;buf='';fresh=false;showAmt();render();showDet(nid);face('happy','常用支出記好囉');baseTimer=setTimeout(settle,2000);
}
function draw(force=false){
 const rows=read(),k=key(),sig=JSON.stringify([k,rows]);
 if(!force&&signature===sig)return;
 if(k!==activeKey){clear();activeKey=k;shelf.open=false;notice.textContent=''}
 signature=sig;
 list.replaceChildren();
 if(!rows.length){list.append(mk('p','option-label','記完一筆後，點「存為常用」就能下次套用。'));return}
 rows.forEach((r,i)=>{
  const b=button(label(r),()=>choose(r));b.title=[CATS[r.c][0],r.p].filter(Boolean).join('・');list.append(b);
 });
 list.append(button('管理',()=>{
  const dlg=mk('dialog','income-dialog'),title=mk('h2','','管理常用快記');
  dlg.append(title,mk('p','option-label','這支裝置可存 6 組，不會儲存金額。'));
  for(const r of rows)dlg.append(button('移除「'+label(r)+'」',()=>{
    const current=read(),ix=current.findIndex(x=>JSON.stringify(x)===JSON.stringify(r));
    if(ix>=0){const after=current.filter((_,j)=>j!==ix);if(!write(after))return}
    clear();draw(true);dlg.close();
  }));
  dlg.append(button('關閉',()=>dlg.close()));document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();
 },'option-button shortcut-manage'));
}
function pinCurrent(){
 const row=detId!==null?(editId===detId?editDraft:recOf(detId)):null;
 if(!row||$('det').querySelector('.cloud-extra-actions'))return;
 const scope=key(),holder=mk('div','cloud-extra-actions'),isEdit=row===editDraft;
 function allowed(){return key()===scope&&detId===row.id&&(isEdit?editDraft===row:recOf(row.id)===row)}
 const personal=()=>isEdit?Number(buf):row.a;
 function readTotal(){try{return window.cloudLedgerGetSplitTotal?.(row)??null}catch{return null}}
 function drawClosed(){holder.className='cloud-extra-actions'+(isEdit?' single':'');holder.replaceChildren();if(!isEdit){
  const r=info(row),all=read(),labelOf=()=>all.some(x=>JSON.stringify(x)===JSON.stringify(r))?'已存為常用':'存為常用';
  const action=button(labelOf(),()=>{if(!allowed())return;const updated=info(row),items=read();if(items.some(x=>JSON.stringify(x)===JSON.stringify(updated))){action.textContent='已存為常用';return}if(items.length>=6){action.textContent='已存滿6組';return}if(write([...items,updated])){action.textContent='已存為常用';draw(true)}else action.textContent='未存好，請重試'},'option-button cloud-shortcut-pin');holder.append(action)}
  const total=readTotal(),description=total!=null?'代刷 '+fmt(total)+' · 他人 '+fmt(Math.max(0,total-personal())):'代刷分攤';
  const split=button(description,()=>{if(!allowed())return;holder.className='cloud-extra-actions editing-split';holder.replaceChildren();const field=mk('input');field.type='number';field.min=String(Math.max(0,personal()));field.step='.01';field.inputMode='decimal';field.placeholder='實際刷卡總額';field.setAttribute('aria-label','實際刷卡總額');field.value=total??'';
   const err=mk('span','split-error');err.hidden=true;const commit=()=>{try{if(!allowed())throw Error('紀錄已切換，請重新開啟。');window.cloudLedgerSetSplitTotal(row,field.value===''?null:field.value);drawClosed();render()}catch(e){err.textContent=e.message||'未儲存';err.hidden=false}};
   const done=button('完成',commit),cancel=button('取消',drawClosed);field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();commit()}});holder.append(field,done,cancel,err);field.focus();
  },'option-button split-action');split.setAttribute('aria-label','代刷分攤');holder.append(split);
 }
 holder._refreshSplit=()=>{if(!holder.classList.contains('editing-split'))drawClosed()};drawClosed();
 $('det').insertBefore(holder,$('det').querySelector('.option-next'));
}
new MutationObserver(pinCurrent).observe($('det'),{childList:true});
new MutationObserver(()=>{if(saveButton)saveButton.disabled=!(Number(buf)>0)}).observe($('amt'),{childList:true});
new MutationObserver(()=>{if($('cats').style.display==='none'){clear();shelf.open=false;shelf.hidden=true;updateShelfState();}else{shelf.hidden=false;draw();}}).observe($('cats'),{attributes:true,attributeFilter:['style']});
new MutationObserver(()=>{draw();if(editDraft)clear()}).observe($('cloud-ledger-badge'),{childList:true});
$('cats').addEventListener('click',clear);
$('edit').addEventListener('click',clear);
shelf.addEventListener('toggle',()=>{updateShelfState();if(shelf.open)draw();else clear()});
addEventListener('storage',e=>{if(e.key===key())draw(true)});
draw(true);render();
})();
