(() => {
'use strict';
const investment='投資轉出', cats=['薪水','加班費','利息','獎金','兼職','其他收入'], prefix='gugu-confirmed-dividends-v1:', grant='gugu-confirmed-dividends-enabled-v1:';
const stockPrefix='gugu-trade-summary-v1:',stockGrant='gugu-trade-summary-enabled-v1:';
const scope=()=>window.cloudLedgerIncomeScope?.()||'guest';
const key=()=> 'cloud-ledger-income-v1:'+scope();
const id=()=>window.cloudLedgerDividendIdentity?.()||null;
const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
const put=(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v);window.cloudLedgerRequestFullSync?.();return true}catch{return false}};
const parse=s=>{try{return JSON.parse(s)}catch{return null}};
const isDate=s=>{
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T12:00:00');return Number.isFinite(+d)&&ymd(d)===s;
};
const defaultCats=cats.map(k=>({k,label:k,hidden:false}));
const reserved=['股息','股利',investment,'支出','收入'];
const goodName=n=>typeof n==='string'&&n===n.trim()&&n.length>0&&n.length<=24&&!/[\u0000-\u001f]/.test(n)&&!reserved.includes(n);
const goodKey=k=>cats.includes(k)||(typeof k==='string'&&/^custom:[a-f0-9-]{36}$/.test(k));
const catRow=r=>r&&goodKey(r.k)&&goodName(r.label)&&typeof r.hidden==='boolean'&&(r.icon===undefined||isIcon(r.icon));
const valid=r=>r&&Number.isSafeInteger(r.id)&&r.id>0&&isDate(r.date)&&Number.isSafeInteger(r.a)&&r.a>0&&r.a<=99999999&&(goodKey(r.cat)||r.cat===investment)&&typeof r.note==='string'&&r.note.length<=80;
const rawBook=()=>{const x=parse(get(key()));return Array.isArray(x)?x:[]};
const records=()=>rawBook().filter(valid);
function catalogue(){
 const raw=rawBook(), custom=raw.find(r=>r?.kind==='income-categories-v1');
 if(!custom||!Array.isArray(custom.categories))return defaultCats;
 return custom.categories.filter(catRow);
}
function saveBook(rows,categories,k=key()){return put(k,JSON.stringify([{kind:'income-categories-v1',categories},...rows]));}
const catLabel=k=>catalogue().find(r=>r.k===k)?.label||(cats.includes(k)||k===investment||k==='股息'?k:'其他收入');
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
const stockLinked=()=>id()&&get(stockGrant+id())==='1';
function stockMonths(){
 if(!stockLinked())return null;
 const x=parse(get(stockPrefix+id()));if(!x||x.version!==1||!Array.isArray(x.months)||x.months.length>12000)return null;
 const values=new Map();
 for(const r of x.months){
  if(!r||typeof r.month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.month)||values.has(r.month)||!Number.isSafeInteger(r.buyCents)||r.buyCents<0||!Number.isSafeInteger(r.sellCents)||r.sellCents<0)return null;
  values.set(r.month,r);
 }
 return values;
}
function investmentSummary(ym,manualRows,annual=false){
 const linkedStocks=stockLinked();if(!linkedStocks&&!manualRows.length)return null;
 const box=mk('section','investment-overview');box.append(mk('div','investment-title','投資紀錄'));
 if(linkedStocks){
  const months=stockMonths();
  if(months===null)box.append(mk('small','investment-note','股票交易：等待股股開啟及授權'));
  else{
   const r=annual?[...months.entries()].filter(([month])=>month.startsWith(ym+'-')).reduce((total,[,row])=>({buyCents:total.buyCents+row.buyCents,sellCents:total.sellCents+row.sellCents}),{buyCents:0,sellCents:0}):months.get(ym)??{buyCents:0,sellCents:0},net=(r.buyCents-r.sellCents)/100;
   if(r.buyCents===0&&r.sellCents===0)box.append(mk('small','investment-note',annual?'本年無股票交易':'本月無股票交易'));
   else{const grid=mk('div','investment-grid');
    for(const [label,n] of [['股票買入',r.buyCents/100],['股票賣出',r.sellCents/100],[net>=0?'交易淨支出':'交易淨收入',Math.abs(net)]]){const cell=mk('div','');cell.append(mk('small','',label),mk('b','',displayCash(n)));grid.append(cell);}
    box.append(grid);
   }
  }
 }
 if(manualRows.length){const d=mk('details','investment-manual');const label=mk('summary','');label.append(mk('span','','手動投資轉出'),mk('b','',displayCash(manualRows.reduce((n,r)=>n+r.a,0))));d.append(label);for(const r of manualRows)d.append(row(r));box.append(d);}
 return box;
}
// Local, explicitly consented bridge: categories and selected manual income only.
const goalPrefix='cloud-ledger-goal-income-v1:',goalApproval='cloud-ledger-goal-income-approved-v1:',goalRequest='cloud-ledger-goal-income-request-v1:';
let goalLastIdentity=null;
function publishGoalIncome(){
 const who=id();
 try{
  if(goalLastIdentity&&goalLastIdentity!==who)localStorage.removeItem(goalPrefix+goalLastIdentity);
  goalLastIdentity=who;
  if(!who)return;
  const k=goalPrefix+who, request=parse(get(goalRequest+who));
  if(get(goalApproval+who)!=='1'||!Array.isArray(request)){if(get(k)!==null)localStorage.removeItem(k);return}
  const categories=catalogue().map(({k,label})=>({key:k,label}));
  const chosen=new Set(request.filter(goodKey));
  const rows=records().filter(r=>r.cat!==investment&&chosen.has(r.cat)&&r.date<=ymd(new Date())).map(r=>({id:'m:'+r.id,category:r.cat,date:r.date,amount:r.a}));
  const value=JSON.stringify({version:1,googleId:who,categories,selected:[...chosen].sort(),rows});
  if(get(k)!==value)localStorage.setItem(k,value);
 }catch{/* The ledger itself is unaffected by bridge storage errors. */}
}
const incoming=()=>[...records(),...(dividends()||[])];
const money=n=>Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(Number(n.toFixed(2)));
 const displayCash=(n,sign='')=>window.cloudLedgerDisplayAmount?.(sign+'$'+money(n))??sign+'$'+money(n);
