const test=require('node:test')
const A=require('node:assert/strict')
const G=require('../miniprogram/game')
function rng(seed) {return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)}
const four=[0,1,2,9,10,11,18,19,20,27,27,27]
function fixture(){
  const g=G.start(null,rng(27))
  g.zha=null;g.tail=33
  g.players.forEach(p=>p.hand=[])
  g.drawn=31
  return g
}
function move(g,s,kind,tile){G.act(g,s,{kind,tile})}
const kinds=(g,s)=>G.choices(g,s).map(x=>x.kind)
function conservation(g) {
  const all=[...g.wall,g.tail]
  for(const p of g.players) {
    all.push(...p.hand,...p.river)
    for(const m of p.melds) all.push(...Array(m.kind==='碰'?3:4).fill(m.tile))
  }
  A.equal(all.length,136)
  const c=Array(34).fill(0)
  for(const t of all) c[t]++
  A.deepEqual(c,Array(34).fill(4))
  A.equal(g.players.reduce((n,p)=>n+p.score,0),0)
}
test('四家发牌、双骰切口，杠后独立，庄家抓牌后可摸82张',()=>{
  const g=G.start(null,rng(1))
  A.deepEqual(g.players.map(p=>p.hand.length),[14,13,13,13])
  A.equal(g.dealer,0); A.equal(g.dice.length,2)
  A.ok(g.dice.every(d=>d>=1&&d<=6))
  A.equal(g.side,(g.dice[0]+g.dice[1]-1)%4)
  A.equal(g.wall.length,82)
  conservation(g)
})
test('四组一将，无七对、跨门顺子或字牌顺子',()=>{
  A.ok(G.complete(four.concat(33,33)))
  A.ok(G.complete([0,0,0,1,1,1,2,2,2,3,4,5,6,6]))
  A.ok(G.complete([1,1],4))
  A.ok(!G.complete([0,0,3,3,6,6,9,9,13,13,18,18,28,28]))
  A.ok(!G.complete([7,8,9,3,3],3))
  A.ok(!G.complete([27,28,29,4,4],3))
})
test('逐一验证34种牌的平胡、杠开和抢杠限制',()=>{
  for(let t=0;t<34;t++){
    const allowed=(t>=3&&t<=8)||(t>=12&&t<=17)||(t>=21&&t<=26)
    A.equal(G.canWin([t],4,t,'自摸'),allowed)
    A.ok(G.canWin([t],4,t,'杠开'))
    A.equal(G.canWin([t],4,t,'抢杠胡'),allowed)
  }
})
test('补一至三万或字牌时跳过抢杠，原杠后为低点数或字牌仍可杠开',()=>{
  for(const [tile,tail] of [[0,33],[1,33],[2,33],[27,0],[31,1],[33,2]]) {
    const g=fixture()
    g.wall=[8];g.tail=tail
    g.players[0].melds=[{kind:'碰',tile,from:1}]
    g.players[0].hand=[3,4,5,9,10,11,18,19,20,tail,tile]
    g.drawn=tile
    if(tile<3) {
      g.players[1].hand=[0,1,2].filter(t=>t!==tile).concat(12,13,14,21,22,23,28,28,28,29,29)
      A.ok(G.complete(g.players[1].hand.concat(tile)))
    }
    move(g,0,'补杠',tile)
    A.equal(g.pending,null)
    A.deepEqual(G.view(g,1).actions,[])
    A.throws(()=>move(g,1,'抢杠胡',tile))
    move(g,0,'杠开',tail)
    A.deepEqual(g.end.delta,[9,-3,-3,-3])
  }
})
test('普通自摸成牌仍须检查最后抓的牌，三万和字牌不能胡，四万可胡',()=>{
  for(const tile of [2,3,27,31,33]) {
    const g=fixture()
    g.players[0].hand=[4,5,6,9,10,11,18,19,20,28,28,28,tile,tile]
    g.drawn=tile
    if(tile===3) move(g,0,'自摸',tile)
    else {
      A.ok(G.complete(g.players[0].hand))
      A.throws(()=>move(g,0,'自摸',tile))
    }
  }
})
test('普通出牌不点炮、禁吃、碰进第三张杠后不算扎杠胡',()=>{
  const g=fixture()
  g.players[0].hand=[5,33]
  g.players[1].hand=four.concat(5)
  g.players[2].hand=[33,33,4,6]
  move(g,0,'出牌',33)
  A.deepEqual(kinds(g,2),['碰','过'])
  A.throws(()=>move(g,2,'扎杠胡',33))
  move(g,2,'碰',33)
  A.deepEqual(kinds(g,2),['出牌'])
  A.equal(g.players[0].river.length,0)
  g.players[2].hand.push(5)
  move(g,2,'出牌',5)
  A.equal(g.turn,3);A.equal(g.pending,null)
  A.throws(()=>move(g,1,'吃',5))
})
test('先暗杠再明杠开花，末张生张全包三份共15分',()=>{
  const g=fixture()
  g.players[0].hand=[31]
  g.players[1].hand=[31,31,31,0,1,2,10,11,12,28]
  g.players[1].melds=[{kind:'暗杠',tile:9}]
  g.tail=28;g.wall=[33]
  move(g,0,'出牌',31); move(g,1,'明杠',31)
  A.deepEqual(kinds(g,1),['杠开','过'])
  move(g,1,'杠开',28)
  A.deepEqual(g.end.delta,[-15,15,0,0]);A.equal(g.end.next,1)
  A.equal(G.start(g).players[1].score,15)
})
test('先补杠再暗杠开花，1+2+2，每家5分',()=>{
  const g=fixture()
  g.players[0].hand=[31,31,31,31,0,1,2,10,11,12,28]
  g.players[0].melds=[{kind:'补杠',tile:6}]
  g.tail=28;g.wall=[7,33]
  move(g,0,'暗杠',31)
  A.equal(G.view(g,1).players[0].melds[1].tile,-1)
  A.ok(!g.log[0].includes('中'))
  move(g,0,'杠开',28)
  A.deepEqual(g.end.delta,[15,-5,-5,-5]);A.equal(g.end.next,0)
})
test('杠开按所有杠分再加2，普通自摸仍为杠分加1',()=>{
  for(const [kind,points] of [['暗杠',2],['明杠',1],['补杠',1]]) {
    const g=fixture()
    g.players[0].melds=[{kind,tile:4}]
    const score=G.settle(g.players,0,'杠开',null)
    A.equal(score.unit,points+2)
    A.deepEqual(score.delta,[3*(points+2),-points-2,-points-2,-points-2])
    A.equal(G.settle(g.players,0,'自摸',null).unit,points+1)
  }
})
test('平胡按赢家明杠、补杠和暗杠累计，清一色碰碰胡不加分',()=>{
  const g=fixture()
  g.players[0].melds=[{kind:'明杠',tile:0},{kind:'补杠',tile:1},{kind:'暗杠',tile:2}]
  g.players[0].hand=[3,3,3,6,6];g.drawn=6
  move(g,0,'自摸',6)
  A.deepEqual(g.end.delta,[15,-5,-5,-5])
})
test('连续两次暗杠依次取原杠后，直到仅剩新亮牌，第二次杠开每家6分',()=>{
  const g=fixture()
  g.players[0].hand=[0,1,2,9,10,11,28,32,32,32,31,31,31,31]
  g.tail=32;g.wall=[5,28]
  move(g,0,'暗杠',31)
  A.deepEqual([g.drawn,g.tail,g.wall.length],[32,28,1])
  move(g,0,'暗杠',32)
  A.deepEqual([g.drawn,g.tail,g.wall.length],[28,5,0])
  move(g,0,'杠开',28)
  A.deepEqual(g.end.delta,[18,-6,-6,-6])
})
test('新杠后翻出时重新检查手里三张，碰牌不算，过后可荒庄',()=>{
  const g=fixture()
  g.players[0].hand=[31,31,31,31,0,1,2,3,4,5,6,7,8,9]
  g.players[2].hand=[25,25,25]
  g.wall=[25]
  move(g,0,'暗杠',31)
  A.equal(g.tail,25)
  A.deepEqual(kinds(g,2),['扎杠胡','过'])
  const passed=structuredClone(g)
  move(passed,2,'过')
  A.equal(passed.end.kind,'荒庄')
  move(g,2,'扎杠胡',25)
  A.deepEqual(g.end.delta,[-3,-3,9,-3])
  const h=fixture()
  h.players[0].hand=[31,31,31,31]
  h.players[2].melds=[{kind:'碰',tile:25}]
  h.wall=[25]
  move(h,0,'暗杠',31)
  A.equal(h.end.kind,'荒庄')
})
function rob(flower=false,last=false) {
  const g=fixture()
  g.wall=last?[6]:[5,6]
  g.players[0].melds=[{kind:'碰',tile:3,from:1}]
  g.players[2].melds=[{kind:'暗杠',tile:8}]
  // 东家补四万，取白板。南、西能用四万成顺，北家只等白板。
  g.players[0].hand=[4,5,6,12,13,14,21,22,23,flower?33:32,3];g.drawn=3
  g.players[1].hand=[1,2,9,10,11,18,19,20,29,29,29,30,30]
  g.players[2].hand=[1,2,9,10,11,18,19,20,27,27]
  g.players[3].hand=[4,5,6,9,10,11,18,19,20,28,28,28,33]
  move(g,0,'补杠',3)
  return g
}
test('只抢补杠的第四张，按下家截胡，未杠开时杠家独付3分，抢胡者暗杠不加分',()=>{
  const g=rob()
  A.equal(G.actor(g),1)
  A.deepEqual(G.view(g,1).pending,{from:0,tile:3,rob:true})
  A.equal(g.drawn,33);A.equal(g.tail,6)
  A.throws(()=>move(g,1,'抢杠胡',33))
  A.throws(()=>move(g,2,'抢杠胡',3))
  move(g,1,'过'); move(g,2,'抢杠胡',3)
  A.deepEqual(g.end.delta,[-3,0,3,0])
  A.equal(g.end.unit,3);A.equal(g.end.canFlower,false)
  A.equal(g.players[0].melds[0].kind,'碰')
  A.equal(g.players[0].hand.at(-1),33)
  A.equal(g.players[2].hand.at(-1),3)
  A.equal(g.end.next,1)
})
test('补杠者拿原杠后能胡时先抢后开，抢胡只让杠家付9分，余牌为零也可抢',()=>{
  const g=rob(true,true)
  A.equal(g.wall.length,0)
  A.deepEqual(kinds(g,0),[])
  A.throws(()=>move(g,0,'杠开',33))
  move(g,1,'过');move(g,2,'抢杠胡',3)
  A.deepEqual(g.end.delta,[-9,0,9,0])
  A.equal(g.end.unit,9);A.equal(g.end.canFlower,true)
  A.equal(g.end.tile,3);A.equal(g.end.from,0)
  A.equal(g.players[0].hand.at(-1),33)
  A.deepEqual(G.start(g).players.map(p=>p.score),[-9,0,9,0])
})
test('都不抢时保留补杠和原杠后，只有等原杠后的北家无权抢',()=>{
  const g=rob()
  move(g,1,'过');move(g,2,'过')
  A.equal(g.players[0].melds[0].kind,'补杠')
  A.equal(g.drawn,33);A.equal(g.tail,6)
  A.deepEqual(g.wall,[5])
  A.deepEqual(kinds(g,0),['出牌'])
  A.equal(g.pending,null)
})
test('无人抢时补杠可开花，每家付3分。无人抢也未杠开且无余牌则荒庄',()=>{
  for(const canFlower of [true,false]) {
    const g=rob(canFlower,true)
    move(g,1,'过');move(g,2,'过')
    if(canFlower) {
      move(g,0,'杠开',33)
      A.deepEqual(g.end.delta,[9,-3,-3,-3])
    } else A.equal(g.end.kind,'荒庄')
  }
})
test('明杠和暗杠不能被抢，即使别人能用第四张或原杠后成胡',()=>{
  for(const kind of ['明杠','暗杠']) {
    const g=fixture()
    g.wall=[6,7]
    g.players[1].hand=[1,2,9,10,11,18,19,20,29,29,29,30,30]
    g.players[2].hand=[4,5,6,9,10,11,18,19,20,28,28,28,33]
    g.players[0].hand=[3,3,3,4,5,6,12,13,14,21,22,23,33]
    if(kind==='明杠') {
      g.turn=3;g.drawn=3;g.players[3].hand=[3]
      move(g,3,'出牌',3)
    } else {g.players[0].hand.push(3);g.drawn=3}
    move(g,0,kind,3)
    A.equal(g.pending,null);A.equal(g.tail,7)
    A.throws(()=>move(g,1,'抢杠胡',3))
    A.throws(()=>move(g,2,'抢杠胡',33))
    move(g,0,'杠开',33)
    A.equal(g.end.unit,kind==='明杠'?3:4)
  }
})
test('闲家起手三张杠后可在庄家出牌前扎杠胡，固定每家3分',()=>{
  let g
  for(let i=1;i<10000;i++){
    g=G.start(null,rng(i))
    if(g.zha>0)break
  }
  A.ok(g.zha>0);const s=g.zha
  A.deepEqual(kinds(g,0),[])
  move(g,s,'扎杠胡',g.tail)
  A.equal(g.end.delta[s],9);A.equal(g.end.unit,3)
  conservation(g)
})
test('倒数第二张摸到第三张杠后，无需成牌，暗杠不额外加分',()=>{
  const g=fixture()
  g.players[0].hand=[4];g.players[1].hand=[33,33,1,6,8,10,12,15,25,31]
  g.players[1].melds=[{kind:'暗杠',tile:27}]
  g.wall=[33]
  move(g,0,'出牌',4)
  A.deepEqual(kinds(g,1),['扎杠胡','过'])
  const other=JSON.parse(JSON.stringify(g))
  move(other,1,'过');A.equal(other.end.kind,'荒庄')
  move(g,1,'扎杠胡',33)
  A.deepEqual(g.end.delta,[-3,9,-3,-3]);A.equal(g.tail,33)
})
test('墙底杠后不可摸，倒数第二张不能胡立即荒庄，荒庄连庄',()=>{
  const g=fixture()
  g.players[0].hand=[7];g.players[1].hand=four.concat(33)
  g.wall=[4]
  move(g,0,'出牌',7)
  A.equal(g.end.kind,'荒庄');A.equal(g.wall.length,0)
  A.equal(g.tail,33);A.equal(g.end.next,0)
  A.deepEqual(g.end.delta,[0,0,0,0])
})
test('倒数第二张可正常胡，也可放弃后荒庄',()=>{
  const g=fixture()
  g.players[0].hand=[7];g.players[1].hand=four.concat(4)
  g.wall=[4]
  move(g,0,'出牌',7)
  A.deepEqual(kinds(g,1),['自摸','过'])
  const other=JSON.parse(JSON.stringify(g))
  move(other,1,'过');A.equal(other.end.kind,'荒庄')
  move(g,1,'自摸',4);A.equal(g.end.unit,1)
})
test('连续500局，每步核验136张牌和积分守恒、无死局、轮庄正确',()=>{
  const random=rng(17)
  let g=null,stats={}
  for(let n=0;n<500;n++){
    const dealer=g?g.end.next:0
    g=G.start(g,random)
    A.equal(g.dealer,dealer)
    let steps=0
    while(!g.end) {
      A.ok(++steps<400)
      const tail=g.tail,back=g.wall[g.wall.length-1],left=g.wall.length
      G.bot(g)
      conservation(g)
      if(g.kong&&g.wall.length<left) {
        A.equal(g.drawn,tail)
        A.equal(g.tail,back)
        A.equal(g.wall.length,left-1)
      } else A.equal(g.tail,tail)
    }
    stats[g.end.kind]=(stats[g.end.kind]||0)+1
    A.equal(g.end.next,g.end.winner===null||g.end.winner===dealer?dealer:(dealer+1)%4)
    if(g.end.kind==='荒庄') A.equal(g.wall.length,0)
  }
  console.log(stats)
})
