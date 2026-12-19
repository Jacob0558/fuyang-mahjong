// 复用微信端绘制和规则代码，打包为独立浏览器试玩文件
const fs=require('node:fs')
const path=require('node:path')
const read=(file,encoding='utf8')=>fs.readFileSync(path.join(__dirname,'miniprogram',file),encoding)
const modules=['strategy','game','paint','music','sounds','motion','ui'].map(id=>"mods['./"+id+"']=(function(){const module={};\n"+read(id+'.js')+"\nreturn module.exports})()").join(';\n')
const voicePack=Array.from({length:40},(_,i)=>read('assets/voice/'+i+'.mp3','base64'))
const fxPack=Object.fromEntries(['select','discard','pong','kong','win'].map(id=>[id,read('assets/'+id+'.wav','base64')]))
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>阜阳麻将</title><link rel="icon" href="data:,">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">

${fs.readFileSync(path.join(__dirname,'panel.html'),'utf8')}<canvas width="1920" height="900"></canvas><script>
const mods={},require=id=>mods[id];
${modules};
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')

const key='fy:'+location.pathname,code=/^#[0-9]{6}$/.test(location.hash)?location.hash.slice(1):''
if(code)try{history.replaceState(null,'',location.pathname)}catch(e){}
const pack=${JSON.stringify(voicePack)}
const fxPack=${JSON.stringify(fxPack)}
const media={}
function player(id,url){
 const el=media[id]||(media[id]=new Audio())
 if(url&&el.src!==url)el.src=url
 el.setAttribute('playsinline','')
 el.setAttribute('webkit-playsinline','')
 return el
}
let prepared=false
const env={ctx,code,voiceData:pack,
primeMedia:()=>{
 if(prepared)return
 prepared=true
 const silence='data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA=='
 for(const id of ['speech','fx']){
   const el=player(id,silence)
   const promise=el.play()
   if(promise)promise.catch(()=>{prepared=false})
 }
},
createVoice:data=>player('speech','data:audio/mpeg;base64,'+data),
fallbackFx:id=>player('fx','data:audio/wav;base64,'+fxPack[id]).play(),
getMusicOff:()=>localStorage.getItem('fy-music-off')==='1',setMusicOff:m=>localStorage.setItem('fy-music-off',m?'1':'0'),
getQuiet:()=>localStorage.getItem('fy-quiet')==='1',setQuiet:q=>localStorage.setItem('fy-quiet',q?'1':'0'),
frame:fn=>requestAnimationFrame(fn),cancelFrame:id=>cancelAnimationFrame(id),
audioContext:()=>new (window.AudioContext||window.webkitAudioContext)(),
getMuted:()=>localStorage.getItem('fy-muted')==='1',setMuted:m=>localStorage.setItem('fy-muted',m?'1':'0'),
load:()=>{try{return JSON.parse(sessionStorage.getItem(key)||localStorage.getItem(key))}catch(e){return null}},
save:v=>{try{sessionStorage.setItem(key,JSON.stringify(v));localStorage.setItem(key,JSON.stringify(v))}catch(e){}},
invite:async id=>{
const url=location.origin+location.pathname+'#'+id
try{await navigator.clipboard.writeText(url);alert('已复制邀请链接，发给好友后，点击「加入」即可入座。')}
catch(e){prompt('长按复制邀请链接',url)}},
request:location.protocol==='file:'?null:async(data,ctrl)=>{
const timer=setTimeout(()=>ctrl.abort(),data.op==='sync'?23000:25000)
try{
const r=await fetch('./api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:ctrl.signal})
if(!r.ok)throw Error('网络错误')
return await r.json()
}finally{clearTimeout(timer)}
}}
${fs.readFileSync(path.join(__dirname,'browser.js'),'utf8')}
${fs.readFileSync(path.join(__dirname,'panel.js'),'utf8')}
installLive(env)
const isPortrait=installScreen(canvas,ctx,env)
const ui=require('./ui').createUI(env)
env.redraw=ui.render
for(const [id,url] of [['tiles','data:image/png;base64,${read('assets/tiles.png','base64')}'],['lake','data:image/jpeg;base64,${read('assets/lake.jpg','base64')}'],['title','data:image/png;base64,${read('assets/title.png','base64')}']]){
let attempts=0
function loadImage(src){
 const img=new Image()
 img.onload=()=>{
   if(id==='tiles'&&img.naturalWidth>0){
     const atlas=document.createElement('canvas')
     atlas.width=img.naturalWidth
     atlas.height=img.naturalHeight
     atlas.getContext('2d').drawImage(img,0,0)
     env.tiles=atlas
   }else env[id]=img
   ui.render()
 }
 img.onerror=()=>{
   if(id!=='tiles'||attempts++>=3)return
   if(attempts===1){
     const bytes=Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0))
     loadImage(URL.createObjectURL(new Blob([bytes],{type:'image/png'})))
   }else if(location.protocol!=='file:')setTimeout(()=>loadImage('./tiles.png?retry='+attempts),400*attempts)
 }
 img.src=src
}
loadImage(url)
}
for(const event of ['touchend','pointerup'])canvas.addEventListener(event,ui.unlock,{passive:true})
document.addEventListener('WeixinJSBridgeReady',ui.unlock)
canvas.addEventListener('click',e=>{
const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height
if(isPortrait())ui.tap(y*960,(1-x)*450)
else ui.tap(x*960,y*450)
})
document.addEventListener('visibilitychange',()=>document.hidden?ui.hide():ui.show())
ui.render()

</script></html>`
fs.writeFileSync(path.join(__dirname,'play.html'),html)