const style=mk('style');style.textContent='.income-mode{display:flex;justify-content:center;gap:8px;margin:5px 0 9px}.income-mode .chip{min-width:65px}.income-balance{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:8px 4px;border:1px solid #e8decf;border-radius:14px;background:#faf8f1;text-align:center;margin-bottom:9px}.income-balance div{min-width:0;overflow-wrap:anywhere}.income-balance small,.income-balance b{display:block}.income-balance div:first-child b,.income-green{color:#4d7563}.income-dialog{width:min(380px,calc(100% - 26px));box-sizing:border-box;border:1px solid #e8decf;border-radius:18px;background:#fffdf8;color:inherit;padding:17px}.income-dialog label{display:grid;gap:4px;margin:8px 0}.income-dialog input,.income-dialog select{font:inherit;color:inherit;border:1px solid #e8decf;border-radius:10px;padding:7px;width:100%;box-sizing:border-box;background:#fffefb}.income-row{display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:7px;cursor:default}.income-row.income-manual{grid-template-columns:30px minmax(0,1fr) auto 30px 30px;gap:5px}.income-row>.n{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.income-row>.n small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.income-row>b{white-space:nowrap;text-align:right;font-weight:400}.income-row .income-row-action{display:grid;place-items:center;width:30px;min-width:30px;height:30px;min-height:0;max-height:30px;margin:0;padding:0;border:0;background:none;font-size:16px;line-height:1;color:var(--soft);cursor:pointer}.income-row .income-row-action svg{width:17px;height:17px}.income-row .income-art-label>svg{width:30px;height:30px}.income-row.income-outbound{--tint:#f6e9d7!important}@media(max-width:340px){.income-row.income-manual{grid-template-columns:30px minmax(0,1fr) auto 28px 28px;gap:3px}.income-row .income-row-action{width:28px;min-width:28px}}.income-link{margin-top:10px;padding:8px;border:1px solid #e8decf;border-radius:14px}';document.head.append(style);
const extraStyle=mk('style');extraStyle.textContent='.income-balance .income-total-toggle{border:0;background:transparent;color:inherit;margin:0;padding:0;min-width:0;width:100%;text-align:center;font:inherit;cursor:pointer}.income-total-toggle small{color:inherit}.income-total-toggle b{color:#4d7563}.income-total-toggle:focus-visible{outline:2px solid #94afa0;border-radius:6px}.income-total-details{grid-column:1 / -1;text-align:left;border-top:1px solid #e8decf;padding:5px 2px 0}.income-total-details[hidden]{display:none}.income-total-details .income-breakdown{margin:0 0 6px;padding:5px 7px}.income-total-details .income-row{margin-top:3px}'+'.investment-overview{margin:0 0 9px;padding:7px 9px;background:#f5f6ed;border:1px solid #e2e5d5;border-radius:12px}.investment-title{font-size:.86em;font-weight:600;color:var(--text,#5e624a);margin-bottom:4px}.investment-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;text-align:center}.investment-grid small,.investment-grid b{display:block;overflow-wrap:anywhere}.investment-grid small,.investment-note{font-size:.8em;color:var(--soft,#696b5d)}.investment-grid b{font-size:.95em}.investment-manual{margin-top:5px;border-top:1px solid #e2e5d5;padding-top:4px}.investment-manual>summary{cursor:pointer;display:flex;justify-content:space-between;gap:4px;align-items:center;font-size:.82em;list-style:none}.investment-manual>summary span:before{content:"▸ "}.investment-manual[open]>summary span:before{content:"▾ "}.investment-manual>summary::-webkit-details-marker{display:none}.income-breakdown{margin:10px 0;padding:9px 11px;border:1px solid #dde6ed;border-radius:14px;background:#f7fafc}.income-breakdown h3{margin:0 0 4px;font-size:1em;color:#36566a}.income-src-row{display:grid;grid-template-columns:10px 1fr auto;gap:7px;align-items:center;padding:4px 0}.income-src-row span:nth-child(2){overflow-wrap:anywhere}.income-dot{width:8px;height:8px;border-radius:50%}.investment-summary{color:#805124;background:#f6e9d7;padding:5px;border-radius:8px}.income-category-manager{max-height:82dvh;overscroll-behavior:contain}.income-category-manager .option-item{display:block}.income-category-manager .option-actions{flex-wrap:wrap}.income-category-actions{grid-template-columns:repeat(2,minmax(0,1fr));text-align:center}.income-category-actions[hidden]{display:none}';document.head.append(extraStyle);
const ctl=mk('div','income-mode'), exp=mk('button','chip','支出'), inc=mk('button','chip','收入'), inv=mk('button','chip','投資轉出'), add=mk('button','cat investment-quick','記一筆投資轉出');
exp.type=inc.type=inv.type=add.type='button';ctl.append(exp,inc,inv);$('cats').before(ctl);$('cats').after(add);
const expenseTools=$('manage-open').parentElement, incomeTools=mk('div','voice-entry income-category-actions'), manage=mk('button','option-button','管理收入分類');
manage.type='button';manage.onclick=()=>categoryManager();incomeTools.append(manage);expenseTools.before(incomeTools);
let currentMode='expense';
function categoryManager(){
 if(document.querySelector('.income-category-manager[open]'))return;
 const d=mk('dialog','income-dialog income-category-manager'), title=mk('h2','','管理收入分類'), body=mk('div'), status=mk('p','option-label');
 title.id='income-category-title';d.setAttribute('aria-labelledby',title.id);status.setAttribute('role','status');
 const button=(label,fn)=>{const b=mk('button','option-button',label);b.type='button';b.onclick=fn;return b};
 d.append(title,body,status,button('關閉',()=>d.close()));d.addEventListener('close',()=>d.remove(),{once:true});
 let scopeKey=key(),snap=get(scopeKey);
 function commit(rows,list){
  if(key()!==scopeKey||get(scopeKey)!==snap){status.textContent='帳本已變動，請關閉後重試。';return}
  if(!saveBook(rows,list,scopeKey)){status.textContent='沒有儲存成功，原紀錄已保留。';return}
  snap=get(scopeKey);draw();refresh(true);
 }
 function draw(){
  status.textContent='';const list=catalogue(), rows=records();body.replaceChildren();
  const area=mk('div');const listBody=mk('div','option-list');
  function edit(item){
   area.replaceChildren();const f=mk('form'), l=mk('label','',item?'修改分類名稱':'新分類名稱'),input=mk('input'),save=mk('button','option-button on','儲存分類');
   input.value=item?.label||'';input.required=true;input.maxLength=24;save.type='submit';l.append(input);const iconsLabel=mk('label','','小圖案'), icons=mk('select'),preview=mk('div','income-icon-preview');
   const first=mk('option','','預設圖案');first.value='';icons.append(first);
   for(const [k,name] of Object.entries(iconOptions)){const o=mk('option','',name);o.value=k;icons.append(o)}
   icons.value=item?.icon||'';const drawPreview=()=>preview.innerHTML=incomeArt(icons.value||defaultIcon[item?.k]||'other');icons.onchange=drawPreview;drawPreview();
   iconsLabel.append(icons);f.append(l,iconsLabel,preview,save,button('取消',()=>area.replaceChildren()));area.append(f);input.focus();
   f.onsubmit=e=>{e.preventDefault();const label=input.value.trim();if(!goodName(label)||list.some(r=>r.k!==item?.k&&r.label===label)){status.textContent='請輸入不重複、非保留的分類名稱。';return}
    const update=(k,hidden)=>({k,label,hidden,...(isIcon(icons.value)?{icon:icons.value}:{})});commit(rows,item?list.map(r=>r.k===item.k?update(r.k,r.hidden):r):[...list,update('custom:'+crypto.randomUUID(),false)]);};
  }
  const add=button('＋新增分類',()=>edit());add.disabled=list.length>=80;
  body.append(add,area,listBody);
  for(const [i,item] of list.entries()){
   const line=mk('div','option-item'), controls=mk('div','option-actions');
   const up=button('↑',()=>move(-1)),down=button('↓',()=>move(1));
   function move(delta){const next=list.slice();[next[i+delta],next[i]]=[next[i],next[i+delta]];commit(rows,next)}
   up.disabled=i===0;down.disabled=i===list.length-1;up.setAttribute('aria-label',item.label+'上移');down.setAttribute('aria-label',item.label+'下移');
   const stop=button(item.hidden?'啟用':'停用',()=>commit(rows,list.map(r=>r.k===item.k?{...r,hidden:!item.hidden}:r)));
   stop.disabled=!item.hidden&&list.filter(r=>!r.hidden).length===1;
   const del=button('刪除分類',()=>{
    const affected=rows.filter(r=>r.cat===item.k), next=list.filter(r=>r.k!==item.k);
    if(!affected.length){if(confirm('刪除「'+item.label+'」分類？'))commit(rows,next);return}
    const f=mk('form'), l=mk('label','','把 '+affected.length+' 筆舊紀錄移到'),select=mk('select'),save=mk('button','option-button on','移轉並刪除');
    for(const dest of next.filter(r=>!r.hidden)){const o=mk('option','',dest.label);o.value=dest.k;select.append(o)}
    l.append(select);f.append(l,save,button('取消',()=>area.replaceChildren()));area.replaceChildren(f);area.scrollIntoView({block:'nearest'});select.focus();
    f.onsubmit=e=>{e.preventDefault();const dest=next.find(r=>r.k===select.value&&!r.hidden);if(dest&&confirm('將 '+affected.length+' 筆移到「'+dest.label+'」並刪除「'+item.label+'」？'))commit(rows.map(r=>r.cat===item.k?{...r,cat:dest.k}:r),next)};
   });
   del.disabled=!item.hidden&&list.filter(r=>!r.hidden).length===1;
   controls.append(button('改名',()=>edit(item)),up,down,stop,del);line.append(iconText(mk('div','option-name income-art-label'),iconChoice(item.k),item.label+(item.hidden?'（已停用）':'')),controls);listBody.append(line);
  }
 }
 draw();document.body.append(d);d.showModal();
}
const incomeGrid=mk('div','cats income-categories'), incomeAlert=mk('p','option-label');
incomeGrid.setAttribute('aria-label','收入分類');incomeAlert.setAttribute('role','status');incomeAlert.hidden=true;
$('cats').after(incomeGrid,incomeAlert);
const incomeCSS=mk('style');incomeCSS.textContent='.income-categories[hidden],.investment-quick[hidden]{display:none}.investment-quick{width:100%;min-height:46px;margin-bottom:9px;background:#f6e9d7;color:#805124}.income-quick-summary.investment-confirm{background:#f6e9d7;color:#805124}.income-categories .cat{padding:7px 4px;min-height:64px;overflow-wrap:anywhere}.income-categories .cat svg,.investment-quick svg{width:54px;height:54px}body[data-quick] .income-categories .cat svg,body[data-quick] .investment-quick svg{width:36px;height:36px}.investment-quick{display:flex;align-items:center;justify-content:center;gap:9px;min-height:64px;padding:5px 8px}.investment-quick svg{margin:0}.income-art-label{display:flex;align-items:center;gap:7px}.income-art-label svg{width:30px;height:30px;flex:none}.income-icon-preview svg{width:38px;height:38px}.income-quick-summary{padding:9px 11px;border-radius:12px;background:#eef5f7;color:#36566a;font-weight:700;overflow-wrap:anywhere}';document.head.append(incomeCSS);
 const iconArt={
 salary:['#d7e9f1','<rect x="7" y="17" width="34" height="23" rx="6" fill="#e8f4f8" stroke="#b8d7e6"/><path d="M9 20l12 9q3 2 6 0l12-9M9 36l9-8m21 8-9-8" fill="none" stroke="#b8d7e6"/><path d="M18 18c-4-1-3-6 1-6 0-5 7-6 9-1 5-1 7 5 3 7z" fill="#fffdf7" stroke="#c9dfe4"/>'],
 overtime:['#eae0f3','<path d="M34 5c-4 5-1 11 5 11-7 5-13-5-5-11Z" fill="#f9e0a6" stroke="#e8c98a" stroke-width="1.4"/><path d="M21 25v16m-8 0h18" fill="none" stroke="#c4acca" stroke-width="2.6"/><path d="M16 15h11l7 13H9Z" fill="#fbdca7" stroke="#e7c58d"/><path d="M14 31l-2 4m16-4 2 4" stroke="#efd5a4" stroke-width="1.5"/>'],
 interest:['#dbead9','<path d="M12 22h24l-2 17q-1 4-5 4H19q-4 0-5-4z" fill="#e4f4e8" stroke="#b9d6bf"/><rect x="12" y="19" width="24" height="5" rx="2.5" fill="#f5e2b6" stroke="#e2cc9f"/><path d="M24 19v-9m0 5c-9 0-11-4-9-8 5 0 8 2 9 8Zm0 1c0-6 4-10 10-10 0 5-4 9-10 10Z" fill="#c4ddb6" stroke="#a9c5a1" stroke-width="1.7"/><circle cx="24" cy="33" r="4.8" fill="#f7dda1" stroke="#dfc27d" stroke-width="1.4"/><path d="M24 31v4" stroke="#dcbd78" stroke-width="1.3"/>'],
 bonus:['#f4e4bb','<rect x="10" y="22" width="28" height="18" rx="4" fill="#fce7ba" stroke="#e8cd98"/><rect x="8" y="17" width="32" height="8" rx="3" fill="#fff1cd" stroke="#e8cd98"/><path d="M24 39V17m0 0c-4-12-15-9-10-3q3 3 10 3Zm0 0c4-12 15-9 10-3q-3 3-10 3Z" fill="none" stroke="#dfaf9f" stroke-width="2.5"/>'],
 sidejob:['#e0dcf0','<path d="M17 16v-4q0-2 3-2h8q3 0 3 2v4" fill="none" stroke="#bdaccd" stroke-width="2.5"/><rect x="8" y="15" width="32" height="24" rx="6" fill="#ebe4f4" stroke="#cdbedb"/><path d="M8 25q16 9 32 0" fill="none" stroke="#cdbedb"/><rect x="21" y="26" width="6" height="6" rx="2" fill="#ffe9af" stroke="#dfc990" stroke-width="1.4"/>'],
 other:['#f3dfdd','<path d="M14 17h20l5 20q0 5-5 5H14q-5 0-5-5z" fill="#f7e1de" stroke="#e7c1bd"/><path d="M14 17h20M17 16 14 9q5-3 10 0 5-3 10 0l-3 7" fill="#f9ece5" stroke="#e7c1bd"/><path d="M24 35c-9-5-5-11 0-7 5-4 9 2 0 7Z" fill="#eabbb9"/>'],
 dividend:['#dfead1','<path d="M24 27v13m-7 1h14" stroke="#cfb08c" stroke-width="3" fill="none"/><path d="M13 31c-10 0-10-13-2-16-1-8 9-12 13-6 6-6 13-1 13 5 9 3 8 15 0 17Z" fill="#d7eacb" stroke="#b3d2a7"/><circle cx="15" cy="23" r="4" fill="#ffe3a6" stroke="#e5ca89" stroke-width="1.3"/><circle cx="32" cy="22" r="4" fill="#ffe3a6" stroke="#e5ca89" stroke-width="1.3"/><circle cx="24" cy="14" r="3.5" fill="#ffe3a6" stroke="#e5ca89" stroke-width="1.3"/>'],
 transfer:['#f4dfcc','<path d="M4 25q0-3 4-4l13-2q3 0 3 4v12q0 3-3 3H8q-4 0-4-3z" fill="#e1eef1" stroke="#b6d0d8"/><path d="M10 26h14" fill="none" stroke="#b6d0d8"/><path d="M11 16Q23 3 34 16m-6 0 6 1 1-5" fill="none" stroke="#d2b38d" stroke-width="1.7"/><circle cx="23" cy="12" r="4" fill="#ffe5a6" stroke="#dfc085" stroke-width="1.4"/><path d="M28 27h17v11q0 3-3 3H31q-3 0-3-3z" fill="#f9e3c9" stroke="#e2c3a3"/><rect x="26" y="24" width="21" height="5" rx="2" fill="#fff0d8" stroke="#e2c3a3" stroke-width="1.5"/><path d="M35 33h4" stroke="#d1a982" stroke-width="1.5"/>']
};
const defaultIcon=Object.freeze({'薪水':'salary','加班費':'overtime','利息':'interest','獎金':'bonus','兼職':'sidejob','其他收入':'other','股息':'dividend',[investment]:'transfer'});
const iconOptions=Object.freeze({salary:'雲朵信封',overtime:'月亮桌燈',interest:'發芽存錢罐',bonus:'緞帶禮盒',sidejob:'小提包',other:'愛心荷包'});
const isIcon=k=>typeof k==='string'&&Object.hasOwn(iconOptions,k);
const iconChoice=(k)=>catalogue().find(r=>r.k===k)?.icon||defaultIcon[k]||'other';
function incomeArt(k){const [t,b]=iconArt[k]||iconArt.other;return '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><ellipse cx="26" cy="27" rx="22" ry="20" fill="'+t+'" opacity=".5"/><g stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+b+'</g></svg>'}
function iconText(el,k,label){el.innerHTML=incomeArt(k);el.append(mk('span','',label));return el}
let drawnCatalogue='';
// Like expenses, a category tap commits immediately. Details are optional afterwards.
const quickDetails=mk('div','det income-saved-details');
quickDetails.hidden=true;
$('det').after(quickDetails);
const quickStyle=mk('style');
quickStyle.textContent='.income-saved-details{min-height:0}.income-saved-details[hidden]{display:none}';
document.head.append(quickStyle);
let quickEntry=null;
function closeQuickDetails(){
 quickEntry=null;quickDetails.hidden=true;quickDetails.replaceChildren();
}
function openSavedDetails(record,k){
 closeQuickDetails();
 const state={k,id:record.id,note:record.note};quickEntry=state;
 const title=mk('div','t',catLabel(record.cat)+' 已記好，備註可不填');
 const note=mk('input');note.type='text';note.maxLength=80;note.placeholder='備註（可不填）';note.setAttribute('aria-label','備註');note.setAttribute('enterkeyhint','done');
 const status=mk('p','option-label');status.setAttribute('role','status');status.hidden=true;
 const done=mk('button','option-button option-next','完成，記下一筆');done.type='button';
 note.oninput=()=>{
  if(quickEntry!==state||key()!==k)return;
  const old=records(),row=old.find(r=>r.id===state.id);
  if(!row||row.note!==state.note){status.textContent='這筆紀錄已變動，請從明細修改。';status.hidden=false;return}
  const next={...row,note:note.value.trim()};
  if(!valid(next)||!saveBook(old.map(r=>r.id===row.id?next:r),catalogue(),k)){status.textContent='備註未儲存，金額紀錄仍保留。';status.hidden=false;return}
  state.note=next.note;status.hidden=true;refresh(true);
 };
 done.onclick=()=>{if(!status.hidden)return;closeQuickDetails();nextEntry()};
 quickDetails.append(title,note,status,done);quickDetails.hidden=false;
}
function openQuick(category){
 clearTimeout(baseTimer);
 const amount=Number(buf),k=key(),list=catalogue();
 const fail=msg=>{incomeAlert.textContent=msg;incomeAlert.hidden=false;settle(msg)};
 if(!amount){fail('先用下方鍵盤輸入金額');return}
 const old=records();let n;do{n=newLedgerId()}while(old.some(r=>r.id===n));
 const next={id:n,a:amount,cat:category,date:ymd(new Date(recTime())),note:''};
 if(!valid(next)||(category!==investment&&!list.some(r=>r.k===category&&!r.hidden))){fail('請確認日期、金額及分類');return}
 if(!saveBook(old.concat(next),list,k)){fail('這筆還沒有存好，金額已保留');return}
 incomeAlert.hidden=true;buf='';fresh=false;showAmt();refresh(true);
 openSavedDetails(next,k);face('happy',category===investment?'投資轉出記好了':'收入記好了');
 baseTimer=setTimeout(settle,2000);
}
function drawIncomeChoices(){
 const list=catalogue().filter(c=>!c.hidden), signature=JSON.stringify(list);if(signature===drawnCatalogue)return;drawnCatalogue=signature;
 incomeGrid.replaceChildren();
 for(const [i,c] of list.entries()){
  const b=mk('button','cat');b.type='button';
  iconText(b,iconChoice(c.k),c.label);b.onclick=()=>openQuick(c.k);incomeGrid.append(b);
 }
}
$('keys').addEventListener('click',()=>{closeQuickDetails();if(buf)incomeAlert.hidden=true});
function mode(next){closeQuickDetails();currentMode=next;for(const [b,v] of [[exp,'expense'],[inc,'income'],[inv,'investment']]){b.classList.toggle('on',v===next);b.setAttribute('aria-pressed',String(v===next))}
 $('cats').style.display=next==='expense'?'':'none';expenseTools.style.display=next==='expense'?'':'none';incomeTools.hidden=next!=='income';incomeGrid.hidden=next!=='income';incomeAlert.hidden=true;add.hidden=next!=='investment';if(next==='income')drawIncomeChoices()}
function select(next){if(editDraft&&next!=='expense'){$('edit-status').textContent='請先完成這筆修改';return}if(next!=='expense')hideDet();mode(next)}
iconText(add,'transfer','記一筆投資轉出');
 exp.onclick=()=>select('expense');inc.onclick=()=>select('income');inv.onclick=()=>select('investment');
add.onclick=()=>openQuick(investment);window.cloudLedgerUseExpense=()=>mode('expense');mode('expense');
function editor(record,asInvestment=record?.cat===investment,quick=null){
 closeQuickDetails();
 if(document.querySelector('.income-dialog[open]'))return;
 const k=key(), snapshot=get(k);
 const d=mk('dialog','income-dialog'), form=mk('form'), amt=mk('input'), date=mk('input'), pick=mk('select'), note=mk('input'), msg=mk('p','option-label');
 const title=mk('h2','',asInvestment?(record?'修改投資轉出':'記一筆投資轉出'):(record?'修改收入':'記一筆收入'));title.id='income-title';d.setAttribute('aria-labelledby',title.id);
 amt.type='number';amt.inputMode='numeric';amt.min='1';amt.max='99999999';amt.step='1';amt.required=true;amt.value=record?String(record.a):buf;
 date.type='date';date.required=true;date.value=record?.date||ymd(new Date(pickDate??Date.now()));
 note.maxLength=80;note.value=record?.note||'';
 if(asInvestment){const o=mk('option','',investment);o.value=investment;pick.append(o)}
 else {const available=catalogue().filter(r=>!r.hidden||r.k===record?.cat);if(record&&!available.some(r=>r.k===record.cat))available.push({k:record.cat,label:catLabel(record.cat)});for(const c of available){const o=mk('option','',c.label+(c.hidden?'（已停用）':''));o.value=c.k;pick.append(o)}}
 if(record)pick.value=record.cat;
 if(quick)form.append(iconText(mk('p','income-art-label income-quick-summary'+(asInvestment?' investment-confirm':'')),iconChoice(quick.category),catLabel(quick.category)+' · $'+money(quick.amount)));
 for(const [name,el] of [...(quick?[]:[['金額',amt],...(asInvestment?[]:[['分類',pick]])]),['日期',date],['備註（選填）',note]]){const l=mk('label','',name);l.append(el);form.append(l)}
 const buttons=mk('div','option-actions'), cancel=mk('button','option-button','取消'), saveBtn=mk('button','option-button on',asInvestment?'儲存投資轉出':'儲存收入');
 cancel.type='button';cancel.onclick=()=>d.close();saveBtn.type='submit';buttons.append(cancel,saveBtn);msg.setAttribute('role','status');if(asInvestment)form.append(mk('p','option-label','只記從生活帳戶撥出去的錢，不計入生活支出。'));form.append(msg,buttons);d.append(title,form);document.body.append(d);
 d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
 form.onsubmit=e=>{e.preventDefault();if(key()!==k||get(k)!==snapshot){msg.textContent='帳本已變動，請關閉後重試。';return}
 const old=records();let n=record?.id;if(!n)do{n=newLedgerId()}while(old.some(r=>r.id===n));
 const next={id:n,a:quick?.amount??Number(amt.value),cat:quick?.category??pick.value,date:date.value,note:note.value.trim()};
 if(!valid(next)||(!asInvestment&&next.cat!==record?.cat&&!catalogue().some(r=>r.k===next.cat&&!r.hidden))){msg.textContent='請確認日期及金額。';return}
 if(!saveBook(record?old.map(r=>r.id===n?next:r):old.concat(next),catalogue(),k)){msg.textContent='沒有儲存成功，原紀錄已保留。';return}
 d.close();if(!record){buf='';showAmt()}refresh(true);settle(asInvestment?'投資轉出記好了':'收入記好了')};
}
function row(r){
 const e=mk('div','row income-row');e.style.setProperty('--tint','#d5eadf');
 const label=mk('div','n',catLabel(r.cat));label.append(mk('small','',rocDisplay(r.date)+' · '+(r.source==='gugu'?'來自股股有錢賺'+(r.note?' · '+r.note:''):r.note||(r.cat===investment?'手動投資轉出':'手動收入'))));
 const outbound=r.cat===investment;if(outbound)e.classList.add('income-outbound');const art=mk('span','income-art-label');art.innerHTML=incomeArt(iconChoice(r.cat));e.append(art,label,mk('b',outbound?'':'income-green',displayCash(r.a,outbound?'−':'+')));
 if(!r.source){
  e.classList.add('income-manual');
  const edit=mk('button','income-row-action','✎'), del=mk('button','income-row-action');
  edit.type=del.type='button';edit.setAttribute('aria-label','修改');edit.title='修改';del.setAttribute('aria-label','刪除');del.title='刪除';del.innerHTML=TRASH;
  edit.onclick=()=>editor(r);del.onclick=()=>{const k=key(),snap=get(k);if(!confirm('刪除這筆手動紀錄？')||key()!==k||get(k)!==snap)return;if(saveBook(records().filter(x=>x.id!==r.id),catalogue(),k))refresh(true)};
  e.append(edit,del)
 }
 return e
}
const sum=(list,k='a')=>list.reduce((n,r)=>n+r[k],0);
let expandedIncomeMonth=null;
function totals(plus,minus,details){
 const el=mk('div','income-balance');let trigger=null;
 for(const [label,number] of [['收入',plus],['生活支出',minus],['生活結餘',plus-minus]]){
  const expandable=label==='收入'&&details&&details.rows.length>0;
  const b=mk(expandable?'button':'div',expandable?'income-total-toggle':'');
  b.append(mk('small','',label+(expandable?' ▾':'')),mk('b','',displayCash(Math.abs(number),number<0?'−':'')));el.append(b);
  if(expandable){b.type='button';trigger=b;}
 }
 if(trigger){const panel=mk('div','income-total-details'),source=breakdown(details.rows);panel.id='monthly-income-details';if(source)panel.append(source);for(const r of details.rows)panel.append(row(r));el.append(panel);
  const update=()=>{const open=expandedIncomeMonth===details.month;panel.hidden=!open;trigger.setAttribute('aria-expanded',String(open));trigger.setAttribute('aria-controls',panel.id);trigger.firstElementChild.textContent='收入 '+(open?'▴':'▾');};
  trigger.onclick=()=>{expandedIncomeMonth=expandedIncomeMonth===details.month?null:details.month;update();};update();
 }return el;
}
function breakdown(list){
 const sums=new Map();for(const r of list)sums.set(r.cat,(sums.get(r.cat)||0)+r.a);
 if(!sums.size)return null;
 const panel=mk('section','income-breakdown');panel.append(mk('h3','','收入來源'));
 const palette=['#507f9a','#a46781','#55876f','#7867a4','#9b7548','#9d5b50','#527d87'];
 const order=['股息',...cats,...catalogue().filter(r=>!cats.includes(r.k)).map(r=>r.k)];
 const rank=k=>order.includes(k)?order.indexOf(k):order.length;
 const used=new Set();for(const [k,value] of [...sums.entries()].sort((a,b)=>rank(a[0])-rank(b[0]))){
  const i=rank(k),row=mk('div','income-src-row'),dot=mk('span','income-dot');
  let color=palette[i];for(let j=0;!color||used.has(color);j++){const hue=((i+j*13)*137.508)%360;color='hsl('+hue.toFixed(2)+' 37% 47%)'}
  used.add(color);dot.style.backgroundColor=color;dot.setAttribute('aria-hidden','true');row.append(dot,mk('span','',catLabel(k)),mk('b','',displayCash(value)));panel.append(row);
 }return panel;
}
function download(name,blob){const a=mk('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;document.body.append(a);try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000)}}
window.cloudLedgerNormalizeIncomeReplica=raw=>{
 if(raw===null)return null;
 if(!Array.isArray(raw)||raw.length>20001)throw Error('雲端收入格式無法確認。');
 const sent=raw.filter(x=>x?.kind==='income-categories-v1');if(sent.length>1)throw Error('收入分類格式有誤。');
 const categories=sent.length?sent[0].categories:defaultCats;
 if(!Array.isArray(categories)||categories.length>120||categories.some(c=>!catRow(c))||!categories.some(c=>!c.hidden)||new Set(categories.map(c=>c.k)).size!==categories.length||new Set(categories.map(c=>c.label)).size!==categories.length)throw Error('雲端收入分類格式無法確認。');
 const rows=raw.filter(x=>x?.kind!=='income-categories-v1');
 if(rows.some(x=>!valid(x)||x.cat!==investment&&!categories.some(c=>c.k===x.cat))||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('雲端手動收支格式無法確認。');
 return [{kind:'income-categories-v1',categories:categories.map(({k,label,hidden,icon})=>({k,label,hidden,...(isIcon(icon)?{icon}:{})}))},...rows.map(({id,a,cat,date,note})=>({id,a,cat,date,note}))];
};
const incomeBackup=()=>({app:'cloud-ledger-income',version:2,rows:records(),categories:catalogue()});
function planIncome(x){
 if(!x||x.app!=='cloud-ledger-income'||![1,2].includes(x.version)||!Array.isArray(x.rows)||x.rows.length>20000||x.rows.some(r=>!valid(r))||new Set(x.rows.map(r=>r.id)).size!==x.rows.length)throw Error();
  if(x.version===2&&(!Array.isArray(x.categories)||x.categories.length>120||x.categories.some(c=>!catRow(c))||!x.categories.some(c=>!c.hidden)||new Set(x.categories.map(c=>c.k)).size!==x.categories.length||new Set(x.categories.map(c=>c.label)).size!==x.categories.length))throw Error();
  const sources=x.version===1?defaultCats.filter(c=>x.rows.some(r=>r.cat===c.k)):x.categories;
  if(x.rows.some(r=>r.cat!==investment&&!sources.some(c=>c.k===r.cat)))throw Error();
  const old=records(),ids=new Set(old.map(r=>r.id)),pristine=x.version===2&&!old.length&&!rawBook().some(r=>r?.kind==='income-categories-v1'),before=pristine?[]:catalogue(),next=[...before], remap=new Map();
  for(const c of sources){const matching=next.find(r=>r.k===c.k)||next.find(r=>r.label===c.label);remap.set(c.k,matching?.k||c.k);if(!matching)next.push(c)}
  if(next.length>120)throw Error();
  const added=x.rows.filter(r=>!ids.has(r.id)).map(({id,a,cat,date,note})=>({id,a,cat:cat===investment?cat:remap.get(cat),date,note}));
  const addedCats=next.length-before.length;
 const k=key(),snap=get(k);
 return {added,addedCats,changed:Boolean(added.length||addedCats),guard(){if(key()!==k||get(k)!==snap)throw Error('手動收支已變更，請重新比較。')},
   write(){if(!saveBook([...old,...added],next,k))throw Error('無法儲存手動收支。')},
   rollback(){if(!put(k,snap))throw Error('無法自動回復本機收支。') }};
}
window.cloudLedgerRecurringIncomeChoices=()=>catalogue().filter(c=>!c.hidden).map(({k,label})=>({key:k,label}));
window.cloudLedgerPostRecurringIncome=(expectedScope,rows)=>{
 if(scope()!==expectedScope||!rows.every(r=>valid(r)&&r.cat!==investment&&catalogue().some(c=>!c.hidden&&c.k===r.cat)))return false;
 const old=records(),occupied=new Set(old.map(r=>r.id)),fresh=rows.filter(r=>!occupied.has(r.id));
 if(fresh.length&&(!saveBook([...old,...fresh],catalogue()) ))return false;
 if(fresh.length)refresh(true);
 return true;
};
window.cloudLedgerIncomeBackup=incomeBackup;
window.cloudLedgerPlanIncomeRestore=planIncome;
function settings(body){
 const el=mk('div','income-link'), link=mk('button','option-button',linked()?'取消連結股息':'連結股股有錢賺'), info=mk('p','option-label'), msg=mk('p','option-label');
 const exportBtn=mk('button','option-button','備份手動收支'), importBtn=mk('button','option-button','還原手動收支'), f=mk('input');f.type='file';f.accept='.json,application/json';f.hidden=true;
 exportBtn.onclick=()=>download('雲朵記帳_手動收支_'+ymd(new Date())+'.json',new Blob([JSON.stringify(incomeBackup())],{type:'application/json'}));
 importBtn.onclick=()=>f.click();f.onchange=async()=>{
  const file=f.files?.[0], k=key(), snap=get(k);f.value='';if(!file)return;
  try{if(file.size>6e6)throw Error();const x=parse(await file.text());const plan=planIncome(x);
  const {added,addedCats}=plan; 
  if(!added.length&&!addedCats){msg.textContent='沒有可新增的紀錄或分類，原資料都保留。';return}
  if(!confirm('新增 '+added.length+' 筆紀錄、'+addedCats+' 個分類？原有資料不覆蓋。'))return;
  if(key()!==k||snap!==get(k))throw Error();plan.guard();plan.write();
  refresh(true);
  }catch{msg.textContent='備份無法匯入，原紀錄已保留。'}
 };
 link.disabled=!id();
 info.textContent=!id()?'請用相同 Google 帳號登入兩個 App，並啟用雲朵的雲端帳本。':!linked()?'連結後會在同一個瀏覽器自動顯示已入帳股息，不會另存第二筆。':dividends()===null?'請在同一瀏覽器開啟並解鎖股股有錢賺，以相同 Google 帳號登入，在股股設定同意帶入雲朵。':'已帶入 '+dividends().length+' 筆已確認的股息；金額以股股為準。';
 link.onclick=()=>{const uid=id();if(!uid)return;const old=linked();if(!put(grant+uid,old?null:'1')){msg.textContent='連結設定沒有儲存成功。';return}if(old)put(prefix+uid,null);refresh(true)};
 const oldTools=mk('details');oldTools.append(mk('summary','','單獨備份／還原手動收支'),exportBtn,importBtn,f);el.append(mk('div','dh','股息連結'),link,mk('p','option-label','請使用相同 Google 帳號連動。'),info,oldTools,msg);body.append(el);
 const stockEl=mk('div','income-link'),stockButton=mk('button','option-button',stockLinked()?'取消交易統計連結':'連結股股交易統計'),stockInfo=mk('p','option-label');
 stockButton.disabled=!id();stockInfo.textContent=!id()?'請先用相同 Google 帳號登入兩個 App。':!stockLinked()?'另行授權，只讀取每月買賣交割總額，不影響收支。':stockMonths()===null?'請在同一瀏覽器開啟並解鎖股股，於設定同意帶入交易統計。':'已連結股股每月交易總額。';
 stockButton.onclick=()=>{const who=id();if(!who)return;try{if(stockLinked()){localStorage.removeItem(stockGrant+who);localStorage.removeItem(stockPrefix+who);}else localStorage.setItem(stockGrant+who,'1');refresh(true);}catch{stockInfo.textContent='連結設定儲存失敗。';}};stockEl.append(mk('div','dh','股票交易統計連結'),stockButton,mk('p','option-label','請使用相同 Google 帳號連動。'),stockInfo);body.append(stockEl);
 const goalEl=mk('div','income-link'),goalButton=mk('button','option-button',id()&&get(goalApproval+id())==='1'?'停止收入連動':'允許億起有錢連動'),goalInfo=mk('p','option-label');
 goalButton.disabled=!id();
 goalInfo.textContent=id()&&get(goalApproval+id())==='1'?'已允許；只傳送億起有錢選定的手動收入，不傳備註或支出。':'只供存錢目標使用，不影響收支或小金庫。';
 goalButton.onclick=()=>{const who=id();if(!who)return;try{
  if(get(goalApproval+who)==='1'){localStorage.removeItem(goalApproval+who);localStorage.removeItem(goalPrefix+who)}
  else localStorage.setItem(goalApproval+who,'1');
  refresh(true);
 }catch{goalInfo.textContent='連動設定儲存失敗。'}};
 goalEl.append(mk('div','dh','億起有錢'),goalButton,mk('p','option-label','請使用相同 Google 帳號連動。'),goalInfo);body.append(goalEl);
}
const baseDraw=drawSheet;
drawSheet=()=>{
 if(S.mode==='stats')S.today=false;
 baseDraw();const body=$('sb');if(S.mode==='backup'){settings(body);return}
 const annual=S.annual===true,ym=String(S.y)+(annual?'':'-'+String(S.m+1).padStart(2,'0')),day=ymd(new Date());
 const matches=d=>S.today?d===day:d.startsWith(ym+'-');
 const plus=incoming().filter(r=>matches(r.date)).sort((a,b)=>b.date.localeCompare(a.date));
 const minus=recs.filter(r=>matches(ymd(new Date(r.t))));
 if(S.mode==='detail'&&(S.cat!=null||Object.keys(S.paymentFilters||{}).length))return;
 const out=plus.filter(r=>r.cat===investment), incomes=plus.filter(r=>r.cat!==investment);
 const summary=totals(sum(incomes),sum(minus),S.mode==='stats'?{month:ym,rows:incomes}:null);body.querySelector('.tabs')?.after(summary);
 if(S.mode==='stats'){const investmentCard=investmentSummary(ym,out,annual);if(investmentCard)summary.after(investmentCard);}
 if(S.mode!=='stats'&&incomes.length){body.append(mk('div','dh','收入明細'));for(const r of incomes)body.append(row(r))}
 if(S.mode!=='stats'&&out.length){body.append(mk('div','dh','投資轉出明細'));for(const r of out)body.append(row(r))}
};

/* Daily overview is read-only and calculated from the same records as month/year.
   No extra database records, no separate sync or restore schema. */
const dailyCSS=mk('style');dailyCSS.textContent=`
.hd-actions{display:flex;align-items:center;gap:5px;flex:none}.hd-actions .tg{white-space:nowrap;padding-inline:8px}
#daily-summary-open{background:#fff9eb;border-color:#e9d9bd;color:#967e65}
#daily-summary-dialog{box-sizing:border-box;position:fixed;inset:auto 0 0;margin:0 auto;width:min(100%,480px);max-width:100%;max-height:90dvh;overflow:auto;overscroll-behavior:contain;border:1px solid #ecdcc4;border-radius:22px 22px 0 0;background:#fffdf8;color:var(--ink);padding:0 13px max(16px,env(safe-area-inset-bottom))}
#daily-summary-dialog::backdrop{background:#6b5a4e55}
#daily-summary-dialog .ph{position:sticky;top:0;background:#fffdf8;z-index:1;margin-bottom:4px;padding:11px 0}
.daily-nav{display:grid;grid-template-columns:38px minmax(0,1fr) 38px;gap:7px;align-items:center;margin:5px 0 10px}
.daily-nav .mb{width:36px;min-height:36px;border-radius:50%;margin:auto;font-size:21px;line-height:1}
.daily-nav .mb:disabled{opacity:.35;cursor:default}
.daily-date-label{display:grid;place-items:center;position:relative;min-height:42px;border:1px solid #e6d8c4;background:#fffcf5;border-radius:12px;gap:0;padding:4px;overflow:hidden;text-align:center;cursor:pointer}
.daily-date-label b{font-size:15px}.daily-date-label small{display:block;color:#a58e78;font-size:11px}
#daily-summary-date{position:absolute;inset:0;opacity:0;width:100%;height:100%;border:0;padding:0;cursor:pointer;font-size:16px}
.daily-date-label:focus-within{outline:2px solid #b9cbd4;outline-offset:2px}
.daily-caption{font-size:13px;color:var(--soft);margin:6px 0;text-align:center}
.daily-sect{border:1px solid #e9dece;border-radius:14px;background:#fffcf6;padding:8px 10px;margin:8px 0}
.daily-sect h3{font-size:14px;color:#927a63;margin:0 0 4px}.daily-break-row{display:grid;grid-template-columns:9px minmax(0,1fr) auto;gap:7px;align-items:center;min-height:28px;font-size:14px}
.daily-break-row i{width:8px;height:8px;border-radius:50%}.daily-break-row span{min-width:0;overflow-wrap:anywhere}
.daily-break-row b{white-space:nowrap;font-weight:600}
.daily-invest{display:flex;justify-content:space-between;gap:6px;font-size:13px;border-radius:12px;padding:8px 10px;background:#f6ecdd;border:1px solid #eadcc6;margin:7px 0;color:#8c7457}
.daily-details{border:1px solid #e8ddce;background:#fffdf7;border-radius:13px;padding:9px 11px;margin:8px 0}
.daily-details>summary{font-size:14px;font-weight:600;cursor:pointer;color:#8c7661}
.daily-detail-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;padding:7px 0;border-top:1px solid #eee5d8}
.daily-detail-row:first-of-type{margin-top:5px}.daily-detail-row span{font-size:14px;overflow-wrap:anywhere}.daily-detail-row small{display:block;color:#aa9785;font-size:11px;overflow-wrap:anywhere}.daily-detail-row b{font-size:14px;white-space:nowrap}
@media(max-width:340px){.hd-actions{gap:3px}.hd-actions .tg{padding-inline:5px;font-size:11px}.hd h3{font-size:13px}}
`;document.head.append(dailyCSS);
let dailyState=null;
const shiftDaily=(date,step)=>{const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+step);return ymd(d)};
function dailyOpen(){
 if(dailyState?.dialog.open)return;
 const dialog=mk('dialog');dialog.id='daily-summary-dialog';dialog.setAttribute('aria-labelledby','daily-summary-title');
 const head=mk('div','ph'),title=mk('b','','日小結'),close=mk('button','','×');title.id='daily-summary-title';close.type='button';close.setAttribute('aria-label','關閉日小結');close.onclick=()=>dialog.close();head.append(title,close);
 const nav=mk('div','daily-nav'),prev=mk('button','mb','‹'),next=mk('button','mb','›');prev.type=next.type='button';prev.setAttribute('aria-label','前一天');next.setAttribute('aria-label','後一天');
 const choose=mk('label','daily-date-label'),dateText=mk('b'),relative=mk('small'),field=mk('input');field.type='date';field.id='daily-summary-date';field.setAttribute('aria-label','選擇日小結日期');choose.append(dateText,relative,field);nav.append(prev,choose,next);
 const content=mk('div','daily-content');dialog.append(head,nav,content);document.body.append(dialog);
 dailyState={dialog,scope:key(),day:ymd(new Date()),dateText,relative,field,next,content,expanded:false};
 const select=d=>{if(!dailyState||!isDate(d)||d>ymd(new Date())){dailyDraw();return}dailyState.day=d;dailyState.expanded=false;dailyDraw()};
 prev.onclick=()=>select(shiftDaily(dailyState.day,-1));next.onclick=()=>select(shiftDaily(dailyState.day,1));field.onchange=()=>select(field.value);
 dialog.addEventListener('close',()=>{if(dailyState?.dialog===dialog)dailyState=null;dialog.remove()},{once:true});
 dialog.showModal();dailyDraw();
}
function dailyDraw(){
 const q=dailyState;if(!q?.dialog.open)return;
 if(q.scope!==key()){q.dialog.close();return} // no stale view when accounts change
 const today=ymd(new Date());if(q.day>today)q.day=today;
 q.dateText.textContent=rocDisplay(q.day);q.relative.textContent=q.day===today?'今天 · 點此選日期':q.day===shiftDaily(today,-1)?'昨天 · 點此選日期':'點此選日期';
 q.field.value=q.day;q.field.max=today;q.next.disabled=q.day>=today;
 const expenses=recs.filter(r=>ymd(new Date(r.t))===q.day).sort((a,b)=>b.t-a.t),allExtra=incoming().filter(r=>r.date===q.day),incomes=allExtra.filter(r=>r.cat!==investment),transfers=allExtra.filter(r=>r.cat===investment);
 const out=q.content;out.replaceChildren(totals(sum(incomes),sum(expenses),null));
 const count=expenses.length+incomes.length+transfers.length;
 out.append(mk('div','daily-caption',count?'當日共 '+count+' 筆紀錄':'這一天還沒有記帳紀錄'));
 if(transfers.length){const box=mk('div','daily-invest');box.append(mk('span','','投資轉出（另計）'),mk('b','',displayCash(sum(transfers))));out.append(box)}
 if(expenses.length){
  const section=mk('section','daily-sect');section.append(mk('h3','','生活支出分類'));
  const groups=new Map();for(const r of expenses)groups.set(r.c,(groups.get(r.c)||0)+r.a);
  for(const [c,a] of [...groups.entries()].sort((a,b)=>b[1]-a[1])){const line=mk('div','daily-break-row'),dot=mk('i');dot.style.background=BAR[c]||'#b8a9a0';line.append(dot,mk('span','',CATS[c]?.[0]||'其他'),mk('b','',displayCash(a)));section.append(line)}
  out.append(section);
 }
 const incs=breakdown(incomes);if(incs)out.append(incs);
 if(count){
  const details=mk('details','daily-details');details.open=q.expanded;details.append(mk('summary','','當日明細（'+count+' 筆）'));
  details.addEventListener('toggle',()=>{if(dailyState===q&&details.isConnected)q.expanded=details.open});
  function addDetail(label,sub,value,sign=''){const line=mk('div','daily-detail-row'),text=mk('span','',label);if(sub)text.append(mk('small','',sub));line.append(text,mk('b','',displayCash(value,sign)));details.append(line)}
  for(const r of expenses){const t=new Date(r.t);addDetail(CATS[r.c]?.[0]+(r.s?' · '+r.s:''),[t.toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false}),r.p,r.f,r.n].filter(Boolean).join(' · '),r.a,'−')}
  for(const r of incomes)addDetail(catLabel(r.cat),[r.source==='gugu'?'來自股股有錢賺':'收入',r.note].filter(Boolean).join(' · '),r.a,'+');
  for(const r of transfers)addDetail('投資轉出',r.note||'',r.a,'−');
  out.append(details);
 }
}
$('daily-summary-open').onclick=dailyOpen;

const baseRender=render;render=()=>{baseRender();dailyDraw();const today=ymd(new Date()), extra=incoming().filter(r=>r.date===today);if(!extra.length)return;const l=$('list');l.querySelector('.empty-note')?.remove();$('lh').textContent='今天的明細（'+(recs.filter(r=>ymd(new Date(r.t))===today).length+extra.length)+' 筆）';for(const r of extra.slice(0,3).reverse())l.prepend(row(r));while(l.childElementCount>3)l.lastElementChild.remove()};
exportExcel=say=>{try{const rows=[['日期','金額','大分類','細項','付款方式','扣款來源','備註','收支','來源','實際刷卡總額','他人分攤']];
 const data=[...recs.map(r=>{const total=window.cloudLedgerGetSplitTotal?.(r);return [ymd(new Date(r.t)),r.a,CATS[r.c][0],r.s,r.p,r.f,r.n,'支出','',total??'',total!=null?Math.max(0,total-r.a):'']}),...incoming().map(r=>[r.date,r.a,catLabel(r.cat),'','','',r.note,r.cat===investment?'投資轉出':'收入',r.source==='gugu'?'股股有錢賺':'手動'])];
 rows.push(...data.sort((a,b)=>a[0].localeCompare(b[0])));download('雲朵記帳_明細_'+ymd(new Date())+'.xlsx',makeLedgerWorkbook(rows));say('已產生 Excel 明細。');
 }catch{say('無法匯出 Excel，請再試一次')}};
let previous;function refresh(force=false){publishGoalIncome();if(quickEntry&&(quickEntry.k!==key()||!records().some(r=>r.id===quickEntry.id)))closeQuickDetails();const who=id(),snap=JSON.stringify([key(),get(key()),who,linked(),who?get(prefix+who):null,stockLinked(),who?get(stockPrefix+who):null]);if(!force&&snap===previous)return;previous=snap;if(currentMode==='income')drawIncomeChoices();render();if(!$('sheet').hidden&&!document.querySelector('.income-dialog[open]'))drawSheet()}
window.cloudLedgerRefreshIncome=refresh;
addEventListener('storage',e=>{if(!e.key||e.key.startsWith(prefix)||e.key.startsWith(grant)||e.key.startsWith(stockPrefix)||e.key.startsWith(stockGrant)||e.key.startsWith(goalRequest)||e.key.startsWith(goalApproval)||e.key===key())refresh()});
addEventListener('focus',()=>refresh());document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
refresh(true);
})();
