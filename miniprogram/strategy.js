// 只接收本家视图。权重可在离线对局中校准，实际出牌不使用牌墙或其他人的手牌。
const weights={reserve:90,change:3,defense:10,call:0,keep:2,pair:2,quality:1}
const power=Array.from({length:9},(_,i)=>5**i)
const plans=new Map()

// 每门牌用五进制记录各牌数量。分别尝试顺子、刻子、将、搭子和孤张。
// 对同样的面子数和将数，只保留搭子最多的拆法。
function split(code,honors){
  const key=code*2+Number(honors)
  if(plans.has(key))return plans.get(key)
  let result=[]
  if(!code)result=[[0,0,0]]
  else{
    const n=code%5
    if(!n)result=split(code/5,honors)
    else{
      const best=new Map()
      function use(cost,m,p,t){
        for(const [sets,pair,part] of split(code-cost,honors)){
          if(pair+p>1)continue
          const id=(sets+m)*2+pair+p
          best.set(id,Math.max(best.get(id)||0,part+t))
        }
      }
      use(1,0,0,0)
      if(n>=2){use(2,0,1,0);use(2,0,0,1)}
      if(n>=3)use(3,1,0,0)
      if(!honors){
        const near=Math.floor(code/5)%5,gap=Math.floor(code/25)%5
        if(near)use(6,0,0,1)
        if(gap)use(26,0,0,1)
        if(near&&gap)use(31,1,0,0)
      }
      for(const [id,t] of best)result.push([id>>1,id%2,t])
      result=result.filter(([m,p,t])=>!result.some(([a,b,c])=>
        b===p&&a>m&&a+c>=m+t))
    }
  }
  if(plans.size>=12000)plans.clear()
  plans.set(key,result)
  return result
}
function distance(suits,open){
  let min=8
  const groups=suits.map((n,i)=>split(n,i===3))
  function visit(i,m,p,t){
    if(i===4){
      min=Math.min(min,8-2*m-p-Math.min(4-m,t))
      return
    }
    for(const [a,b,c] of groups[i])if(p+b<=1)visit(i+1,m+a,p+b,t+c)
  }
  visit(0,open,0,0)
  return min
}
function encode(hand){
  const suits=[0,0,0,0]
  for(const t of hand)suits[Math.floor(t/9)]+=power[t%9]
  return suits
}
function minus(hand,tile,n){
  const copy=hand.slice()
  while(n--)copy.splice(copy.indexOf(tile),1)
  return copy
}
function reserves(hand,melds){
  const a=[],c=Array(34).fill(0)
  for(const tile of hand)if(++c[tile]===4)a.push({kind:'暗杠',tile})
  for(const m of melds)if(m.kind==='碰'&&c[m.tile])a.push({kind:'补杠',tile:m.tile})
  return a
}
function replacement(hand,open,k,tail){
  const n=k.kind==='补杠'?1:k.kind==='明杠'?3:4
  return {hand:minus(hand,k.tile,n).concat(tail),open:open+Number(n!==1)}
}

