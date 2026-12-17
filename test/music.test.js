const test=require('node:test')
const assert=require('node:assert/strict')
const {music,tempo,instrument}=require('../miniprogram/music')

test('音乐按牌墙余量渐快，碰杠、快速出牌和长考调整节拍',()=>{
  assert.deepEqual([82,54,32,15,14].map(n=>tempo(n)),[73,80,87,87,96])
  assert.ok(tempo(60,true)>tempo(60))
  assert.ok(tempo(60,false,true)>tempo(60))
  assert.ok(tempo(60,false,false,true)<tempo(60))
  assert.equal(tempo(1,true,true),106)
})
test('合成乐器样本可播放，振幅不越界',()=>{
  for(const id of ['pluck','flute','bass','drum','brush']){
    const {data,rate}=instrument(id)
    assert.equal(rate,22050)
    assert.ok(data.every(x=>Math.abs(x)<=1),id)
    assert.ok(data.some(x=>Math.abs(x)>.05),id)
  }
})
test('报牌时音乐降低后恢复，后台和结算时淡出，保存独立开关',t=>{
  const targets=[],scheduled=[],saved=[]
  const ctx={
    currentTime:1,destination:{},
    createBuffer:(_,n,rate)=>({duration:n/rate,getChannelData:()=>new Float32Array(n)}),
    createGain:()=>({connect(){},disconnect(){},gain:{
      cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(){},
      setTargetAtTime(level,at){targets.push([level,at])}
    }}),
    createBufferSource:()=>({connect(){},disconnect(){},playbackRate:{},start(at){scheduled.push(at)},stop(){}})
  }
  const m=music({getMusicOff:()=>true,setMusicOff:value=>saved.push(value)},()=>ctx)
  t.after(()=>m.stop())
  m.update({round:1,left:14})
  assert.equal(scheduled.length,0)
  m.toggle()
  assert.ok(scheduled.length>=3)
  m.duck(.7)
  assert.deepEqual(targets.slice(-2),[[.062,1],[.19,1.7]])
  m.pause()
  assert.equal(targets.at(-1)[0],0)
  ctx.currentTime=3
  m.resume()
  assert.equal(targets.at(-1)[0],.19)
  m.update({round:1,end:true,left:14})
  assert.equal(targets.at(-1)[0],0)
  m.toggle()
  assert.deepEqual(saved,[false,true])
})
