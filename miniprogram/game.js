// 0..8 万，9..17 筒，18..26 条，27..33 东南西北中发白
const winds = '东南西北'
const name = t => t < 27 ? '一二三四五六七八九'[t%9] + '万筒条'[Math.floor(t/9)] : '东南西北中发白'[t-27]
const count = (a,t) => a.filter(x=>x===t).length
const sorted = a => a.slice().sort((x,y)=>x-y)
const next = s => (s+1)%4
const normal = t => t<27 && t%9>=3
function counts(hand) {
  const c=Array(34).fill(0)
  for (const t of hand) c[t]++
  return c
}
// 从最小牌开始，试刻子和顺子两种分解，失败则回溯。
function sets(c) {
  const t=c.findIndex(n=>n>0)
  if(t<0) return true
  if(c[t]>=3) {
    c[t]-=3
    const ok=sets(c)
    c[t]+=3
    if(ok) return true
  }
  if(t<27 && t%9<7 && c[t+1] && c[t+2]) {
    c[t]--; c[t+1]--; c[t+2]--
    const ok=sets(c)
    c[t]++; c[t+1]++; c[t+2]++
    return ok
  }
  return false
}
function complete(hand,open=0) {
  if(hand.length!==14-3*open || open<0 || open>4) return false
  const c=counts(hand)
  if(c.some(n=>n>4)) return false
  for(let t=0;t<34;t++) if(c[t]>=2) {
    c[t]-=2
    const ok=sets(c)
    c[t]+=2
    if(ok) return true
  }
  return false
}
function canWin(hand,open,t,kind) {
  // 普通自摸和抢补杠共用 4 至 9 的数牌限制，杠开不受限。
  return (kind==='杠开'||normal(t)) && complete(hand.concat(t),open)
}
function waits(hand,melds) {
  const out=[]
  for(let t=0;t<27;t++) {
    const m=melds.find(x=>x.tile===t)
    if(count(hand,t)+(m?(m.kind==='碰'?3:4):0)<4 && canWin(hand,melds.length,t,'自摸')) out.push(t)
  }
  return out
}
// 已亮的牌不包括自己的手牌，待响应的弃牌已经在河里，碰杠后转入面子。
function visible(g,tile){
  let pool=Number(g.tail===tile)
  for(const [i,p] of g.players.entries()){
    pool+=count(p.river,tile)
    for(const m of p.melds){
      if(m.tile!==tile||m.kind==='暗杠'&&i!==g.me)continue
      pool+=m.kind==='碰'?3:4
    }
  }
  const own=count(g.players[g.me].hand,tile)
  return {pool,remaining:Math.max(0,4-pool-own)}
}
function waitInfo(g,selected=-1){
  const p=g.players[g.me],hand=p.hand.slice()
  if(selected>=0&&hand.length%3===2)hand.splice(selected,1)
  if(hand.length%3!==1)return []
  return waits(hand,p.melds).map(tile=>({tile,...visible(g,tile)}))
}
function botDelay(g){
  const last=g.events&&g.events[g.events.length-1]
  if(!last)return 1100
  if(last.version!==g.version)return 480
  return last.kind==='出牌'?1150:1750
}
function start(prev=null,random=Math.random) {
  const dealer=prev?prev.end.next:0
  const dice=[0,0].map(()=>1+Math.floor(random()*6))
  const sum=dice[0]+dice[1], side=(dealer+sum-1)%4, cut=side*34+sum*2
  const deck=Array.from({length:136},(_,i)=>i%34)
  for(let i=135;i>0;i--) {
    const j=Math.floor(random()*(i+1))
    const tmp=deck[i]; deck[i]=deck[j]; deck[j]=tmp
  }
  const wall=deck.slice(cut).concat(deck.slice(0,cut))
  const players=Array.from({length:4},(_,i)=>({hand:[],melds:[],river:[],wins:prev?prev.players[i].wins:0,score:prev?prev.players[i].score:0}))
  for(const n of [4,4,4,1]) for(let i=0;i<4;i++) players[(dealer+i)%4].hand.push(...wall.splice(0,n))
  // 杠后独立保管，wall 只含仍能抓的牌。
  const g={players,wall,tail:wall.pop(),zha:null,dealer,dice,side,round:prev?prev.round+1:1,version:prev?prev.version+1:1,
    last:null, pending:null,end:null,log:[],turn:dealer}
  log(g,winds[dealer]+'家坐庄，'+winds[side]+'家切牌')
  draw(g,dealer,false)
  // 闲家起手已有三张也能在庄家出牌前宣胡。第四张此时仍在墙底。
  const initial=players.findIndex(p=>count(p.hand,g.tail)===3)
  if(initial>=0) g.zha=initial
  return g
}
function log(g,msg) {
  g.log.unshift(msg)
  if(g.log.length>50) g.log.pop()
}
function settle(players,winner,kind,from,canFlower=false) {
  const delta=[0,0,0,0]
  if(winner===null) return {delta,unit:0,detail:'荒庄不计分'}
  if(kind==='扎杠胡') {
    delta.fill(-3)
    delta[winner]=9
    return {delta,unit:3,detail:'自有三张杠后，固定 3 分 / 家'}
  }
  if(kind==='抢杠胡') {
    const unit=canFlower?9:3
    delta[from]=-unit
    delta[winner]=unit
    const detail=winds[from]+'家'+(canFlower?'可杠开':'未杠开')+'，被抢后独付 '+unit+' 分'
    return {delta,unit,detail,canFlower}
  }
  const base=kind==='杠开'?2:1
  const melds=players[winner].melds
  const dark=melds.filter(m=>m.kind==='暗杠').length
  const light=melds.filter(m=>m.kind==='明杠'||m.kind==='补杠').length
  const unit=base+dark*2+light
  delta.fill(-unit)
  delta[winner]=3*unit
  const detail=(kind==='杠开'?'杠开 2':'平胡 1')+(light?' + 明杠 '+light:'')+(dark?' + 暗杠 '+dark*2:'')+
    ' = '+unit+' 分 / 家'
  return {delta,unit,detail}
}
function finish(g,winner,kind,tile,from=null) {
  const score=settle(g.players,winner,kind,from,kind==='抢杠胡'&&g.pending.canFlower)
  if(kind==='抢杠胡') {
    score.replacement=g.drawn
    score.detail='原杠后 '+name(g.drawn)+'  ·  '+score.detail
  }
  if(kind==='杠开'&&g.claim){
    const {from:payer,tile:point,kind:call,left,first}=g.claim
    score.claim={...g.claim}
    const reason='点'+(call==='碰'?'碰':'杠')+name(point)+' · 余'+left+'张'
    if(first&&left<=14){
      from=payer
      score.delta.fill(0)
      score.delta[payer]=-3*score.unit
      score.delta[winner]=3*score.unit
      score.detail=reason+' · 生张 · '+winds[payer]+'家全包 '+score.unit+' × 3 = '+3*score.unit+' 分'
    }else score.detail=reason+(first?'':' · 已出过')+' · '+score.detail
  }
  g.players.forEach((p,i)=>p.score+=score.delta[i])
  if(winner!==null) g.players[winner].wins++
  g.end={winner,kind,tile,from,...score,next:winner===null||winner===g.dealer?g.dealer:next(g.dealer)}
  g.zha=null
  g.pending=null
  log(g,winner===null?'荒庄':winds[winner]+'家'+kind+' · '+name(tile))
}
function draw(g,s,kong,addedTile=null) {
  if(!g.wall.length) return finish(g,null,'荒庄',null)
  const tile=kong?g.tail:g.wall.shift()
  if(kong) {
    g.tail=g.wall.pop()
    log(g,winds[s]+'家取走 '+name(tile)+' · 新杠后 '+name(g.tail))
  }
  g.players[s].hand.push(tile)
  g.zha=null
  g.turn=s
  g.drawn=tile
  g.declined=false
  g.kong=kong
  g.pending=null
  // 只有补杠的第四张能被抢。原杠后只用于判断杠家能否杠开。
  if(addedTile!==null) return ask(g,s,addedTile,true)
  afterDraw(g)
}
function afterDraw(g) {
  // 翻出新杠后时，其他家也可能已自有三张相同的牌。
  if(g.kong) {
    const seat=g.players.findIndex(p=>count(p.hand,g.tail)===3)
    if(seat>=0) g.zha=seat
  } else if(g.drawn===g.tail&&count(g.players[g.turn].hand,g.tail)===3) g.zha=g.turn
  checkLast(g)
}
function checkLast(g) {
  if(!g.wall.length&&g.zha===null&&!choices(g,g.turn).some(a=>a.kind!=='过')) finish(g,null,'荒庄',null)
}
function choices(g,s) {
  if(g.end) return []
  if(g.zha!==null) {
    if(s!==g.zha) return []
    const a=[{kind:'扎杠胡',tile:g.tail}]
    const p=g.players[s],kind=g.kong?'杠开':'自摸'
    if(s===g.turn&&canWin(p.hand.slice(0,-1),p.melds.length,g.drawn,kind)) {
      const normalWin={kind,tile:g.drawn}
      if(settle(g.players,s,kind,null).unit>3) a.unshift(normalWin)
      else a.push(normalWin)
    }
    return a.concat({kind:'过'})
  }
  if(g.pending) {
    const head=g.pending.queue[0]
    return head.seat===s?head.actions.concat({kind:'过'}):[]
  }
  if(g.turn!==s) return []
  const p=g.players[s], a=[]
  if(g.drawn!==null) {
    const kind=g.kong?'杠开':'自摸'
    if(!g.declined&&canWin(p.hand.slice(0,-1),p.melds.length,g.drawn,kind)) a.push({kind,tile:g.drawn})
  }
  // 摸牌或碰牌后均可暗杠或补杠，不要求补牌能胡。
  if(g.wall.length&&(g.drawn!==null||g.claim&&g.claim.kind==='碰')){
    for(const tile of new Set(p.hand)) if(count(p.hand,tile)===4) a.push({kind:'暗杠',tile})
    for(const m of p.melds) if(m.kind==='碰'&&p.hand.includes(m.tile)) a.push({kind:'补杠',tile:m.tile})
  }
  return a.concat({kind:g.wall.length?'出牌':'过'})
}
function ask(g,from,tile,rob) {
  const queue=[]
  for(let i=1;i<4;i++) {
    const seat=(from+i)%4,p=g.players[seat], actions=[]
    if(rob) {
      if(canWin(p.hand,p.melds.length,tile,'抢杠胡')) actions.push({kind:'抢杠胡',tile})
    } else if(g.wall.length) {
      const n=count(p.hand,tile)
      if(n>=3) actions.push({kind:'明杠',tile})
      if(n>=2) actions.push({kind:'碰',tile})
    }
    if(actions.length) queue.push({seat,actions})
  }
  // 杠家拿到补牌后，先保存能否杠开，再让其他家按顺序抢。
  const owner=g.players[from]
  const canFlower=rob&&canWin(owner.hand.slice(0,-1),owner.melds.length,g.drawn,'杠开')
  g.pending={from,tile,rob,queue,canFlower}
  advance(g)
}
function advance(g) {
  const {from,rob,queue}=g.pending
  if(queue.length) return
  g.pending=null
  if(!rob) return draw(g,next(from),false)
  afterDraw(g)
}
function remove(p,t,n) {
  while(n--) p.hand.splice(p.hand.indexOf(t),1)
}
function act(g,s,a) {
  const p=g.players[s]
  if(!p||!a||!choices(g,s).some(c=>c.kind===a.kind&&(c.kind==='出牌'?p.hand.includes(a.tile):c.tile===a.tile))) throw Error('当前不能这样操作')
  const {kind,tile}=a
  g.version++
  if(kind!=='过'){
    if(!g.events)g.events=[]
    g.events.push({version:g.version,seat:s,kind,tile})
    if(g.events.length>6)g.events.shift()
  }
  if(kind==='扎杠胡') return finish(g,s,kind,tile)
  if(kind==='过') {
    if(g.zha!==null) {
      g.zha=null
      if(s===g.turn) {
        g.declined=true
        if(!g.wall.length) return finish(g,null,'荒庄',null)
      }
      return checkLast(g)
    }
    if(!g.pending) return finish(g,null,'荒庄',null)
    g.pending.queue.shift(); return advance(g)
  }
  if(kind==='自摸'||kind==='杠开') return finish(g,s,kind,tile)
  if(kind==='抢杠胡') {
    const from=g.pending.from
    // 第四张归抢胡者，恢复原碰，杠家保留已取的原杠后。
    g.players[from].melds.find(m=>m.kind==='补杠'&&m.tile===tile).kind='碰'
    p.hand.push(tile)
    return finish(g,s,kind,tile,from)
  }
  // 仅保留点碰紧接的第一次暗杠或补杠。普通出牌、再杠均截断点炮责任。
  if(!['补杠','暗杠'].includes(kind)||g.drawn!==null)g.claim=null
  g.kong=false
  g.drawn=null
  log(g,winds[s]+'家'+kind+(kind==='暗杠'?'':' '+name(tile)))
  if(kind==='补杠') {
    remove(p,tile,1)
    p.melds.find(m=>m.kind==='碰'&&m.tile===tile).kind='补杠'
    return draw(g,s,true,tile)
  }
  if(kind==='出牌') {
    remove(p,tile,1)
    p.river.push(tile)
    g.last={seat:s,tile}
    return ask(g,s,tile,false)
  }
  const from=kind==='暗杠'?s:g.pending.from
  if(from!==s) {
    g.players[from].river.pop()
    // 移走本张再查四家牌河，余张数在翻出新杠后之前确定。
    g.claim={from,tile,kind,left:g.wall.length,first:!g.players.some(q=>q.river.includes(tile))}
    g.last=null
  }
  remove(p,tile,kind==='碰'?2:kind==='暗杠'?4:3)
  p.melds.push({kind,tile,from})
  g.pending=null
  g.turn=s
  if(kind!=='碰') draw(g,s,true)
}
function actor(g) {return g.zha!==null?g.zha:g.pending?g.pending.queue[0].seat:g.turn}
function view(g,me) {
  const players=g.players.map((p,s)=>{
    const see=s===me||!!g.end
    const drawn=see&&s===g.turn&&g.drawn!==null&&!g.pending&&!g.end
    const hand=drawn?sorted(p.hand.slice(0,-1)).concat(g.drawn):sorted(p.hand)
    return {hand:see?hand:p.hand.map(()=>-1),drawn,river:p.river.slice(),wins:p.wins,score:p.score,
      melds:p.melds.map(m=>m.kind==='暗杠'&&!see?{kind:m.kind,tile:-1,from:s}:{...m})}
  })
  const {round,version,dealer,dice,side,last,end,turn}=g
  const events=(g.events||[]).map(e=>e.kind==='暗杠'&&e.seat!==me?{...e,tile:-1}:{...e})
  return {me,players,round,version,dealer,dice,side,last,end,turn,events,log:g.log.slice(),left:g.wall.length,
    tail:g.tail,opening:g.zha!==null,actions:choices(g,me),
    pending:g.pending?{from:g.pending.from,tile:g.pending.tile,rob:g.pending.rob}:null}
}
// 电脑仅从本家手牌评估，优先保留可自摸的听口，其次保留搭子。
function discard(hand,melds,tail) {
  const c=counts(hand)
  let best=-Infinity, result
  for(const t of new Set(hand)) {
    const left=hand.slice(); left.splice(left.indexOf(t),1)
    let score=waits(left,melds).length*100-(c[t]-1)*5
    if(t===tail) score-=c[t]===2?10:1
    if(t<27) {
      for(const d of [-2,-1,1,2]) if(Math.floor(t/9)===Math.floor((t+d)/9)&&c[t+d]) score-=3-Math.abs(d)
      if(t%9!==0&&t%9!==8) score-=0.3
    }
    if(score>best){best=score; result=t}
  }
  return result
}
function bot(g) {
  const s=actor(g),p=g.players[s],a=choices(g,s)[0]
  if(a.kind==='出牌') a.tile=discard(p.hand,p.melds,g.tail)
  if(a.kind==='碰'&&a.tile===g.tail) return act(g,s,{kind:'过'})
  if(a.kind==='碰' && waits(p.hand,p.melds).length) return act(g,s,{kind:'过'})
  act(g,s,a)
}
module.exports={visible,waitInfo,botDelay,name,winds,normal,complete,canWin,waits,start,act,actor,view,bot,choices,discard,settle}
