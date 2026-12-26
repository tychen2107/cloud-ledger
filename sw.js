const prefix='cloud-ledger-v',shell=prefix+'64';
const entry=new URL('index.html',self.registration.scope).href;
const files=['card-local-libraries-LICENSE.txt','card-ocr-core.wasm.js','card-ocr-worker.js','card-ocr.js','card-pdf-resources.json','card-pdf-worker.mjs','card-pdf.mjs','card-reconcile.js','card-reconcile.js?v=61','navigation.js','navigation.js?v=63','chi_tra.traineddata.gz','eng.traineddata.gz','index.html','photos.js','excel.js','income.js','income.js?v=60','recurring.js','quick-comfort.js','voice.js','cloud-sync.js','manifest.webmanifest','icon-192.png','icon-512.png','icon.svg','icon-maskable-512.png','apple-touch-icon.png','favicon-32.png'];
const assets=new Set(files.map(file=>new URL(file,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(shell);
 await cache.addAll([...assets].map(url=>new Request(url,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(key=>/^cloud-ledger-v\d+$/.test(key)&&key!==shell).map(key=>caches.delete(key)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
 if(event.request.mode==='navigate'&&!['', 'index.html'].includes(url.pathname.slice(new URL(self.registration.scope).pathname.length)))return;
 if(event.request.mode==='navigate'){
  event.respondWith(fetch(event.request).catch(async()=>await (await caches.open(shell)).match(entry)||Response.error()));return;
 }
 if(assets.has(url.href))event.respondWith((async()=>{const cache=await caches.open(shell);if(['61','62','63'].includes(url.searchParams.get('v'))){const pinned=await cache.match(url.href);if(pinned)return pinned;}try{return await fetch(event.request)}catch{return await cache.match(url.href)||Response.error()}})());
});
