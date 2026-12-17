const {samples,rates,effects}=require('./miniprogram/sounds')
const fs=require('node:fs'),path=require('node:path')
for(const id of Object.keys(effects)){
  const data=samples(id),bytes=data.length*2
  const out=Buffer.alloc(44+bytes)
  out.write('RIFF',0);out.writeUInt32LE(36+bytes,4);out.write('WAVEfmt ',8)
  out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22)
  out.writeUInt32LE(rates,24);out.writeUInt32LE(rates*2,28)
  out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(bytes,40)
  data.forEach((x,i)=>out.writeInt16LE(Math.round(Math.max(-1,Math.min(x,1))*32767),44+2*i))
  fs.writeFileSync(path.join(__dirname,'miniprogram/assets',id+'.wav'),out)
}
