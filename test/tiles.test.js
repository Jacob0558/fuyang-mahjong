const test=require('node:test')
const A=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {paint}=require('../miniprogram/paint')
const {name}=require('../miniprogram/game')

test('图集与提供的原图一致，离线版内嵌同一文件',()=>{
  const png=fs.readFileSync(path.join(__dirname,'../miniprogram/assets/tiles.png'))
  A.equal(crypto.createHash('sha256').update(png).digest('hex'),'f3ab233f519925f38b0e8ed43812945a8620004098d9bafa0dd8107f7e16adcf')
  A.equal(png.readUInt32BE(16),2120)
  A.equal(png.readUInt32BE(20),804)
  const html=fs.readFileSync(path.join(__dirname,'../play.html'),'utf8')
  A.ok(html.includes('data:image/png;base64,'+png.toString('base64')))
})
test('34种牌与图集逐格对应，牌背不显示牌面，跳过所有花牌',()=>{
  const calls=[],tiles={}
  const ctx=new Proxy({
    drawImage:(...args)=>calls.push(args),
    createLinearGradient:()=>({addColorStop(){}})
  },{get:(obj,k)=>obj[k]||(()=>{})})
  const {tile}=paint(ctx,{tiles})
  const order=['万','筒','条'].flatMap(suit=>Array.from('一二三四五六七八九',n=>n+suit)).concat(Array.from('东南西北中发白'))
  for(let n=0;n<34;n++){
    A.equal(name(n),order[n])
    tile(n,0,0,54)
    A.equal(calls[n][0],tiles)
    const [,x,y,w,h]=calls[n]
    A.equal(Math.floor(y/204)*13+Math.floor(x/157),n)
    A.ok(x%157+w<=146&&y%204+h<=192)
  }
  tile(-1,0,0,16)
  A.equal(calls.length,34)
})
