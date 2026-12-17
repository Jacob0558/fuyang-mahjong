const {winds,name}=require('./game')
const {gold}=require('./paint')
const clamp=x=>Math.max(0,Math.min(1,x))
const ease=x=>1-(1-clamp(x))**3
const mix=(a,b,k)=>a+(b-a)*k
function slot(pos,n,i){
  const side=pos%2===1,cols=side?6:10
  const rows=Math.max(1,Math.ceil(n/cols))
  const w=Math.min(side?24:25,(side?201:82)/(rows*1.33))
  const x=(side?(pos===3?273:687):480)+(i%cols-cols/2)*w
  const row=Math.floor(i/cols)
  const y=side?77+row*w*1.33:pos===2?46+row*w*1.33:278-(row+1)*w*1.33
  return {x,y,w}
}
function motion(env,art,sound,redraw){
  const c=env.ctx,{box,txt,tile,grad}=art
  let active=null,queue=[],frame=null,mark=0
  function clear(){
    if(sound.stopVoice)sound.stopVoice()
    queue=[]
    active=null
    mark++
    if(frame!=null)(env.cancelFrame||clearTimeout)(frame)
    frame=null
  }
  function next(){
    active=queue.shift()||null
    if(!active)return
    active.start=Date.now()
    sound.play(active.fx)
    if(sound.say)sound.say(active)
    const token=mark
    function tick(){
      if(token!==mark)return
      frame=null
      if(Date.now()-active.start>=active.duration)next()
      else frame=env.frame?env.frame(tick):setTimeout(tick,32)
      redraw()
    }
    frame=env.frame?env.frame(tick):setTimeout(tick,32)
  }
  function add(e,fast){
    const fx=e.kind==='出牌'?'discard':e.kind==='碰'?'pong':/^(明杠|补杠|暗杠)$/.test(e.kind)?'kong':'win'
    const duration=fx==='discard'?960:fx==='win'?1500:1430
    queue.push({...e,fx,fast,duration:fast?Math.round(duration*.5):duration})
    if(queue.length>5)queue.shift()
    if(!active)next()
  }
  function draw(g){
    if(!active)return
    const {seat,kind,tile:t,fx,origin}=active
    const p=clamp((Date.now()-active.start)/active.duration)
    const pos=(seat-g.me+4)%4
    const from=origin||[[480,360],[773,146],[480,22],[187,146]][pos]
    const intro=ease(p/.27)
    const label=(seat===g.me?'我':winds[seat]+'家')+' · '+kind
    c.save()
    if(fx==='discard'){
      const river=g.players[seat].river,n=river.length
      const target=slot(pos,n,Math.max(0,n-1))
      const land=river[n-1]===t&&g.last&&g.last.seat===seat
      const end=clamp((p-.69)/.31)
      const out=end*end*(3-2*end)
      const cx=mix(mix(from[0],480,intro),target.x+target.w/2,out)
      const cy=mix(mix(from[1],150,intro),target.y+target.w*.64,out)-Math.sin(intro*Math.PI)*32
      const w=mix(mix(27,65,intro),land?target.w:45,out)
      if(!land)c.globalAlpha=1-out
      if(p<.81){
        c.save();c.globalAlpha=intro*(1-out)
        box(416,95,128,141,17,grad(95,141,'#184e43','#052524'),'#f1c778',1.8)
        box(421,100,118,131,14,null,'#677052')
        txt((seat===g.me?'我':winds[seat]+'家')+' 打 '+name(t),480,214,17,gold,true)
        c.restore()
      }
      c.translate(cx,cy)
      c.rotate((1-intro)*(pos===3?-.26:.26))
      c.shadowColor='rgba(0,15,12,.55)';c.shadowBlur=13;c.shadowOffsetY=6
      tile(t,-w/2,-.64*w,w)
    }else{
      const n=fx==='pong'?3:fx==='kong'?4:1
      const end=clamp((p-.8)/.2),alpha=clamp(p/.12)*(1-end)
      c.globalAlpha=alpha
      const cx=mix(480,[480,634,480,326][pos],end*end)
      const cy=164+(1-intro)*24
      c.translate(cx,cy)
      const zoom=.83+.17*intro+.035*Math.sin(Math.PI*intro)
      c.scale(zoom,zoom)
      const width=fx==='win'?212:256
      box(-width/2,-72,width,144,22,grad(-72,144,'#194f44','#062623'),'#f4c678',2)
      box(-width/2+6,-66,width-12,132,17,null,'#766e46',1)
      txt(label,0,-42,26,gold,true)
      const w=49
      for(let i=0;i<n;i++){
        const k=ease((p-.047*i)/.2)
        const x=(i-n/2)*w
        c.globalAlpha=alpha*k
        tile(t,x+(i-(n-1)/2)*(1-k)*22,-17-(1-k)*20,w)
      }
    }
    c.restore()
  }
  return {add,clear,draw,current:()=>active}
}
module.exports={motion,slot}
