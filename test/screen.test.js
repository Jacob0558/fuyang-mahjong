const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const path=require('node:path')

test('iPhone 竖屏、横屏、安全区和软键盘收起后，牌桌四角仍在可见区域',()=>{
  const nodes={},resize={},noop=()=>{}
  const node=()=>({style:{},classList:{toggle:noop},appendChild:noop})
  const vv={pageLeft:0,pageTop:0,addEventListener:(name,fn)=>resize[name]=fn}
  const sandbox={innerWidth:393,innerHeight:754,document:{getElementById:id=>nodes[id]??=node(),
    addEventListener:noop,createElement:node},window:{visualViewport:vv,addEventListener:noop},
    requestAnimationFrame:fn=>fn(),cancelAnimationFrame:noop,getComputedStyle:()=>insets}
  const insets={}
  const canvas=node()
  let transform
  const setup=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../panel.js'),'utf8')+';installScreen',sandbox)
  const portrait=setup(canvas,{setTransform:(...args)=>{transform=args}}, {})
  const check=(w,h)=>{
    const {left,top,width,height}=canvas.style
    const x=parseFloat(left),y=parseFloat(top),cw=parseFloat(width),ch=parseFloat(height)
    assert.ok(x>=vv.pageLeft+(insets.paddingLeft||0)-.01)
    assert.ok(y>=vv.pageTop-.01)
    assert.ok(x+cw<=vv.pageLeft+w-(insets.paddingRight||0)+.01)
    assert.ok(y+ch<=vv.pageTop+h-(insets.paddingBottom||0)+.01)
    assert.equal(portrait(),w<h)
    const [a,b,c,d,e,f]=transform
    for(const u of [0,960])for(const v of [0,450]){
      assert.ok([0,canvas.width].includes(u*a+v*c+e))
      assert.ok([0,canvas.height].includes(u*b+v*d+f))
    }
  }
  check(393,754)
  Object.assign(vv,{width:393,height:312,pageTop:89});resize.resize()
  check(393,312)
  Object.assign(vv,{height:754,pageTop:0});insets.paddingBottom=34;resize.resize()
  check(393,754)
  Object.assign(sandbox,{innerWidth:852,innerHeight:393})
  Object.assign(insets,{paddingLeft:59,paddingRight:59,paddingBottom:21})
  Object.assign(vv,{width:852,height:393});resize.resize()
  check(852,393)
})
