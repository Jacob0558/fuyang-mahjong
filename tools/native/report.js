// Verify every seed range, settlement and paired statistic before aggregating a round.
const fs=require('node:fs')
const assert=require('node:assert/strict')
function sum(x,y){
  for(const [k,v] of Object.entries(y)){
    if(typeof v==='number')x[k]=(x[k]||0)+v
    else sum(x[k]||(x[k]={}),v)
  }
}
const lines=file=>fs.readFileSync(file,'utf8').trim().split(/\r?\n/)
function read(prefix){
  const list=new Map()
  for(const line of lines(prefix+'.txt')){
    const [name,start,games,solo,c,v]=line.split(/\s+/)
    assert(!list.has(name)&&/^[\w-]+$/.test(name))
    list.set(name,{name,start:+start,games:+games,solo:+solo,control:JSON.parse(c),variant:JSON.parse(v),batches:[]})
  }
  for(const line of lines(prefix+'.batch')){
    const {name,...r}=JSON.parse(line)
    list.get(name).batches.push(r)
  }
  return Array.from(list.values()).map(({batches,...cfg})=>{
    const {solo,start,games}=cfg
    const r={}
    let next=start
    for(const {first,...b} of batches.sort((a,b)=>a.first-b.first)){
      assert.equal(first,next)
      assert(b.n>0&&b.n<=500&&Number.isInteger(b.n))
      next+=b.n
      const {variant:v,control:c}=b
      assert.equal(b.games,b.n*(solo?4:2))
      assert.equal(b.games,v.wins+c.wins+b.draws)
      assert.equal(v.score+c.score,0)
      assert.equal(v.seats,b.games*(solo?1:2))
      assert.equal(c.seats,4*b.games-v.seats)
      assert.equal(b.ws,v.wins*(solo?3:1)-c.wins)
      assert.equal(b.ds,v.score*(solo?3:1)-c.score)
      assert(b.steps>=b.games&&b.steps<=500*b.games)
      sum(r,b)
    }
    assert.equal(r.games,games,cfg.name)
    const denom=solo?12:4
    function metric(firstMoment,secondMoment){
      const avg=firstMoment/r.n
      const half=1.96*Math.sqrt(Math.max(0,secondMoment/r.n-avg*avg)/(r.n-1))
      return [avg,avg-half,avg+half].map(x=>+(x*100/denom).toFixed(5))
    }
    return {...cfg,winPP:metric(r.ws,r.w2),points100:metric(r.ds,r.d2),data:r}
  })
}
function report(prefixes){
  const result=prefixes.flatMap(prefix=>read(prefix))
  let end=0,games=0,seeds=0,steps=0,draws=0
  for(const r of result.slice().sort((a,b)=>a.start-b.start)){
    assert(r.start>=end&&Number.isInteger(r.start))
    end=r.start+r.data.n
    games+=r.games;seeds+=r.data.n;steps+=r.data.steps;draws+=r.data.draws
  }
  return {totals:{groups:result.length,games,seeds,steps,draws},result}
}
if(require.main===module){
  const [prefix,...rest]=process.argv.slice(2)
  const {totals,result}=report([prefix,...rest])
  for(const r of result){
    const diffs=Object.keys(r.variant).filter(k=>r.variant[k]!==r.control[k]).map(k=>k+'='+r.variant[k])
    console.log(r.name,diffs.join(','),r.winPP[0],r.points100[0])
  }
  console.log(totals)
}
module.exports={read,report}
