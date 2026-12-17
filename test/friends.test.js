const test=require('node:test')
const A=require('node:assert/strict')
const {createServer}=require('../server')
const G=require('../miniprogram/game')

test('好友专用入口、换座确认、房主权限、两人两电脑完整一局、重新排座与续局',async t=>{
  const srv=createServer({prefix:'/friends',botDelay:3})
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const url='http://127.0.0.1:'+srv.address().port
  for(const suffix of ['/','/api','/friends/.friends-key','/friends/server/index.js'])
    A.equal((await fetch(url+suffix)).status,404)
  A.equal((await fetch(url+'/friends/')).status,200)
  const req=async data=>(await fetch(url+'/friends/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json()
  const h=await req({op:'create'}),code=h.code
  const p=await req({op:'join',code})
  const call=(who,op='sync',r={},action)=>req({code,op,token:who.token,rev:r.rev,version:r.state?.version,action})
  A.ok((await call(h,'fill',h)).error)
  A.ok((await call(p,'fill',p)).error)
  A.ok((await call(h,'start',p)).error)
  let out=await call(p,'seat',p,{to:3})
  A.equal(out.me,3)
  out=await call(h,'fill',out)
  A.deepEqual(out.seats.map(s=>s.bot),[false,true,true,false])
  A.ok((await req({op:'sync',code})).error)
  out=await call(p,'seat',out,{to:2})
  A.equal(out.me,2)
  out=await call(h,'seat',out,{to:2})
  A.equal(out.swap.to,2)
  A.ok((await call(h,'accept',out)).error)
  out=await call(p,'accept',out)
  A.equal(out.me,0)
  A.ok(out.seats[2].host)
  A.ok((await call(p,'start',out)).error)
  out=await call(h,'clear',out)
  A.equal(out.seats[3],null)
  out=await call(h,'fill',out)
  out=await call(h,'start',out)
  A.equal(out.me,2)
  A.equal(out.state.dealer,0)
  A.ok((await call(p,'seat',out,{to:1})).error)
  for(let i=0;!out.state.end;i++){
    A.ok(i<900)
    let acted=false
    for(const who of [h,p]){
      out=await call(who)
      const v=out.state,a=v.actions[0]
      if(!a)continue
      if(a.kind==='出牌')a.tile=G.discard(v.players[v.me].hand,v.players[v.me].melds,v.tail)
      out=await call(who,'act',out,a)
      A.ok(!out.error)
      acted=true
      break
    }
    if(!acted)await new Promise(ok=>setTimeout(ok,5))
  }
  const {end}=out.state
  A.ok((await call(p,'reseat',out)).error)
  out=await call(h,'reseat',out)
  A.equal(out.reseating,true)
  out=await call(h,'seat',out,{to:1})
  A.equal(out.me,1)
  out=await call(h,'start',out)
  A.equal(out.state.round,2)
  A.deepEqual(out.state.players.map(x=>x.score),[0,2,1,3].map(i=>end.delta[i]))
  A.equal(out.state.dealer,[0,2,1,3].indexOf(end.next))
  A.equal(out.seats.filter(s=>s.ready).length,2)
  A.ok((await call(h,'leave')).left)
})
