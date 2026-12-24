(() => {
'use strict';
const prefix='cloud-ledger-recurring-v1:', scope=()=>window.cloudLedgerIncomeScope?.()||'guest', key=()=>prefix+scope();
const monthIndex=date=>date.getFullYear()*12+date.getMonth();
const monthString=m=>Math.floor(m/12)+'-'+String(m%12+1).padStart(2,'0');
const monthNumber=s=>{const m=/^(20\d{2})-(0[1-9]|1[0-2])$/.exec(s);return m?Number(m[1])*12+Number(m[2])-1:NaN};
const dateFor=(m,day)=>new Date(Math.floor(m/12),m%12,Math.min(day,new Date(Math.floor(m/12),m%12+1,0).getDate()),12).getTime();
const isIncome=r=>r?.kind==='income';
const titleFor=income=>income?'定期收入':'定期支出';
const validCategory=x=>isIncome(x)?typeof x.category==='string'&&(['薪水','加班費','利息','獎金','兼職','其他收入'].includes(x.category)||/^custom:[a-f0-9-]{36}$/.test(x.category)):Number.isInteger(x.category)&&x.category>=0&&x.category<CATS.length;
const validChoice=v=>v==null||(typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=24);
const expenseFields=r=>isIncome(r)?{}:{...(r.p?{p:r.p}:{}),...(r.f?{f:r.f}:{})};
const valid=x=>x&&typeof x.id==='string'&&/^[a-f0-9-]{36}$/.test(x.id)&&typeof x.name==='string'&&x.name.length>0&&x.name.length<=40&&Number.isInteger(x.amount)&&x.amount>0&&x.amount<=99999999&&Number.isInteger(x.day)&&x.day>0&&x.day<=31&&(x.kind===undefined||x.kind==='income')&&validCategory(x)&&validChoice(x.p)&&validChoice(x.f)&&Number.isInteger(x.next)&&x.next>=24000&&x.next<25200&&typeof x.active==='boolean'&&(x.end==null||(Number.isInteger(x.end)&&x.end>=24000&&x.end<25200));
const ended=rule=>rule.end!=null&&rule.next>rule.end;
function read(k){const s=localStorage.getItem(k),v=s===null?[]:JSON.parse(s);if(!Array.isArray(v)||v.length>40||v.some(x=>!valid(x))||new Set(v.map(x=>x.id)).size!==v.length)throw Error('定期支出設定無法讀取，未變更資料。');return v}
function write(k,rows){localStorage.setItem(k,JSON.stringify(rows));window.cloudLedgerRequestFullSync?.()}
function occurrenceId(template,month){
 let n=0xCBF29CE484222325n;
 for(const c of template+':'+month)n=BigInt.asUintN(64,(n^BigInt(c.charCodeAt(0)))*0x100000001B3n);
 return Number(n&0x1fffffffffffffn)||1;
}
const locked=(k,job)=>navigator.locks?.request ? navigator.locks.request(k,job):Promise.resolve().then(job);
let working=false;
async function generate(){
 if(working||document.hidden||editDraft||document.querySelector('.income-dialog[open],#backupDiff[open]'))return;
 working=true;
 const k=key(), who=scope();
 try{await locked(k,()=>{
  if(key()!==k||document.hidden||editDraft||document.querySelector('.income-dialog[open],#backupDiff[open]'))return;
  if(who!=='guest'&&!window.cloudLedgerRecurringReady?.())return;
  const templates=read(k),today=new Date(),m=monthIndex(today);
  if(!templates.some(rule=>rule.active&&!ended(rule)&&rule.next<=m))return;
  const old=recs;
  if(who==='guest'){
   const stored=JSON.parse(localStorage.getItem(KEY)||'[]');
   if(JSON.stringify(stored)!==JSON.stringify(old))return;
  }
  const existing=new Map(old.map(r=>[r.id,r])), added=[], incomes=[];
  const availableIncome=new Set((window.cloudLedgerRecurringIncomeChoices?.()||[]).map(c=>c.key));
  const endOfToday=new Date(today.getFullYear(),today.getMonth(),today.getDate(),23,59,59).getTime();
  let changed=false;
  for(const rule of templates){
   if(!rule.active||(isIncome(rule)&&!availableIncome.has(rule.category)))continue;
   while(!ended(rule)&&rule.next<=m&&dateFor(rule.next,rule.day)<=endOfToday){
    const id=occurrenceId(rule.id,rule.next);
    if(isIncome(rule)){
     incomes.push({id,a:rule.amount,cat:rule.category,date:ymd(new Date(dateFor(rule.next,rule.day))),note:rule.name});
    }else if(!existing.has(id)){
     const record={id,a:rule.amount,c:rule.category,t:dateFor(rule.next,rule.day),s:null,p:rule.p??null,f:rule.f??null,n:rule.name};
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
  if(incomes.length&&!window.cloudLedgerPostRecurringIncome?.(who,incomes))return;
  // Advance only after both streams were saved; retries are safe because occurrence ids are stable.
  write(k,templates);
  if(added.length){render();if(!$('sheet').hidden)drawSheet();}
 });}catch(e){const p=document.querySelector('.recurring-dialog [role=status]');if(p)p.textContent=e.message||'定期支出暫時無法處理。'}
 finally{working=false;}
}
const css=mk('style');css.textContent='.recurring-launch{white-space:nowrap}.recurring-launch[hidden]{display:none}.recurring-dialog .option-actions{flex-wrap:wrap}.recurring-dialog .option-item{display:block}.recurring-dialog .option-name{overflow-wrap:anywhere}.recurring-dialog .recurring-payment{display:block;overflow-wrap:anywhere;margin-top:3px}.recurring-dialog{max-height:82dvh}';document.head.append(css);
const open=mk('button','option-button recurring-launch','定期支出'), openIncome=mk('button','option-button recurring-launch','定期收入');
const expenseBtn=document.querySelector('.income-mode button');
open.type=openIncome.type='button';$('voice-open').before(open);open.onclick=()=>manager(false);
document.querySelector('.income-category-actions')?.append(openIncome);openIncome.onclick=()=>manager(true);
const estate=new MutationObserver(()=>{open.hidden=expenseBtn?.getAttribute('aria-pressed')!=='true'});
if(expenseBtn)estate.observe(expenseBtn,{attributes:true,attributeFilter:['aria-pressed']});
function manager(income){
 const kindTitle=titleFor(income);
 if(document.querySelector('.recurring-dialog[open]'))return;
 const d=mk('dialog','income-dialog recurring-dialog'), h=mk('h2','',kindTitle), body=mk('div'), msg=mk('p','option-label');
 h.id='recurring-title';d.setAttribute('aria-labelledby',h.id);msg.setAttribute('role','status');
 const button=(text,fn)=>{const b=mk('button','option-button',text);b.type='button';b.onclick=fn;return b};
 d.append(h,mk('p','option-label','每月到期後，開啟雲朵就會補記。當月金額可在明細修改，不影響下個月。已開啟雲端同步的帳本，排程會一併同步。'),body,msg,button('關閉',()=>d.close()));
 const k=key();let snap=localStorage.getItem(k);
 const fail=e=>{msg.textContent=e.message||'沒有儲存成功，原資料已保留。'};
 async function set(update){
  try{await locked(k,()=>{
   if(key()!==k||localStorage.getItem(k)!==snap)throw Error('帳本或排程已變動，請關閉後再重試。');
   write(k,update(read(k)));snap=localStorage.getItem(k);draw();
  })}catch(e){fail(e)}
 }
 function draw(){
  body.replaceChildren();msg.textContent='';const allRules=read(k), rules=allRules.filter(r=>isIncome(r)===income), editArea=mk('div'),list=mk('div','option-list');
  const plus=button('＋新增'+kindTitle,()=>editor());plus.disabled=allRules.length>=40;body.append(plus,editArea,list);
  function editor(rule){
   const form=mk('form'), title=mk('input'), amount=mk('input'), day=mk('input'), start=mk('input'), end=mk('input'), cat=mk('select'), pay=mk('select'), funding=mk('select'), submit=mk('button','option-button on','儲存排程');
   title.required=amount.required=day.required=start.required=true;title.maxLength=40;title.placeholder=income?'例如：薪水':'例如：房租';title.value=rule?.name||(income?'薪水':'');
   amount.type=day.type='number';amount.inputMode=day.inputMode='numeric';amount.min=day.min='1';amount.max='99999999';day.max='31';amount.step=day.step='1';amount.value=rule?.amount||'';day.value=rule?.day||'';
   start.type='month';start.value=monthString(monthIndex(new Date())+1);start.min=monthString(monthIndex(new Date()));start.max='2099-12';
   end.type='month';end.value=rule?.end==null?'':monthString(rule.end);end.min='2000-01';end.max='2099-12';
   const choices=income?(window.cloudLedgerRecurringIncomeChoices?.()||[]):CATS.map(([label],key)=>({key,label}));
   cat.required=true;
   if(income){const placeholder=mk('option','','請選分類');placeholder.value='';placeholder.disabled=true;cat.append(placeholder)}
   for(const {key,label} of choices){const o=mk('option','',label);o.value=key;cat.append(o)}
   const proposed=rule?.category??(income?(choices.find(c=>c.key==='薪水')?.key??choices[0]?.key??''):5);
   cat.value=choices.some(c=>c.key===proposed)?proposed:'';
   if(!income){
    for(const [field,select] of [['p',pay],['f',funding]]){
     const empty=mk('option','','未設定');empty.value='';select.append(empty);
     const active=optionsFor(field).filter(row=>!row.hidden);
     for(const row of active){const o=mk('option','',row.name);o.value=row.name;select.append(o)}
     const prior=rule?.[field]??'';
     if(prior&&!active.some(row=>row.name===prior)){const old=mk('option','',prior+'（原設定）');old.value=prior;select.append(old)}
     select.value=prior;
    }
   }
   for(const [label,control] of [['名稱',title],['每月金額',amount],['每月幾號',day],[income?'收入分類':'支出分類',cat],...(income?[]:[['付款方式（選填）',pay],['扣款來源（選填）',funding]]),...(rule?[]:[['開始月份',start]]),['最後入帳月份（選填）',end]]){const l=mk('label','',label);l.append(control);form.append(l)}
   form.append(button('清除期限',()=>{end.value='';end.focus()}),mk('p','option-label','最後一個月也會入帳；留空就不限期限。短月仍記在月底。'),submit,button('取消',()=>editArea.replaceChildren()));editArea.replaceChildren(form);title.focus();
   form.onsubmit=e=>{e.preventDefault();
    const endAt=end.value===''?null:monthNumber(end.value), current=monthIndex(new Date()), renewal=Boolean(rule&&ended(rule)&&(endAt==null||endAt>=current));
    const next={id:rule?.id||crypto.randomUUID(),name:title.value.trim(),amount:Number(amount.value),day:Number(day.value),...(income?{kind:'income'}:{}),category:income?cat.value:Number(cat.value),next:renewal?Math.max(rule.next,current):rule?.next??monthNumber(start.value),active:rule?.active??true,end:endAt,...(income?{}:{...(pay.value?{p:pay.value}:{}),...(funding.value?{f:funding.value}:{})})};
    if(!rule&&next.end!=null&&next.end<next.next){fail(Error('最後入帳月份不能早於開始月份。'));return}
    if(!valid(next)||(!rule&&next.next<monthIndex(new Date()))){fail(Error('請確認金額、日期和名稱。'));return}
    set(rules=>rule?rules.map(item=>item.id===rule.id?next:item):[...rules,next]);};
  }
  for(const rule of rules){
   const item=mk('div','option-item'), controls=mk('div','option-actions');
   const unavailable=income&&!window.cloudLedgerRecurringIncomeChoices?.().some(c=>c.key===rule.category);
   const status=ended(rule)?'已到期':unavailable?'分類已停用或刪除，請修改排程':rule.active?'下次入帳：'+ymd(new Date(dateFor(rule.next,rule.day))):'已暫停';
   item.append(mk('div','option-name',rule.name+' · 每月 '+rule.day+' 日 · '+fmt(rule.amount)),mk('small','',status+' · '+(rule.end==null?'無期限':'最後入帳：'+monthString(rule.end))),controls);
   if(!income&&(rule.p||rule.f))item.insertBefore(mk('small','recurring-payment', [rule.p?'付款：'+rule.p:'',rule.f?'扣款：'+rule.f:''].filter(Boolean).join(' · ')),controls);
   const pause=button(rule.active?'暫停':'恢復',()=>set(all=>all.map(r=>r.id===rule.id?{...r,active:!r.active,next:r.active?r.next:Math.max(r.next,monthIndex(new Date()))}:r)));
   controls.append(button('修改排程',()=>editor(rule)));
   if(!ended(rule))controls.append(pause);
   if(!income&&!ended(rule)&&rule.active)controls.append(button('本期略過',()=>{
    const period=monthString(rule.next);
    if(confirm('略過 '+period+' 的「'+rule.name+'」？只跳過這一期；已入帳的支出不會變動。'))
     set(all=>all.map(r=>r.id===rule.id?{...r,next:r.next+1}:r));
   }));
   controls.append(button('刪除排程',()=>{if(confirm('只刪排程，保留已入帳的'+(income?'收入':'支出')+'。確定刪除？'))set(all=>all.filter(r=>r.id!==rule.id));}));
   list.append(item);
  }
 }
 d.addEventListener('close',()=>{d.remove();generate()},{once:true});document.body.append(d);try{draw()}catch(e){fail(e)}d.showModal();
}
const normalizeRule=r=>{const {id,name,amount,day,category,next,active,end,kind}=r;return {id,name,amount,day,category,next,active,end:end??null,...(kind==='income'?{kind}:{}),...expenseFields(r)}};
window.cloudLedgerNormalizeRecurringReplica=raw=>{
 if(raw===null)return null;
 if(!Array.isArray(raw)||raw.length>40||raw.some(x=>!valid(x))||new Set(raw.map(x=>x.id)).size!==raw.length)throw Error('雲端定期排程格式無法確認。');
 return raw.map(normalizeRule);
};
window.cloudLedgerRecurringBackup=()=>read(key());
window.cloudLedgerPlanRecurringRestore=rows=>{
 if(!Array.isArray(rows)||rows.length>40||rows.some(x=>!valid(x))||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('備份的定期排程格式不正確。');
 const k=key(),snap=localStorage.getItem(k),old=read(k),ids=new Set(old.map(x=>x.id));
 const added=rows.filter(x=>!ids.has(x.id)).map(normalizeRule);
 if(old.length+added.length>40)throw Error('合併後定期排程超過 40 個。');
 return {added,changed:Boolean(added.length),guard(){if(key()!==k||localStorage.getItem(k)!==snap)throw Error('定期排程已變更，請重新比較。')},
 write(){write(k,[...old,...added])},rollback(){if(snap===null)localStorage.removeItem(k);else localStorage.setItem(k,snap)}};
};
window.cloudLedgerCheckRecurring=generate;
addEventListener('focus',generate);document.addEventListener('visibilitychange',generate);addEventListener('online',generate);
setInterval(generate,15000);setTimeout(generate,200);
})();
