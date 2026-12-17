// 原创五声音阶小曲《颍水闲局》。每小节八个八分音符，四小节一句。
const tune=[
  [[0,69,2],[2,71,1],[3,74,3],[6,76,2]],
  [[0,78,3],[4,76,1],[5,74,3]],
  [[0,71,2],[3,69,1],[4,66,2],[6,69,2]],
  [[0,64,4],[5,66,1],[6,69,2]],
  [[1,71,2],[3,74,1],[4,76,3]],
  [[0,74,2],[2,71,2],[5,69,2]],
  [[0,66,2],[2,64,1],[3,62,4]],
  [[5,64,1],[6,66,2]],
  [[0,69,3],[3,66,1],[4,71,3]],
  [[0,74,2],[2,76,1],[3,78,4]],
  [[1,81,2],[3,78,1],[4,76,2],[6,74,2]],
  [[0,71,5]],
  [[0,66,2],[2,69,2],[4,76,3]],
  [[0,74,1],[1,71,3],[5,69,2]],
  [[0,64,2],[2,66,2],[4,62,4]],[]
]
const harmony=[[38,57,66,69],[35,54,62,66],[31,50,59,66],[33,52,59,64],
  [31,50,59,66],[35,54,62,69],[38,57,64,66],[33,52,59,64],
  [35,54,62,66],[38,57,64,69],[31,50,59,66],[35,54,62,66],
  [31,50,59,66],[33,52,59,64],[38,57,64,66],[38,57,62,69]]
