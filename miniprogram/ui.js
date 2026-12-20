const G=require('./game')
const {motion,slot}=require('./motion')
const {sound}=require('./sounds')
const {paint,cream,gold,teal}=require('./paint')
const {winds,name}=G
const W=960,H=450
const signed=x=>x>0?'+'+x:String(x)
const rules=[
  ['开局','四人，136 张无花牌。首局东家坐庄，两骰定切口。'],
  ['行牌','不吃，普通弃牌不能直接胡。可碰、明杠、补杠、暗杠。碰后可暗杠或补杠。'],
  ['杠后','正常摸牌不抓墙底亮牌。每次开杠拿原杠后，翻亮倒数第二张。'],
  ['扎杠','手里自有三张当前杠后即可胡，碰的不算。每家固定付 3 分。'],
  ['自摸','四组顺子、刻子或杠子加一对将。只胡万筒条的 4 至 9。'],
  ['计分','平胡每家 1 分加杠分。明杠、补杠每个 1 分，暗杠每个 2 分。'],
  ['杠开','原杠后成胡不限牌，每家付 2 分加全部杠分。单明杠 3 分，单暗杠 4 分。'],
  ['点炮','点杠或点碰后紧接暗杠、补杠，取原杠后胡牌算杠开，通常三家分付。'],
  ['全包','出牌时余 14 张以内，四家之前都没打过这张牌，出牌者包三份。'],
  ['抢杠','只抢补杠的第四张，限万筒条的 4 至 9。多人能抢时按下家顺序截胡。'],
  ['赔付','被抢时仅杠家付分。能杠开付 9 分，否则付 3 分，不叠加杠分。'],
  ['牌型','无七对。清一色、碰碰胡等不另加分。'],
  ['轮庄','倒数第二张抓完无人胡为荒庄。荒庄或庄胡连庄，否则下家坐庄。']
]
function createUI(env) {
  const c=env.ctx,art=paint(c,env),{box,circle,txt,tile,dice,grad}=art
  env.voiceError=()=>notice('声音被拦截，请用手机浏览器打开，再点「声音测试」')
  const audio=sound(env),fx=motion(env,art,audio,render)
  let hits=[],modal='',local=null,room=null,v=null,selected=-1
  let timer,toastTimer,toast='',busy=false,closed=false,offline=false,fast=false,inactive=false
  let saved=env.load(),code=env.code||'',entry=!!code
  let syncPending=false,generation=0,pendingAct=null,lastContact=0
  function stamp(out){
    if(!out)return ''
    return [out.rev,out.social||0,out.state?out.state.version:0,out.me,...out.seats.map(s=>s?1+2*Number(s.online)+4*Number(s.ready):0)].join('.')
  }
  let nickname='',panel='',messages=[],unread=0,missed=false
  try{nickname=env.getName()||''}catch{}
  function remember(text){
    nickname=text
    try{env.setName(text)}catch{}
  }
  function socialView(){
    const mine=room&&room.seats[room.me]
    return {name:mine?mine.name||'':nickname,code:room?.code||'',
      turn:v&&!v.end&&v.actions.length?'轮到你了':'',
      items:messages.map(m=>({...m,wind:winds[m.seat],mine:mine&&mine.id===m.author}))}
  }
  function dismiss(){
    panel=''
    env.closePanel?.()
  }
  function openPanel(mode){
    if(!env.panel)return
    toast=''
    panel=mode
    if(panel==='chat')unread=0
    render()
    env.panel(mode,socialView(),async value=>{
      const text=value.trim()
      if(!text)return panel==='chat'?'请输入消息':'请输入昵称'
      if(!room){
        if(panel!=='rename')return '房间已关闭'
        const n=typeof Intl!=='undefined'&&Intl.Segmenter?Array.from(new Intl.Segmenter('zh').segment(text)).length:Array.from(text).length
        if(n>8||text.length>80)return '昵称最多 8 个字'
        remember(text);render()
        return ''
      }
      return send(panel,{text})
    },dismiss,openPanel)
  }
  function playerName(seat){
    const p=room?.seats[seat]
    return p?.name||(seat===v.me?nickname||'我':p&&!p.bot?'友'+p.id:'电脑')
  }
  function chatButton(x,y){
    if(!room||!env.panel)return
    button('聊天',x,y,96,36,()=>openPanel('chat'),false,16)
    if(unread){
      circle(x+91,y+3,11,'#cc482d','#ffcb8c')
      txt(unread>9?'9+':unread,x+91,y+4,13,cream,true)
    }
  }
  function learningButton(x,y){
    if(!room?.learning)return
    button(room.learning.enabled?'人机学习 · 开':'人机学习 · 关',x,y,116,36,()=>popup('learning'),false,16)
  }
  function learningPanel(){
    const {enabled,allowed,rounds,samples,table,storage}=room.learning
    const playing=v&&!v.end
    frame('人机学习',167,28,626,394)
    const status=enabled?'本桌已开启 · 每局结算后更新':allowed?'本桌已暂停 · 你已允许，其他人尚未开启':'你已关闭学习 · 本桌使用固定打法'
    txt(status,480,102,18,gold,true)
    const stats=[['本桌已学',table+' 局'],['全服已学',rounds+' 局'],['全服真人出牌',samples+' 张']]
    stats.forEach(([label,value],i)=>{
      const x=300+180*i
      box(x-85,127,170,74,12,'#0a3735','#487869')
      txt(value,x,151,21,gold,true,'center','sans-serif',150)
      txt(label,x,181,15)
    })
    txt('电脑只学习真人公开出牌和碰杠的习惯。',480,230,17)
    txt('跨桌只保留匿名统计，不保存昵称、聊天和手牌。',480,257,17)
    txt('任何人关闭学习，全桌电脑都会改用固定打法。',480,284,17)
    if(storage==='error')txt('保存异常，重启服务后可能丢失进度',480,315,15,'#ffba99')
    else if(storage==='memory')txt('统计仅保留在内存中，重启服务后清空',480,315,15,gold)
    if(playing){
      button('返回牌桌',392,350,176,43,()=>popup(''),true)
      txt('结算后可调整',658,372,15)
    }else{
      button('返回',296,350,170,43,()=>popup(''))
      button(allowed?'关闭学习':'允许学习',494,350,170,43,()=>send('learn',{enabled:!allowed}),!allowed)
    }
  }
  let noReplay=false,optimistic=null,origin=null
  function display(next){
    const old=v
    if(!next||!old||next.round!==old.round||next.me!==old.me||noReplay){
      fx.clear();selected=-1;hintsKey='';optimistic=null
    }else if(next.version!==old.version){
      if(next.players[next.me].hand.join(',')!==old.players[old.me].hand.join(',')||next.end)selected=-1
      for(const e of next.events||[]){
        if(e.version<=old.version)continue
        if(optimistic&&e.version===optimistic.version&&e.seat===next.me&&e.tile===optimistic.tile&&e.kind===optimistic.kind)continue
        fx.add(e,fast&&!!local)
      }
      optimistic=null
    }
    noReplay=false
    v=next
    audio.music.update(v,fast&&!!local)
  }
  function receive(out){
    if(modal==='learning'&&(!out.learning||out.state&&!out.state.end&&out.state.round!==v?.round))modal=''
    const last=messages.length?messages[messages.length-1].id:0
    if(out.chat){
      messages=out.chat
      if(panel!=='chat')unread+=messages.filter(m=>m.id>last&&m.author!==out.seats[out.me].id).length
    }
    room=out;display(out.state)
    if(out.seats[out.me].name&&nickname!==out.seats[out.me].name)remember(out.seats[out.me].name)
    if(panel)env.updatePanel?.(socialView())
  }
  env.onRoom=out=>{
    if(!room||closed||inactive)return
    if(busy){missed=true;return}
    if(out.error){
      if(/房间不存在|座位已失效/.test(out.error)){saved=null;env.save(null);reset()}
      notice(out.error)
      return
    }
    if(out.token!==room.token)return
    offline=false
    receive(out)
    render();schedule()
  }
  env.refresh=()=>{
    if(room&&!busy&&!closed&&!inactive)send('sync')
  }
  function preview(g){
    if(!pendingAct||pendingAct.kind!=='出牌')return g
    const players=g.players.slice(),p=g.players[g.me],hand=p.hand.slice()
    const tile=pendingAct.tile,i=hand.indexOf(tile)
    if(i<0)return g
    hand.splice(i,1)
    hand.sort((a,b)=>a-b)
    players[g.me]={...p,hand,drawn:false,river:p.river.concat(tile)}
    return {...g,players,actions:[],last:{seat:g.me,tile}}
  }
  const hit=(x,y,w,h,fn)=>hits.push({x,y,w,h,fn})
  function button(label,x,y,w,h,fn,primary=false,size=17) {
    const r=h*.32
    box(x,y+3,w,h,r,primary?'#a8692b':'#072925')
    box(x,y,w,h,r,primary?grad(y,h,'#ffebac','#f3b550'):grad(y,h,'#21665d','#0a413c'),primary?'#fff1b7':'#90b59a',1.3)
    if(h>42) box(x+4,y+4,w-8,h-8,r-2,null,primary?'#ca9147':'#4e8270',.8)
    txt(label,x+w/2,y+h/2+1,size,primary?'#592d12':cream,true)
    if(fn) hit(x,y-3,w,h+8,fn)
  }
  function notice(message) {
    toast=message;clearTimeout(toastTimer)
    toastTimer=setTimeout(()=>{toast='';render()},2600)
    render()
  }
  function popup(value) {modal=value; render();schedule()}
  function frame(title,x,y,w,h,close=true) {
    hits=[]
    box(0,0,W,H,0,'rgba(1,19,22,.72)')
    box(x,y,w,h,22,grad(y,h,'#16544d','#082f30'),'#dbba76',2)
    box(x+6,y+6,w-12,h-12,17,null,'#49776a')
    txt(title,480,y+35,24,gold,true)
    if(close) {
      circle(x+w-35,y+34,16,'#0a3834','#70998a')
      txt('×',x+w-35,y+34,24)
      hit(x+w-59,y+10,48,48,()=>popup(''))
    }
  }
  function background() {
    box(0,0,W,H,0,teal)
    if(env.lake) c.drawImage(env.lake,0,0,W,H)
  }
  function home() {
    background()
    if(env.title) c.drawImage(env.title,82,82,369,97)
    else txt('阜阳麻将',264,133,76,cream,true)
    box(448,104,24,46,4,'#b8402e','#f2bf87')
    txt('皖',460,117,16,cream,true);txt('北',460,137,16,cream,true)
    for(const x of [121,365]) box(x,196,57,1,0,'#d5b471')
    txt('四 人 牌 局   ·   自 摸 胡',271,196,16,gold)
    button('创 建 房 间',107,230,154,55,()=>connect('create'),true,20)
    button('加 入 房 间',277,230,154,55,join,false,20)
    button('单 机 练 习',107,302,324,49,practice,false,18)
    if(env.panel)button(nickname?'修改昵称':'设置昵称',580,365,142,43,()=>openPanel('rename'),false,17)
    button('声音测试',738,365,142,43,()=>audio.test(),false,17)
    txt('玩法与计分',saved?177:270,389,16,cream)
    hit(saved?111:198,368,140,42,()=>popup('rules'))
    if(saved) {
      txt('回到房间 '+saved.code,344,389,16,gold,true)
      hit(260,369,170,42,()=>connect('sync'))
    }
  }
  function waiting() {
    background()
    const {seats,code,me,swap,reseating,nextDealer}=room
    const host=seats[me].host,full=seats.every(Boolean)
    frame('好友房   '+code,86,23,788,404,false)
    chatButton(750,42)
    learningButton(222,42)
    if(env.panel)button('改昵称',114,42,96,36,()=>openPanel('rename'),false,16)
    txt('摸牌顺序   东 → 南 → 西 → 北   ·   '+winds[nextDealer]+'家坐庄',480,95,17,cream)
    seats.forEach((p,i)=>{
      const x=128+i*181,mine=i===me
      const label=!p?'空座':p.bot?'电脑':p.name||(mine?'我':'玩家 '+p.id)
      box(x,123,161,153,15,mine?'#286a55':'#0b3835',mine?gold:'#578377',mine?2:1)
      circle(x+80,164,26,mine?'#f5cc7c':'#22554b',p?gold:'#78998a',1.5)
      txt(winds[i],x+80,164,28,mine?'#49351b':gold,true)
      txt(label,x+80,216,18,cream,true,'center','sans-serif',143)
      if(p?.host)txt('房主',x+130,143,13,gold,true)
      if(mine&&env.panel)hit(x,123,161,153,()=>openPanel('rename'))
      txt(mine&&env.panel?'我 · 点此改昵称':mine?'我的座位':!p?'点击入座':!p.online?'暂时离线':p.bot?'与电脑换座':'申请换座',x+80,250,15,mine?cream:gold)
      if(!mine&&!swap) hit(x,123,161,153,()=>send('seat',{to:i}))
    })
    if(swap) {
      const mine=me===swap.from,asked=me===swap.to
      txt(winds[swap.from]+'家申请与'+winds[swap.to]+'家换座 · 25 秒内有效',480,311,17,gold)
      if(asked) {
        button('拒绝',301,343,160,48,()=>send('cancel'))
        button('同意换座',499,343,160,48,()=>send('accept'),true)
      } else if(mine) button('撤销申请',390,343,180,48,()=>send('cancel'))
      else txt('等待双方确认',480,365,17)
      return
    }
    txt(reseating?'换座后保留各家累计分和庄家资格':full?'点座位可换座，真人之间需对方确认':'邀请好友加入，空位可由房主补入电脑',480,309,17)
    button(reseating?'解散房间':'离开房间',128,343,145,48,reseating?()=>popup('exit'):leave)
    if(!reseating) button(env.invite?'复制邀请链接':'复制房号',287,343,168,48,()=>env.invite?env.invite(code):env.copy(code))
    if(host) {
      if(!reseating&&(!full||seats.some(p=>p.bot))) button(full?'移除电脑':'补齐电脑',469,343,159,48,()=>send(full?'clear':'fill'),!full)
      button(reseating?'开始下一局':'开始游戏',642,343,190,48,()=>send('start'),full,19)
    } else txt('等待房主开局',656,368,18,gold,true)
  }
  function join() {
    code=''; popup('join')
  }
  function joinPanel() {
    frame('输入好友房号',242,23,476,400)
    for(let i=0;i<6;i++) {
      box(323+54*i,80,44,44,8,'#082d2c',code.length===i?gold:'#699387')
      txt(code[i]||'',345+54*i,102,25,gold,true)
    }
    ;[1,2,3,4,5,6,7,8,9,'删除',0,'加入'].forEach((k,i)=>{
      button(k,302+i%3*121,147+Math.floor(i/3)*62,113,48,()=>{
        if(k==='加入') return code.length===6?connect('join'):notice('请输入六位房号')
        if(k==='删除') code=code.slice(0,-1)
        else if(code.length<6) code+=k
        render()
      },k==='加入',21)
    })
  }
  function plaque(v,seat,x,y) {
    const active=!v.end&&v.turn===seat&&!v.pending&&!v.opening
    const me=v.me===seat
    const label=room&&room.seats[seat]&&!room.seats[seat].online?'离线':playerName(seat)
    box(x,y,107,39,12,active?'#694e27':'rgba(2,34,36,.87)',active?gold:'#52877b',1.4)
    circle(x+20,y+19.5,15,active?'#ffda88':'#2f7165')
    txt(winds[seat],x+20,y+20,19,active?teal:cream,true)
    txt(label,x+67,y+11,14,cream,true,'center','sans-serif',59)
    txt((me?'我  ':'')+signed(v.players[seat].score),x+68,y+29,14,gold,true,'center','sans-serif',63)
    if(me&&env.panel)hit(x,y,107,39,()=>openPanel('rename'))
    if(v.dealer===seat) {
      circle(x+104,y+5,11,'#c24628','#f7d792')
      txt('庄',x+104,y+5,14,cream,true)
    }
  }
  let focus=null
  function exposed(t,x,y,w){
    const match=t===focus
    tile(t,x,y,w,match)
    if(match)box(x+.6,y+.5,w-1,w*1.28,3,'rgba(255,200,16,.43)','#fff782',2)
  }
  function meldTiles(p,x,y,w,reveal=false) {
    for(const m of p.melds) {
      const n=m.kind==='碰'?3:4
      for(let i=0;i<n;i++) {
        const back=m.kind==='暗杠'&&(i===0||i===3)&&!reveal
        if(reveal)tile(m.tile,x,y,w)
        else exposed(back?-1:m.tile,x,y,w)
        x+=w
      }
      x+=5
    }
    return x
  }
  function otherHand(p,x,y,rotate) {
    const w=Math.min(18,(rotate?219:274)/(p.hand.length+p.melds.reduce((n,m)=>n+(m.kind==='碰'?3:4)+.3,0)))
    c.save();c.translate(x,y);c.rotate(rotate)
    const width=p.hand.length*w+p.melds.reduce((z,m)=>z+(m.kind==='碰'?3:4)*w+5,0)
    const start=meldTiles(p,-width/2,0,w)
    p.hand.forEach((t,i)=>tile(t,start+i*w,0,w))
    c.restore()
  }
  function river(g,seat,pos,focus){
    const tiles=g.players[seat].river
    const event=fx.current()
    tiles.forEach((t,i)=>{
      const {x,y,w}=slot(pos,tiles.length,i)
      const hot=g.last&&g.last.seat===seat&&i===tiles.length-1
      const match=focus===t
      if(hot&&event&&event.kind==='出牌'&&event.seat===seat&&event.tile===t&&focus==null)return
      if(hot&&!match)box(x-2,y-2,w+4,w*1.32+4,4,'#ee7a37')
      tile(t,x,y,w,hot||match)
      if(match){
        box(x+.6,y+.5,w-1,w*1.28,3,'rgba(255,200,16,.43)','#fff782',2.6)
        box(x+2,y+w*1.16,w-4,4,1,'#fc9300')
      }
    })
  }
  let hintsKey='',hints=[]
  function helpLine(g,p,can,right){
    const focus=selected>=0&&!pendingAct?p.hand[selected]:null
    const sel=can&&focus!=null?selected:-1
    const key=[g.round,g.version,g.me,sel,p.hand.length,pendingAct?'pending':''].join('/')
    if(hintsKey!==key){
      hintsKey=key
      hints=G.waitInfo(g,sel)
    }
    let msg=can?'轮到你了，点两次出牌':g.log[0]
    if(g.actions.some(a=>a.kind==='杠开'))msg='杠上开花，点「杠开胡」胡牌'
    else if(g.actions.some(a=>a.kind==='暗杠'))msg='可以暗杠，也可以选择出牌'
    else if(g.actions.some(a=>a.kind==='补杠'))msg='可以补杠，也可以选择出牌'
    if(g.pending)msg=winds[g.pending.from]+'家'+(g.pending.rob?'补杠 ':'打出 ')+name(g.pending.tile)
    if(g.opening)msg=g.actions.length?'三张杠后，可直接胡牌':'等待确认'
    if(pendingAct)msg=pendingAct.kind==='出牌'?'打出 '+name(pendingAct.tile)+' · 等待确认':pendingAct.kind+' · 等待确认'
    const left=157,available=right-left-5
    if(available<66)return
    if(!hints.length&&focus==null){
      txt(msg,left+available/2,301,Math.min(17,(available-10)/Math.max(msg.length,1)),can?gold:cream,true)
      return
    }
    const countText=focus==null?'':name(focus)+' · 已亮 '+G.visible(g,focus).pool+' 张'
    if(!hints.length){
      txt(countText,left+available/2,301,Math.min(18,available/10),gold,true)
      return
    }
    const lead=countText?countText+'   听':'听'
    const labelWidth=countText?168:33
    const cellWidth=Math.min(65,(available-labelWidth-6)/hints.length)
    if(cellWidth<37){
      const str=hints.map(h=>name(h.tile)+'×'+h.remaining).join('  ')
      txt(lead,left+available/2,291,15,gold,true)
      txt(str,left+available/2,311,Math.min(15,available/str.length),cream,true)
      return
    }
    const width=cellWidth*hints.length+labelWidth
    const x=left+(available-width)/2
    txt(lead,x+labelWidth/2,301,17,gold,true)
    hints.forEach((h,i)=>{
      const ax=x+labelWidth+i*cellWidth
      const w=Math.min(25,cellWidth*.45)
      box(ax,282,cellWidth-4,38,8,'rgba(3,35,33,.86)',h.remaining?'#518e7b':'#765952')
      tile(h.tile,ax+4,301-w*.65,w)
      txt((cellWidth>48?'×':'')+h.remaining,ax+(cellWidth+w)/2,301,cellWidth>48?17:14,h.remaining?cream:'#ffa28f',true)
    })
  }
  function table(g) {
    const bg=c.createRadialGradient(480,183,8,480,200,530)
    bg.addColorStop(0,'#228574');bg.addColorStop(.61,'#106457');bg.addColorStop(1,'#063336')
    box(0,0,W,H,0,bg)
    box(9,8,942,434,28,null,'#6a9573',1)
    box(14,13,932,424,24,null,'#377769',1)
    for(const radius of [122,129,188,191]) circle(480,171,radius,null,'rgba(191,219,158,.1)')
    box(0,303,W,147,0,grad(303,147,'rgba(0,37,36,0)','rgba(0,26,29,.91)'))
    const s=i=>(g.me+i)%4
    button('返回',29,20,61,33,()=>popup('exit'),false,15)
    button('规则',98,20,62,33,()=>popup('rules'),false,15)
    button('记录',168,20,61,33,()=>popup('log'),false,15)
    button(audio.music.off()?'音乐 关':'音乐 开',237,20,84,33,()=>{
      audio.music.toggle()
      if(!audio.music.off())audio.unlock()
      render()
    },false,15)
    txt((room?'房 '+room.code:'单机练习')+' · 第'+g.round+'局',32,72,14,cream,false,'left')
    button(audio.quiet()?'报牌 关':'报牌 开',750,19,87,36,()=>{audio.toggleVoice();render()},false,16)
    button(audio.muted()?'音效 关':'音效 开',844,19,87,36,()=>{audio.toggle();render()},false,16)
    if(room&&env.live)txt(env.live(room.token)?'实时同步':'普通同步',850,77,14,cream)
    g.dice.forEach((d,i)=>dice(d,32+i*26,92,21))
    focus=selected>=0&&!pendingAct?g.players[g.me].hand[selected]:null
    txt('杠后',106,103,14);exposed(g.tail,129,84,30)
    otherHand(g.players[s(2)],480,16,0)
    otherHand(g.players[s(3)],192,170,Math.PI/2)
    otherHand(g.players[s(1)],768,170,-Math.PI/2)
    plaque(g,s(2),628,15);plaque(g,s(3),42,162);plaque(g,s(1),810,162)
    plaque(g,s(0),37,281)
    for(let i=0;i<4;i++) river(g,s(i),i,focus)
    box(420,132,120,61,13,'#072f32','#bdad71',1.6)
    box(424,136,112,53,10,null,'#447568')
    txt('余 '+g.left+' 张',480,151,19,gold,true)
    txt(pendingAct?'提交中':g.end?'已结束':g.opening?'待确认':g.pending?(g.pending.rob?'抢杠':'待响应'):winds[g.turn]+'家出牌',480,176,15)
    chatButton(815,226)
    if(!g.end)learningButton(33,226)
    if(local) button(fast?'恢复原速':'加速',802,229,95,34,()=>{fast=!fast;audio.music.update(v,fast);render();schedule()},false,15)
    const a=g.actions,p=g.players[g.me],can=a.some(x=>x.kind==='出牌')
    const w=63,mw=38
    const len=p.hand.length*w+(p.drawn?14:0)+p.melds.reduce((n,m)=>n+(m.kind==='碰'?3:4)*mw+5,0)
    let x=meldTiles(p,(W-len)/2,374,mw)
    const rowY=340
    p.hand.forEach((t,i)=>{
      if(i===p.hand.length-1&&p.drawn) x+=14
      const chosen=selected===i&&!pendingAct
      const ty=rowY-(chosen?13:0)
      tile(t,x,ty,w,chosen)
      if(t===g.tail) box(x+9,ty+80,44,5,2,'#ffb82d')
      const mid=x+w/2
      if(!g.end)hit(x,rowY-13,w,103,()=>{
        if(selected===i&&can){origin=[mid,ty+37];return play({kind:'出牌',tile:t})}
        selected=selected===i?-1:i
        audio.play('select');render()
      })
      x+=w
    })
    let actions=a.filter(x=>x.kind!=='出牌')
    if(can) {
      if(selected>=0) actions=actions.concat({kind:'打出',tile:p.hand[selected]})
      else if(!actions.length) actions=[{kind:'提示'}]
    }
    let right=923
    actions.slice().reverse().forEach(item=>{
      const face=item.tile!=null?name(item.tile)+(item.tile>=27&&item.tile<=30?'风':''):''
      const label=(item.kind==='杠开'?'杠开胡':item.kind)+(face?' '+face:'')
      const width=label.length>3?112:79
      right-=width
      button(label,right,281,width,39,()=>{
        if(item.kind==='提示') {
          selected=p.hand.indexOf(G.discard(p.hand,p.melds,g.tail))
          return render()
        }
        if(item.kind==='打出')origin=[(W-len)/2+len-p.hand.length*w+(selected+.5)*w-(p.drawn&&selected!==p.hand.length-1?14:0),364]
        play(item.kind==='打出'?{kind:'出牌',tile:item.tile}:item)
      },item.kind!=='过'&&item.kind!=='提示',17)
      right-=9
    })
    helpLine(g,p,can,right)
    fx.draw(g)
    if(g.end&&!fx.current())results(g)
  }
  function results(g) {
    const e=g.end
    frame(e.winner===null?'荒庄':(e.winner===g.me?'你':winds[e.winner]+'家')+' · '+e.kind+'  '+name(e.tile),130,17,700,409,false)
    chatButton(698,32)
    learningButton(160,32)
    txt(e.detail,480,86,Math.min(17,645/e.detail.length))
    txt('本局',686,115,14,gold);txt('累计',758,115,14,gold)
    g.players.forEach((p,i)=>{
      const y=148+47*i
      box(155,y-20,650,42,7,i===e.winner?'#326b57':'#103d3b')
      txt(winds[i]+(i===g.me?' · 我':''),198,y-9,13,gold,true)
      txt(playerName(i),198,y+8,14,i===e.winner?gold:cream,true,'center','sans-serif',77)
      const x=meldTiles(p,243,y-14,21,true)
      p.hand.forEach((t,j)=>tile(t,x+23*j,y-15,23,i===e.winner&&t===e.tile&&(e.kind==='扎杠胡'||p.hand.lastIndexOf(t)===j)))
      txt(signed(e.delta[i]),686,y,17,e.delta[i]>0?gold:cream,true)
      txt(signed(p.score),758,y,17,cream,true)
    })
    txt('下局'+winds[e.next]+'家'+(e.next===g.dealer?'连庄':'坐庄')+(room?'    已准备 '+room.seats.filter(s=>s.ready).length+' / 4':''),480,332,16,gold)
    const host=room&&room.seats[room.me].host
    if(host) button('重新排座',405,357,150,43,()=>send('reseat'))
    button(room?'解散房间':'返回大厅',host?220:296,357,150,43,()=>popup('exit'))
    const ready=room&&room.seats[room.me].ready
    button(ready?'等待好友':'下一局',host?590:508,357,156,43,ready?null:()=>room?send('ready'):practice(local),true)
  }
  function render() {
    if(closed||inactive) return
    hits=[]
    if(v) table(preview(v))
    else if(room) waiting()
    else home()
    if(modal==='rules') {
      frame('阜阳麻将 · 玩法与计分',125,23,710,402)
      rules.forEach(([k,t],i)=>{
        txt(k,184,89+i*26,17,gold,true)
        txt(t,226,89+i*26,15,cream,false,'left')
      })
    }
    if(modal==='log') {
      frame('本局记录',261,28,438,389)
      v.log.slice(0,10).forEach((line,i)=>txt(line,480,102+i*31,17,i?cream:gold))
    }
    if(modal==='join') joinPanel()
    if(modal==='learning') learningPanel()
    if(modal==='server') {
      frame('开启好友联机',218,93,524,259)
      txt('当前是离线试玩版，可直接进行单机练习。',480,182,17)
      txt('在项目目录启动联机服务后，用浏览器访问服务地址。',480,220,16)
      button('知道了',400,267,160,44,()=>popup(''),true)
    }
    if(modal==='exit') {
      frame(room?'解散好友房？':'退出练习？',258,101,444,244)
      txt(room?'四家将同时退出，本桌累计分会清空。':'退出后，本桌的进度和分数将清空。',480,205,17)
      button('继续',314,257,140,44,()=>popup(''),true)
      button(room?'确认解散':'确认退出',506,257,140,44,leave)
    }
    if(offline) {
      box(295,12,370,39,10,'#823d28')
      txt('连接中断，正在重试',447,31,16)
      button('退出',580,16,68,30,reset,false,14)
    }
    if(!panel&&(toast||(busy&&!pendingAct))) {
      const message=busy?'正在连接…':toast
      const n=Math.min(840,Math.max(210,message.length*18+38))
      box(480-n/2,185,n,55,14,'rgba(0,22,24,.95)','#bba476')
      txt(message,480,212,Math.min((n-30)/message.length,17))
    }
  }
  function schedule() {
    clearTimeout(timer)
    if(inactive||closed) return
    if(local&&!modal&&!local.end&&G.actor(local)!==0) {
      timer=setTimeout(()=>{
        G.bot(local)
        display(G.view(local,0))
        render();schedule()
      },fast?Math.round(G.botDelay(local)*.5):G.botDelay(local))
    } else if(room&&!syncPending&&!busy){
      const ms=offline?1200:env.live?(env.live(room.token)?Math.max(50,lastContact+11000-Date.now()):35):700
      timer=setTimeout(()=>send('sync'),ms)
    }
  }
  function practice(prev=null) {
    local=G.start(prev)
    display(G.view(local,0));selected=-1
    render();schedule()
  }
  function play(action) {
    if(action.kind==='出牌'){
      optimistic={...action,seat:v.me,version:v.version+1,origin}
      fx.add(optimistic,fast&&!!local)
      origin=null
    }
    selected=-1
    if(room)return send('act',action)
    G.act(local,0,action);display(G.view(local,0))
    render();schedule()
  }
  function reset() {
    audio.music.update(null);fast=false;fx.clear();optimistic=null;origin=null;hintsKey=''
    dismiss();messages=[];unread=0;missed=false
    generation++;local=null;room=null;v=null;selected=-1;pendingAct=null
    modal='';offline=false;busy=false;syncPending=false
    render();schedule()
  }
  function leave() {
    if(room) send('leave')
    else reset()
  }
  function connect(op) {
    if(!env.request) return popup('server')
    send(op)
  }
  async function send(op,action) {
    if(busy||closed) return '正在同步，请稍等'
    const social=op==='chat'||op==='rename'
    const poll=op==='sync'&&room!==null
    const id=++generation
    clearTimeout(timer)
    syncPending=poll;busy=!poll
    pendingAct=op==='act'?action:null
    let unchanged=false
    const auth=room||saved||{}
    const key=op==='join'?code:auth.code
    if(!poll) render()
    try {
      const out=await env.request({op,code:key,name:op==='create'||op==='join'?nickname:undefined,seen:room?.social,token:auth.code===key?auth.token:undefined,version:v?v.version:0,rev:room?room.rev:undefined,action,wait:poll&&!offline&&!missed&&env.live?stamp(room):undefined})
      if(id!==generation||closed) return
      lastContact=Date.now()
      unchanged=!!out.same&&!offline
      offline=false
      if(out.same)return
      if(out.error) {
        if(pendingAct){optimistic=null;fx.clear()}
        if((room||op==='sync')&&/房间不存在|座位已失效/.test(out.error)) {
          saved=null;env.save(null);reset()
        }
        if(social&&panel)return out.error
        notice(out.error)
      } else if(out.left) {
        saved=null;env.save(null);reset()
      } else {
        if(!room) {
          modal=''
          saved={code:out.code,token:out.token}
          env.save(saved)
        }
        receive(out)
        return ''
      }
    } catch(err) {
      if(id!==generation||closed) return
      if(pendingAct){optimistic=null;fx.clear()}
      if(room) offline=true
      else notice('无法连接好友房，请检查服务地址和网络')
      if(social)return '网络中断，请检查是否已发送'
    } finally {
      if(id===generation) {
        syncPending=false;busy=false;pendingAct=null
        if(!unchanged)render()
        if(missed&&room&&!inactive){send('sync');missed=false}
        else schedule()
      }
    }
  }
  if(entry) modal='join'
  return {
    render,unlock:audio.unlock,
    tap(x,y) {
      if(busy||closed) return
      audio.unlock()
      const item=hits.slice().reverse().find(q=>x>=q.x&&y>=q.y&&x<q.x+q.w&&y<q.y+q.h)
      if(item) item.fn()
      else if(selected>=0&&!modal) {selected=-1;render()}
    },
    share(){return room?room.code:''},
    hide(){audio.music.pause();noReplay=true;fx.clear();inactive=true;clearTimeout(timer);if(env.pause)env.pause()},
    show(){inactive=false;audio.music.resume();if(env.resume)env.resume();render();if(room&&!busy)send('sync');else schedule()},
    close(){dismiss();fx.clear();audio.close();closed=true;if(env.pause)env.pause();clearTimeout(timer);clearTimeout(toastTimer)}
  }
}
module.exports={createUI}
