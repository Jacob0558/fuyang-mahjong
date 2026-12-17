const account=require('./hk-account')
const fs=require('node:fs'),path=require('node:path')
const stop=path.join(__dirname,'.hk-stop')
const auto=process.argv.includes('--autostart')
if(auto&&!fs.existsSync(path.join(__dirname,'.hk-account')))process.exit(0)
fs.rmSync(stop,{force:true})
const check=setInterval(()=>{if(fs.existsSync(stop)){
  fs.writeFileSync(path.join(__dirname,'.hk-status'),'牌桌已关闭。再次启动会保留原有网址。')
  process.exit()
}},1000)
check.unref()
function start(credentials){
  require('./hk-service').run(credentials)
}
process.on('uncaughtException',err=>{
  if(auto&&err.code==='EADDRINUSE')process.exit(0)
  console.error(err.code==='EADDRINUSE'?'本机端口已在使用。若设置页已打开，请直接在该页完成设置。':'启动失败，请检查本机配置。'+(err.code||''))
  process.exit(1)
})
const existing=process.argv.includes('--setup')?null:account.read()
if(existing)start(existing)
else account.setup(start)
