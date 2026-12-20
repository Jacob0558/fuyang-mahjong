// 好友房在线学习。只用完成的牌局更新，每局开局时固定各家电脑的参数。
const fs=require('node:fs')
const path=require('node:path')
const {weights}=require('../miniprogram/strategy')
const {phase,empty,recorder,sum}=require('./habits')
const defaultFile=path.join(__dirname,'.bot-learning.json')
const baseline=require('./learning-baseline.json').map(row=>{
  const total=sum(row.out)
  return {out:row.out.map(n=>n/total),
    risk:row.offers.map((n,i)=>(row.calls[i]+2*row.kongs[i])/n)}
})
const fields=['out','offers','calls','kongs']
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
function merge(target,observations,decay){
  for(let p=0;p<3;p++)for(const key of fields)for(let i=0;i<11;i++){
    const value=target[p][key][i]*decay+observations[p][key][i]
    target[p][key][i]=value<1e-8?0:value
  }
}

// 用固定版的频率作先验，依次结合跨桌汇总和当前对手的倾向。
// 少数样本只能微调，不把没见过的牌当成绝不会打出的牌。
function predict(base,group,local){
  const out=[],risk=[]
  const n=sum(group.out),m=sum(local.out)
  for(let i=0;i<11;i++){
    const mean=n?(group.out[i]+120*base.out[i])/(n+120):base.out[i]
    out[i]=m?(local.out[i]+40*mean)/(m+40):mean
    // 碰后紧接杠或直接明杠，给额外的风险权重。分母是公开弃牌次数。
    const prior=group.offers[i]?(group.calls[i]+2*group.kongs[i]+140*base.risk[i])/(group.offers[i]+140):base.risk[i]
    risk[i]=local.offers[i]?(local.calls[i]+2*local.kongs[i]+55*prior)/(local.offers[i]+55):prior
  }
  return {out,risk}
}

function policies(people,group){
  const opponents=people.map(profile=>profile&&baseline.map((base,p)=>predict(base,group[p],profile[p])))
  return people.map((human,seat)=>{
    if(human)return null
    return baseline.map((base,p)=>{
      const pairs=Array(11).fill(1),danger=Array(11).fill(0)
      for(let j=0;j<4;j++){
        if(!opponents[j])continue
        const {out,risk}=opponents[j][p]
        // 固定打法的电脑仍占一份中性权重。下家能自己摸，碰本家的收益更低。
        const position=[0,.8,1,1.2][(j-seat+4)%4]
        for(let i=0;i<11;i++){
          pairs[i]+=clamp(out[i]/base.out[i]-1,-.3,.3)/3
          danger[i]+=position*clamp((risk[i]-base.risk[i])*18,-.32,.8)/3
        }
      }
      return {...weights,style:{pairs,danger}}
    })
  })
}

function read(file){
  const data=JSON.parse(fs.readFileSync(file,'utf8'))
  const count=n=>Number.isSafeInteger(n)&&n>=0
  if(data.format!==1||!count(data.rounds)||!count(data.samples)||!Array.isArray(data.counts)||
    data.counts.length!==3)throw Error('学习记录格式错误')
  const counts=empty()
  for(let p=0;p<3;p++)for(const key of fields){
    const row=data.counts[p][key]
    if(!Array.isArray(row)||row.length!==11||!row.every(x=>Number.isFinite(x)&&x>=0&&x<=1e6))
      throw Error('学习计数错误')
    counts[p][key]=row
  }
  for(const row of counts)if(row.calls.some((x,i)=>x>row.offers[i]||row.kongs[i]>x))
    throw Error('学习计数不一致')
  return {format:1,rounds:data.rounds,samples:data.samples,counts}
}

function createLearner(file=null){
  let state={format:1,rounds:0,samples:0,counts:empty()}
  let storage=file?'disk':'memory',readable=true
  if(file)try{state=read(file)}catch(e){
    // 原文件损坏时保护原件，保留本次运行内的学习。
    if(e.code!=='ENOENT'){storage='error';readable=false}
  }
  function save(){
    if(!file||!readable)return
    // 单进程，每局仅落盘几 KB。完成替换前保留上次成功的快照。
    try{
      const tmp=file+'.tmp'
      fs.writeFileSync(tmp,JSON.stringify(state),{mode:0o600,flush:true})
      fs.renameSync(tmp,file)
      storage='disk'
    }catch{storage='error'}
  }
  function table(){
    // 弱引用只用于本桌换座跟随玩家。跨桌文件和客户端都不返回个人模型。
    const recent=new WeakMap()
    let rounds=0,hand=null,current=null
    function begin(humans){
      const people=humans.map(player=>{
        if(!player)return null
        if(!recent.has(player))recent.set(player,empty())
        return recent.get(player)
      })
      current=state.samples?policies(people,state.counts):null
      const rows=people.map(person=>person&&empty())
      hand={people,rows,observe:recorder(rows)}
    }
    function finish(){
      if(!hand)return
      const {people,rows}=hand
      hand=null
      const total=empty()
      for(let s=0;s<4;s++)if(people[s]){
        merge(people[s],rows[s],.9)
        merge(total,rows[s],1)
      }
      if(!people.some(Boolean))return
      merge(state.counts,total,.995)
      state.samples+=sum(total.map(row=>sum(row.out)))
      state.rounds++
      rounds++
      save()
    }
    return {begin,finish,get rounds(){return rounds},
      observe(seat,action,left,tail){hand?.observe(seat,action,left,tail)},
      policy(seat,left){return current?.[seat]?.[phase(left)]||weights}}
  }
  return {table,stats:()=>({rounds:state.rounds,samples:state.samples,storage})}
}
module.exports={baseline,createLearner,defaultFile}
