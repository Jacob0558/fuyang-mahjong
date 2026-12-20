// 用固定版人机校准公开动作基准。只输出统计，不读写联机服务数据。
const G=require('../miniprogram/game')
const {rng}=require('./league')
const {empty,recorder}=require('../server/habits')
const all=empty()
for(let i=0;i<10000;i++){
  const g=G.start(null,rng(110000000+i))
  const observe=recorder(Array(4).fill(all))
  while(!g.end){
    const seat=G.actor(g),left=g.wall.length,tail=g.tail
    const action=G.decide(G.view(g,seat))
    G.act(g,seat,action)
    observe(seat,action,left,tail)
  }
}
if(process.argv.includes('--check')){
  require('node:assert/strict').deepEqual(all,require('../server/learning-baseline.json'))
  console.log('固定版 10000 局基准一致')
}else console.log('[\n  '+all.map(row=>JSON.stringify(row)).join(',\n  ')+'\n]')
