// 从标准输入逐行重放离线引擎的 JSONL 对局。动作编号与 common.hpp 的 Kind 一致。
const {createInterface}=require('node:readline')
const {isDeepStrictEqual}=require('node:util')
const G=require('../../miniprogram/game')
const {baseline,rng}=require('../league')
const kinds=['过','出牌','碰','明杠','暗杠','补杠','自摸','杠开','抢杠胡','扎杠胡','荒庄']

function replay(row,line){
  const {seed,flip,solo,control,variant,trace}=row
  const input={line,seed,flip,solo,control,variant}
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||![0,1,true,false].includes(solo)||
     !Number.isInteger(flip)||flip<0||flip>=(solo?4:2)||!Array.isArray(trace)||
     ![control,variant].every(x=>x&&typeof x==='object'&&!Array.isArray(x)))
    throw Error('对局参数不完整 '+JSON.stringify(input))
  const settings=[{...baseline,...control},{...baseline,...variant}]
  const g=G.start(null,rng(seed))
  let step=0
  function mismatch(js,native,view){
    throw Error('首次差异 '+JSON.stringify({...input,step:step+1,js,native,
      hand:view?.players[view.me].hand,melds:view?.players[view.me].melds,
      actions:view?.actions,last:g.events?.at(-1)}))
  }
  while(!g.end){
    const seat=G.actor(g),view=G.view(g,seat)
    const counts=Array(34).fill(0)
    for(const t of view.players[seat].hand)counts[t]++
    const unseen=counts.map((_,t)=>G.visible(view,t).remaining).join('')
    const side=solo?seat===flip:seat%2===flip
    const a=G.decide(view,settings[Number(side)])
    const expected=[seat,kinds.indexOf(a.kind),a.tile??-1,view.tail,view.left,counts.join(''),unseen]
    if(!isDeepStrictEqual(expected,trace[step]))mismatch(expected,trace[step]??null,view)
    G.act(g,seat,a)
    step++
  }
  const expected={steps:step,winner:g.end.winner??-1,kind:kinds.indexOf(g.end.kind),delta:g.end.delta}
  const actual={steps:trace.length,winner:row.winner,kind:row.kind,delta:row.delta}
  if(!isDeepStrictEqual(expected,actual))mismatch(expected,actual)
  return step
}

async function main(){
  let line=0,games=0,steps=0
  for await(const text of createInterface({input:process.stdin,crlfDelay:Infinity})){
    line++
    if(!text.trim())continue
    let row
    try{row=JSON.parse(text.trim())}catch{throw Error('无效 JSON，行号 '+line)}
    steps+=replay(row,line)
    games++
  }
  if(!games)throw Error('未收到完整对局')
  console.log(JSON.stringify({games,steps}))
}
main().catch(error=>{
  process.stdin.destroy()
  console.error(error.message)
  process.exitCode=1
})
