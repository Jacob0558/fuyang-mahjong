// 同一副牌轮换座位。比较局只通过 G.view 决策，实际结算走线上同一引擎。
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads')
const fs=require('node:fs')
const G=require('../miniprogram/game')
const baseline={reserve:90,change:3,defense:10,call:0,keep:2,pair:2,quality:1}
// SplitMix32 初始化 sfc32。每个种子独立发牌，调度顺序不影响发牌。
function rng(seed){
  function mix(){
    seed=(seed+0x9e3779b9)|0
    let x=seed
    x=Math.imul(x^(x>>>16),0x21f0aaad)
    x=Math.imul(x^(x>>>15),0x735a2d97)
    return (x^(x>>>15))|0
  }
  let a=mix(),b=mix(),c=mix(),d=mix()
  function next(){
    const t=(a+b+d)|0
    d=(d+1)|0
    a=b^(b>>>9);b=(c+(c<<3))|0;c=((c<<21|c>>>11)+t)|0
    return (t>>>0)/4294967296
  }
  for(let i=0;i<12;i++)next()
  return next
}
function counters(){
  return {seats:0,wins:0,flowers:0,zha:0,rob:0,pongs:0,kongs:0,earlyAdded:0,earlyDark:0,paidAll:0,score:0}
}
function chunk({first,n,config}){
  const {solo,variant,control}=config
  const sides=[counters(),counters()]
  const settings=[{...baseline,...control},{...baseline,...variant}]
  const result={seeds:n,games:0,draws:0,steps:0,winD:0,winD2:0,scoreD:0,scoreD2:0,control:sides[0],variant:sides[1]}
  for(let id=first;id<first+n;id++){
    let winD=0,scoreD=0
    for(let flip=0;flip<(solo?4:2);flip++){
      const side=s=>+(solo?s===flip:s%2===flip)
      const g=G.start(null,rng(id))
      while(!g.end){
        const s=G.actor(g),i=side(s),v=G.view(g,s),a=G.decide(v,settings[i])
        G.act(g,s,a)
        if(a.kind==='碰')sides[i].pongs++
        if(a.kind==='补杠'||a.kind==='暗杠'||a.kind==='明杠'){
          sides[i].kongs++
          const p=g.players[s]
          if(a.kind!=='明杠'&&!G.complete(p.hand,p.melds.length))
            sides[i][a.kind==='补杠'?'earlyAdded':'earlyDark']++
        }
        if(g.version>500)throw Error('轮次异常 '+id)
      }
      const e=g.end
      if(e.delta.reduce((a,b)=>a+b,0)!==0)throw Error('积分不守恒 '+id)
      result.games++
      result.steps+=g.version-1
      for(let s=0;s<4;s++){
        const i=side(s)
        sides[i].seats++
        sides[i].score+=e.delta[s]
        scoreD+=e.delta[s]*(i?(solo?3:1):-1)
      }
      if(e.winner===null){result.draws++;continue}
      const i=side(e.winner),w=sides[i]
      winD+=i?(solo?3:1):-1
      w.wins++
      if(e.kind==='杠开'){
        w.flowers++
        if(e.from!=null)sides[side(e.from)].paidAll++
      }
      if(e.kind==='扎杠胡')w.zha++
      if(e.kind==='抢杠胡')w.rob++
    }
    // 转为每个种子上两策略的每座差值（含荒庄）。
    winD/=solo?12:4
    scoreD/=solo?12:4
    result.winD+=winD;result.winD2+=winD*winD
    result.scoreD+=scoreD;result.scoreD2+=scoreD*scoreD
  }
  return result
}
function accumulate(a,b){
  for(const [k,v] of Object.entries(b))
    if(typeof v==='number')a[k]=(a[k]||0)+v
    else accumulate(a[k]||(a[k]={}),v)
  return a
}
function summary(r){
  function stat(key){
    const m=r[key]/r.seeds
    const ci=1.96*Math.sqrt(Math.max(0,r[key+'2']/r.seeds-m*m)/(r.seeds-1))
    return [m,m-ci,m+ci].map(x=>+(100*x).toFixed(4))
  }
  return {games:r.games,winPP:stat('winD'),points100:stat('scoreD'),flowers:r.variant.flowers}
}
async function main(){
  const [file,out,threads='8']=process.argv.slice(2)
  if(!file||!out||!Number.isInteger(+threads)||+threads<1||+threads>32)
    throw Error('用法 node tools/league.js 配置.json 输出前缀 [线程数 1-32]')
  const manifest=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
  const jobs=[],results=Object.create(null),since=Date.now()
  const ranges=[]
  for(const config of manifest){
    const {name,start,games,solo}=config,n=games/(solo?4:2)
    if(!Number.isSafeInteger(n)||n<=1||!name||results[name])throw Error('检查局数和组名')
    if(!Number.isInteger(start)||start<0||start+n>2**32||
      ranges.some(([a,b])=>a<start+n&&b>start))throw Error('种子范围有误或重叠')
    ranges.push([start,start+n])
    results[name]={}
    for(let j=0;j<n;j+=250)jobs.push({config,first:start+j,n:Math.min(250,n-j)})
  }
  if(fs.existsSync(out+'.json')||fs.existsSync(out+'.jsonl'))throw Error('输出已存在，请换一个前缀')
  const stream=fs.createWriteStream(out+'.jsonl',{flags:'wx'})
  let done=0,at=0
  const total=manifest.reduce((s,c)=>s+c.games,0)
  function run(){
    return new Promise((resolve,reject)=>{
      const worker=new Worker(__filename,{workerData:true})
      function dispatch(){
        if(at===jobs.length){worker.terminate().then(resolve);return}
        worker.postMessage(jobs[at++])
      }
      worker.on('error',reject)
      worker.on('message',msg=>{
        const {name,result}=msg
        stream.write(JSON.stringify(msg)+'\n')
        const r=accumulate(results[name],result)
        done+=result.games
        if(done%10000===0||done===total)console.log(done+'/'+total,Math.round(done*1000/(Date.now()-since)),'games/s')
        if(r.games===manifest.find(c=>c.name===name).games)console.log(name,JSON.stringify(summary(r)))
        dispatch()
      })
      dispatch()
    })
  }
  await Promise.all(Array.from({length:Number(threads)},run))
  stream.end()
  const report=manifest.map(config=>{
    const r=results[config.name]
    if(r.games!==config.games||r.games!==r.control.wins+r.variant.wins+r.draws||r.control.score+r.variant.score!==0)throw Error('汇总异常')
    return {config,...summary(r),data:r}
  })
  fs.writeFileSync(out+'.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'})
}
if(!isMainThread&&workerData)parentPort.on('message',j=>parentPort.postMessage({name:j.config.name,first:j.first,result:chunk(j)}))
else if(require.main===module)main().catch(e=>{console.error(e);process.exit(1)})
module.exports={chunk,summary,baseline,rng}
