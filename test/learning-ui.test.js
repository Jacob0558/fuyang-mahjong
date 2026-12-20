const test=require('node:test')
const A=require('node:assert/strict')
const {setImmediate:tick}=require('node:timers/promises')
const {createUI}=require('../miniprogram/ui')
const G=require('../miniprogram/game')

function screen(t){
  const labels=[],calls=[],noop=()=>{},gradient=()=>({addColorStop:noop})
  const ctx=new Proxy({fillText:s=>labels.push(s),createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(o,k)=>o[k]||noop})
  const room={code:'123456',token:'player',me:0,rev:1,state:null,
    seats:[{host:true,id:1},{id:2},{bot:true},{bot:true}],
    learning:{enabled:true,allowed:true,table:3,rounds:42,samples:1056,storage:'disk'}}
  const env={ctx,load:()=>null,save:noop,request:async p=>{
    calls.push(p)
    if(p.op==='learn'){
      room.learning={...room.learning,enabled:p.action.enabled,allowed:p.action.enabled}
      room.rev++
    }
    return {...room}
  }}
  const ui=createUI(env)
  t.after(()=>ui.close())
  ui.render()
  return {room,labels,calls,tap:(x,y)=>{labels.length=0;ui.tap(x,y)},
    push:()=>{labels.length=0;env.onRoom({...room})}}
}

test('好友房展示学习进度，个人开关独立于全桌状态，开局后只读，结算后可再调整',async t=>{
  const {room,labels,calls,tap,push}=screen(t)
  tap(178,255);await tick()
  A.ok(labels.includes('人机学习 · 开'))
  tap(280,60)
  for(const s of ['3 局','42 局','1056 张','关闭学习'])A.ok(labels.includes(s))
  tap(578,373);await tick()
  A.equal(calls.at(-1).op,'learn')
  A.deepEqual(calls.at(-1).action,{enabled:false})
  A.ok(labels.includes('允许学习'))
  room.learning.allowed=true
  push()
  A.ok(labels.includes('人机学习 · 关'))
  A.ok(labels.some(s=>s.includes('你已允许')))
  const g=G.start(null,()=>.4)
  room.state=G.view(g,0)
  push()
  A.ok(!labels.includes('关闭学习'))
  tap(90,244)
  A.ok(labels.includes('结算后可调整'))
  tap(578,373)
  A.equal(calls.length,2)
  tap(480,373)
  g.end={winner:null,next:0,...G.settle(g.players,null,'荒庄')}
  room.state=G.view(g,0)
  push()
  tap(216,51)
  A.ok(labels.includes('关闭学习'))
  tap(578,373);await tick()
  A.equal(calls.at(-1).op,'learn')
  A.equal(calls.at(-1).version,g.version)
})

test('单机和旧服务不显示学习入口',async t=>{
  const practice=screen(t)
  practice.tap(270,325)
  A.ok(!practice.labels.some(s=>s.includes('人机学习')))
  const legacy=screen(t)
  delete legacy.room.learning
  legacy.tap(178,255);await tick()
  A.ok(!legacy.labels.some(s=>s.includes('人机学习')))
})
