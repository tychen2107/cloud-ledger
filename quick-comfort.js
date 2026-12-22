(() => {
'use strict';
const style=mk('style');
style.textContent=`
.cloud-privacy-toggle{display:grid;place-items:center;flex:none;width:42px;min-height:40px;border:2px solid var(--line);border-radius:16px;background:var(--card);color:#927b67}
.cloud-privacy-toggle svg{width:21px;height:21px}
.cloud-privacy-toggle[aria-pressed=true]{background:#edf5f8;border-color:#cfdfeb}
.cloud-shortcuts{margin:0 0 9px;font-size:14px}
#cats[style*="display: none"] ~ .cloud-shortcuts,.cloud-shortcuts[hidden],.cloud-shortcuts [hidden]{display:none!important}
.cloud-shortcuts summary{cursor:pointer;color:#85705f;padding:6px 9px}
.cloud-shortcut-buttons{display:flex;flex-wrap:wrap;gap:6px}
.cloud-shortcut-buttons button{max-width:100%;overflow-wrap:anywhere}
.cloud-shortcut-card{background:#f4f7f9;border:1px solid #dce8ee;border-radius:13px;padding:9px;margin-top:6px;overflow-wrap:anywhere}
.cloud-shortcut-card p{margin:0 0 5px}
.cloud-shortcut-pin{margin:4px 5px 2px 0}
`;
document.head.append(style);
const eye=mk('button','cloud-privacy-toggle');eye.type='button';
const eyeArt=(closed)=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12c2.4-4 5.9-6.2 9.5-6.2s7.2 2.2 9.5 6.2c-2.4 4-5.9 6.2-9.5 6.2S4.9 16 2.5 12Z"/><circle cx="12" cy="12" r="2.6"/>'+(closed?'<path d="M3 3l18 18" stroke="#edf5f8" stroke-width="4"/><path d="M3 3l18 18"/>':'')+'</svg>';
const updateEye=()=>{
 const hidden=window.cloudLedgerPrivacyOn();eye.setAttribute('aria-pressed',String(hidden));eye.setAttribute('aria-label',hidden?'顯示金額':'隱藏金額');eye.title=eye.getAttribute('aria-label');eye.innerHTML=eyeArt(hidden);
};
$('sbtn').after(eye);updateEye();
eye.onclick=()=>{
 window.cloudLedgerTogglePrivacy();updateEye();render();
 if(detId!==null){const header=$('det').querySelector('.t'),r=recOf(detId);if(header&&r&&editId!==detId)header.textContent=CATS[r.c][0]+' '+fmt(r.a)+(r.c===5?'，其他是什麼呢？寫個備註吧':'，以下都可不填')}
 if(!$('sheet').hidden)drawSheet();
};
const shelf=mk('details','cloud-shortcuts'), summary=mk('summary','','常用快記'), list=mk('div','cloud-shortcut-buttons'), card=mk('div','cloud-shortcut-card'),notice=mk('p','option-label');
card.hidden=true;notice.setAttribute('role','status');shelf.append(summary,list,card,notice);$('cats').after(shelf);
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
 }));
}
function pinCurrent(){
 const row=editId===null&&detId!==null?recOf(detId):null;
 if(!row)return;
 const r=info(row),all=read(),existing=all.findIndex(x=>JSON.stringify(x)===JSON.stringify(r));
 const labelOf=()=>existing!==-1?'已存為常用':'存為常用';
 let action=$('det').querySelector('.cloud-shortcut-pin');
 if(action)return;
 action=button(labelOf(),()=>{
  const updated=info(row),items=read();
  if(items.some(x=>JSON.stringify(x)===JSON.stringify(updated))){action.textContent='已存為常用';return}
  if(items.length>=6){action.textContent='已存滿 6 組，請先從管理移除一組';return}
  if(write([...items,updated])){action.textContent='已存為常用';draw(true)}
  else action.textContent='未存好，請再試一次';
 },'option-button cloud-shortcut-pin');
 $('det').insertBefore(action,$('det').querySelector('.option-next'));
}
new MutationObserver(pinCurrent).observe($('det'),{childList:true});
new MutationObserver(()=>{if(saveButton)saveButton.disabled=!(Number(buf)>0)}).observe($('amt'),{childList:true});
new MutationObserver(()=>{if($('cats').style.display==='none')clear();else draw()}).observe($('cats'),{attributes:true,attributeFilter:['style']});
new MutationObserver(()=>{draw();if(editDraft)clear()}).observe($('cloud-ledger-badge'),{childList:true});
$('cats').addEventListener('click',clear);
$('edit').addEventListener('click',clear);
shelf.addEventListener('toggle',()=>{if(shelf.open)draw();else clear()});
addEventListener('storage',e=>{if(e.key===key())draw(true)});
draw(true);render();
})();
