// 只接收本家视图。权重可在离线对局中校准，实际出牌不使用牌墙或其他人的手牌。
// docs/100m 记录了参数选择和独立换座对战的结果。
const weights={reserve:25,change:3,defense:10,call:-6,keep:2,pair:2.5,quality:0.4,
  cap:95,scale:1,future:18,look:0.75,setup:7,release:1,safeOnly:true,
  low:0.35,risky:42,lastDraw:1,decline:15,block:0.35,hold:5,early:1,
  bad:0.5,protect:8,pressure:4,river:1,learn:0.5,chain:12}
const power=Array.from({length:9},(_,i)=>5**i)
// 100 万局中，某对子在下次行动得到碰牌机会的频率，相对同牌自摸基准。
// 依次按余墙分四段、未见张数 1/2 分层，每行依次为数牌 1 至 9 和字牌。
const offers=[
  4.98,3.36,2.53,2.29,1.93,1.75,1.69,2.39,3.76,8.32,
  1.48,1.7,1.57,1.11,1.01,0.94,0.97,1.09,1.1,1.08,
  4.61,3.76,3.08,2.85,2.44,2.17,2.19,2.87,3.92,5.48,
  3.11,2.9,2.6,2.21,1.93,1.75,1.73,2.12,2.5,2.89,
  5.15,4.32,3.47,3.11,2.71,2.26,2.4,3.31,4.53,5.26,
  4.37,3.67,2.86,2.52,2.13,1.82,1.88,2.6,3.66,4.37,
  5.56,4,2.69,2.36,2.22,1.83,1.78,2.89,4.66,7.56,
  5.06,3.29,2.1,1.75,1.61,1.4,1.32,2.19,3.64,8.11
]
// 每个花色的五进制牌型只拆一次。字牌单独缓存，不能组顺子。
// 对每种面子数 m 和将数 p 只保留最大的搭子数 t。相同的拆牌结果共用编号。
const suitIds=new Uint8Array(5**9),honorIds=new Uint8Array(5**7)
const signatures=new Map(),options=[null]
const joins=new Uint8Array(256*256),answers=new Int8Array(256*5)
function add(best,m,p,t){
  if(m>4||p>1)return
  const j=m*2+p
  if(t>best[j])best[j]=Math.min(4-m,t)
}
function intern(best){
  // 同将数下，面子更多且 2*m+t 不小的拆法，在接入任何其他花色后都不会更差。
  let key=0
  for(let p=0;p<=1;p++){
    let top=-1
    for(let m=4;m>=0;m--){
      const i=m*2+p,t=best[i]
      if(t<0)continue
      if(2*m+t<=top)best[i]=-1
      else{top=2*m+t;key|=(t+1)<<(3*i)}
    }
  }
  let id=signatures.get(key)
  if(id)return id
  id=options.length
  if(id>255)throw Error('向听状态溢出')
  signatures.set(key,id)
  const states=[]
  for(let i=0;i<10;i++)if(best[i]>=0)states.push([i>>1,i&1,best[i]])
  options.push(states)
  for(let open=0;open<=4;open++){
    let d=8
    for(const [m,p,t] of states)d=Math.min(d,8-2*(open+m)-p-Math.min(4-open-m,t))
    answers[id*5+open]=d
  }
  return id
}
suitIds[0]=honorIds[0]=intern([0,-1,-1,-1,-1,-1,-1,-1,-1,-1])
function suit(code,table){
  if(table[code])return table[code]
  const n=code%5
  if(!n)return table[code]=suit(code/5,table)
  const best=[-1,-1,-1,-1,-1,-1,-1,-1,-1,-1]
  function choose(cost,m,p,t){
    const a=options[suit(code-cost,table)]
    for(let i=0;i<a.length;i++){
      const x=a[i]
      add(best,x[0]+m,x[1]+p,x[2]+t)
    }
  }
  choose(1,0,0,0)
  if(n>=2){choose(2,0,1,0);choose(2,0,0,1)}
  if(n>=3)choose(3,1,0,0)
  if(table===suitIds){
    const near=Math.floor(code/5)%5,gap=Math.floor(code/25)%5
    if(near)choose(6,0,0,1)
    if(gap)choose(26,0,0,1)
    if(near&&gap)choose(31,1,0,0)
  }
  return table[code]=intern(best)
}
function join(a,b){
  const idx=(a<<8)+b
  if(joins[idx])return joins[idx]
  const best=[-1,-1,-1,-1,-1,-1,-1,-1,-1,-1]
  for(const [am,ap,at] of options[a])for(const [bm,bp,bt] of options[b])
    add(best,am+bm,ap+bp,at+bt)
  return joins[idx]=joins[(b<<8)+a]=intern(best)
}
function distance(suits,open){
  const a=suitIds[suits[0]]||suit(suits[0],suitIds)
  const b=suitIds[suits[1]]||suit(suits[1],suitIds)
  const c=suitIds[suits[2]]||suit(suits[2],suitIds)
  const d=honorIds[suits[3]]||suit(suits[3],honorIds)
  const ab=joins[(a<<8)+b]||join(a,b)
  const cd=joins[(c<<8)+d]||join(c,d)
  return answers[(joins[(ab<<8)+cd]||join(ab,cd))*5+open]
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
    // 只供对照实验，模拟一有杠就开。
    if(w.eager&&kong.length)return kong[0]
    const claimed=pong&&minus(hand,pong.tile,2)
    const opened=pong&&melds.concat(pong)
    if(pong&&reserves(claimed,opened).some(k=>flower(claimed,opened.length,k,tail)))return pong
    const relative=pong?(me-g.pending.from+4)%4:0
    if(w.lastDraw&&left===1&&relative===1)return pass

    // 每个决策只统计一次本家手牌和四家已经亮出的牌。
    const unseen=Array(34).fill(4)
    unseen[tail]--
    for(const t of hand)unseen[t]--
    const rivers=new Set()
    let exposed=0
    for(const [s,q] of g.players.entries()){
      for(const t of q.river){unseen[t]--;rivers.add(t)}
      for(const m of q.melds){
        if(m.kind==='暗杠'&&s!==me)continue
        unseen[m.tile]-=m.kind==='碰'?3:4
        if(s!==me&&m.kind==='碰')exposed++
      }
    }
    for(let i=0;i<34;i++)if(unseen[i]<0)unseen[i]=0
    // 普通自摸只算四至九的数牌。
    // 一向听时，先摸 t 再打 x，最后能自摸的 u 也一定属于原手的进张。
    // 同一个 t 只能打一张 x，按最佳听口计数。碰牌要先固定刻子。
    // 联机服务仅传入收缩过的匿名修正。离线版和固定策略继续走原始计算。
    const style=w.style
    const bucket=t=>t===tail?10:t>=27?9:t%9
    function pairValue(t){
      if(!w.learn)return w.pair
      const i=Math.min(3,Math.floor(left/21))*20+(unseen[t]-1)*10+(t<27?t%9:9)
      const original=w.pair*(1+w.learn*(offers[i]/2.5-1))
      return style?original*style.pairs[bucket(t)]:original
    }
    function twoDraw(cards,open,suits,moves){
      let total=0
      const drops=Array.from(new Set(cards))
      for(const t of moves){
        const i=Math.floor(t/9),v=power[t%9]
        const canPong=cards.filter(x=>x===t).length===2
        let best=0,pongBest=0
        suits[i]+=v
        for(const x of drops){
          if(x===t)continue
          const j=Math.floor(x/9),cost=power[x%9]
          suits[j]-=cost
          let live=0,ponged=0
          if(distance(suits,open)===0)for(const u of moves){
            if(!normal(u))continue
            const n=unseen[u]-Number(t===u)
            if(n<=0)continue
            const k=Math.floor(u/9),val=power[u%9]
            suits[k]+=val
            if(distance(suits,open)<0){
              live+=n
              if(canPong){
                suits[i]-=3*v
                if(distance(suits,open+1)<0)ponged+=n
                suits[i]+=3*v
              }
            }
            suits[k]-=val
          }
          best=Math.max(best,live)
          pongBest=Math.max(pongBest,ponged)
          suits[j]+=cost
        }
        suits[i]-=v
        total+=unseen[t]*(best+(pongBest?pairValue(t)*pongBest:0))
      }
      return total
    }
    function value(cards,groups){
      const open=groups.length
      const suits=encode(cards)
      const d=distance(suits,open)
      const moves=d===1&&w.look?[]:null
      let outs=0,high=0
      for(let t=0;t<34;t++){
        if(!unseen[t]||(!d&&!normal(t)))continue
        const i=Math.floor(t/9),v=power[t%9]
        suits[i]+=v
        if(distance(suits,open)<d){
          if(moves)moves.push(t)
          let factor=d&&!normal(t) ? (w.low==null ? .55 : w.low) : 1
          if(normal(t))high+=unseen[t]
          if(d&&w.pair&&cards.filter(x=>x===t).length===2)
            factor+=pairValue(t)+(normal(t)?0:w.pongLow||0)
          outs+=unseen[t]*factor
        }
        suits[i]-=v
      }
      let score=outs===0?-(d+1)*100-12:-d*100+Math.min(w.cap||65,outs*(d?(w.scale||1.6):7))
      if(d===1&&w.endWait)score+=high?Math.min(high,12)*w.endWait:-10*w.endWait
      if(d>0&&w.smooth)score=-d*100+(outs?95*outs/(w.smooth+outs):-112)
      if(moves){
        let path=twoDraw(cards,open,suits,moves)
        if(w.chain){
          const fourth=groups.filter(m=>m.kind==='碰'&&unseen[m.tile]).map(m=>m.tile)
          const a=encode(cards.concat(tail))
          if(fourth.length&&distance(a,open)===0){
            let best=0
            for(const x of new Set(cards)){
              const i=Math.floor(x/9),v=power[x%9]
              a[i]-=v
              if(distance(a,open)===0){
                let ways=0
                for(let t=0;t<34;t++)if(unseen[t]){
                  const j=Math.floor(t/9),p=power[t%9]
                  a[j]+=p
                  if(distance(a,open)<0)ways+=fourth.length*unseen[t]-Number(fourth.includes(t))
                  a[j]-=p
                }
                best=Math.max(best,ways)
              }
              a[i]+=v
            }
            path+=w.chain*best
          }
        }
        const projected=path?-100+90*path/(100+path):-180
        score+=(projected-score)*w.look
      }
      const result={score,d,outs}
      return result
    }
    // 分别算正常手牌和「留着这次杠，等摸齐再拿杠后」的虚拟手牌。
    function assess(cards,groups){
      const regular=value(cards,groups)
      let score=regular.score
      // 暗刻可以等别人打第四张，已碰牌可以等自摸第四张，再取杠后胡。
      if(w.future&&regular.d===0&&complete(cards.concat(tail),groups.length)){
        let chances=0
        for(const m of groups)if(m.kind==='碰')chances+=unseen[m.tile]
        for(const t of new Set(cards))if(unseen[t]&&cards.filter(x=>x===t).length===3&&
          complete(minus(cards,t,3).concat(tail),groups.length+1))chances+=unseen[t]*3
        if(chances)score=Math.max(score,Math.min(65,chances*w.future+regular.outs*7))
      }
      if(w.setup&&regular.d>0&&distance(encode(cards.concat(tail)),groups.length)<regular.d){
        let chances=0
        for(const m of groups)if(m.kind==='碰')chances+=unseen[m.tile]
        for(const t of new Set(cards))if(unseen[t]&&cards.filter(x=>x===t).length===3)chances+=2
        score+=Math.min(chances,3)*w.setup
      }
      const plan=left>1&&reserves(cards,groups).length?flowerPlan(cards,groups,tail,unseen,normal):null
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
      if(unseen[tail]&&cards.filter(t=>t===tail).length===2)score+=w.zha==null?60:w.zha
      return {score,regular,plan}
    }
    // 接近牌尾时，保留普通自摸的宽听。只在没有现成杠开听口时启用。
    const protect=(!w.until||left<=w.until)?w.protect:0
    function chooseDiscard(cards,groups){
      let choice,ready
      const held=new Set(reserves(cards,groups).map(k=>k.tile))
      let depth=9
      for(const t of new Set(cards)){
        const next=minus(cards,t,1)
        const plan=assess(next,groups)
        // 末段优先打熟张，特别是别人有碰可能接着补杠时。
        let danger=left<=14&&!rivers.has(t)&&unseen[t]>=2?w.defense*(1+Math.min(3,exposed)*.4):0
        if(unseen[t]>=2){
          danger+=(w.block||0)*(unseen[t]===3?3:1)
          if(left<=14&&!rivers.has(t))danger+=(w.full||0)*(unseen[t]===3?3:1)
          if(style)danger+=style.danger[bucket(t)]*(unseen[t]===3?1:.4)*(left<=14&&!rivers.has(t)?2:1)
        }
        if(w.hold&&t===tail&&unseen[t])danger+=w.hold
        if(w.early&&plan.regular.d>=2&&normal(t))danger+=w.early
        if(w.bad&&plan.regular.d>=2&&t>=27)danger-=w.bad
        if(w.honor&&t>=27&&next.includes(t))danger+=w.honor
        if(w.river&&rivers.has(t))danger-=w.river
        if(w.pressure&&unseen[t]&&cards.filter(x=>x===t).length===2)danger+=w.pressure
        const breaksKong=left>1&&held.has(t)
        const f=plan.plan
        if(f)depth=Math.min(depth,f.depth)
        const dual=held.size>=2&&f
        const model=w.dualModel||dualModel
        const learned=dual?f.features.reduce((sum,x,i)=>sum+x*model[i],0):0
        // 双杠时允许打掉一个第四张，给另一条路线腾位置。
        const cost=breaksKong?(held.size>=2?(f&&f.depth<=1?0:25):w.reserve+50-(w.loss||0)):0
        let shape=0
        if(w.quality&&plan.regular.d>0){
          // 同向听时保留两头都可普通自摸的搭子。
          for(const x of new Set(next))if(normal(x)&&x%9>=4&&x%9<=6&&next.includes(x+1))
            shape+=(unseen[x-1]+unseen[x+2])*w.quality
        }
        if(w.isolate&&plan.regular.d>0&&normal(t))shape-=w.isolate
        // 离杠开听牌还有一步，统计最宽一条路线的未见进张数。
        let progress=0
        if(w.persist&&f&&f.depth===1)
          for(const r of f.routes)if(r.d===1)progress=Math.max(progress,r.outs)
        const score=plan.score-danger-cost+learned*6+shape
        if(!choice||score>choice.score)choice={...plan,score,tile:t,progress}
        if(!plan.regular.d&&plan.regular.outs>(ready?ready.regular.outs:0))ready={...plan,score,tile:t}
      }
      if(ready&&depth>0){
        if(protect&&held.size&&ready.regular.outs>=protect)choice=ready
        if(w.wide&&ready.regular.outs>=w.wide&&(choice.regular.d||ready.regular.outs>choice.regular.outs))choice=ready
      }
      return {...choice,depth}
    }
    // 单杠试遍弃牌都无活听时，优先兑现没有抢杠风险的杠。
    // 其余情形沿用中盘换杠后的限制。双杠和有活听的路线继续留。
    function changeTail(plan){
      if(w.persist&&plan.depth===1&&plan.progress>=w.persist&&left>=8)return
      if(w.release&&kong.length===1&&plan.depth>=w.release){
        const k=kong[0]
        if((!w.kind||k.kind===w.kind)&&(!w.safeOnly||safe(k)||(w.risky&&left>=w.risky)))return k
      }
      if(w.swing&&kong.length===1&&plan.depth===0&&safe(kong[0])&&left<=w.swing&&((plan.plan&&plan.plan.live)||0)<=1)return kong[0]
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
        if(protect&&after.depth>0&&!after.regular.d&&after.regular.outs>=protect)
          return !before.regular.d&&before.regular.outs>=after.regular.outs?pass:pong
        const change=changeTail(after)
        if(change)return change
        if(w.skip&&after.score+w.skip<before.score)return pass
        if(before.regular.d===0&&before.regular.outs>0&&after.score<before.score)return pass
        return pong
      }
      if(before.regular.d===0&&before.regular.outs>0&&after.score<=before.score)return pass
      const bias=(relative-2)*(w.seat||0)-(relative===1?w.decline||0:0)+(relative===3?w.cut||0:0)
      return after.score+w.call+bias>=before.score?pong:pass
    }
    const plan=chooseDiscard(hand,melds)
    if(protect&&kong.length===1&&plan.depth>0&&!plan.regular.d&&plan.regular.outs>=protect)
      return {kind:'出牌',tile:plan.tile}
    return changeTail(plan)||{kind:'出牌',tile:plan.tile}
  }
  return decide
}
module.exports={createStrategy,weights,flowerPlan,dualModel}
