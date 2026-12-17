// 每个连接只接收本家可见的信息。握手后的身份仍由座位凭证验证。
const {WebSocketServer,WebSocket}=require('./vendor/ws')
function stamp(out) {
  if(!out.seats)return ''
  return [out.rev,out.social||0,out.state?.version||0,out.me,...out.seats.map(s=>s?1+2*Number(s.online)+4*Number(s.ready):0)].join('.')
}
function live(server,path,dispatch){
  const hub=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:{threshold:0,concurrencyLimit:4}})
  const waiting=new Set()
  server.on('upgrade',(req,socket,head)=>{
    if(req.url!==path||hub.clients.size>=96)return socket.destroy()
    hub.handleUpgrade(req,socket,head,ws=>hub.emit('connection',ws,req))
  })
  function lookup(sub){
    try{return dispatch({op:'sync',...sub},true)}
    catch(e){return {error:e.message}}
  }
  function emit(ws,id,out){
    if(ws.readyState!==WebSocket.OPEN)return
    if(ws.bufferedAmount>128*1024)return ws.terminate()
    const marker=stamp(out)
    if(marker&&ws.mark===marker&&ws.sub?.token===out.token){
      if(id)ws.send(JSON.stringify([id,{same:true}]))
      return
    }
    ws.mark=marker
    if(marker)ws.sub={code:out.code,token:out.token,seen:out.social}
    else if(out.left||/房间不存在|座位已失效/.test(out.error||''))ws.sub=null
    ws.send(JSON.stringify([id,out]))
  }
  hub.on('connection',(ws,req)=>{
    ws.on('error',()=>ws.terminate())
    ws.last=Date.now()
    ws.budget=80
    ws.on('message',(raw,binary)=>{
      if(binary||--ws.budget<0)return ws.close(1008)
      ws.last=Date.now()
      let id=0
      try{
        const data=JSON.parse(raw.toString())
        if(!Array.isArray(data)||!Number.isSafeInteger(data[0])||data[0]<1||!data[1])return ws.close(1008)
        id=data[0]
        const input=data[1]
        if(input.op==='sync'&&input.full)ws.mark=''
        const out=dispatch(input,false,req.socket.remoteAddress)
        emit(ws,id,out)
        if(input.op!=='sync')signal(out.code||input.code,ws)
      }catch(e){
        emit(ws,id,{error:e instanceof SyntaxError?'请求格式错误':e.message})
      }
    })
  })
  function signal(code,skip){
    for(const ws of hub.clients){
      if(ws===skip||!ws.sub||ws.sub.code!==code)continue
      emit(ws,0,lookup(ws.sub))
    }
    for(const w of waiting)if(w.sub.code===code)w.refresh()
  }
  function hold(res,out,send){
    if(waiting.size>=128)return send({same:true})
    const mark=stamp(out),sub={code:out.code,token:out.token,seen:out.social}
    const w={sub,refresh(){
      const next=lookup(sub)
      if(stamp(next)!==mark)finish(next)
    }}
    const timer=setTimeout(()=>finish({same:true}),10000)
    function clear(){clearTimeout(timer);waiting.delete(w)}
    function finish(next){clear();if(!res.destroyed)send(next)}
    waiting.add(w)
    res.once('close',clear)
  }
  const timer=setInterval(()=>{
    const codes=new Set()
    for(const ws of hub.clients){
      if(Date.now()-ws.last>65000){ws.terminate();continue}
      ws.budget=80
      if(ws.sub)codes.add(ws.sub.code)
    }
    for(const w of waiting)codes.add(w.sub.code)
    for(const code of codes)signal(code)
  },5000)
  timer.unref()
  server.on('close',()=>{
    clearInterval(timer)
    for(const ws of hub.clients)ws.terminate()
    hub.close()
  })
  return {signal,hold}
}
module.exports={live,stamp}
