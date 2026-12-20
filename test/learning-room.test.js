const test=require('node:test')
const A=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {tmpdir}=require('node:os')
const {setTimeout:wait}=require('node:timers/promises')
const {createServer}=require('../server')
const G=require('../miniprogram/game')
const {rng}=require('../tools/league')

async function fixture(t){
  const dir=fs.mkdtempSync(path.join(tmpdir(),'fy-learning-'))
  const file=path.join(dir,'model.json')
  const start=G.start
  // 固定发牌，避免起手扎杠胡。只替换随机数来源，动作和结算都通过服务端。
  t.mock.method(G,'start',prev=>start(prev,rng(9)))
  let srv
  async function close(){
    if(srv?.listening)await new Promise(done=>srv.close(done))
  }
  t.after(async()=>{
    await close()
    fs.rmSync(dir,{recursive:true,force:true})
  })
  async function open(){
    srv=createServer({botDelay:1,learningFile:file})
    await new Promise(done=>srv.listen(0,'127.0.0.1',done))
    const url='http://127.0.0.1:'+srv.address().port
    for(const suffix of ['/server/.bot-learning.json','/.bot-learning.json','/model.json'])
      A.equal((await fetch(url+suffix)).status,404)
  }
  await open()
  async function req(data){
    const response=await fetch('http://127.0.0.1:'+srv.address().port+'/api',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
    })
    return response.json()
  }
  const call=(p,op='sync',r=p,action)=>req({op,code:p.code,token:p.token,rev:r.rev,version:r.state?.version,action})
  return {file,close,open,req,call}
}

// 真人席仅用各自的公开视图选择动作；统计已接受的出牌，含后来被碰杠拿走的牌。
async function finish(call,people){
  let samples=0
  for(let i=0;i<500;i++){
    for(const p of people){
      const r=await call(p)
      A.ok(!r.error,r.error)
      if(r.state.end)return {r,samples}
      if(!r.state.actions.length)continue
      const a=G.decide(r.state)
      const out=await call(p,'act',r,a)
      A.ok(!out.error,out.error)
      if(a.kind==='出牌')samples++
      if(out.state.end)return {r:out,samples}
    }
    await wait(2)
  }
  A.fail('房间未结算')
}

test('联机学习只计完整局中真人有效出牌，匿名汇总跨重启保留',async t=>{
  const {file,req,call,open,close}=await fixture(t)
  const h=await req({op:'create',name:'甲方昵称',learning:{rounds:80,samples:670}})
  const p=await req({op:'join',code:h.code,name:'乙方昵称'})
  A.equal(h.learning.enabled,true)
  A.equal(h.learning.rounds,0)
  A.equal(h.learning.samples,0)
  const chat=await call(h,'chat',p,{text:'测试消息🌻'})
  const full=await call(h,'fill',chat)
  const start=await call(h,'start',full)
  A.ok((await call(h,'learn',start,{enabled:false})).error)
  A.ok((await call(h,'act',start,{kind:'出牌',tile:-1})).error)
  const a=G.decide(start.state)
  A.equal(a.kind,'出牌')
  const out=await call(h,'act',start,{...a,learning:{samples:900}})
  A.equal(out.learning.samples,0)
  A.ok((await call(h,'act',start,a)).error)
  const {r,samples}=await finish(call,[h,p])
  A.ok(samples>0)
  for(const table of [r,await call(h),await call(p),await call(h)]){
    A.deepEqual(Object.keys(table.learning).sort(),['allowed','enabled','rounds','samples','storage','table'])
    A.equal(table.learning.rounds,1)
    A.equal(table.learning.table,1)
    A.equal(table.learning.samples,1+samples)
  }
  await close()
  const raw=fs.readFileSync(file,'utf8')
  JSON.parse(raw)
  for(const secret of [h.token,p.token,h.code,'甲方昵称','乙方昵称','测试消息🌻'])
    A.ok(!raw.includes(JSON.stringify(secret)))
  A.doesNotMatch(raw,/"(token|name|chat|code|hand|wall|river|events|players)"\s*:/)

  await open()
  const next=await req({op:'create'})
  A.equal(next.learning.storage,'disk')
  A.equal(next.learning.table,0)
  A.equal(next.learning.rounds,1)
  A.equal(next.learning.samples,1+samples)
  const round=await call(next,'start',await call(next,'fill'))
  const play=await call(next,'act',round,G.decide(round.state))
  A.ok(!play.error&&!play.state.end)
  A.ok((await call(next,'leave')).left)
  await close()
  await open()
  const check=await req({op:'create'})
  A.equal(check.learning.rounds,1)
  A.equal(check.learning.samples,1+samples)
})

test('任一玩家停学即全桌停学，偏好随换座保留，结算后可恢复',async t=>{
  const {req,call}=await fixture(t)
  const h=await req({op:'create'})
  const p=await req({op:'join',code:h.code})
  A.ok((await call(p,'learn',p,{samples:900,rounds:100})).error)
  const off=await call(p,'learn',p,{enabled:false})
  A.equal(off.learning.allowed,false)
  A.ok((await call(p,'learn',p,{enabled:true})).error)
  const host=await call(h)
  A.equal(host.learning.enabled,false)
  A.equal(host.learning.allowed,true)
  const swap=await call(h,'seat',host,{to:1})
  const moved=await call(p,'accept',swap)
  A.equal(moved.me,0)
  A.equal(moved.learning.allowed,false)
  const full=await call(h,'fill',moved)
  const start=await call(h,'start',full)
  A.equal(start.learning.enabled,false)
  const {r,samples}=await finish(call,[h,p])
  A.ok(samples>0)
  A.equal(r.learning.samples,0)
  A.equal(r.learning.rounds,0)
  A.equal(r.learning.table,0)
  const on=await call(p,'learn',r,{enabled:true})
  A.equal(on.learning.allowed,true)
  A.equal((await call(h)).learning.enabled,true)
  A.equal(on.learning.rounds,0)
  await call(h,'ready',on)
  const next=await call(p,'ready',on)
  A.equal(next.state.round,2)
  const resumed=await finish(call,[h,p])
  A.equal(resumed.r.learning.rounds,1)
  A.equal(resumed.r.learning.table,1)
  A.equal(resumed.r.learning.samples,resumed.samples)
})
