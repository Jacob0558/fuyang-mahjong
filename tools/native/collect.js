// node tools/native/collect.js WORK_DIR OUTPUT_DIR
// 输入 m01…m11 的 .txt、.batch 和 fit.cpp 输出的 fit.json。
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {report}=require('./report')

function checkFit(file){
  const {start,games,steps,draws,buckets}=JSON.parse(fs.readFileSync(file,'utf8').trim())
  assert.equal(start,26000000)
  assert.equal(games,1000000)
  assert(Number.isSafeInteger(steps)&&steps>=games&&steps<=500*games)
  assert(Number.isSafeInteger(draws)&&draws>=0&&draws<=games)
  assert.equal(buckets.length,80)
  // expected 累加的是每次观测的理论摸牌概率乘以 10^6 后取整。
  const offers=buckets.map(bucket=>{
    const [trials,hit,expected]=bucket
    assert(bucket.length===3&&bucket.every(Number.isSafeInteger))
    assert(trials>0&&hit>=0&&hit<=trials&&expected>0&&expected<=trials*1e6)
    return +(hit*1e6/expected).toFixed(2)
  })
  for(const name of ['strategy.hpp','../../miniprogram/strategy.js']){
    const source=fs.readFileSync(path.join(__dirname,name),'utf8')
    const match=source.match(/\boffers\s*(?:\[\s*\])?\s*=\s*[[{]([\d\s.,]+)[\]}]/)
    assert(match,'未找到碰牌权重 '+name)
    assert.deepEqual(match[1].trim().split(',').map(Number),offers,'权重与拟合结果不符 '+name)
  }
  return {fit:{start,games,draws,steps,buckets},offers}
}

function collect(work,out){
  const {fit,offers}=checkFit(path.join(work,'fit.json'))
  const rounds=[],configs=[],groupRound=new Map()
  const prefixes=Array.from({length:11},(_,i)=>{
    const id='m'+String(i+1).padStart(2,'0')
    const prefix=path.join(work,id)
    const round={round:id,groups:0,games:0,seeds:0,steps:0,draws:0}
    rounds.push(round)
    for(const line of fs.readFileSync(prefix+'.txt','utf8').trim().split(/\r?\n/)){
      const parts=line.trim().split(/\s+/)
      const name=parts[0]
      assert(parts.length===6&&/^[01]$/.test(parts[3]),'配置格式错误 '+id)
      assert(!groupRound.has(name),'组名重复 '+name)
      groupRound.set(name,round)
      configs.push(parts.join(' '))
    }
    return prefix
  })
  // report 逐批检查种子连续性、计分、轮换、座位数以及全部对战组之间的重叠。
  const {totals:comparisonTotals,result}=report(prefixes)
  assert.equal(comparisonTotals.games,100000000)
  assert.equal(result.length,groupRound.size)
  for(const r of result){
    const end=r.start+r.data.n
    assert(end<=0x7fffffff&&r.data.n>1,'种子范围错误 '+r.name)
    assert(end<=fit.start||r.start>=fit.start+fit.games,'对战与拟合种子重叠 '+r.name)
    const round=groupRound.get(r.name)
    r.round=round.round
    round.groups++
    round.games+=r.games
    round.seeds+=r.data.n
    round.steps+=r.data.steps
    round.draws+=r.data.draws
  }
  const fitTotals={start:fit.start,games:fit.games,seeds:fit.games,steps:fit.steps,draws:fit.draws}
  const totals={...comparisonTotals}
  for(const key of ['games','seeds','steps','draws'])totals[key]+=fitTotals[key]
  const meta=JSON.stringify({totals,comparisonTotals,fitTotals,offers,rounds},null,2)
  const rows=result.map(r=>JSON.stringify(r)).join(',\n    ')
  fs.mkdirSync(out,{recursive:true})
  fs.writeFileSync(path.join(out,'config.txt'),configs.join('\n')+'\n')
  fs.writeFileSync(path.join(out,'fit.json'),JSON.stringify(fit)+'\n')
  fs.writeFileSync(path.join(out,'results.json'),meta.slice(0,-2)+',\n  "result": [\n    '+rows+'\n  ]\n}\n')
  console.log(JSON.stringify({totals,comparisonTotals,fitTotals}))
}
if(process.argv.length!==4)throw Error('用法 node tools/native/collect.js WORK_DIR OUTPUT_DIR')
collect(process.argv[2],process.argv[3])
