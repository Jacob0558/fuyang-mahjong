const A=require('node:assert/strict')
const test=require('node:test')
const G=require('../miniprogram/game')
const fs=require('node:fs'),path=require('node:path')
const {sound}=require('../miniprogram/sounds')
const move=(g,s,kind,tile)=>G.act(g,s,{kind,tile})
function deal(left,prior=false,direct=false,fourth=28){
  const g=G.start()
  g.players.forEach(p=>p.hand=[])
  g.turn=3;g.zha=null;g.drawn=19;g.tail=4
  g.wall=Array.from({length:left},(_,i)=>9+i%9)
  g.players[3].hand=[19]
  if(prior)g.players[1].river=[19]
  g.players[0].melds=[{kind:'碰',tile:5,from:1},{kind:'碰',tile:fourth,from:2}]
  g.players[0].hand=[4,6,7,8,direct?19:fourth,19,19]
  move(g,3,'出牌',19)
  A.ok(!G.choices(g,0).some(a=>a.kind==='杠开'))
  move(g,0,direct?'明杠':'碰',19)
  return g
}
for(const [left,prior,direct,bao] of [[30,false,false,false],[15,false,false,false],[14,false,false,true],[14,true,false,false],[1,false,false,true],[15,false,true,false],[14,false,true,true]]){
  test((direct?'点杠':'点碰补杠')+' 余'+left+'张 '+(prior?'熟张':'生张')+(bao?'全包':'分付'),()=>{
    const g=deal(left,prior,direct)
    if(!direct){
      A.deepEqual(G.view(g,0).actions,[{kind:'补杠',tile:28},{kind:'出牌'}])
      A.deepEqual(G.view(g,1).actions,[])
      move(g,0,'补杠',28)
    }
    A.equal(g.wall.length,left-1)
    A.equal(g.drawn,4)
    A.deepEqual(G.view(g,0).actions[0],{kind:'杠开',tile:4})
    move(g,0,'杠开',4)
    A.deepEqual(g.end.delta,bao?[9,0,0,-9]:[9,-3,-3,-3])
    A.deepEqual(g.players.map(p=>p.score),g.end.delta)
    A.equal(g.end.claim.left,left);A.equal(g.end.claim.first,!prior)
    A.equal(g.end.from,bao?3:null)
    A.equal(g.end.detail.includes('全包'),bao)
  })
}
test('碰后不能立即胡也可补杠，正常出牌清除全包来源',()=>{
  const g=deal(13)
  g.tail=33
  move(g,0,'补杠',28)
  A.deepEqual(G.choices(g,0),[{kind:'出牌'}])
  move(g,0,'出牌',33)
  A.equal(g.claim,null)
})
test('点碰补杠可被抢，抢胡时补杠者独付，放过则原出牌者全包',()=>{
  for(const pass of [false,true]){
    const g=deal(14,false,false,3)
    g.players[1].hand=[1,2,9,10,11,12,13,14,20,21,22,31,31]
    move(g,0,'补杠',3)
    A.deepEqual(G.choices(g,1)[0],{kind:'抢杠胡',tile:3})
    if(pass){move(g,1,'过');move(g,0,'杠开',4)}
    else move(g,1,'抢杠胡',3)
    A.deepEqual(g.end.delta,pass?[9,0,0,-9]:[-9,9,0,0])
  }
})
test('听六条，别人碰后余一，补杠后余零，明杠同样扣四张，暗杠不泄露',()=>{
  const g=deal(14)
  g.players[0].melds=[]
  g.players[0].hand=[0,1,2,3,4,5,10,11,12,21,22,31,31]
  g.players[1].melds=[{kind:'碰',tile:23}]
  const hint=()=>G.waitInfo(G.view(g,0)).find(h=>h.tile===23)
  A.deepEqual(hint(),{tile:23,pool:3,remaining:1})
  g.tail=23
  A.equal(hint().remaining,0)
  g.tail=4
  for(const kind of ['补杠','明杠','暗杠']){
    g.players[1].melds[0].kind=kind
    A.equal(hint().remaining,kind==='暗杠'?4:0)
  }
  A.equal(G.visible(G.view(g,1),23).remaining,0)
})
test('同一张被碰走后不重复扣，自己的碰和第四张也计入',()=>{
  const g=deal(14,true)
  A.deepEqual(G.visible(G.view(g,0),19),{pool:4,remaining:0})
  A.deepEqual(G.visible(G.view(g,0),28),{pool:3,remaining:0})
  move(g,0,'补杠',28)
  A.deepEqual(G.visible(G.view(g,0),28),{pool:4,remaining:0})
})
test('34 张牌、碰杠胡的本地报牌和音效可分别关闭',()=>{
  let quiet=false
  const calls=[]
  const s=sound({getMuted:()=>true,getQuiet:()=>quiet,setQuiet:m=>quiet=m,playVoice:id=>calls.push(id)})
  for(let tile=0;tile<34;tile++)s.say({kind:'出牌',tile})
  for(const kind of ['碰','暗杠','自摸','杠开','抢杠胡','扎杠胡','明杠','补杠','过'])s.say({kind,tile:-1})
  s.toggleVoice();s.say({kind:'出牌',tile:2})
  A.equal(quiet,true)
  A.deepEqual(calls,Array.from({length:40},(_,i)=>i).concat(35,35))
  for(const id of calls)A.ok(fs.statSync(path.join(__dirname,'../miniprogram/assets/voice/'+id+'.mp3')).size>800)
})
for(const left of [18,14])test('碰五万后可暗杠二万，取原杠后二条胡牌，余'+left+'张',()=>{
  const g=G.start()
  g.players.forEach(p=>p.hand=[])
  g.turn=0;g.zha=null;g.drawn=4;g.tail=19
  g.wall=Array.from({length:left},(_,i)=>9+i%9)
  g.players[0].hand=[4]
  g.players[1].melds=[{kind:'碰',tile:23,from:2}]
  g.players[1].hand=[1,1,1,1,3,3,4,4,19,19]
  move(g,0,'出牌',4)
  move(g,1,'碰',4)
  A.deepEqual(G.view(g,1).actions,[{kind:'暗杠',tile:1},{kind:'出牌'}])
  move(g,1,'暗杠',1)
  A.equal(G.view(g,0).players[1].melds.at(-1).tile,-1)
  A.equal(g.drawn,19)
  A.deepEqual(G.view(g,1).actions[0],{kind:'杠开',tile:19})
  move(g,1,'杠开',19)
  A.deepEqual(g.end.delta,left===18?[-4,12,-4,-4]:[-12,12,0,0])
})
