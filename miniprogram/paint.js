const {name}=require('./game')
const cream='#fff4d4',gold='#ffda8b',teal='#08433f'
function paint(c,assets={}) {
  function grad(y,h,a,b) {
    const g=c.createLinearGradient(0,y,0,y+h)
    g.addColorStop(0,a);g.addColorStop(1,b)
    return g
  }
  function box(x,y,w,h,r,fill,stroke,width=1) {
    r=Math.min(w/2,h/2,r)
    c.beginPath()
    c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.arcTo(x+w,y,x+w,y+r,r)
    c.lineTo(x+w,y+h-r);c.arcTo(x+w,y+h,x+w-r,y+h,r)
    c.lineTo(x+r,y+h);c.arcTo(x,y+h,x,y+h-r,r)
    c.lineTo(x,y+r);c.arcTo(x,y,x+r,y,r)
    c.closePath()
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
  }
  function circle(x,y,r,fill,stroke,width=1) {
    c.beginPath();c.arc(x,y,r,0,Math.PI*2)
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
  }
  function txt(str,x,y,n=16,color=cream,bold=false,align='center',font='sans-serif',maxWidth) {
    c.font=(bold?'bold ':'')+n+'px '+font
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;if(maxWidth)c.fillText(String(str),x,y,maxWidth)
    else c.fillText(String(str),x,y)
  }
  function tile(t,x,y,w,lit=false) {
    c.save()
    c.translate(x,y)
    c.scale(w/50,w/50)
    const large=w>=40
    const h=large?64:61
    const depth=large?5:3
    box(0,depth+2,49,h,6,'rgba(0,17,16,.48)')
    box(0,depth,49,h,6,lit?'#e89b17':'#0e8369','#073a35',.7)
    box(0,depth*.6,49,h,6,lit?'#ffe4a0':'#c6c5ba')
    if(t<0) {
      box(0,0,49,h,6,grad(0,h,'#79c7aa','#218477'),'#d0e2c6',1.2)
      box(5,5,39,h-10,4,null,'#388f7d',1.5)
      box(7,7,35,h-14,3,null,'#9bd2ba',1)
    } else if(assets.tiles) {
      // 原图每行 13 张。前 34 格依次为万、筒、条、东南西北中发白。
      // 各列实际边缘有约 1 像素差异，内收取样以避开图集的绿色间隔。
      const sx=3+(t%13)*157
      const sy=3+Math.floor(t/13)*204
      box(0,0,49,h,6,'#f5f6f8')
      c.clip()
      c.drawImage(assets.tiles,sx,sy,140,186,0,0,49,h)
      if(lit) box(0,0,49,h,6,'rgba(255,199,50,.15)','#ffb320',4)
    } else {
      // 本地图集尚未就绪时也能看清牌名。
      box(0,0,49,h,6,lit?'#ffe19a':'#fffdf5')
      txt(name(t),24.5,h/2,t<27?21:35,'#132437',true)
    }
    c.restore()
  }
  function dice(n,x,y,w) {
    box(x,y,w,w,4,'#fffae8','#d9cca9')
    const pattern=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]][n]
    pattern.forEach(k=>circle(x+w*(.23+.27*(k%3)),y+w*(.23+.27*Math.floor(k/3)),w*(n===1?.16:.09),n===1||n===4?'#c32c18':'#103539'))
  }
  return {box,circle,txt,tile,dice,grad}
}
module.exports={paint,cream,gold,teal}
