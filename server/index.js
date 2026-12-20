// 单进程好友房，使用 Node 内置模块。线上用 HTTPS 反代 /api。
const http=require('node:http')
const crypto=require('node:crypto')
const fs=require('node:fs')
const path=require('node:path')
const game=require('../miniprogram/game')
const {createLearner,defaultFile}=require('./learning')
const now=()=>Date.now()
const TTL=2*60*60*1000
const fail=msg=>{throw Error(msg)}
const segments=new Intl.Segmenter('zh',{granularity:'grapheme'})
function clean(value,nick=false){
  const text=typeof value==='string'?value.toWellFormed().replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g,' ').trim():''
  if(!text.replace(/[\p{C}\p{M}\s]/gu,''))fail(nick?'请输入昵称':'请输入消息')
  if(text.length>(nick?80:600)||Array.from(segments.segment(text)).length>(nick?8:120))fail(nick?'昵称最多 8 个字':'消息最多 120 个字')
  return text
}
const newSeat=(id,name)=>({id,name:name?clean(name,true):'',token:crypto.randomBytes(24).toString('hex'),last:now(),ready:false})
const online=p=>!!p && (p.bot||now()-p.last<30000)
const human=p=>p&&!p.bot
const operations=['chat','rename','create','join','sync','leave','seat','accept','cancel','fill','clear','start','act','ready','reseat','learn']
function random(){return crypto.randomInt(0,0x100000000)/0x100000000}
const allowsLearning=r=>r.seats.every(p=>!human(p)||p.allowed!==false)
function roomService(delay,notify,learner) {
  const rooms=new Map()
  function drop(r) {
    clearTimeout(r.timer)
    rooms.delete(r.code)
  }
  function update(r) {
    r.rev++
    r.swap=null
    if(!r.seats.some(human)) return drop(r)
    if(!r.seats.some(p=>human(p)&&p.host)) r.seats.find(human).host=true
  }
  function cleanup() {
    for(const r of rooms.values()) {
      if(now()-r.last>TTL) {drop(r);continue}
      if(!r.g&&!r.previous) r.seats.forEach((p,i)=>{
        if(human(p)&&now()-p.last>180000){r.seats[i]=null;update(r)}
      })
    }
  }
  // 统一经过规则引擎。仅在操作通过校验后统计，断线重发和同步不会多算。
  function play(r,s,action) {
    const g=r.g,left=g.wall.length,tail=g.tail
    game.act(g,s,action)
    if(r.learning){
      r.trainer.observe(s,action,left,tail)
      if(g.end)r.trainer.finish()
    }
  }
  // 每一手只安排一个定时器。轮到真人出牌、碰杠、抢胡或选择过时暂停。
  function schedule(r) {
    const g=r.g
    if(!g||g.end||!r.seats[game.actor(g)].bot) return
    const version=g.version
    r.timer=setTimeout(()=>{
      if(!rooms.has(r.code)||r.g!==g||g.version!==version||g.end) return
      const seat=game.actor(g)
      const view=game.view(g,seat)
      play(r,seat,game.decide(view,r.learning?r.trainer.policy(seat,view.left):undefined))
      notify(r.code)
      schedule(r)
    },delay==null?game.botDelay(g):delay)
    r.timer.unref()
  }
  function deal(r,prev) {
    r.seats.forEach(p=>p.ready=!!p.bot)
    r.g=game.start(prev,random)
    r.learning=allowsLearning(r)
    if(r.learning)r.trainer.begin(r.seats.map(p=>human(p)?p:null))
    r.previous=null
    r.rev++
    schedule(r)
  }
  function move(r,i,j) {
    ;[r.seats[i],r.seats[j]]=[r.seats[j],r.seats[i]]
    if(r.previous) {
      // 结算后调座，分数与下局庄家资格随玩家走。
      const {players,end}=r.previous
      ;[players[i],players[j]]=[players[j],players[i]]
      if(end.next===i) end.next=j
      else if(end.next===j) end.next=i
    }
    update(r)
  }
  function api(req,peek=false) {
    const {op,code,token,version,action,rev}=req
    let r=rooms.get(code),who
    if(op==='create') {
      if(rooms.size>=100) fail('房间已满，请稍后再试')
      let id
      do {id=String(crypto.randomInt(100000,1000000))} while(rooms.has(id))
      who={...newSeat(1,req.name),host:true}
      r={code:id,social:0,chat:[],seats:[who,null,null,null],rev:1,g:null,swap:null,previous:null}
      r.trainer=learner.table()
      rooms.set(id,r)
    } else {
      if(!r) fail('房间不存在或已解散')
      if(typeof token==='string'&&token) who=r.seats.find(p=>human(p)&&p.token===token)
      if(op==='join'&&!who) {
        if(r.g||r.previous) fail('这桌已经开局')
        const pos=r.seats.indexOf(null)
        if(pos===-1) fail('座位已满，有电脑时请房主先移除电脑')
        who=newSeat([1,2,3,4].find(id=>!r.seats.some(p=>p&&p.id===id)),req.name)
        r.seats[pos]=who
        update(r)
      }
      if(!who) fail('座位已失效，请重新加入')
      const s=r.seats.indexOf(who)
      if(r.swap&&r.swap.until<now()) update(r)
      if(op==='leave') {
        if(r.g||r.previous) drop(r)
        else {r.seats[s]=null;update(r)}
        return {left:true}
      }
      // 聊天和昵称独立于座位、换座请求及出牌版本。
      if(op==='learn'){
        if(r.g&&!r.g.end)fail('请在本局结束后调整学习设置')
        if(rev!==r.rev||r.swap)fail('座位已变化，请稍后重试')
        if(typeof action?.enabled!=='boolean')fail('学习设置无效')
        who.allowed=action.enabled
        r.rev++
      }else if(op==='chat'||op==='rename'){
        const text=clean(action?.text,op==='rename')
        if(now()-(who.posted||0)<350)fail('发送太快，请稍等')
        who.posted=now()
        r.social++
        if(op==='rename')who.name=text
        else{
          r.chat.push({id:r.social,seat:s,author:who.id,name:who.name||'玩家 '+who.id,text})
          if(r.chat.length>30)r.chat.shift()
        }
      } else if(op==='act'||op==='ready'||op==='reseat') {
        const g=r.g
        if(!g||g.version!==version) fail('牌局已更新')
        if(op==='act') {
          play(r,s,action)
          schedule(r)
        } else {
          if(!g.end) fail('本局尚未结束')
          if(op==='reseat') {
            if(!who.host) fail('只有房主可以重新排座')
            r.previous=g
            r.g=null
            r.seats.forEach(p=>p.ready=false)
            update(r)
          } else {
            who.ready=true
            if(r.seats.every(p=>p.ready)) deal(r,g)
          }
        }
      } else if(op!=='join'&&op!=='sync') {
        if(r.g) fail('开局后不能调座')
        if(rev!==r.rev) fail('座位已变化，请重新选择')
        if(op==='cancel'||op==='accept') {
          const swap=r.swap
          if(!swap||!(swap.to===s||op==='cancel'&&swap.from===s)) fail('换座请求已失效')
          if(op==='accept') move(r,swap.from,swap.to)
          else update(r)
        } else {
          if(r.swap) fail('请先等换座请求处理完')
          if(op==='seat') {
            const j=action&&action.to
            if(!Number.isInteger(j)||j<0||j>3||s===j) fail('请选择其他座位')
            if(human(r.seats[j])) {
              if(!online(r.seats[j])) fail('对方暂时离线')
              r.swap={from:s,to:j,until:now()+25000}
              r.rev++
            } else move(r,s,j)
          } else {
            if(!who.host) fail('仅房主可操作')
            if(op==='start') {
              if(!r.seats.every(Boolean)) fail('还有空座，请邀请好友或补齐电脑')
              if(!r.seats.every(p=>p===who||online(p))) fail('有好友离线，请等他回来')
              deal(r,r.previous)
            } else {
              if(r.previous) fail('本桌已计分，只能换座')
              if(op==='fill') r.seats=r.seats.map(p=>p||{bot:true,ready:true})
              else if(op==='clear') r.seats=r.seats.map(p=>human(p)?p:null)
              update(r)
            }
          }
        }
      }
    }
    if(!peek)r.last=who.last=now()
    const me=r.seats.indexOf(who)
    return {code:r.code,token:who.token,me,rev:r.rev,social:r.social,
      learning:{enabled:allowsLearning(r),allowed:who.allowed!==false,table:r.trainer.rounds,...learner.stats()},
      chat:req.seen===r.social?undefined:r.chat,swap:r.swap,reseating:!!r.previous,
      nextDealer:r.previous?r.previous.end.next:0,
      seats:r.seats.map(p=>p?{id:p.id,name:p.name,host:!!p.host,bot:!!p.bot,online:online(p),ready:p.ready}:null),
      state:r.g?game.view(r.g,me):null}
  }
  return {api,cleanup,close(){for(const r of rooms.values()) drop(r)}}
}
const html=fs.readFileSync(path.join(__dirname,'../play.html'))
const {gzipSync}=require('node:zlib')
const compressed=gzipSync(html)
const images=new Map()
let lite=html.toString()
const png=fs.readFileSync(path.join(__dirname,'tiles-phone.png'))
images.set('/tiles.png',png)
lite=lite.replace(/('tiles',')data:image\/png;base64,[a-zA-Z0-9+/=]+/,"$1data:image/png;base64,"+png.toString('base64'))
for(const id of ['lake','title']){
  const bytes=fs.readFileSync(path.join(__dirname,id+'.webp'))
  const file=id+'-'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12)+'.webp'
  images.set('/'+file,bytes)
  lite=lite.replace(new RegExp("('"+id+"',')data:image/[a-z]+;base64,[a-zA-Z0-9+/=]+"),"$1./"+file)
}
lite=lite.replace('c.drawImage(assets.tiles,sx,sy,140,186,','c.drawImage(assets.tiles,sx*.5,sy*.5,70,93,')
lite=lite.replace('<canvas width=', '<span id="loading" style="color:#ffda8b;position:absolute">正在加载阜阳麻将…</span><canvas width=')
lite=lite.replace('const canvas=document', "document.getElementById('loading').remove();const canvas=document")
const worker=fs.readFileSync(path.join(__dirname,'table-worker.js'))
lite=lite.replace('</script></html>',`
if(location.protocol==='https:'&&'serviceWorker' in navigator){
  navigator.serviceWorker.register('./table-worker.js',{scope:'./'}).catch(()=>{})
}
</script></html>`)
const liteTag='W/"'+crypto.createHash('sha256').update(lite).digest('hex')+'"'
const liteZip=gzipSync(lite,{level:9})
const {live,stamp}=require('./live')
function createServer({prefix='',botDelay=null,learningFile=null}={}) {
  const svc=roomService(botDelay,code=>channel.signal(code),createLearner(learningFile))
  const limits=new Map()
  const timer=setInterval(()=>{svc.cleanup();limits.clear()},30000)
  timer.unref()
  function dispatch(input,peek=false,ip){
    if(!input||!operations.includes(input.op)) fail('无效请求')
    if(input.op==='create'||input.op==='join'){
      limits.set(ip,(limits.get(ip)||0)+1)
      if(limits.get(ip)>60)fail('操作频繁，请稍后再试')
    }
    return svc.api(input,peek)
  }
  const server=http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    // 微信可能给分享链接追加查询参数。路径和访问码仍须完全一致。
    req.url=req.url.split('?')[0]
    if(prefix&&req.url.startsWith(prefix+'/')&&(req.method==='GET'||req.method==='HEAD')){
      if(req.url===prefix+'/table-worker.js'){
        res.setHeader('Content-Type','application/javascript; charset=utf-8')
        return res.end(worker)
      }
      const asset=images.get(req.url.slice(prefix.length))
      if(asset){
        res.setHeader('Content-Type',req.url.endsWith('.png')?'image/png':'image/webp')
        res.setHeader('Cache-Control','private, max-age=86400, immutable')
        return res.end(asset)
      }
    }
    if((req.method==='GET'||req.method==='HEAD')&&req.url===prefix+'/') {
      if(prefix){
        res.setHeader('Cache-Control','private, max-age=120')
        res.setHeader('ETag',liteTag)
        res.setHeader('X-FY-Page','table')
        res.setHeader('Vary','Accept-Encoding')
        if(req.headers['if-none-match']===liteTag){res.statusCode=304;return res.end()}
      }
      res.setHeader('Content-Type','text/html; charset=utf-8')
      if(/\bgzip\b/.test(req.headers['accept-encoding']||'')){
        res.setHeader('Content-Encoding','gzip')
        return res.end(prefix?liteZip:compressed)
      }
      return res.end(prefix?lite:html)
    }
    res.setHeader('Content-Type','application/json; charset=utf-8')
    const send=x=>{
      const body=JSON.stringify(x)
      if(body.length>600&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){
        res.setHeader('Content-Encoding','gzip')
        return res.end(gzipSync(body,{level:3}))
      }
      res.end(body)
    }
    if(req.method!=='POST'||req.url!==prefix+'/api'||!/^application\/json\b/i.test(req.headers['content-type']||'')) {
      res.statusCode=404
      return send({error:'请求地址不正确'})
    }
    const body=[]
    let length=0
    req.on('data',b=>{length+=b.length;if(length<=4096)body.push(b)})
    req.on('end',()=>{
      try {
        if(length>4096) fail('请求过长')
        const input=JSON.parse(Buffer.concat(body).toString())
        const out=dispatch(input,false,req.socket.remoteAddress)
        if(input.op==='sync'&&input.wait===stamp(out))return channel.hold(res,out,send)
        send(out)
        if(input.op!=='sync')channel.signal(out.code||input.code)
      } catch(e) {send({error:e instanceof SyntaxError?'请求格式错误':e.message})}
    })
  })
  const channel=live(server,prefix+'/live',dispatch)
  server.on('close',()=>{clearInterval(timer);svc.close()})
  return server
}
if(require.main===module) {
  const port=Number(process.env.PORT||8787)
  createServer({learningFile:defaultFile}).listen(port,process.env.HOST||'127.0.0.1',()=>console.log('阜阳麻将 http://'+(process.env.HOST||'127.0.0.1')+':'+port))
}
module.exports={createServer}
