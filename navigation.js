/* V61: same-document Back coordination; UI state only, no ledger writes. */
(()=>{
'use strict';
const token='cloud-back-'+Math.random().toString(36).slice(2);
const $id=id=>document.getElementById(id);
const sheet=$id('sheet'), body=$id('sb');
let markerPending=false,handling=false,queued=false,kind=null,last=null,trail=[],editParent=null,restoring=false;
let scope=scopeKey();
const dialogs=[];
const dirty=new WeakSet();
function scopeKey(){return String(window.cloudLedgerIncomeScope?.()||'guest')+':'+String(window.cloudLedgerViewEpoch?.()||0)}
function checkScope(){
 const next=scopeKey();if(scope===next)return true;
 scope=next;trail=[];editParent=null;last=null;
 if(kind==='options'&&!sheet.hidden){sheet.hidden=true;kind=null}
 return false;
}
function visible(el){return !!el&&!el.hidden}
function marker(){return history.state?.cloudLedgerBack===token}
function ensure(){if(marker()||markerPending)return;try{history.pushState({...history.state,cloudLedgerBack:token},'',location.href)}catch(_){}}
function openDialogs(){
 for(let i=dialogs.length-1;i>=0;i--)if(!dialogs[i].isConnected||!dialogs[i].open)dialogs.splice(i,1);
 for(const d of document.querySelectorAll('dialog[open]'))if(!dialogs.includes(d))dialogs.push(d);
 return dialogs;
}
function topDialog(){return openDialogs().at(-1)}
function shortcut(){return $id('cloud-shortcut-shelf')}
function modeButton(){return document.querySelector('.income-mode .chip.on')}
function nonExpense(){const el=modeButton();return el&&el.textContent.trim()!=='支出'}
function layers(){
 return Boolean(topDialog()||!sheet.hidden||editDraft||visible($id('det'))||visible(document.querySelector('.income-saved-details'))||shortcut()?.open||nonExpense()||buf);
}
function sync(){
 queued=false;checkScope();
 const sx=$id('sx'),nested=!sheet.hidden&&(trail.length>0||!!body.querySelector('form.option-editor:not([hidden])')||!!body.querySelector('.income-total-toggle[aria-expanded="true"]'));
 const glyph=nested?'‹':'×',label=nested?'返回上一頁':'關閉';
 if(sx.textContent!==glyph)sx.textContent=glyph;
 if(sx.getAttribute('aria-label')!==label)sx.setAttribute('aria-label',label);
 if(handling||markerPending)return;
 if(layers())ensure();
 else if(marker()){markerPending=true;history.back()}
}
function queue(){if(!queued){queued=true;queueMicrotask(sync)}}
const snapshot=()=>JSON.parse(JSON.stringify({...S,paymentFilters:S?.paymentFilters||{}}));
const key=s=>JSON.stringify(s);
const scroller=()=>sheet.querySelector('.panel')||body;
function capture(){return {state:snapshot(),scroll:scroller().scrollTop}}
function restore(entry){
 restoring=true;try{S=JSON.parse(JSON.stringify(entry.state));last=entry;kind='ledger';sheet.hidden=false;drawSheet();scroller().scrollTop=entry.scroll||0}finally{restoring=false}
}
function begin(next){
 checkScope();
 if(sheet.hidden||kind!==next){trail=[];last=null}
 kind=next;ensure();
}
window.cloudLedgerBeginSheet=begin;
window.cloudLedgerPushOptionStep=function(callback){checkScope();if(kind==='options'&&!restoring)trail.push({callback,scroll:scroller().scrollTop});ensure()};
function optionBack(){
 const old=trail.pop();if(!old?.callback)return false;
 restoring=true;try{old.callback();scroller().scrollTop=old.scroll||0}finally{restoring=false}return true;
}
window.cloudLedgerOptionBack=optionBack;
window.cloudLedgerRememberEditParent=function(){
 checkScope();editParent=kind==='ledger'?{current:capture(),trail:trail.slice(),scope}:null;
};
window.cloudLedgerClearEditParent=()=>{editParent=null};
window.cloudLedgerRestoreEditParent=function(){
 const p=editParent;editParent=null;if(!p||p.scope!==scopeKey())return false;
 trail=p.trail;restore(p.current);ensure();return true;
};
const nativeOpen=openSheet;
openSheet=function(...args){begin('ledger');const result=nativeOpen.apply(this,args);queue();return result};
const nativeDraw=drawSheet;
drawSheet=function(...args){
 checkScope();
 if(!sheet.hidden&&kind==='options')return;
 if(!sheet.hidden){
  const now=capture();
  if(kind===null)kind='ledger';
  if(last&&!restoring&&key(last.state)!==key(now.state)){last.scroll=now.scroll;trail.push(last)}
  last=now;ensure();
 }
 const result=nativeDraw.apply(this,args);if(!sheet.hidden&&kind==='ledger')last=capture();queue();return result;
};
const nativeClose=closeSheet;
closeSheet=function(...args){const result=nativeClose.apply(this,args);trail=[];kind=null;last=null;queue();return result};
function confirmDiscard(){return confirm('內容尚未儲存，確定放棄這次修改？')}
function cancelForm(form){
 if(dirty.has(form)&&!confirmDiscard())return true;
 const cancel=[...form.querySelectorAll('button')].find(b=>b.type!=='submit'&&b.textContent.trim()==='取消');
 if(cancel){dirty.delete(form);cancel.click();return true}
 if(form.classList.contains('option-editor')){form.hidden=true;dirty.delete(form);return true}
 return false;
}
function dialogBack(d){
 if(typeof d.cloudLedgerBack==='function'){d.cloudLedgerBack();return}
 const form=[...d.querySelectorAll('form')].filter(f=>!f.hidden).at(-1);
 if(form&&cancelForm(form))return;
 if(dirty.has(d)&&!confirmDiscard())return;
 d.close();
}
function backOne(){
 checkScope();
 const dialog=topDialog();if(dialog){dialogBack(dialog);return}
 if(!sheet.hidden){
  const form=body.querySelector('form.option-editor:not([hidden])');
  if(form&&cancelForm(form))return;
  const income=body.querySelector('.income-total-toggle[aria-expanded="true"]');
  if(income){income.click();return}
  if(kind==='options'&&optionBack())return;
  if(kind==='ledger'&&trail.length){restore(trail.pop());return}
  closeSheet();return;
 }
 if(editDraft){if(!confirmDiscard())return;const parent=editParent;$id('ec')?.click();if(parent&&editParent===parent)window.cloudLedgerRestoreEditParent();return}
 const incomeDetails=document.querySelector('.income-saved-details:not([hidden])');
 if(incomeDetails){const done=incomeDetails.querySelector('.option-next');if(done&&!incomeDetails.querySelector('[role="status"]:not([hidden])'))done.click();else if(confirm('備註可能尚未儲存，仍要返回嗎？'))modeButton()?.click();return}
 if(visible($id('det'))){nextEntry();return}
 const s=shortcut();
 if(s?.open){const card=s.querySelector('.cloud-shortcut-card:not([hidden])');if(card){[...card.querySelectorAll('button')].find(b=>b.textContent.trim()==='取消')?.click();return}document.querySelector('.cloud-shortcut-toggle')?.click();return}
 if(nonExpense()){window.cloudLedgerUseExpense?.();return}
 if(buf){if(!confirm('金額還沒記帳，確定清除？'))return;buf='';fresh=false;showAmt();settle()}
}
function onBack(){
 if(markerPending){markerPending=false;queue();return}
 if(marker())return;
 handling=true;try{backOne()}finally{handling=false;queue()}
}
window.addEventListener('popstate',onBack);
document.addEventListener('cancel',e=>{
 if(e.target?.tagName!=='DIALOG'||e.defaultPrevented)return;
 e.preventDefault();handling=true;try{dialogBack(e.target)}finally{handling=false;queue()}
},true);
for(const name of ['input','change'])document.addEventListener(name,e=>{
 const target=e.target,form=target.closest?.('form'),dialog=target.closest?.('dialog');
 if(form)dirty.add(form);else if(dialog)dirty.add(dialog);
 queue();
},true);
document.addEventListener('click',queue,true);
document.addEventListener('close',e=>{if(e.target?.tagName==='DIALOG')dirty.delete(e.target);queue()},true);
document.addEventListener('toggle',queue,true);
new MutationObserver(queue).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open','aria-pressed','aria-expanded','class']});
function sheetBack(){handling=true;try{backOne()}finally{handling=false;queue()}}
sheet.querySelector('#sx').onclick=sheetBack;
sheet.onclick=e=>{if(e.target===sheet)sheetBack()};
queue();
})();
