// 手机浏览器网络层。每次操作只发送一次，掉线后读取房间实况，不重放出牌。
function installLive(env){
  if(!env.request)return
  let socket=null,seq=0,sub='',retry,paused=false,delay=1200,waiting=null
  const jobs=new Map(),http=env.request
  function connect(){
    if(paused||socket||typeof WebSocket==='undefined')return
    clearTimeout(retry)
    const dest=new URL('./live',location.href)
    dest.protocol=location.protocol==='https:'?'wss:':'ws:'
    let ws
    try{ws=socket=new WebSocket(dest.href)}catch{return}
    const watchdog=setTimeout(()=>{if(ws.readyState!==1)ws.close()},16000)
    ws.onopen=()=>{
      clearTimeout(watchdog)
      if(socket!==ws)return ws.close()
      delay=1200
      env.refresh?.()
    }
    ws.onmessage=event=>{
      if(socket!==ws)return
      let id,out
      try{[id,out]=JSON.parse(event.data)}catch{return ws.close()}
      if(!id){if(out.token===sub||out.error)env.onRoom?.(out);return}
      const job=jobs.get(id)
      if(!job)return
      clearTimeout(job.timer)
      jobs.delete(id)
      if(out.token)sub=out.token
      if(out.left)sub=''
      job.resolve(out)
    }
    ws.onerror=()=>ws.close()
    ws.onclose=()=>{
      clearTimeout(watchdog)
      if(socket!==ws)return
      socket=null
      sub=''
      for(const j of jobs.values()){clearTimeout(j.timer);j.reject(Error('连接中断'))}
      jobs.clear()
      if(!paused){
        retry=setTimeout(connect,delay)
        delay=Math.min(20000,delay*2)
        env.refresh?.()
      }
    }
  }
  env.live=token=>!!token&&sub===token&&socket?.readyState===1
  env.pause=()=>{paused=true;clearTimeout(retry);waiting?.abort();socket?.close()}
  env.resume=()=>{paused=false;connect()}
  env.request=async data=>{
    waiting?.abort()
    waiting=null
    if(socket?.readyState===1){
      const id=++seq,ws=socket
      if(data.op==='sync'&&(!data.wait||data.token!==sub))data.full=true
      delete data.wait
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{jobs.delete(id);reject(Error('请求超时'));ws.close()},14000)
        jobs.set(id,{resolve,reject,timer})
        try{ws.send(JSON.stringify([id,data]))}catch(e){clearTimeout(timer);jobs.delete(id);reject(e)}
      })
    }
    const ctrl=new AbortController()
    if(data.op==='sync')waiting=ctrl
    try{return await http(data,ctrl)}finally{if(waiting===ctrl)waiting=null}
  }
  connect()
}
