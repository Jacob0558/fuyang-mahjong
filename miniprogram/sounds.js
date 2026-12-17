const {music}=require('./music')
// 合成一组短促的牌块碰撞声。用同一组采样参数生成浏览器音频和微信本地音频。
const rates=22050
const effects={
  select:[[0,1410,.025,.10]],
  discard:[[0,820,.075,.33],[.038,1160,.055,.23]],
  pong:[[0,730,.095,.34],[.112,960,.09,.34],[.212,1270,.105,.32]],
  kong:[[0,550,.11,.38],[.095,775,.1,.32],[.19,1050,.11,.32],[.31,1460,.15,.32]],
  win:[[0,523,.42,.18],[.12,659,.45,.17],[.24,784,.45,.17],[.42,1047,.6,.15]]
}
function samples(id){
  const tones=effects[id],end=Math.max(...tones.map(t=>t[0]+t[2]))
  const data=new Float32Array(Math.ceil(end*rates))
  let seed=147
  for(const [delay,freq,duration,gain] of tones){
    const start=Math.round(delay*rates)
    for(let j=0;j<duration*rates&&start+j<data.length;j++){
      const t=j/rates,x=t*freq*Math.PI*2
      seed=(seed*16807)%2147483647
      const attack=Math.min(1,t/(id==='win' ? .009 : .001))
      const tone=id==='win'?Math.sin(x)+.22*Math.sin(2*x):
        .73*Math.sin(x)+.44*Math.sin(1.71*x)+.35*Math.sin(3.06*x)+(seed/1073741824-1)*1.25*Math.exp(-260*t)
      data[start+j]+=gain*attack*tone*Math.exp(-6*t/duration)
    }
  }
  return data
}
const calls={'碰':34,'明杠':35,'暗杠':35,'补杠':35,'自摸':36,'杠开':37,'抢杠胡':38,'扎杠胡':39}
function sound(env){
  let ctx,muted=false,quiet=false,voice,serial=0
  const bg=music(env,()=>ctx)
  const decoded={},pending={}
  let audioTag=null,preloaded=false
  function decode(id){
    if(!ctx||!env.voiceData||!env.voiceData[id])return Promise.resolve(null)
    if(decoded[id])return Promise.resolve(decoded[id])
    if(!pending[id])pending[id]=new Promise(resolve=>{
      const done=b=>{if(b)decoded[id]=b;resolve(b)}
      try{
        const bytes=Uint8Array.from(atob(env.voiceData[id]),c=>c.charCodeAt(0))
        ctx.decodeAudioData(bytes.buffer,done,()=>done(null))
      }catch{done(null)}
    })
    return pending[id]
  }
  try{quiet=!!env.getQuiet()}catch{}
  function stopVoice(){
    serial++
    if(voice)try{voice.stop()}catch{}
    voice=null
    if(audioTag){audioTag.pause();audioTag=null}
    if(env.stopVoice)env.stopVoice()
  }
  function say(event){
    bg.event(event)
    const id=event.kind==='出牌'?event.tile:calls[event.kind]
    if(quiet||id==null||id<0||id>39)return
    stopVoice()
    bg.duck((id<34 ? .61:id<36 ? .4:id===37?1.06:.83)/(event.fast?1.4:1))
    try{
      if(env.playVoice)return env.playVoice(id)
      const ticket=serial
      function fallback(){
        if(ticket!==serial||!env.createVoice||!env.voiceData?.[id])return
        try{
          audioTag=env.createVoice(env.voiceData[id])
          const attempt=audioTag.play()
          if(attempt)attempt.catch(()=>{if(ticket===serial&&env.voiceError)env.voiceError()})
        }catch{if(env.voiceError)env.voiceError()}
      }
      function playVoice(buffer){
        if(ticket!==serial)return
        if(!buffer||ctx.state!=='running')return fallback()
        try{
          voice=ctx.createBufferSource()
          voice.buffer=buffer
          const rate=(event.fast?1.4:1)*(id<34?[1,1.025,.985,1.012][(event.version||0)%4]:1)
          voice.playbackRate.value=rate
          bg.duck(buffer.duration/rate)
          voice.connect(ctx.destination)
          voice.start()
        }catch{fallback()}
      }
      if(!ctx)return fallback()
      if(decoded[id])return playVoice(decoded[id])
      decode(id).then(playVoice,fallback)
    }catch{}
  }
  const clips={}
  try{muted=!!env.getMuted()}catch{}
  function unlock(){
    if((muted&&quiet&&bg.off())||!env.audioContext)return
    if(env.primeMedia)try{env.primeMedia()}catch{}
    try{
      if(!ctx||ctx.state==='closed')ctx=env.audioContext()
      if(ctx.state==='suspended'||ctx.state==='interrupted'){
        const resumed=ctx.resume()
        if(resumed?.catch)resumed.catch(()=>{})
      }
      bg.sync()
      if(env.voiceData&&!quiet&&!preloaded){
        preloaded=true
        // 首次触摸后分批解码，不阻塞本次选牌。
        const batch=async()=>{
          for(let i=0;i<env.voiceData.length&&ctx;i+=4){
            await Promise.all([0,1,2,3].map(j=>decode(i+j)))
          }
        }
        batch().catch(()=>{})
      }
    }catch{}
  }
  function play(id){
    if(muted||!effects[id])return
    try{
      if(env.playClip)return env.playClip(id)
      if(!ctx||ctx.state!=='running'){
        if(env.fallbackFx){const result=env.fallbackFx(id);if(result)result.catch(()=>{})}
        return
      }
      if(!clips[id]){
        const data=samples(id),b=ctx.createBuffer(1,data.length,rates)
        b.getChannelData(0).set(data);clips[id]=b
      }
      const source=ctx.createBufferSource()
      source.buffer=clips[id]
      source.connect(ctx.destination)
      source.start()
    }catch{}
  }
  return {play,unlock,say,stopVoice,music:bg,test(){
    muted=quiet=false
    try{env.setMuted(false);env.setQuiet(false)}catch{}
    unlock()
    play('discard')
    say({kind:'出牌',tile:2})
  },quiet:()=>quiet,toggleVoice(){
    quiet=!quiet
    try{env.setQuiet(quiet)}catch{}
    if(quiet)stopVoice()
    else {unlock();say({kind:'出牌',tile:2})}
  },muted:()=>muted,toggle(){
    muted=!muted
    try{env.setMuted(muted)}catch{}
    if(!muted){unlock();play('select')}
  },close(){bg.stop();stopVoice();if(ctx){if(ctx.close)ctx.close();else if(ctx.destroy)ctx.destroy();ctx=null}if(env.stopClips)env.stopClips()}}
}
module.exports={sound,samples,rates,effects}
