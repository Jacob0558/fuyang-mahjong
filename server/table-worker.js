// 只缓存固定入口的静态页面。房间、出牌、聊天请求始终交给网络。
const home=self.registration.scope
const cacheName='fy-table-v1:'+new URL(home).pathname
async function save(response){
  if(response.status===200&&response.url===home&&response.headers.get('X-FY-Page')==='table'){
    const copy=response.clone()
    const cache=await caches.open(cacheName)
    await cache.put(home,copy)
  }
}
self.addEventListener('install',event=>{
  event.waitUntil(fetch(home,{cache:'force-cache',credentials:'omit'}).then(save).catch(()=>{}).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||req.mode!=='navigate'||new URL(req.url).origin+new URL(req.url).pathname!==home)return
  let storing=Promise.resolve()
  const network=fetch(home,{cache:'no-cache',redirect:'error'}).then(res=>{
    storing=save(res).catch(()=>{})
    return res
  })
  event.waitUntil(network.then(()=>storing,()=>{}))
  event.respondWith((async()=>{
    const stored=await caches.open(cacheName).then(c=>c.match(home)).catch(()=>null)
    if(!stored)return network
    const age=Date.now()-Date.parse(stored.headers.get('Date'))
    if(!Number.isFinite(age)||age>86400000)return network
    const live=await Promise.race([network.catch(()=>null),new Promise(done=>setTimeout(()=>done(null),4500))])
    if(live&&live.status<500)return live
    return stored
  })())
})
