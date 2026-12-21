(() => {
'use strict';
const investment='投資轉出', cats=['薪水','加班費','利息','獎金','兼職','其他收入'], prefix='gugu-confirmed-dividends-v1:', grant='gugu-confirmed-dividends-enabled-v1:';
const scope=()=>window.cloudLedgerIncomeScope?.()||'guest';
const key=()=> 'cloud-ledger-income-v1:'+scope();
const id=()=>window.cloudLedgerDividendIdentity?.()||null;
const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
const put=(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v);return true}catch{return false}};
const parse=s=>{try{return JSON.parse(s)}catch{return null}};
const isDate=s=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T12:00:00');return Number.isFinite(+d)&&ymd(d)===s;
};
const valid=r=>r&&Number.isSafeInteger(r.id)&&r.id>0&&isDate(r.date)&&Number.isSafeInteger(r.a)&&r.a>0&&r.a<=99999999&&(cats.includes(r.cat)||r.cat===investment)&&typeof r.note==='string'&&r.note.length<=80;
const records=()=>{const x=parse(get(key()));return Array.isArray(x)?x.filter(valid):[]};
const linked=()=>id()&&get(grant+id())==='1';
function dividends(){
 if(!linked())return null;
 const x=parse(get(prefix+id()));if(!x||x.version!==1||!Array.isArray(x.rows)||x.rows.length>10000)return null;
 const seen=new Set(),out=[];
 for(const r of x.rows){
  if(!r||typeof r.id!=='string'||!r.id||r.id.length>200||seen.has(r.id)||!isDate(r.date)||typeof r.netTwd!=='number'||r.netTwd<=0||!Number.isSafeInteger(Math.round(r.netTwd*100))||Math.abs(r.netTwd*100-Math.round(r.netTwd*100))>1e-6)continue;
  seen.add(r.id);out.push({id:r.id,date:r.date,a:r.netTwd,cat:'股息',note:typeof r.label==='string'?r.label.slice(0,80):'',source:'gugu'});
 }
 return out;
}
const incoming=()=>[...records(),...(dividends()||[])];
const money=n=>Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(Number(n.toFixed(2)));
const style=mk('style');style.textContent='.income-mode{display:flex;justify-content:center;gap:8px;margin:5px 0 9px}.income-mode .chip{min-width:65px}.income-balance{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:8px 4px;border:1px solid #e8decf;border-radius:14px;background:#faf8f1;text-align:center;margin-bottom:9px}.income-balance div{min-width:0;overflow-wrap:anywhere}.income-balance small,.income-balance b{display:block}.income-balance div:first-child b,.income-green{color:#4d7563}.income-dialog{width:min(380px,calc(100% - 26px));box-sizing:border-box;border:1px solid #e8decf;border-radius:18px;background:#fffdf8;color:inherit;padding:17px}.income-dialog label{display:grid;gap:4px;margin:8px 0}.income-dialog input,.income-dialog select{font:inherit;color:inherit;border:1px solid #e8decf;border-radius:10px;padding:7px;width:100%;box-sizing:border-box;background:#fffefb}.income-row button{margin-left:5px}.income-link{margin-top:10px;padding:8px;border:1px solid #e8decf;border-radius:14px}';document.head.append(style);
const ctl=mk('div','income-mode'), exp=mk('button','chip','支出'), inc=mk('button','chip','收入'), inv=mk('button','chip','投資轉出'), add=mk('button','option-button','填寫收入');
exp.type=inc.type=inv.type=add.type='button';ctl.append(exp,inc,inv);$('cats').before(ctl);$('cats').after(add);
let currentMode='expense';
function mode(next){currentMode=next;for(const [b,v] of [[exp,'expense'],[inc,'income'],[inv,'investment']]){b.classList.toggle('on',v===next);b.setAttribute('aria-pressed',String(v===next))}
 $('cats').style.display=next==='expense'?'':'none';add.hidden=next==='expense';add.textContent=next==='investment'?'填寫投資轉出':'填寫收入'}
