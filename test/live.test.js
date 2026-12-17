const test=require('node:test')
const A=require('node:assert/strict')
const {createServer}=require('../server')
const {stamp}=require('../server/live')
const WS=require('../server/vendor/ws')
const {once}=require('node:events')

test('长连接推送、座位隐私、浏览器长轮询、拒绝重复打牌、断线恢复', {timeout:9000}, async t=>{
  const server=createServer({prefix:'/friends',botDelay:50})
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const endpoint='http://127.0.0.1:'+server.address().port+'/friends/'
  const sockets=[]
  t.after(()=>{for(const ws of sockets)ws.terminate();server.close()})
  const post=async data=>(await fetch(endpoint+'api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).json()
  const player=async()=>{
    const s=new WS(endpoint.replace('http:','ws:')+'live')
    sockets.push(s)
    const inbox=[],callbacks=new Map()
    let id=0
    s.on('message',data=>{
      const [index,r]=JSON.parse(data)
      if(!index)inbox.push(r)
      else{callbacks.get(index)(r);callbacks.delete(index)}
    })
    await once(s,'open')
    return {s,call:data=>new Promise(ok=>{callbacks.set(++id,ok);s.send(JSON.stringify([id,data]))}),
      next:async()=>{while(!inbox.length)await once(s,'message');return inbox.shift()}}
  }
  const a=await player(),b=await player()
  const h=await a.call({op:'create'}),code=h.code
  const j=await b.call({op:'join',code})
  const joined=await a.next()
  A.equal(joined.seats[1].id,2)
  A.equal(joined.token,h.token)
  const poll=post({op:'sync',code,token:j.token,wait:stamp(j)})
  const host={code,token:h.token}
  const filled=await a.call({...host,op:'fill',rev:joined.rev})
  A.equal((await poll).seats[2].bot,true)
  A.equal((await b.next()).seats[3].bot,true)
  const round=await a.call({...host,op:'start',rev:filled.rev})
  const view=await b.next()
  A.ok(view.state.players[0].hand.every(t=>t===-1))
  A.ok(!JSON.stringify(view).includes(h.token))
  A.equal(view.state.version,round.state.version)
  A.ok((await a.call({...host,op:'sync'})).same)
  const renamed=await b.call({op:'rename',code,token:j.token,action:{text:'小雪🌸',seat:0}})
  A.equal(renamed.state.version,round.state.version)
  A.equal(renamed.seats[0].name,'')
  A.equal((await a.next()).seats[1].name,'小雪🌸')
  const liveChat=await a.call({...host,op:'chat',action:{text:'🎉 + 1，你好 👨‍👩‍👧‍👦'}})
  A.equal(liveChat.state.version,round.state.version)
  A.equal(liveChat.rev,round.rev)
  A.deepEqual((await b.next()).chat,liveChat.chat)
  A.equal(liveChat.chat[0].text,'🎉 + 1，你好 👨‍👩‍👧‍👦')
  const v=round.state
  if(v.actions.some(x=>x.kind==='出牌')){
    const act={...host,op:'act',version:v.version,action:{kind:'出牌',tile:v.players[0].hand[0]}}
    A.ok((await a.call(act)).state)
    A.equal((await b.next()).state.version,v.version+1)
    A.ok((await a.call(act)).error)
  }
  b.s.terminate()
  const c=await player()
  const rejoined=await c.call({op:'sync',code,token:j.token})
  A.equal(rejoined.me,1)
  A.equal(rejoined.seats[1].name,'小雪🌸')
  A.deepEqual(rejoined.chat,liveChat.chat)
  A.ok((await a.call({...host,op:'leave'})).left)
  A.ok((await c.next()).error)
})

test('手机入口内嵌 PNG，微信附加参数不影响访问',async t=>{
  const srv=createServer({prefix:'/abc'})
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const url='http://127.0.0.1:'+srv.address().port+'/abc/'
  const page=await (await fetch(url+'?from=groupmessage')).text()
  const bytes=Buffer.from(await (await fetch(url+'tiles.png?retry=2')).arrayBuffer())
  A.equal(bytes.readUInt32BE(16),1060)
  A.equal(bytes.readUInt32BE(20),402)
  A.ok(page.includes('data:image/png;base64,'+bytes.toString('base64')))
  A.ok(!page.includes('./tiles-'))
})
test('昵称随人换座，聊天不影响换座或其他房间，长轮询收到新消息',async t=>{
  const srv=createServer()
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const url='http://127.0.0.1:'+srv.address().port+'/api'
  const post=async data=>(await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json()
  const a=await post({op:'create',name:'阿强🀄'})
  const {code}=a
  const b=await post({op:'join',code,name:'小鱼'})
  const call=(p,op,opts={})=>post({code,token:p.token,op,...opts})
  const swap=await call(a,'seat',{rev:b.rev,action:{to:1}})
  const guest=await call(b,'sync')
  const waiting=call(b,'sync',{wait:stamp(guest),seen:guest.social})
  const msg=await call(a,'chat',{action:{text:'<b> & !? 👩🏽‍💻'}})
  A.deepEqual(msg.swap,swap.swap)
  A.equal((await waiting).chat[0].text,'<b> & !? 👩🏽‍💻')
  const accepted=await call(b,'accept',{rev:swap.rev})
  A.equal(accepted.seats[1].name,'阿强🀄')
  A.equal(accepted.chat[0].seat,0)
  A.equal((await call(a,'sync',{seen:msg.social})).chat,undefined)
  const other=await post({op:'create'})
  A.deepEqual(other.chat,[])
  A.ok((await call(other,'chat',{action:{text:'越权'}})).error)
  for(const [op,text] of [['chat','  '],['rename','一二三四五六七八九'],['chat','🌈'.repeat(121)],['rename','\u200d']]){
    A.ok((await call(b,op,{action:{text}})).error)
  }
  A.equal((await call(b,'sync')).chat.length,1)
})
