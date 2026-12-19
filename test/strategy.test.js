const test=require('node:test')
const A=require('node:assert/strict')
const G=require('../miniprogram/game')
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
test('中盘拿不到白板，三家已碰时可主动换杠后，早盘和残局仍保留',()=>{
  for(const left of [70,36,10]){
    const g=pressure(fixture([28,28,28,28,2,3,10,15,18,24,26],33,left))
    A.equal(predict(g).kind,left===36?'暗杠':'出牌')
    G.bot(g)
    A.equal(g.tail,left===36?9:33)
  }
})
test('中盘若能靠现有杠后做牌，同样的碰牌压力下不轻易换掉',()=>{
  const g=pressure(fixture([28,28,28,28,4,6,7,9,10,11,33],4,35))
  A.deepEqual(predict(g),{kind:'出牌',tile:33})
})
test('中盘换杠后时，能被抢的六万补杠比二万、红中补杠更谨慎',()=>{
  for(const tile of [5,1,31]){
    const g=fixture([tile,2,3,10,15,18,24,26],33,36)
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
