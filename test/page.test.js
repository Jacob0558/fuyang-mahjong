const test=require('node:test')
const A=require('node:assert/strict')
test('小程序页面模拟：横屏与竖屏坐标变换、触摸选牌和分享',()=>{
  let page
  const labels=[]
  const noop=()=>{}
  const ctx=new Proxy({fillText:s=>labels.push(s),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]||noop})
  const node={getContext:()=>ctx,createImage:()=>({})}
  global.wx={getWindowInfo:()=>({pixelRatio:2}),getStorageSync:()=>null}
  global.Page=p=>page=p
  require('../miniprogram/pages/game/index')
  page.createSelectorQuery=()=>({select(){return this},fields(){return this},exec:cb=>cb([{node,width:960,height:450}])})
  page.onLoad({});page.onReady()
  A.ok(labels.includes('单 机 练 习'))
  page.onTap({changedTouches:[{x:265,y:325}]})
  A.ok(labels.includes('余 82 张'))
  page.resize({width:450,height:960})
  page.onTap({changedTouches:[{clientX:415,clientY:153}]})
  A.ok(labels.includes('阜阳麻将 · 玩法与计分'))
  A.equal(page.onShareAppMessage().path,'/pages/game/index')
  page.onHide();page.onShow();page.onUnload()
  delete global.wx;delete global.Page
})
