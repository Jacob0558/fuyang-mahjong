const A=require('node:assert/strict')
const test=require('node:test')
const G=require('../miniprogram/game')
const {motion,slot}=require('../miniprogram/motion')
const {samples,effects,sound}=require('../miniprogram/sounds')
const fs=require('node:fs'),path=require('node:path')

test('听牌数量扣除四家弃牌和自己的手牌，预选和实际打出不重扣',()=>{
  const g=G.start()
  g.zha=null;g.tail=27
  g.players[0].hand=[0,1,2,3,4,5,10,11,12,22,23,31,31,21]
  g.drawn=21
  g.players[0].river=[21]
  g.players[1].river=[21,24]
  g.players[2].river=[21]
  g.players[3].river=[33]
  const before=G.view(g,0)
  const hints=G.waitInfo(before,13)
  A.deepEqual(hints,[{tile:21,pool:3,remaining:0},{tile:24,pool:1,remaining:3}])
  A.equal(G.visible(before,31).remaining,2)
  A.equal(G.visible(before,33).pool,1)
  A.equal(before.players[0].hand.length,14)
  G.act(g,0,{kind:'出牌',tile:21})
  const after=G.view(g,0)
  A.equal(G.waitInfo(after)[0].remaining,0)
  A.equal(G.waitInfo(after)[0].pool,4)
  A.equal(G.botDelay(g),1150)
  A.equal(after.events.at(-1).tile,21)
})
test('碰杠动画事件不泄露别家的暗杠，过牌不重播',()=>{
  const g=G.start()
  g.players[0].hand=[10,10,10,10,0,1,2,3,4,5,28,29,30,31]
  g.drawn=31;g.zha=null
  G.act(g,0,{kind:'暗杠',tile:10})
  A.equal(G.view(g,1).events[0].tile,-1)
  A.equal(G.view(g,0).events[0].tile,10)
  A.equal(G.botDelay(g),1750)
  const r=G.start()
  r.zha=null;r.players[0].hand[0]=7;r.players[1].hand=[7,7,8,8]
  r.players[2].hand=[];r.players[3].hand=[]
  G.act(r,0,{kind:'出牌',tile:7})
  G.act(r,1,{kind:'过'})
  A.equal(r.events.length,1)
  A.equal(G.botDelay(r),480)
})
test('连续出牌、碰、杠按顺序播放音效和动画并可清理',()=>{
  const heard=[],frames=new Map(),old=Date.now
  let ms=100,n=0
  const fx=motion({frame:fn=>{frames.set(++n,fn);return n},cancelFrame:id=>frames.delete(id)}, {},{play:id=>heard.push(id)},()=>{})
  const tick=d=>{ms+=d;const fn=frames.get(n);frames.delete(n);fn()}
  try{
    Date.now=()=>ms
    for(const kind of ['出牌','碰','明杠'])fx.add({kind,seat:1,tile:8},false)
    tick(900);A.equal(fx.current().kind,'出牌')
    tick(65);A.equal(fx.current().kind,'碰')
    tick(1300);A.equal(fx.current().kind,'碰')
    tick(140);A.equal(fx.current().kind,'明杠')
    A.deepEqual(heard,['discard','pong','kong'])
    fx.clear();A.equal(frames.size,0)
  }finally{Date.now=old}
})
test('音效可关闭并记住，微信 WAV 有效且采样不削波',()=>{
  let muted=false,heard=[]
  const s=sound({getMuted:()=>muted,setMuted:v=>muted=v,playClip:id=>heard.push(id)})
  s.play('pong');s.toggle();s.play('kong')
  A.deepEqual(heard,['pong']);A.equal(muted,true)
  for(const id of Object.keys(effects)){
    const data=samples(id)
    const wav=fs.readFileSync(path.join(__dirname,'../miniprogram/assets/'+id+'.wav'))
    A.equal(wav.readUInt32LE(40),data.length*2)
    A.ok(data.some(n=>Math.abs(n)>.04)&&data.every(n=>Math.abs(n)<1))
  }
})
test('四家牌池在行数增加后保持在各自区域内',()=>{
  for(let n=1;n<=38;n++)for(let pos=0;pos<4;pos++)for(let i=0;i<n;i++){
    const {x,y,w}=slot(pos,n,i)
    A.ok(x>=200&&x+w<=760&&y>=45&&y+w*1.32<=279)
    if(pos===0)A.ok(y>=195)
    if(pos===2)A.ok(y+w*1.32<=129)
  }
})
