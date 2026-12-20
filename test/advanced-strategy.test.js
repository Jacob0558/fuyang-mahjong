const test=require('node:test')
const A=require('node:assert/strict')
const G=require('../miniprogram/game')
const {weights:policy}=require('../miniprogram/strategy')

// 固定 0a6fbb8 的对照参数，与实际发布的策略比较。
const base={reserve:90,change:3,defense:10,call:0,keep:2,pair:2.5,quality:.4,
  cap:95,scale:1,future:18,look:.65,setup:4,release:1,safeOnly:true}

function table(hand,tail,wall){
  const g=G.start(null,()=>.4)
  for(const p of g.players)p.hand=[]
  g.players[0].hand=hand
  g.zha=null
  g.drawn=hand.at(-1)
  g.tail=tail
  g.wall=wall
  return g
}
function east(g,policy){
  A.equal(G.actor(g),0)
  return G.decide(G.view(g,0),policy)
}
function drawAgain(g,policy){
  G.bot(g,policy)
  for(let s=1;s<4;s++)G.act(g,s,{kind:'出牌',tile:g.drawn})
}
function lastOffer(tail,last){
  const g=table([28,28,28,0,1,2,9,10,11,18,19,20,7],tail,[last])
  g.turn=3
  g.drawn=28
  g.players[3].hand=[28]
  G.act(g,3,{kind:'出牌',tile:28})
  return g
}
test('上家打出第四张南风，明杠不能胡时保留自己的最后一摸',()=>{
  const old=lastOffer(33,7)
  G.bot(old,base)
  A.equal(old.end.kind,'荒庄')
  const g=lastOffer(33,7)
  A.equal(east(g,policy).kind,'过')
  G.bot(g,policy)
  A.deepEqual(east(g,policy),{kind:'自摸',tile:7})
  G.bot(g,policy)
  A.equal(g.end.winner,0)
})
test('最后一摸前已经能明杠开花，仍直接胡牌',()=>{
  const g=lastOffer(7,33)
  A.deepEqual(east(g,policy),{kind:'明杠',tile:28})
  G.bot(g,policy)
  G.bot(g,policy)
  A.equal(g.end.kind,'杠开')
  A.deepEqual(g.end.delta,[9,0,0,-9])
})
test('四万拆成刻子和四五六万，打北风保留十一张活听',()=>{
  const g=table([3,3,3,3,4,5,9,10,11,24,25,25,25,30],33,[12,13,14,23])
  A.deepEqual(east(g,base),{kind:'暗杠',tile:3})
  A.deepEqual(east(g,policy),{kind:'出牌',tile:30})
  G.bot(g,policy)
  A.deepEqual(G.waitInfo(G.view(g,0)).map(w=>[w.tile,w.remaining]),[[23,4],[24,3],[26,4]])
})
test('三万只剩亮出的杠后，南风和三条按任一顺序摸到都能补杠开花',()=>{
  for(const [first,second] of [[28,20],[20,28]]){
    const g=table([0,1,9,10,11,18,19,27,27,4,14],2,
      [15,16,17,first,22,23,24,second,6,7,8,12,13,14,26,29])
    g.players[0].melds=[{kind:'碰',tile:28,from:2}]
    g.players[1].river=[2,2,2]
    A.equal(G.visible(G.view(g,0),2).remaining,0)
    A.deepEqual(east(g,base),{kind:'出牌',tile:18})
    A.deepEqual(east(g,policy),{kind:'出牌',tile:4})
    drawAgain(g,policy)
    A.deepEqual(east(g,policy),{kind:'出牌',tile:14})
    drawAgain(g,policy)
    A.deepEqual(east(g,policy),{kind:'补杠',tile:28})
    G.bot(g,policy)
    A.deepEqual(east(g,policy),{kind:'杠开',tile:2})
    G.bot(g,policy)
    A.deepEqual(g.end.delta,[9,-3,-3,-3])
  }
})
