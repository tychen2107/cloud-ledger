(() => {
'use strict';
const prefix='cloud-ledger-recurring-v1:', scope=()=>window.cloudLedgerIncomeScope?.()||'guest', key=()=>prefix+scope();
const monthIndex=date=>date.getFullYear()*12+date.getMonth();
const monthString=m=>Math.floor(m/12)+'-'+String(m%12+1).padStart(2,'0');
const monthNumber=s=>{const m=/^(20\d{2})-(0[1-9]|1[0-2])$/.exec(s);return m?Number(m[1])*12+Number(m[2])-1:NaN};
const dateFor=(m,day)=>new Date(Math.floor(m/12),m%12,Math.min(day,new Date(Math.floor(m/12),m%12+1,0).getDate()),12).getTime();
const valid=x=>x&&typeof x.id==='string'&&/^[a-f0-9-]{36}$/.test(x.id)&&typeof x.name==='string'&&x.name.length>0&&x.name.length<=40&&Number.isInteger(x.amount)&&x.amount>0&&x.amount<=99999999&&Number.isInteger(x.day)&&x.day>0&&x.day<=31&&Number.isInteger(x.category)&&x.category>=0&&x.category<CATS.length&&Number.isInteger(x.next)&&x.next>=24000&&x.next<25200&&typeof x.active==='boolean';
function read(k){const s=localStorage.getItem(k),v=s===null?[]:JSON.parse(s);if(!Array.isArray(v)||v.length>40||v.some(x=>!valid(x))||new Set(v.map(x=>x.id)).size!==v.length)throw Error('定期支出設定無法讀取，未變更資料。');return v}
function write(k,rows){localStorage.setItem(k,JSON.stringify(rows))}
function occurrenceId(template,month){
 let n=0xCBF29CE484222325n;
 for(const c of template+':'+month)n=BigInt.asUintN(64,(n^BigInt(c.charCodeAt(0)))*0x100000001B3n);
 return Number(n&0x1fffffffffffffn)||1;
}
const locked=(k,job)=>navigator.locks?.request ? navigator.locks.request(k,job):Promise.resolve().then(job);
let working=false;
async function generate(){
 if(working||document.hidden||editDraft||document.querySelector('.recurring-dialog[open]'))return;
 working=true;
 const k=key(), who=scope();
 try{await locked(k,()=>{
  if(key()!==k||document.hidden||editDraft||document.querySelector('.recurring-dialog[open]'))return;
  if(who!=='guest'&&!window.cloudLedgerRecurringReady?.())return;
  const templates=read(k),today=new Date(),m=monthIndex(today);
  if(!templates.some(rule=>rule.active&&rule.next<=m))return;
  const old=recs;
  if(who==='guest'){
   const stored=JSON.parse(localStorage.getItem(KEY)||'[]');
   if(JSON.stringify(stored)!==JSON.stringify(old))return;
  }
  const existing=new Map(old.map(r=>[r.id,r])), added=[];
  const endOfToday=new Date(today.getFullYear(),today.getMonth(),today.getDate(),23,59,59).getTime();
  let changed=false;
  for(const rule of templates){
   if(!rule.active)continue;
   while(rule.next<=m&&dateFor(rule.next,rule.day)<=endOfToday){
    const id=occurrenceId(rule.id,rule.next);
    if(!existing.has(id)){
     const record={id,a:rule.amount,c:rule.category,t:dateFor(rule.next,rule.day),s:null,p:null,f:null,n:rule.name};
     existing.set(id,record);added.push(record);
    }
    rule.next++;changed=true;
   }
  }
  if(!changed)return;
  if(added.length){
   recs=old.concat(added);
   if(!save()){recs=old;return}
  }
  // Advance the rule only after the expense records were saved. Stable ids make retries safe.
  write(k,templates);
  if(added.length){render();if(!$('sheet').hidden)drawSheet();}
 });}catch(e){const p=document.querySelector('.recurring-dialog [role=status]');if(p)p.textContent=e.message||'定期支出暫時無法處理。'}
 finally{working=false;}
}
const css=mk('style');css.textContent='.recurring-launch{display:block;margin:0 auto 9px}.recurring-launch[hidden]{display:none}.recurring-dialog .option-actions{flex-wrap:wrap}.recurring-dialog .option-item{display:block}.recurring-dialog .option-name{overflow-wrap:anywhere}.recurring-dialog{max-height:82dvh}';document.head.append(css);
const panel=$('manage-open').parentElement, open=mk('button','option-button recurring-launch','定期支出');
const expenseBtn=document.querySelector('.income-mode button');
open.type='button';panel.after(open);open.onclick=manager;
const estate=new MutationObserver(()=>{open.hidden=expenseBtn?.getAttribute('aria-pressed')!=='true'});
if(expenseBtn)estate.observe(expenseBtn,{attributes:true,attributeFilter:['aria-pressed']});
function manager(){
 if(document.querySelector('.recurring-dialog[open]'))return;
 const d=mk('dialog','income-dialog recurring-dialog'), h=mk('h2','','定期支出'), body=mk('div'), msg=mk('p','option-label');
 h.id='recurring-title';d.setAttribute('aria-labelledby',h.id);msg.setAttribute('role','status');
 const button=(text,fn)=>{const b=mk('button','option-button',text);b.type='button';b.onclick=fn;return b};
 d.append(h,mk('p','option-label','每月到期後，開啟雲朵就會補記。當月金額可在支出明細修改，不影響下個月。排程只存在這個瀏覽器，已入帳的支出照原本方式同步。'),body,msg,button('關閉',()=>d.close()));
 const k=key();let snap=localStorage.getItem(k);
 const fail=e=>{msg.textContent=e.message||'沒有儲存成功，原資料已保留。'};
 async function set(update){
  try{await locked(k,()=>{
   if(key()!==k||localStorage.getItem(k)!==snap)throw Error('帳本或排程已變動，請關閉後再重試。');
   write(k,update(read(k)));snap=localStorage.getItem(k);draw();
  })}catch(e){fail(e)}
 }
 function draw(){
  body.replaceChildren();msg.textContent='';const rules=read(k), editArea=mk('div'),list=mk('div','option-list');
  const plus=button('＋新增定期支出',()=>editor());plus.disabled=rules.length>=40;body.append(plus,editArea,list);
  function editor(rule){
   const form=mk('form'), title=mk('input'), amount=mk('input'), day=mk('input'), start=mk('input'), cat=mk('select'), submit=mk('button','option-button on','儲存排程');
   title.required=amount.required=day.required=start.required=true;title.maxLength=40;title.placeholder='例如：房租';title.value=rule?.name||'';
   amount.type=day.type='number';amount.inputMode=day.inputMode='numeric';amount.min=day.min='1';amount.max='99999999';day.max='31';amount.step=day.step='1';amount.value=rule?.amount||'';day.value=rule?.day||'';
   start.type='month';start.value=monthString(monthIndex(new Date())+1);start.min=monthString(monthIndex(new Date()));start.max='2099-12';
   for(const [i,c] of CATS.entries()){const o=mk('option','',c[0]);o.value=i;cat.append(o)}cat.value=rule?.category??5;
   for(const [label,control] of [['名稱',title],['每月金額',amount],['每月幾號',day],['支出分類',cat],...(rule?[]:[['開始月份',start]])]){const l=mk('label','',label);l.append(control);form.append(l)}
   form.append(mk('p','option-label','遇到沒有指定日期的月份，記在月底。'),submit,button('取消',()=>editArea.replaceChildren()));editArea.replaceChildren(form);title.focus();
   form.onsubmit=e=>{e.preventDefault();const next={id:rule?.id||crypto.randomUUID(),name:title.value.trim(),amount:Number(amount.value),day:Number(day.value),category:Number(cat.value),next:rule?.next??monthNumber(start.value),active:rule?.active??true};
    if(!valid(next)||(!rule&&next.next<monthIndex(new Date()))){fail(Error('請確認金額、日期和名稱。'));return}
    set(rules=>rule?rules.map(item=>item.id===rule.id?next:item):[...rules,next]);};
  }
  for(const rule of rules){
   const item=mk('div','option-item'), controls=mk('div','option-actions');
   item.append(mk('div','option-name',rule.name+' · 每月 '+rule.day+' 日 · '+fmt(rule.amount)),mk('small','',rule.active?'下次入帳：'+ymd(new Date(dateFor(rule.next,rule.day))):'已暫停'),controls);
   controls.append(button('修改排程',()=>editor(rule)),button(rule.active?'暫停':'恢復',()=>set(all=>all.map(r=>r.id===rule.id?{...r,active:!r.active,next:r.active?r.next:Math.max(r.next,monthIndex(new Date()))}:r))),button('刪除排程',()=>{if(confirm('只刪排程，保留已入帳的支出。確定刪除？'))set(all=>all.filter(r=>r.id!==rule.id));}));
   list.append(item);
  }
 }
 d.addEventListener('close',()=>{d.remove();generate()},{once:true});document.body.append(d);try{draw()}catch(e){fail(e)}d.showModal();
}
window.cloudLedgerCheckRecurring=generate;
addEventListener('focus',generate);document.addEventListener('visibilitychange',generate);addEventListener('online',generate);
setInterval(generate,15000);setTimeout(generate,200);
})();
