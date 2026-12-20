// 核对复跑结果。允许 config.txt 只取若干完整组，顺序不限。
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {report}=require('./report')
const recorded=require('../../docs/100m/results.json')
const groups=new Map(recorded.result.map(({round,...r})=>[r.name,r]))
const [prefix,fitFile]=process.argv.slice(2)
if(!prefix)throw Error('用法 node tools/native/verify.js 对战文件前缀 [fit.json]')
const {totals,result}=report([prefix])
assert(result.length>0)
for(const r of result){
  assert(groups.has(r.name),'未知组 '+r.name)
  assert.deepEqual(r,groups.get(r.name),'对战结果不一致 '+r.name)
}
if(fitFile)assert.deepEqual(JSON.parse(fs.readFileSync(fitFile,'utf8')),require('../../docs/100m/fit.json'))
console.log('核对通过',totals)
