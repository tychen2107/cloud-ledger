/* 照片：存在 IndexedDB，雲端放 photos 子集合；帳本只記 ph:{d:版本,g:版本} */
(()=>{
const SLOTS=[['d','明細'],['g','商品']];
const idOf=(r,k)=>r.id+'-'+k+'-'+r.ph[k];
let dbp;
const open=()=>dbp||(dbp=new Promise((ok,no)=>{const q=indexedDB.open('cloud-ledger-photos',1);q.onupgradeneeded=()=>q.result.createObjectStore('p');q.onsuccess=()=>ok(q.result);q.onerror=()=>{dbp=null;no(q.error)}}));
const op=async(mode,fn)=>{const db=await open();return new Promise((ok,no)=>{const t=db.transaction('p',mode),q=fn(t.objectStore('p'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const read=id=>op('readonly',s=>s.get(id)),write=(id,v)=>op('readwrite',s=>s.put(v,id));
const remote=()=>window.cloudLedgerPhotoRemote?.ready()?window.cloudLedgerPhotoRemote:null;
async function data(id){
 const local=await read(id);if(local)return local.data;
 const c=remote();if(!c)return null;
 const got=await c.get(id);if(got)await write(id,{data:got,up:c.uid()});return got;
}
function compress(file){return new Promise((ok,no)=>{
 const url=URL.createObjectURL(file),img=new Image();
 img.onerror=()=>{URL.revokeObjectURL(url);no(Error('讀不到圖片'))};
 img.onload=()=>{URL.revokeObjectURL(url);
  let max=1280,q=.76,out='';
  for(let i=0;i<12;i++){
   const s=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');
   c.width=Math.max(1,Math.round(img.width*s));c.height=Math.max(1,Math.round(img.height*s));
   const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
   out=c.toDataURL('image/jpeg',q);if(out.length<=200000)return ok(out);
   if(q>.56)q-=.1;else max=Math.round(max*.82);
  }
  no(Error('圖片壓縮後仍太大'));
 };img.src=url;
})}
let busy=false;
async function tick(){
 if(busy)return;busy=true;
 try{
  for(const r of recs){ /* 舊版照片搬家 */
   if(!r.photo)continue;const old=r.photo,v=Date.now();
   await write(r.id+'-d-'+v,{data:old});r.ph={...r.ph,d:v};delete r.photo;
   if(!save()){r.photo=old;delete r.ph}else render();
  }
  const c=remote();
  if(c)for(const r of [...recs]){if(!r.ph)continue;for(const [k] of SLOTS){if(!r.ph[k])continue;
   const id=idOf(r,k),e=await read(id),uid=c.uid();
   if(e&&e.up!==uid){await c.put(id,e.data);await write(id,{data:e.data,up:uid})}
  }}
 }catch(e){console.warn('照片同步稍後再試',e)}finally{busy=false}
}
const dialog=mk('dialog','ph-view');dialog.setAttribute('aria-label','照片');document.body.append(dialog);
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
async function view(r){
 dialog.replaceChildren();
 for(const [k,label] of SLOTS){if(!r.ph?.[k])continue;
  const box=mk('figure'),cap=mk('figcaption','',label+'　載入中…');box.append(cap);dialog.append(box);
  data(idOf(r,k)).then(d=>{if(!d){cap.textContent=label+'：這台手機還沒有，請登入並連網';return}const i=mk('img');i.src=d;i.alt=label+'照片';box.append(i);cap.textContent=label}).catch(()=>cap.textContent=label+'：讀取失敗');
 }
 const x=mk('button','','關閉');x.type='button';x.onclick=()=>dialog.close();dialog.append(x);dialog.showModal();
}
const opened=new Set();
function panel(r,D){
 const wrap=mk('div','ph-panel');
 const draw=()=>{
  wrap.replaceChildren();
  const have=SLOTS.filter(([k])=>r.ph?.[k]).map(s=>s[1]);
  const head=mk('button','ph-head');head.type='button';
  head.append(mk('span','','照片｜'+(have.join('、')||'未附加')),mk('span','',opened.has(r.id)?'收起':have.length?'更改':'新增'));
  head.onclick=()=>{opened.has(r.id)?opened.delete(r.id):opened.add(r.id);draw()};wrap.append(head);
  if(!opened.has(r.id))return;
  const grid=mk('div','ph-grid');wrap.append(grid);
  for(const [k,label] of SLOTS){
   const cell=mk('div'),pick=mk('input');pick.type='file';pick.accept='image/*';pick.hidden=true;
   const b=mk('button','ph-slot',r.ph?.[k]?label+'（更換）':'＋ '+label);b.type='button';b.onclick=()=>pick.click();
   if(r.ph?.[k])data(idOf(r,k)).then(d=>{if(d){b.style.backgroundImage='url('+d+')';b.classList.add('has')}}).catch(()=>{});
   const commit=ph=>{const old=r.ph;if(Object.keys(ph).length)r.ph=ph;else delete r.ph;
    if(r!==editDraft&&!save()){if(old)r.ph=old;else delete r.ph;alert('照片沒有儲存成功，原紀錄保留。');return false}
    if(r!==editDraft)render();draw();return true};
   pick.onchange=async()=>{const f=pick.files[0];pick.value='';if(!f)return;
    try{const d=await compress(f),v=Date.now();await write(r.id+'-'+k+'-'+v,{data:d});
     if(recOf(r.id)!==r&&editDraft!==r){alert('帳本剛剛更新了，請再選一次照片。');return}
     if(commit({...r.ph,[k]:v}))tick()}catch(e){alert('照片沒有加入：'+e.message)}};
   cell.append(b,pick);
   if(r.ph?.[k]){const rm=mk('button','ph-remove','移除');rm.type='button';rm.onclick=()=>{const id=idOf(r,k),ph={...r.ph};delete ph[k];
     if(commit(ph)&&r!==editDraft){op('readwrite',s=>s.delete(id)).catch(()=>{});remote()?.del(id).catch(()=>{})}};cell.append(rm)}
   grid.append(cell);
  }
 };
 draw();D.append(wrap);
}
async function backup(){
 const o=JSON.parse(backupText()),photos={};let miss=0;
 for(const r of recs){if(!r.ph)continue;for(const [k] of SLOTS){if(!r.ph[k])continue;const d=await data(idOf(r,k)).catch(()=>null);if(d)photos[idOf(r,k)]=d;else miss++}}
 if(miss&&!confirm(miss+' 張照片讀不到，仍要下載不完整的備份嗎？'))return;
 const a=mk('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({...o,photos})],{type:'application/json'}));
 a.download='cloud-ledger-含照片-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);
}
async function restore(text){
 let o;try{o=JSON.parse(text)}catch{return}
 for(const [id,d] of Object.entries(o.photos||{})){if(/^\d+-[dg]-\d+$/.test(id)&&typeof d==='string'&&d.startsWith('data:image/jpeg;base64,')&&d.length<=300000&&!await read(id))await write(id,{data:d})}
 tick();
}
window.cloudLedgerPhotos={panel,view,backup,restore,tick};
const css=mk('style');css.textContent=`
.row .l1{display:flex;align-items:center;min-width:0;white-space:nowrap}.row .l1 em{overflow:hidden;text-overflow:ellipsis;min-width:0}
.row .paymeta{display:block;max-width:100%;margin:1px 0 0}
.row .l1 .photo-mark{flex:none;width:18px;height:16px;margin-left:5px}
#sheet .row small{white-space:pre-wrap;overflow:visible;overflow-wrap:anywhere}
.ph-panel{margin-top:8px}.ph-head{display:flex;justify-content:space-between;width:100%;border:1.5px solid #ecdcc4;border-radius:12px;background:#fffefb;color:var(--ink);font:inherit;font-size:14px;padding:9px 10px;cursor:pointer}
.ph-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;text-align:center}
.ph-slot{width:100%;height:72px;border:1.5px dashed #ecdcc4;border-radius:14px;background:#fffefb center/cover no-repeat;color:var(--soft);font:inherit;font-size:13px;cursor:pointer}
.ph-slot.has{color:var(--ink);text-shadow:0 0 4px #fff,0 0 4px #fff}
.ph-remove{border:0;background:none;color:#b77d78;font:inherit;font-size:12px}
.ph-view{width:min(92vw,520px);max-height:88vh;border:2px solid #ecdcc4;border-radius:20px;padding:12px;background:#fffdf8;color:var(--ink)}
.ph-view figure{margin:0 0 10px}.ph-view img{display:block;max-width:100%;margin:6px auto 0;border-radius:12px}
.ph-view button{display:block;margin-left:auto;border:1px solid #ecdcc4;border-radius:12px;background:#fff;color:var(--ink);font:inherit;padding:6px 14px}`;
document.head.append(css);
addEventListener('load',tick);addEventListener('online',tick);setInterval(tick,30000);
})();
