const test=require('node:test')
const A=require('node:assert/strict')
const {createServer}=require('../server')
const G=require('../miniprogram/game')
test('四端真实 HTTP 请求：组桌、隐私、重连、防重复、整局结算、再来一局',async t=>{
  const srv=createServer()
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const url='http://127.0.0.1:'+srv.address().port
  A.ok((await (await fetch(url)).text()).includes('阜阳麻将'))
  const req=async data=>(await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json()
  const host=await req({op:'create'})
  const {code}=host
  A.match(code,/^\d{6}$/)
  const tokens=[host.token]
  for(let i=1;i<4;i++){
    const r=await req({op:'join',code})
    A.equal(r.me,i);A.equal(r.state,null)
    tokens.push(r.token)
  }
  A.equal(new Set(tokens).size,4)
  A.ok((await req({op:'join',code})).error)
  A.ok((await req({op:'sync',code,token:'wrong'})).error)
  const call=(i,op='sync',extra={})=>req({op,code,token:tokens[i],...extra})
  A.equal((await call(2,'join')).me,2)
  const sync=()=>Promise.all(tokens.map(async(_,i)=>(await call(i)).state))
  const lobby=await call(0)
  A.equal((await call(0,'start',{rev:lobby.rev})).state.dealer,0)
  let states=await sync()
  for(const v of states) {
    A.ok(!v.wall)
    A.ok(!JSON.stringify(v).includes(tokens[(v.me+1)%4]))
    v.players.forEach((p,i)=>A.ok(p.hand.every(x=>i===v.me?x>=0:x===-1)))
  }
  const blocked=states.findIndex(v=>v.actions.length===0)
  A.ok((await call(blocked,'act',{version:1,action:{kind:'出牌',tile:states[blocked].players[blocked].hand[0]}})).error)
  let step=0
  while(!states[0].end) {
    A.ok(step++<400)
    const legal=states.filter(v=>v.actions.length)
    A.equal(legal.length,1)
    const v=legal[0],p=v.players[v.me],action=v.actions[0]
    if(action.kind==='出牌') action.tile=G.discard(p.hand,p.melds)
    const payload={version:v.version,action}
    const out=await call(v.me,'act',payload)
    A.ok(!out.error)
    if(step===1) A.ok((await call(v.me,'act',payload)).error)
    states=await sync()
  }
  for(const v of states) A.deepEqual(v.end,states[0].end)
  const last=states[0]
  for(let s=0;s<4;s++){
    const r=await call(s,'ready',{version:last.version})
    A.equal(r.state.round,s===3?2:1)
  }
  const v=(await call(0)).state
  A.equal(v.dealer,last.end.next)
  A.deepEqual(v.players.map(p=>p.score),last.end.delta)
  A.ok((await call(0,'leave')).left)
  A.ok((await call(3)).error)
})
