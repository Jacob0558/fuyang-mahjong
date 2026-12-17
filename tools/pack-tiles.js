// Resize by 2 during encoding, indexed PNG for browser compatibility.
const {PNG}=require('pngjs')
const fs=require('fs'),zlib=require('zlib')
const sheet=PNG.sync.read(fs.readFileSync('miniprogram/assets/tiles.png'))
const w=sheet.width/2,h=sheet.height/2
const colors=[[246,247,249],[0,0,0],[139,20,30],[0,84,37],[10,22,51],[24,96,64],[150,150,150],[170,12,19]]
const idx=Buffer.alloc((w+1)*h)
const rgb=Buffer.alloc(w*h*3)
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const start=4*(2*y*sheet.width+2*x)
 for(let c=0;c<3;c++){
  const i=start+c,j=i+sheet.width*4,p=sheet.data
  rgb[3*(y*w+x)+c]=Math.round((p[i]+p[i+4]+p[j]+p[j+4])/4)
 }
}
const ramps=colors.slice(1).flatMap(c=>Array.from({length:12},(_,i)=>c.map((v,k)=>Math.round((v*(12-i)+colors[0][k]*i)/12))))
const palette=[colors[0],...ramps]
const map=new Map()
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const i=3*(y*w+x),r=rgb[i],g=rgb[i+1],b=rgb[i+2],key=r*65536+g*256+b
 if(!map.has(key)){
  let best=Infinity,j=0
  palette.forEach(([u,v,z],k)=>{let d=(r-u)**2+(g-v)**2+(b-z)**2;if(d<best){best=d;j=k}})
  map.set(key,j)
 }
 idx[y*(w+1)+x+1]=map.get(key)
}
const word=n=>{const buf=Buffer.alloc(4);buf.writeUInt32BE(n);return buf}
function chunk(type,data){
 const body=Buffer.concat([Buffer.from(type),data])
 return Buffer.concat([word(data.length),body,word(zlib.crc32(body))])
}
const buf=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([word(w),word(h),Buffer.from([8,3,0,0,0])])),chunk('PLTE',Buffer.from(palette.flat())),chunk('IDAT',zlib.deflateSync(idx,{level:9})),chunk('IEND',Buffer.alloc(0))])
const verified=PNG.sync.read(buf)
console.log(verified.width,verified.height,buf.length)
fs.writeFileSync('server/tiles-phone.png',buf)
