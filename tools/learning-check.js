// 仅用模拟对手，内存预热后冻结模型。每对使用相同牌序和座位，四个座位轮流做被测电脑。
const assert=require('node:assert/strict')
const G=require('../miniprogram/game')
const {createLearner,baseline}=require('../server/learning')
const {phase,bucket,sum}=require('../server/habits')
const {rng,summary}=require('./league')
const [pairs=200,warmup=80]=process.argv.slice(2).map(Number)
if(!Number.isSafeInteger(pairs)||pairs<2||pairs>10000000||
   !Number.isSafeInteger(warmup)||warmup<0||warmup>10000000)
  throw Error('用法 node tools/learning-check.js [验证对数 2 至 10000000] [预热局数 0 至 10000000]')

const learner=createLearner(),table=learner.table()
const friends=[null,{},{},{}]
const seats=bot=>friends.map((_,i)=>friends[(i+4-bot)%4])
function opponent(v){
  const a=G.decide(v)
  if(a.kind==='过')return v.actions.find(x=>x.kind==='碰')||a
  if(a.kind!=='出牌')return a
  // 特意构造一种偏好，出牌优先打一至三的单张，能碰时不轻易过。
  const h=v.players[v.me].hand
  const tile=h.find(t=>t<27&&t%9<3&&t!==v.tail&&h.indexOf(t)===h.lastIndexOf(t))
  return tile===undefined?a:{kind:'出牌',tile}
}

// 只对固定版牌局上的同一批弃牌打分，检验对子权重能否预测实际弃牌类别。
const loss={samples:0,fixed:0,learned:0}
function predict(bot,{left,tail},tile){
  const out=baseline[phase(left)].out,k=bucket(tile,tail)
  const factors=table.policy(bot,left)?.style?.pairs
  const weighted=out.map((p,i)=>p*(factors?.[i]??1))
  const prob=a=>a[k]/sum(a)
  assert(prob(out)>0&&prob(weighted)>0)
  loss.fixed-=Math.log(prob(out))
  loss.learned-=Math.log(prob(weighted))
  loss.samples++
}
const choices={actions:0,changed:0,changedGames:0}
function play(seed,bot,mode){
  const g=G.start(null,rng(seed))
  const start=choices.changed
  while(!g.end){
    const s=G.actor(g),v=G.view(g,s)
    let a=s===bot?G.decide(v):opponent(v)
    if(mode==='learned'&&s===bot){
      const b=G.decide(v,table.policy(s,v.left))
      choices.actions++
      if(b.kind!==a.kind||b.tile!==a.tile)choices.changed++
      a=b
    }
    if(mode==='fixed'&&s!==bot&&a.kind==='出牌')predict(bot,v,a.tile)
    G.act(g,s,a)
    if(mode==='train')table.observe(s,a,v.left,v.tail)
    assert(g.version<=500)
  }
  assert.equal(g.end.delta.reduce((s,x)=>s+x,0),0)
  if(mode==='train')table.finish()
  if(choices.changed!==start)choices.changedGames++
  return g.end
}
for(let i=0;i<warmup;i++){
  table.begin(seats(i%4))
  play(120000000+i,i%4,'train')
}
const frozen={...learner.stats()}
assert.equal(frozen.storage,'memory')
const counts=()=>({wins:0,score:0,flowers:0,draws:0})
const r={games:pairs*2,seeds:pairs,control:counts(),variant:counts(),winD:0,scoreD:0,winD2:0,scoreD2:0}
for(let bot=0;bot<4;bot++){
  table.begin(seats(bot))
  for(let i=bot;i<pairs;i+=4){
    const seed=130000000+i
    const x=play(seed,bot,'fixed'),y=play(seed,bot,'learned')
    for(const [end,side] of [[x,r.control],[y,r.variant]]){
      side.wins+=Number(end.winner===bot)
      side.flowers+=Number(end.winner===bot&&end.kind==='杠开')
      side.score+=end.delta[bot]
      side.draws+=Number(end.winner===null)
    }
    const w=Number(y.winner===bot)-Number(x.winner===bot),d=y.delta[bot]-x.delta[bot]
    r.winD+=w;r.winD2+=w*w;r.scoreD+=d;r.scoreD2+=d*d
  }
}
assert.deepEqual(learner.stats(),frozen)
if(!warmup){
  assert.equal(choices.changed,0)
  assert.deepEqual(r.control,r.variant)
}
// 差值已按同一种子、同一电脑座位成对相减，summary 的分母是独立牌序数 pairs。
const {winPP,points100}=summary(r)
const mean=k=>loss.samples?+(loss[k]/loss.samples).toFixed(6):null
console.log(JSON.stringify({
  note:'纯模拟对手，偏好碰牌和打低数单张。对数损失越低越好。差值为学习版减固定版及近似 95% 区间。',
  warmup:frozen,pairs,validationGames:r.games,choices,
  meanLogLoss:{samples:loss.samples,fixed:mean('fixed'),learned:mean('learned')},
  fixed:r.control,learned:r.variant,winPP,points100
},null,2))
