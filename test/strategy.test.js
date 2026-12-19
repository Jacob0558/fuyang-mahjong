const test=require('node:test')
const A=require('node:assert/strict')
const G=require('../miniprogram/game')
const {flowerPlan,weights,dualModel}=require('../miniprogram/strategy')
const {baseline}=require('../tools/league')
function fixture(hand,tail=4,left=65){
  const g=G.start(null,()=>.4)
  for(const p of g.players)p.hand=[]
  g.tail=tail;g.zha=null;g.turn=0;g.drawn=hand.at(-1)
  g.wall=Array.from({length:left},(_,i)=>i%26)
  g.players[0].melds=[{kind:'碰',tile:5,from:2}]
  g.players[0].hand=hand
  return g
}
function offer(g,tile){
  g.turn=3;g.drawn=tile;g.players[3].hand=[tile]
  G.act(g,3,{kind:'出牌',tile})
}
function nextDraw(g,tile){
  g.wall.splice(0,4,16,17,18,tile)
  G.bot(g)
  for(let seat=1;seat<4;seat++)G.act(g,seat,{kind:'出牌',tile:g.drawn})
  A.equal(g.turn,0)
}
function predict(g){return G.decide(G.view(g,G.actor(g)))}
function assertFlower(g,kind,tile,score){
  A.deepEqual(predict(g),{kind,tile})
  const tail=g.tail
  G.bot(g)
  A.deepEqual(predict(g),{kind:'杠开',tile:tail})
  G.bot(g)
  A.equal(g.end.unit,score)
}
test('有三张南风时先碰第四张，保留补杠，下一圈摸九万才开五万杠后',()=>{
  const g=fixture([28,28,28,4,6,7,9,10,11,33])
  offer(g,28)
  A.deepEqual(predict(g),{kind:'碰',tile:28})
  G.bot(g)
  A.deepEqual(predict(g),{kind:'出牌',tile:33})
  nextDraw(g,8)
  A.equal(g.tail,4)
  A.ok(g.players[0].hand.includes(28))
  assertFlower(g,'补杠',28,3)
  A.equal(g.end.claim,undefined)
})
test('四张南风暂不暗杠，先打白板，摸九万后再开花',()=>{
  const g=fixture([28,28,28,28,4,6,7,9,10,11,33])
  A.deepEqual(predict(g),{kind:'出牌',tile:33})
  nextDraw(g,8)
  A.equal(g.players[0].hand.filter(t=>t===28).length,4)
  assertFlower(g,'暗杠',28,4)
})
test('能拿白板直接杠开就明杠，余14张生张由出牌人全包',()=>{
  const g=fixture([3,3,3,33,6,7,8,9,10,11],33,14)
  offer(g,3)
  assertFlower(g,'明杠',3,3)
  A.deepEqual(g.end.delta,[9,0,0,-9])
})
test('能碰五万再暗杠二万拿二条，优先完成杠上花',()=>{
  const g=fixture([1,1,1,1,3,3,4,4,19,19],19,18)
  offer(g,4)
  A.equal(predict(g).kind,'碰')
  G.bot(g)
  assertFlower(g,'暗杠',1,4)
})
test('能碰二条后补杠南风，拿五万作将',()=>{
  const g=fixture([4,6,7,8,28,19,19])
  g.players[0].melds.push({kind:'碰',tile:28,from:1})
  offer(g,19)
  A.equal(predict(g).kind,'碰')
  G.bot(g)
  assertFlower(g,'补杠',28,3)
})
test('有两种补杠时试遍杠后，不能只选第一个',()=>{
  const g=fixture([2,4,6,9,10,11,28,5],28)
  g.players[0].melds.push({kind:'碰',tile:2,from:3})
  // 去掉三万，余五六七万、一二三筒和南风。
  assertFlower(g,'补杠',2,3)
})
function pressure(g){
  for(const i of [1,2,3])g.players[i].melds.push({kind:'碰',tile:28+i,from:0})
  return g
}
test('白板无法成听时单暗杠不再局限于中盘，旧版对照只在中盘换',()=>{
  for(const left of [70,36,10]){
    const g=pressure(fixture([28,28,28,28,2,6,9,15,18,23,27],33,left))
    A.equal(G.decide(G.view(g,0),baseline).kind,left===36?'暗杠':'出牌')
    A.equal(predict(g).kind,'暗杠')
    G.bot(g)
    A.equal(g.tail,(left-1)%26)
  }
})
test('中盘若能靠现有杠后做牌，同样的碰牌压力下不轻易换掉',()=>{
  const g=pressure(fixture([28,28,28,28,4,6,7,9,10,11,33],4,35))
  A.deepEqual(predict(g),{kind:'出牌',tile:33})
})
test('中盘换杠后时，能被抢的六万补杠比二万、红中补杠更谨慎',()=>{
  for(const tile of [5,1,31]){
    const g=fixture([tile,2,6,9,15,18,23,27],33,36)
    g.players[0].melds=[{kind:'碰',tile,from:2},{kind:'碰',tile:12,from:3}]
    g.players[1].melds=[{kind:'碰',tile:28,from:0}]
    const a=predict(g)
    if(tile===5){
      A.equal(a.kind,'出牌')
      A.notEqual(a.tile,tile)
    }else A.deepEqual(a,{kind:'补杠',tile})
  }
})
test('只用本家视图判断，改变墙底和对手的暗牌不能改变动作',()=>{
  const g=pressure(fixture([28,28,28,28,2,3,10,15,18,24,26],33,36))
  const a=predict(g)
  g.wall.fill(28)
  g.players[1].hand=[2,3,4,5,6,7,0,0,1,1]
  g.players[2].hand=[33,33,8,8,2,3,4,17,18,19]
  A.deepEqual(predict(g),a)
})
test('二向听的南风暗杠和补杠均不怕抢，未形成活听时可开杠',()=>{
  for(const dark of [true,false]){
    const g=pressure(fixture([28,2,3,10,15,18,24,26],33,36))
    if(dark)g.players[0].hand.unshift(28,28,28)
    else g.players[0].melds.push({kind:'碰',tile:28,from:1})
    A.deepEqual(predict(g),{kind:dark?'暗杠':'补杠',tile:28})
    const a=G.decide(G.view(g,0),baseline)
    A.equal(a.kind,'出牌')
    A.notEqual(a.tile,28)
  }
})
test('唯一的白板杠后，另三张全被碰走，已无法成将，可以换掉',()=>{
  const g=fixture([28,28,28,28,2,3,10,15,18,24,26],33,36)
  g.players[2].melds=[{kind:'碰',tile:33,from:3}]
  A.deepEqual(predict(g),{kind:'暗杠',tile:28})
})
function double(a,b,rest,tail){
  const g=fixture([a,b,...rest],tail,36)
  g.players[0].melds=[{kind:'碰',tile:a,from:1},{kind:'碰',tile:b,from:3}]
  return g
}
test('双杠只有一个杠后，同一张进张可走两条路线也只算一次',()=>{
  const g=double(7,4,[9,10,11,2,6,6],2)
  g.players[2].river=[5,8,8]
  const v=G.view(g,0),unseen=Array.from({length:34},(_,t)=>G.visible(v,t).remaining)
  const p=g.players[0],f=flowerPlan(p.hand.slice(0,-1),p.melds,g.tail,unseen,G.normal)
  A.deepEqual(f.routes.map(r=>r.moves),[[5],[5,8]])
  A.equal(f.live,5)
  A.equal(f.payout,15)
  A.equal(p.hand.length,8)
  A.equal(g.tail,2)
})
test('双杠模型参与出牌，同为四张活听时，留住另一条有进张的路线',()=>{
  const g=double(6,8,[9,10,11,2,4,0],0)
  const view=G.view(g,0)
  const without=G.decide(view,{...weights,dualModel:dualModel.map(()=>0)})
  A.equal(without.tile,8)
  A.deepEqual(predict(g),{kind:'出牌',tile:2})
  nextDraw(g,5)
  assertFlower(g,'补杠',8,3)
})
test('双暗杠各自占一个面子，不能把两个第四张同时当成南风',()=>{
  const cards=[1,1,1,1,3,3,3,3,9,10,11,28,33]
  const unseen=Array.from({length:34},(_,t)=>4-cards.filter(x=>x===t).length-Number(t===28))
  const f=flowerPlan(cards,[],28,unseen,G.normal)
  A.equal(f.routes.length,2)
  for(const r of f.routes){
    A.equal(r.after.open,1)
    A.equal(r.after.hand.filter(t=>t===28).length,2)
    A.equal(r.after.hand.filter(t=>t===(r.k.tile===1?3:1)).length,4)
  }
})
test('同一手双补杠打掉一万后，摸七万开四万，摸五万开八万',()=>{
  for(const [draw,k] of [[6,3],[4,7]]){
    const g=double(3,7,[9,10,11,5,0,4],4)
    A.deepEqual(predict(g),{kind:'出牌',tile:0})
    nextDraw(g,draw)
    assertFlower(g,'补杠',k,3)
  }
})
test('虚拟将牌可以等字牌，摸到南风再暗杠、补杠，不能提前取走杠后',()=>{
  for(const dark of [false,true]){
    const g=pressure(fixture([1,2,9,10,11,28,32,33],0,36))
    g.players[1].river=[33,33]
    if(dark)g.players[0].hand.unshift(32,32,32)
    else g.players[0].melds.push({kind:'碰',tile:32,from:1})
    A.deepEqual(predict(g),{kind:'出牌',tile:33})
    nextDraw(g,28)
    A.equal(g.tail,0)
    assertFlower(g,dark?'暗杠':'补杠',32,dark?4:3)
  }
})