const bases={pluck:62,flute:74,bass:38,drum:38,brush:69}
function instrument(id){
  const rate=22050,seconds={pluck:2,flute:3,bass:2.6,drum:.32,brush:.16}[id]
  const data=new Float32Array(Math.round(rate*seconds))
  const tau=2*Math.PI,freq=440*2**((bases[id]-69)/12)
  let seed=79,prev=0,phase=0
  for(let i=0;i<data.length;i++){
    const t=i/rate
    seed=seed*16807%2147483647
    const white=seed/1073741824-1,air=white-prev
    prev=white
    let x=0
    if(id==='pluck'){
      const p=tau*freq*(t+.00048*(1-Math.exp(-32*t)))
      x=(.48*Math.sin(p)+.19*Math.sin(p*1.003)+.22*Math.sin(2.001*p)*Math.exp(-2.4*t)
        +.12*Math.sin(3.005*p)*Math.exp(-4*t)+.11*Math.sin(5.013*p)*Math.exp(-8*t)
        +.05*white*Math.exp(-70*t))*Math.exp(-2.6*t)*Math.min(1,t*320)
    }else if(id==='flute'){
      phase+=tau*freq/rate*(1-.015*Math.exp(-26*t)+.0038*Math.sin(tau*5.2*t)*Math.min(1,t*3))
      x=(.54*Math.sin(phase)+.12*Math.sin(2*phase)+.045*Math.sin(3*phase)+.012*white)
        *Math.min(1,t*12)*(.94+.055*Math.sin(tau*5.1*t))
    }else if(id==='bass'){
      const p=tau*freq*t
      x=(.52*Math.sin(p)+.21*Math.sin(2*p)+.12*Math.sin(3*p))*Math.min(1,t*22)*Math.exp(-1.48*t)
    }else if(id==='drum'){
      x=(.75*Math.sin(tau*(83*t+.99*(1-Math.exp(-75*t))))+.09*white*Math.exp(-72*t))*Math.exp(-18*t)*Math.min(1,t*400)
    }else x=.38*air*Math.exp(-35*t)*Math.min(1,t*260)
    data[i]=x*Math.min(1,Math.max(0,(seconds-t)*18))
  }
  return {rate,data}
}
function tempo(left,quick,burst,resting){
  const base=left<=14?96:left<=32?87:left<=54?80:73
  return Math.min(106,base+(quick?6:0)+(burst?8:0)-(resting?6:0))
}
function music(env,context){
  let enabled=true,state=null,hidden=false,fast=false,ctx,bus,clock,beat=0,next=0,bpm=73
  let accentUntil=0,lastMove=0,quickUntil=0,duckUntil=0,round=null
  const buffers={},playing=new Set()
  try{enabled=!env.getMusicOff()}catch{}
  function note(id,key,at,span,level){
    if(!buffers[id]){
      const {data,rate}=instrument(id)
      const b=ctx.createBuffer(1,data.length,rate)
      b.getChannelData(0).set(data)
      buffers[id]=b
    }
    const s=ctx.createBufferSource(),vol=ctx.createGain()
    const speed=2**((key-bases[id])/12)
    const duration=Math.min(span,buffers[id].duration/speed)
    s.buffer=buffers[id];s.playbackRate.value=speed
    s.connect(vol);vol.connect(bus)
    vol.gain.setValueAtTime(level,at)
    vol.gain.setValueAtTime(level,at+duration*.7)
    vol.gain.linearRampToValueAtTime(0,at+duration)
    s.onended=()=>{playing.delete(s);s.disconnect();vol.disconnect()}
    playing.add(s);s.start(at);s.stop(at+duration+.01)
  }
  function step(at){
    const bar=Math.floor(beat/8)%16,part=beat%8
    const [root,low,mid,high]=harmony[bar]
    const active=at<accentUntil,quick=fast||at<quickUntil
    const goal=tempo(state.left,quick,active,at-lastMove>10)
    bpm+=Math.max(-2,Math.min(2,goal-bpm))
    const unit=30/bpm
    if(part===0)note('bass',root,at,unit*6,.52)
    if(part===1||part===5)note('pluck',part===1?mid:low,at+.018,unit*3,.21)
    if(part===3&&bar%2===0)note('pluck',high,at,unit*2,.16)
    for(const [pos,pitch,len] of tune[bar])if(pos===part){
      const flute=bar>=8&&bar<=14&&len>=2
      note(flute?'flute':'pluck',pitch,at+.012,unit*(flute?len:len+1.2),flute ? .28:.46)
      if(len>=3)note('pluck',pitch-12,at+unit*.79,unit*2,.075)
    }
    if(state.left<=54||active||quick){
      if(part===0||part===4)note('drum',38,at,.28,part===0 ? .42:.28)
      if(part===2||part===6)note('brush',69,at,.12,.19)
    }
    if(state.left<=32||active){
      if(part===4)note('bass',root+12,at,unit*3,.29)
      if(part===7)note('pluck',high,at,unit,.2)
    }
    if(state.left<=14||active){
      if(part%2)note('brush',72,at,.12,.115)
      if(part===6)note('drum',45,at,.15,.23)
    }
    beat++;next+=unit
  }
  function stop(){
    clearInterval(clock);clock=null
    if(!bus)return
    const now=ctx.currentTime
    try{
      bus.gain.cancelScheduledValues(now)
      bus.gain.setTargetAtTime(0,now,.028)
    }catch{bus.gain.value=0}
    for(const s of playing)try{s.stop(now+.14)}catch{}
    playing.clear()
    const old=bus;bus=null
    setTimeout(()=>{try{old.disconnect()}catch{}},200)
  }
  function volume(){
    if(!bus)return
    const now=ctx.currentTime,g=bus.gain
    g.cancelScheduledValues(now)
    g.setTargetAtTime(duckUntil>now ? .062:.19,now,.025)
    if(duckUntil>now)g.setTargetAtTime(.19,duckUntil,.14)
  }
  function tick(){
    if(!bus)return
    try{
      const now=ctx.currentTime
      if(next<now)next=now+.025
      while(next<now+.19)step(next)
    }catch{stop()}
  }
  function sync(){
    if(!enabled||!state||state.end||hidden){stop();return}
    const ac=context()
    if(!ac||!ac.createGain||ac.state==='closed'||bus)return
    try{
      if(ctx!==ac){for(const key of Object.keys(buffers))delete buffers[key];ctx=ac}
      bus=ctx.createGain();bus.gain.value=0;bus.connect(ctx.destination)
      next=ctx.currentTime+.05
      lastMove=ctx.currentTime
      bpm=tempo(state.left,fast,false,false)
      volume();clock=setInterval(tick,80);tick()
    }catch{stop()}
  }
  return {
    update(g,accelerated=false){
      if(!g||g.round!==round){
        stop();beat=0;accentUntil=quickUntil=duckUntil=0;lastMove=0
        round=g?.round??null
      }
      state=g;fast=accelerated;sync()
    },
    event(e){
      if(!ctx||!bus)return
      const now=ctx.currentTime
      if(e.kind==='出牌'&&now-lastMove<1.5)quickUntil=now+3
      if(['碰','明杠','暗杠','补杠'].includes(e.kind))accentUntil=now+4
      lastMove=now
    },
    duck(seconds){if(bus){duckUntil=ctx.currentTime+seconds;volume()}},
    pause(){hidden=true;stop()},
    resume(){hidden=false;sync()},
    sync,stop,
    off:()=>!enabled,
    toggle(){
      enabled=!enabled
      try{env.setMusicOff(!enabled)}catch{}
      sync()
    }
  }
}
module.exports={music,tempo,instrument}
