const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {sound}=require('../miniprogram/sounds')
const {setImmediate:tick}=require('node:timers/promises')
test('网页自带40段报牌和5个音效，加载时不再单独请求语音包',()=>{
 const page=fs.readFileSync(path.join(__dirname,'../play.html'),'utf8')
 const pack=JSON.parse(page.match(/const pack=(\[.*\])/)[1])
 assert.equal(pack.length,40)
 pack.forEach((clip,i)=>assert.deepEqual(Buffer.from(clip,'base64'),fs.readFileSync(path.join(__dirname,'../miniprogram/assets/voice/'+i+'.mp3'))))
 assert.ok(page.includes('声音测试')&&!page.includes('loadVoices()'))
 assert.equal(Object.keys(JSON.parse(page.match(/const fxPack=(\{.*\})/)[1])).length,5)
})
test('禁止 Web Audio 时，点声音测试重开两种声音，并用媒体播放器播放落牌和三万',async()=>{
 const events=[],settings=[]
 const s=sound({getMuted:()=>true,getQuiet:()=>true,setMuted:m=>settings.push(m),setQuiet:q=>settings.push(q),
  audioContext(){throw Error('unavailable')},fallbackFx:id=>events.push(id)&&Promise.resolve(),
  voiceData:['A','B','三万'],createVoice:clip=>({play:async()=>events.push(clip),pause(){}})})
 s.test()
 await tick()
 assert.deepEqual(settings,[false,false])
 assert.deepEqual(events,['discard','三万'])
})
test('媒体播放被拦截时显示提示',async()=>{
 let alerts=0
 const s=sound({voiceData:['A'],voiceError:()=>alerts++,createVoice:()=>({play:()=>Promise.reject(Error('blocked')),pause(){}})})
 s.say({kind:'出牌',tile:0})
 await tick()
 assert.equal(alerts,1)
})
