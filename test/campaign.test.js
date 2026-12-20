const test=require('node:test')
const A=require('node:assert/strict')
const {weights}=require('../miniprogram/strategy')
const report=require('../docs/100m/results.json')
const fit=require('../docs/100m/fit.json')

test('亿局对战与机会拟合采用不同的牌序，组间不重叠',()=>{
  const {result,totals}=report
  let games=0,seeds=0,steps=0,draws=0,end=0
  for(const r of result.slice().sort((a,b)=>a.start-b.start)){
    const {n,control:c,variant:v}=r.data
    A.ok(r.start>=end)
    end=r.start+n
    A.ok(end<=fit.start||r.start>=fit.start+fit.games)
    A.equal(r.games,n*(r.solo?4:2))
    A.equal(c.seats+v.seats,4*r.games)
    A.equal(c.wins+v.wins+r.data.draws,r.games)
    A.equal(c.score+v.score,0)
    games+=r.games;seeds+=n;steps+=r.data.steps;draws+=r.data.draws
  }
  A.equal(games,100000000)
  A.equal(fit.games,1000000)
  A.deepEqual(totals,{groups:result.length,games:games+fit.games,seeds:seeds+fit.games,
    steps:steps+fit.steps,draws:draws+fit.draws})
  A.deepEqual(report.offers,fit.buckets.map(([,hit,expected])=>+(hit*1e6/expected).toFixed(2)))
})

test('发布的电脑使用最终盲测参数，换座比较按每座计算且包含荒庄',()=>{
  const final=report.result.filter(r=>r.round==='m11')
  A.deepEqual(final.map(r=>r.name),['paired','solo','eager'])
  for(const r of final){
    A.deepEqual(r.variant,weights)
    const {control:c,variant:v}=r.data
    const diff=k=>100*(v[k]/v.seats-c[k]/c.seats)
    A.ok(Math.abs(r.winPP[0]-diff('wins'))<.000006)
    A.ok(Math.abs(r.points100[0]-diff('score'))<.000006)
  }
})
