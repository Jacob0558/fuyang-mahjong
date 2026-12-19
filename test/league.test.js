const test=require('node:test')
const A=require('node:assert/strict')
const {chunk,summary,baseline}=require('../tools/league')
const G=require('../miniprogram/game')
const {weights}=require('../miniprogram/strategy')

test('缺少活听口时，手中有两种杠也不提前换掉唯一的杠后',()=>{
  const g=puzzle([28,31,2,6,9,15,18,23],[28,31])
  g.tail=33
  const v=G.view(g,0)
  A.equal(v.actions.filter(a=>a.kind==='补杠').length,2)
  A.equal(G.decide(v).kind,'出牌')
  A.equal(G.decide(v,{...weights,eager:true}).kind,'补杠')
})

test('成对轮换座位，同策略的胡率差、分差都应严格为零',()=>{
  for(const solo of [false,true]){
    const r=chunk({first:712345,n:4,config:{solo}})
    A.equal(r.games,solo?16:8)
    A.equal(r.control.seats+r.variant.seats,r.games*4)
    A.equal(r.variant.wins+r.control.wins+r.draws,r.games)
    A.deepEqual(summary(r).winPP,[0,0,0])
    A.deepEqual(summary(r).points100,[0,0,0])
  }
})
function puzzle(tiles,groups){
  const g=G.start(null,()=>.4)
  for(const p of g.players)p.hand=[]
  g.tail=28;g.drawn=tiles.at(-1);g.zha=null
  g.players[0].hand=tiles
  g.players[0].melds=groups.map(tile=>({kind:'碰',tile,from:1}))
  return g
}
test('四碰后单留南风做将，摸到任一可用第四张就能补杠开花',()=>{
  const g=puzzle([28,6],[0,1,2,27])
  A.equal(G.decide(G.view(g,0),baseline).tile,28)
  A.deepEqual(G.decide(G.view(g,0)),{kind:'出牌',tile:6})
  g.wall.splice(0,4,16,17,18,27)
  G.bot(g)
  for(let i=1;i<4;i++)G.act(g,i,{kind:'出牌',tile:g.drawn})
  A.deepEqual(G.decide(G.view(g,0)),{kind:'补杠',tile:27})
  G.bot(g);G.bot(g)
  A.equal(g.end.kind,'杠开')
  A.equal(g.end.tile,28)
})
test('四张都已亮完时不算隐藏杠开进张',()=>{
  const g=puzzle([28,6],[0,1,2,27])
  g.players[1].river=[0,1,2,27]
  A.deepEqual(G.decide(G.view(g,0)),{kind:'出牌',tile:28})
})
test('留暗刻和南风，别人打红中可明杠拿南风开花',()=>{
  const g=puzzle([31,31,31,28,33],[0,1,2])
  A.deepEqual(G.decide(G.view(g,0)),{kind:'出牌',tile:33})
  g.wall[0]=31
  G.bot(g)
  G.act(g,1,{kind:'出牌',tile:31})
  A.deepEqual(G.decide(G.view(g,0)),{kind:'明杠',tile:31})
  G.bot(g);G.bot(g)
  A.equal(g.end.kind,'杠开')
  A.equal(g.end.tile,28)
})
