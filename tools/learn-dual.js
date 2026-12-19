// 双杠出牌的监督学习。以两次摸牌内的杠开分值做标签，拟合同手不同弃牌之间的分差。
// 只考虑本家摸牌，假设杠后不变。对手碰杠、抢胡等影响留给整局对战检验。
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads')
const G=require('../miniprogram/game')
const {flowerPlan,dualModel}=require('../miniprogram/strategy')
function samples(start,n){
  let seed=start
  const pick=n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n)
  const data=[]
  while(data.length<n){
    const a=pick(34),b=pick(34)
    if(a===b)continue
    const hand=[],melds=[],unseen=Array(34).fill(4)
    for(const tile of [a,b]){
      unseen[tile]=0
      if(pick(2)){melds.push({kind:'碰',tile});hand.push(tile)}
      else hand.push(tile,tile,tile,tile)
    }
    const loose=[]
    for(let j=0;j<2;j++){
      const i=pick(3)*9+pick(7)
      loose.push(i,i+1,i+2)
    }
    for(let j=0,m=pick(4);j<m;j++)loose[pick(6)]=pick(34)
    loose.push(pick(34))
    const tail=loose.splice(pick(7),1)[0]
    if([tail,...loose].some(t=>--unseen[t]<0))continue
    hand.push(...loose)
    if(hand.filter(t=>t===tail).length===3||loose.some(t=>unseen[t]===0&&t!==tail))continue
    for(let j=0,m=pick(51);j<m;j++){
      const t=pick(34)
      if(unseen[t])unseen[t]--
    }
    if(flowerPlan(hand,melds,tail,unseen,G.normal).routes.some(r=>G.complete(r.after.hand,r.after.open)))continue
    const row=[]
    for(const drop of new Set(hand)){
      const rest=hand.slice()
      rest.splice(rest.indexOf(drop),1)
      const f=flowerPlan(rest,melds,tail,unseen,G.normal)
      row.push({x:f.features,y:label(f,unseen)})
    }
    if(row.some(v=>v.y>0))data.push(row)
  }
  return data
}
function label(plan,unseen){
  // 第一摸直接开花，否则保留原听口，或从一向听进张中找最好的第二摸听口。
  const total=unseen.reduce((a,b)=>a+b,0)
  let reward=0
  for(let t=0;t<34;t++){
    if(!unseen[t])continue
    if(plan.waits.has(t)){
      reward+=unseen[t]*plan.waits.get(t)*(total-1)
      continue
    }
    const discards=new Map()
    for(const r of plan.routes){
      if(r.d!==1||!r.moves.includes(t))continue
      // 仅丢原手牌，亮出的杠后不能被提前打掉。
      for(const drop of new Set(r.after.hand.slice(0,-1))){
        const hand=r.after.hand.slice()
        hand[hand.indexOf(drop)]=t
        const waits=discards.get(drop)||new Map()
        for(let u=0;u<34;u++)if(unseen[u]>(u===t?1:0)&&G.complete(hand.concat(u),r.after.open)){
          waits.set(u,Math.max(waits.get(u)||0,r.unit))
        }
        discards.set(drop,waits)
      }
    }
    let best=plan.payout
    for(const waits of discards.values()){
      let value=0
      for(const [u,points] of waits)value+=points*(unseen[u]-Number(t===u))
      best=Math.max(best,value)
    }
    reward+=unseen[t]*best
  }
  return reward/(total-1)
}
// 岭回归。将同一手牌的特征和标签中心化，消去每手牌的共同难度。
function fit(rows){
  const n=dualModel.length
  const a=Array.from({length:n},(_,i)=>Array.from({length:n+1},(_,j)=>Number(i===j)*5))
  for(const row of rows){
    const vectors=row.map(v=>[...v.x,v.y])
    const mean=vectors[0].map((_,i)=>vectors.reduce((s,v)=>s+v[i],0)/row.length)
    for(const v of vectors)for(let i=0;i<n;i++)for(let j=0;j<=n;j++)
      a[i][j]+=(v[i]-mean[i])*(v[j]-mean[j])
  }
  for(let i=0;i<n;i++){
    const scale=a[i][i]
    for(let j=i;j<=n;j++)a[i][j]/=scale
    for(let k=0;k<n;k++)if(k!==i){
      const f=a[k][i]
      for(let j=i;j<=n;j++)a[k][j]-=f*a[i][j]
    }
  }
  return a.map(r=>+r[n].toFixed(6))
}
function evaluate(data,model){
  let hit=0,avg=0
  for(const row of data){
    const score=v=>v.x.reduce((s,x,i)=>s+model[i]*x,0)
    const best=row.reduce((a,b)=>score(a)>=score(b)?a:b)
    avg+=best.y
    if(best.y===Math.max(...row.map(v=>v.y)))hit++
  }
  return {hands:data.length,hit,avg:avg/data.length}
}
async function main(){
  const n=Number(process.argv[2]||2000)
  if(!Number.isInteger(n)||n<1||n>20000)throw Error('每批手数须在 1 到 20000 之间')
  const batches=await Promise.all(Array.from({length:8},(_,i)=>new Promise((ok,no)=>{
    const worker=new Worker(__filename,{workerData:[90017+i*31991,n]})
    worker.once('message',ok)
    worker.once('error',no)
  })))
  const test=batches.pop(),model=fit(batches.flat())
  console.log({train:n*7,model,test:evaluate(test,model),byWaitPoints:evaluate(test,[0,1,0,0,0,0,0])})
}
if(isMainThread)main().catch(e=>{console.error(e);process.exitCode=1})
else parentPort.postMessage(samples(...workerData))