// 两个杠共用一张亮牌。每次只替换其中一组，另一个第四张仍是原牌。
// 对相同的进张取较高分，不能把一张牌算成两张。
// tools/learn-dual.js 5000 的训练结果，运行时只需算一次点积。
const dualModel=[-0.050509,1.947911,0.056661,-0.004699,-0.074675,-0.184531,-0.086359]
function flowerPlan(cards,groups,tail,unseen,normal){
  const routes=[]
  const waits=new Map(),improve=new Map()
  let depth=9,strongest=0
  for(const k of reserves(cards,groups)){
    const after=replacement(cards,groups.length,k,tail)
    // 字牌不能组顺子。其余三张全可见且手中没有，当前杠后就不可能开花。
    if(tail>=27&&!unseen[tail]&&!cards.includes(tail))continue
    const suits=encode(after.hand),d=distance(suits,after.open)
    const unit=k.kind==='暗杠'?4:3
    const moves=[]
    let outs=0
    for(let t=0;t<34;t++){
      if(!unseen[t])continue
      const i=Math.floor(t/9),v=power[t%9]
      suits[i]+=v
      const improves=distance(suits,after.open)<d
      suits[i]-=v
      if(!improves)continue
      moves.push(t)
      outs+=unseen[t]
      if(d<=1){
        const pool=d===0?waits:improve
        pool.set(t,Math.max(pool.get(t)||0,unit))
      }
    }
    if(outs)depth=Math.min(depth,d)
    if(d===1)strongest=Math.max(strongest,outs*unit)
    routes.push({k,after,d,moves,outs,unit,risk:k.kind==='补杠'&&normal(k.tile)})
  }
  let live=0,payout=0,progress=0
  for(const [t,unit] of waits){live+=unseen[t];payout+=unseen[t]*unit}
  for(const [t,unit] of improve)if(!waits.has(t))progress+=unseen[t]*unit
  const features=[live,payout,progress,strongest,improve.size,
    routes.filter(r=>r.d===1&&r.outs).length,Number(depth===1)]
  return {routes,waits,depth,live,payout,features}
}
function createStrategy({complete,normal,visible}){
  function flower(hand,open,k,tail){
    const after=replacement(hand,open,k,tail)
    return complete(after.hand,after.open)
  }
  function decide(g,w=weights){
    const {actions,tail,me,left}=g,p=g.players[me]
    const {hand,melds}=p
    const win=actions.find(a=>['杠开','自摸','抢杠胡','扎杠胡'].includes(a.kind))
    if(win&&win.kind!=='自摸')return win
    const kong=actions.filter(a=>['明杠','暗杠','补杠'].includes(a.kind))
    const pong=actions.find(a=>a.kind==='碰')
    const pass=actions.find(a=>a.kind==='过')
    if(!pong&&!actions.some(a=>a.kind==='出牌'))return win||pass
    // 先试每一种杠，再试碰后用已有的另一组杠。能直接明杠胡就不绕到可被抢的补杠。
    const winning=kong.filter(k=>flower(hand,melds.length,k,tail))
    const safe=k=>k.kind!=='补杠'||!normal(k.tile)
    const direct=winning.find(k=>k.kind==='暗杠')||winning.find(safe)||winning[0]
    if(win&&(!direct||!safe(direct)))return win
    if(direct)return direct
    const claimed=pong&&minus(hand,pong.tile,2)
    const opened=pong&&melds.concat(pong)
    if(pong&&reserves(claimed,opened).some(k=>flower(claimed,opened.length,k,tail)))return pong

    const unseen=Array.from({length:34},(_,t)=>visible(g,t).remaining)
    const rivers=new Set()
    let exposed=0
    for(const [s,q] of g.players.entries()){
      for(const t of q.river)rivers.add(t)
      if(s!==me)exposed+=q.melds.filter(m=>m.kind==='碰').length
    }
    const cache=new Map()
    // 普通自摸只算四至九的数牌。
    function value(cards,open){
      const suits=encode(cards)
      const key=suits.join('.')+'/'+open
      if(cache.has(key))return cache.get(key)
      const d=distance(suits,open)
      let outs=0
      for(let t=0;t<34;t++){
        if(!unseen[t]||(!d&&!normal(t)))continue
        const i=Math.floor(t/9),v=power[t%9]
        suits[i]+=v
        if(distance(suits,open)<d){
          let factor=d&&!normal(t) ? .55 : 1
          if(d&&w.pair&&cards.filter(x=>x===t).length===2)factor+=w.pair
          outs+=unseen[t]*factor
        }
        suits[i]-=v
      }
      const score=outs===0?-(d+1)*100-12:-d*100+Math.min(65,outs*(d?1.6:7))
      const result={score,d,outs}
      cache.set(key,result)
      return result
    }
    // 分别算正常手牌和「留着这次杠，等摸齐再拿杠后」的虚拟手牌。
    function assess(cards,groups){
      const regular=value(cards,groups.length)
      let score=regular.score
      const plan=left>1?flowerPlan(cards,groups,tail,unseen,normal):null
      if(plan&&plan.routes.length){
        for(const r of plan.routes){
          if(!r.outs)continue
          const bonus=w.reserve+(r.unit===4?22:r.risk?-12:0)
          // 虚拟听口若能靠碰后开花，其他三家的弃牌也给本家机会。
          let extra=0
          if(r.d===0)for(const t of r.moves){
            if(cards.filter(x=>x===t).length>=2&&complete(minus(r.after.hand,t,2),r.after.open+1))
              extra+=unseen[t]*10
          }
          score=Math.max(score,-100*r.d+Math.min(65,r.outs*(r.d?1.6:7))+bonus+extra)
        }
        score+=12+Math.min(0,regular.score-score)*.08
        if(plan.live)score+=100+plan.payout*2
      }
      if(unseen[tail]&&cards.filter(t=>t===tail).length===2)score+=60
      return {score,regular,plan}
    }
    function chooseDiscard(cards,groups){
      let choice
      const held=new Set(reserves(cards,groups).map(k=>k.tile))
      let depth=9
      for(const t of new Set(cards)){
        const next=minus(cards,t,1)
        const plan=assess(next,groups)
        // 末段优先打熟张，特别是别人有碰可能接着补杠时。
        const danger=left<=14&&!rivers.has(t)&&unseen[t]>=2?w.defense*(1+Math.min(3,exposed)*.4):0
        const breaksKong=left>1&&held.has(t)
        const f=plan.plan
        if(f)depth=Math.min(depth,f.depth)
        const dual=held.size>=2&&f
        const model=w.dualModel||dualModel
        const learned=dual?f.features.reduce((sum,x,i)=>sum+x*model[i],0):0
        // 双杠时允许打掉一个第四张，给另一条路线腾位置。
        const cost=breaksKong?(dual?(f.depth<=1?0:25):w.reserve+50):0
        let shape=0
        if(w.quality&&plan.regular.d>0){
          // 同向听时保留两头都可普通自摸的搭子。
          for(const x of new Set(next))if(normal(x)&&x%9>=4&&x%9<=6&&next.includes(x+1))
            shape+=(unseen[x-1]+unseen[x+2])*w.quality
        }
        const score=plan.score-danger-cost+learned*6+shape
        if(!choice||score>choice.score)choice={...plan,score,tile:t}
      }
      return {...choice,depth}
    }
    // 中盘换杠后。保留有活听的杠开路线、扎杠对子及能帮助本家的杠后。
    function changeTail(plan){
      if(!kong.length||left>55||left<20||hand.includes(tail))return
      const last=g.events[g.events.length-1]
      if(last&&last.seat===me&&['暗杠','明杠','补杠'].includes(last.kind))return
      // 先看全部弃牌中最近的活路线，再考虑是否有必要换杠后。
      if(plan.depth<=(w.keep||2)||kong.length>1)return
      if(last&&last.seat===me&&last.kind==='碰')return
      if(plan.regular.d===0&&plan.regular.outs>0)return
      const related=tail<27&&hand.some(t=>Math.floor(t/9)===Math.floor(tail/9)&&Math.abs(t-tail)<=2)
      if(related)return
      const pressure=Math.min(3,exposed)+Number(unseen[tail]===0)+Number(!related)+Number(tail>=27)
      for(const k of kong){
        const risk=k.kind==='补杠'&&normal(k.tile)?2:0
        if(pressure>=w.change+risk)return k
      }
    }
    if(pong){
      const before=assess(hand,melds)
      const after=chooseDiscard(claimed,opened)
      if(before.plan&&before.plan.live&&(!after.plan||!after.plan.live))return pass
      if(kong.length){
        const change=changeTail(after)
        if(change)return change
        if(before.regular.d===0&&before.regular.outs>0&&after.score<before.score)return pass
        return pong
      }
      if(before.regular.d===0&&before.regular.outs>0&&after.score<=before.score)return pass
      return after.score+w.call>=before.score?pong:pass
    }
    const plan=chooseDiscard(hand,melds)
    return changeTail(plan)||{kind:'出牌',tile:plan.tile}
  }
  return decide
}
module.exports={createStrategy,weights,flowerPlan,dualModel}
