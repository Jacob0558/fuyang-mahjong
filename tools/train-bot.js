// 离线对局调参。相同的洗牌种子各打两次，双方交换东、西和南、北位。
// 每家独立计分，不共享手牌。测试集使用另外的种子。
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads')
const G=require('../miniprogram/game')
const {weights}=require('../miniprogram/strategy')
const profiles=[
  {reserve:35,change:3,defense:6,call:0},
  {reserve:55,change:4,defense:10,call:6},
  {reserve:75,change:4,defense:6,call:0},
  {reserve:90,change:5,defense:16,call:8},
  {reserve:55,change:3,defense:16,call:-4},
  {reserve:75,change:5,defense:10,call:6},
  {reserve:35,change:4,defense:16,call:8},
  {reserve:90,change:3,defense:10,call:0}
]
function legacy(g){
  const s=G.actor(g),p=g.players[s],a=G.choices(g,s)[0]
  if(a.kind==='出牌')a.tile=G.discard(p.hand,p.melds,g.tail)
  if(a.kind==='碰'&&(a.tile===g.tail||G.waits(p.hand,p.melds).length))return G.act(g,s,{kind:'过'})
  G.act(g,s,a)
}
function fight({start,size,candidate,opponent}){
  const out={games:0,score:0,wins:0,losses:0,draws:0,flowers:0,otherFlowers:0,heldPongs:0,changes:0}
  for(let i=start;i<start+size;i++)for(let flip=0;flip<2;flip++){
    let seed=Math.imul(i,2654435761)>>>0
    const g=G.start(null,()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296))
    const us=s=>s%2===flip
    while(!g.end){
      const s=G.actor(g),policy=us(s)?candidate:opponent
      if(!policy){legacy(g);continue}
      const v=G.view(g,s),a=G.decide(v,policy)
      if(us(s)&&a.kind==='碰'&&v.actions.some(k=>k.kind==='明杠'))out.heldPongs++
      G.act(g,s,a)
      if(us(s)&&['明杠','补杠','暗杠'].includes(a.kind)&&!G.complete(g.players[s].hand,g.players[s].melds.length))out.changes++
    }
    const e=g.end
    out.games++
    out.score+=e.delta[flip]+e.delta[flip+2]
    if(e.winner===null){out.draws++;continue}
    const won=us(e.winner)
    out[won?'wins':'losses']++
    if(e.kind==='杠开')out[won?'flowers':'otherFlowers']++
  }
  return out
}
function run(data){
  return new Promise((ok,no)=>{
    const worker=new Worker(__filename,{workerData:data})
    worker.once('message',ok)
    worker.once('error',no)
  })
}
async function evaluate(){
  const mode=process.argv[2]||'test'
  if(!['train','test','hold'].includes(mode))throw Error('请选择 train、test 或 hold')
  const n=Number(process.argv[3]||(mode==='train'?256:1000))
  if(!Number.isInteger(n)||n<1||n>10000)throw Error('请选择 1 至 10000 个牌局种子')
  if(mode==='train'){
    const results=await Promise.all(profiles.map(async candidate=>{
      const stats=await run({candidate,opponent:profiles[1],start:1,size:n})
      return {...candidate,...stats}
    }))
    console.table(results.sort((a,b)=>b.score-a.score))
  }else{
    const opponent=mode==='hold'?{...weights,change:99}:null
    const tasks=[]
    for(let k=0;k<8;k++){
      const lo=Math.floor(n*k/8),hi=Math.floor(n*(k+1)/8)
      if(hi>lo)tasks.push(run({candidate:weights,opponent,start:100001+lo,size:hi-lo}))
    }
    const total={}
    for(const row of await Promise.all(tasks))for(const key of Object.keys(row))total[key]=(total[key]||0)+row[key]
    console.log(JSON.stringify({weights,opponent:opponent||'legacy',...total}))
  }
}
if(isMainThread)evaluate().catch(e=>{console.error(e);process.exitCode=1})
else parentPort.postMessage(fight(workerData))
