// 只接收本家视图。权重可在离线对局中校准，实际出牌不使用牌墙或其他人的手牌。
const weights={reserve:90,change:3,defense:10,call:0}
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

function createStrategy({complete,normal,visible}){
  function flower(hand,open,k,tail){
    const after=replacement(hand,open,k,tail)
    return complete(after.hand,after.open)
  }
  function decide(g,w=weights){
    const {actions,tail,me,left}=g,p=g.players[me]
    const {hand,melds}=p
    const win=actions.find(a=>['杠开','自摸','抢杠胡','扎杠胡'].includes(a.kind))
    if(win)return win
    const kong=actions.filter(a=>['明杠','暗杠','补杠'].includes(a.kind))
    const pong=actions.find(a=>a.kind==='碰')
    const pass=actions.find(a=>a.kind==='过')
    if(!pong&&!actions.some(a=>a.kind==='出牌'))return pass
    // 先试每一种杠，再试碰后用已有的另一组杠。能直接明杠胡就不绕到可被抢的补杠。
    const direct=kong.find(k=>flower(hand,melds.length,k,tail))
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
    // 0 向听时按牌面剩余张数算真实可胡的进张。虚拟杠开可用任意牌进张。
    function value(cards,open,forFlower){
      const suits=encode(cards)
      const key=suits.join('.')+'/'+open+'/'+forFlower
      if(cache.has(key))return cache.get(key)
      const d=distance(suits,open)
      let outs=0
      for(let t=0;t<34;t++){
        if(!unseen[t]||(!d&&!forFlower&&!normal(t)))continue
        const i=Math.floor(t/9),v=power[t%9]
        suits[i]+=v
        if(distance(suits,open)<d)outs+=unseen[t]*(d&&!forFlower&&!normal(t) ? .55 : 1)
        suits[i]-=v
      }
      const score=outs===0?-(d+1)*100-12:-d*100+Math.min(65,outs*(d?1.6:7))
      const result={score,d,outs}
      cache.set(key,result)
      return result
    }
    // 分别算正常手牌和「留着这次杠，等摸齐再拿杠后」的虚拟手牌。
    function assess(cards,groups){
      const regular=value(cards,groups.length,false)
      let score=regular.score,best=null
      if(left>1)for(const k of reserves(cards,groups)){
        const after=replacement(cards,groups.length,k,tail)
        const future=value(after.hand,after.open,true)
        const bonus=w.reserve+(k.kind==='暗杠'?22:normal(k.tile)?-12:0)
        const combined=future.score+bonus
        if(combined>score)score=combined
        if(!best||future.score>best.score)best=future
      }
      if(best)score+=12+Math.min(0,regular.score-score)*.08
      if(unseen[tail]&&cards.filter(t=>t===tail).length===2)score+=60
      return {score,regular,best}
    }
    function chooseDiscard(cards,groups){
      let choice
      const held=new Set(reserves(cards,groups).map(k=>k.tile))
      for(const t of new Set(cards)){
        const next=minus(cards,t,1)
        const plan=assess(next,groups)
        // 末段优先打熟张，特别是别人有碰可能接着补杠时。
        const danger=left<=14&&!rivers.has(t)&&unseen[t]>=2?w.defense*(1+Math.min(3,exposed)*.4):0
        const breaksKong=left>1&&held.has(t)
        const score=plan.score-danger-(breaksKong?w.reserve+50:0)
        if(!choice||score>choice.score)choice={...plan,score,tile:t}
      }
      return choice
    }
    // 中盘换杠后。保留有活听的杠开路线、扎杠对子及能帮助本家的杠后。
    function changeTail(plan){
      if(!kong.length||left>55||left<20||hand.includes(tail))return
      const last=g.events[g.events.length-1]
      if(last&&last.seat===me&&['暗杠','明杠','补杠'].includes(last.kind))return
      if(plan.best&&plan.best.d===0&&plan.best.outs>0)return
      if(plan.regular.d===0&&plan.regular.outs>0)return
      const related=tail<27&&hand.some(t=>Math.floor(t/9)===Math.floor(tail/9)&&Math.abs(t-tail)<=2)
      const pressure=Math.min(3,exposed)+Number(unseen[tail]===0)+Number(!related)+Number(tail>=27)
      for(const k of kong){
        const risk=k.kind==='补杠'&&normal(k.tile)?2:0
        if(pressure>=w.change+risk)return k
      }
    }
    if(pong){
      const before=assess(hand,melds)
      const after=chooseDiscard(claimed,opened)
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
module.exports={createStrategy,weights}