function select(next){if(editDraft&&next!=='expense'){$('edit-status').textContent='請先完成這筆修改';return}if(next!=='expense')hideDet();mode(next)}
exp.onclick=()=>select('expense');inc.onclick=()=>select('income');inv.onclick=()=>select('investment');
add.onclick=()=>editor(null,currentMode==='investment');window.cloudLedgerUseExpense=()=>mode('expense');mode('expense');
function editor(record,asInvestment=record?.cat===investment){
 if(document.querySelector('.income-dialog[open]'))return;
 const k=key(), snapshot=get(k);
 const d=mk('dialog','income-dialog'), form=mk('form'), amt=mk('input'), date=mk('input'), pick=mk('select'), note=mk('input'), msg=mk('p','option-label');
 const title=mk('h2','',asInvestment?(record?'修改投資轉出':'記一筆投資轉出'):(record?'修改收入':'記一筆收入'));title.id='income-title';d.setAttribute('aria-labelledby',title.id);
 amt.type='number';amt.inputMode='numeric';amt.min='1';amt.max='99999999';amt.step='1';amt.required=true;amt.value=record?String(record.a):buf;
 date.type='date';date.required=true;date.value=record?.date||ymd(new Date(pickDate??Date.now()));
 note.maxLength=80;note.value=record?.note||'';
 for(const c of (asInvestment?[investment]:cats)){const o=mk('option','',c);o.value=c;pick.append(o)}if(record)pick.value=record.cat;
 for(const [name,el] of [['金額',amt],...(asInvestment?[]:[['分類',pick]]),['日期',date],['備註（選填）',note]]){const l=mk('label','',name);l.append(el);form.append(l)}
 const buttons=mk('div','option-actions'), cancel=mk('button','option-button','取消'), saveBtn=mk('button','option-button on',asInvestment?'儲存投資轉出':'儲存收入');
 cancel.type='button';cancel.onclick=()=>d.close();saveBtn.type='submit';buttons.append(cancel,saveBtn);msg.setAttribute('role','status');if(asInvestment)form.append(mk('p','option-label','只記從生活帳戶撥出去的錢，不計入生活支出。'));form.append(msg,buttons);d.append(title,form);document.body.append(d);
 d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
 form.onsubmit=e=>{e.preventDefault();if(key()!==k||get(k)!==snapshot){msg.textContent='帳本已變動，請關閉後重試。';return}
 const old=records();let n=record?.id;if(!n)do{n=newLedgerId()}while(old.some(r=>r.id===n));
 const next={id:n,a:Number(amt.value),cat:pick.value,date:date.value,note:note.value.trim()};
 if(!valid(next)){msg.textContent='請確認日期及金額。';return}
 if(!put(k,JSON.stringify(record?old.map(r=>r.id===n?next:r):old.concat(next)))){msg.textContent='沒有儲存成功，原紀錄已保留。';return}
 d.close();if(!record){buf='';showAmt()}refresh(true);settle(asInvestment?'投資轉出記好了':'收入記好了')};
}
function row(r){
 const e=mk('div','row income-row');e.style.setProperty('--tint','#d5eadf');
 const label=mk('div','n',r.cat);label.append(mk('small','',r.date+' · '+(r.source==='gugu'?'來自股股有錢賺'+(r.note?' · '+r.note:''):r.note||(r.cat===investment?'手動投資轉出':'手動收入'))));
 const outbound=r.cat===investment;e.append(mk('span',outbound?'':'income-green',outbound?'↗':'＋'),label,mk('b',outbound?'':'income-green',(outbound?'−$':'+$')+money(r.a)));
 if(!r.source){
  const edit=mk('button','option-button','修改'), del=mk('button','option-button','刪除');edit.type=del.type='button';
  edit.onclick=()=>editor(r);del.onclick=()=>{const k=key(),snap=get(k);if(!confirm('刪除這筆手動紀錄？')||key()!==k||get(k)!==snap)return;if(put(k,JSON.stringify(records().filter(x=>x.id!==r.id))))refresh(true)};
  e.append(edit,del)
 }
 return e
}
const sum=(list,k='a')=>list.reduce((n,r)=>n+r[k],0);
function totals(plus,minus,invest){
 const el=mk('div','income-balance');for(const [label,number] of [['收入',plus],['生活支出',minus],['生活結餘',plus-minus]]){const b=mk('div');b.append(mk('small','',label),mk('b','',(number<0?'−':'')+'$'+money(Math.abs(number))));el.append(b)}if(invest>0){const extra=mk('small','', '投資轉出 $'+money(invest)+' · 扣除投資後 '+(plus-minus-invest<0?'−':'')+'$'+money(Math.abs(plus-minus-invest)));extra.style.gridColumn='1 / -1';el.append(extra)}return el;
}
function download(name,blob){const a=mk('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;document.body.append(a);try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000)}}
function settings(body){
 const el=mk('div','income-link'), link=mk('button','option-button',linked()?'取消連結股息':'連結股股有錢賺'), info=mk('p','option-label'), msg=mk('p','option-label');
 const exportBtn=mk('button','option-button','備份手動收支'), importBtn=mk('button','option-button','還原手動收支'), f=mk('input');f.type='file';f.accept='.json,application/json';f.hidden=true;
 exportBtn.onclick=()=>download('雲朵記帳_手動收支_'+ymd(new Date())+'.json',new Blob([JSON.stringify({app:'cloud-ledger-income',version:1,rows:records()})],{type:'application/json'}));
 importBtn.onclick=()=>f.click();f.onchange=async()=>{
  const file=f.files?.[0], k=key(), snap=get(k);f.value='';if(!file)return;
  try{if(file.size>6e6)throw Error();const x=parse(await file.text());if(!x||x.app!=='cloud-ledger-income'||x.version!==1||!Array.isArray(x.rows)||x.rows.length>20000||x.rows.some(r=>!valid(r))||new Set(x.rows.map(r=>r.id)).size!==x.rows.length)throw Error();
  const old=records(),ids=new Set(old.map(r=>r.id));const added=x.rows.filter(r=>!ids.has(r.id)).map(({id,a,cat,date,note})=>({id,a,cat,date,note}));
  if(!added.length){msg.textContent='沒有可新增的紀錄，原紀錄都保留。';return}
  if(!confirm('新增 '+added.length+' 筆紀錄？相同紀錄不覆蓋。'))return;
  if(key()!==k||snap!==get(k)||!put(k,JSON.stringify([...old,...added])))throw Error();
  refresh(true);
  }catch{msg.textContent='備份無法匯入，原紀錄已保留。'}
 };
 link.disabled=!id();
 info.textContent=!id()?'請用相同 Google 帳號登入兩個 App，並啟用雲朵的雲端帳本。':!linked()?'連結後會在同一個瀏覽器自動顯示已入帳股息，不會另存第二筆。':dividends()===null?'請在同一瀏覽器開啟並解鎖股股有錢賺，以相同 Google 帳號登入，在股股設定同意帶入雲朵。':'已帶入 '+dividends().length+' 筆已確認的股息；金額以股股為準。';
 link.onclick=()=>{const uid=id();if(!uid)return;const old=linked();if(!put(grant+uid,old?null:'1')){msg.textContent='連結設定沒有儲存成功。';return}if(old)put(prefix+uid,null);refresh(true)};
 el.append(mk('div','dh','收入備份與股息連結'),mk('p','option-label','手動收入與投資轉出暫存在這個瀏覽器，不隨生活支出同步。換裝置前請另外備份。'),exportBtn,importBtn,f,link,info,msg);body.append(el);
}
const baseDraw=drawSheet;
drawSheet=()=>{
 if(S.mode==='stats')S.today=false;
 baseDraw();const body=$('sb');if(S.mode==='backup'){settings(body);return}
 const ym=String(S.y)+'-'+String(S.m+1).padStart(2,'0'),day=ymd(new Date());
 const matches=d=>S.today?d===day:d.startsWith(ym+'-');
 const plus=incoming().filter(r=>matches(r.date)).sort((a,b)=>b.date.localeCompare(a.date));
 const minus=recs.filter(r=>matches(ymd(new Date(r.t))));
 if(S.mode==='detail'&&(S.cat!=null||Object.keys(S.paymentFilters||{}).length))return;
 const out=plus.filter(r=>r.cat===investment), incomes=plus.filter(r=>r.cat!==investment);
 body.querySelector('.tabs')?.after(totals(sum(incomes),sum(minus),sum(out)));
 if(incomes.length){body.append(mk('div','dh','收入明細'));for(const r of incomes)body.append(row(r))}
 if(out.length){body.append(mk('div','dh','投資轉出明細'));for(const r of out)body.append(row(r))}
};
const baseRender=render;render=()=>{baseRender();const today=ymd(new Date()), extra=incoming().filter(r=>r.date===today);if(!extra.length)return;const l=$('list');l.querySelector('.empty-note')?.remove();$('lh').textContent='今天的明細（'+(recs.filter(r=>ymd(new Date(r.t))===today).length+extra.length)+' 筆）';for(const r of extra.slice(0,3).reverse())l.prepend(row(r));while(l.childElementCount>3)l.lastElementChild.remove()};
exportExcel=say=>{try{const rows=[['日期','金額','大分類','細項','付款方式','扣款來源','備註','收支','來源']];
 const data=[...recs.map(r=>[ymd(new Date(r.t)),r.a,CATS[r.c][0],r.s,r.p,r.f,r.n,'支出','']),...incoming().map(r=>[r.date,r.a,r.cat,'','','',r.note,r.cat===investment?'投資轉出':'收入',r.source==='gugu'?'股股有錢賺':'手動'])];
 rows.push(...data.sort((a,b)=>a[0].localeCompare(b[0])));download('雲朵記帳_明細_'+ymd(new Date())+'.xlsx',makeLedgerWorkbook(rows));say('已產生 Excel 明細。');
 }catch{say('無法匯出 Excel，請再試一次')}};
let previous;function refresh(force=false){const who=id(),snap=JSON.stringify([key(),get(key()),who,linked(),who?get(prefix+who):null]);if(!force&&snap===previous)return;previous=snap;render();if(!$('sheet').hidden&&!document.querySelector('.income-dialog[open]'))drawSheet()}
window.cloudLedgerRefreshIncome=refresh;
addEventListener('storage',e=>{if(!e.key||e.key.startsWith(prefix)||e.key.startsWith(grant)||e.key===key())refresh()});
addEventListener('focus',()=>refresh());document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
refresh(true);
})();
