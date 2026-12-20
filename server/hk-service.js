const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const http=require('node:http')
const tls=require('node:tls')
const {spawn}=require('node:child_process')
const {crypt}=require('./hk-account')
const work=path.resolve(__dirname,'../runtime')
const acme=require('acme-client')
const qr=require('qrcode')
const {createServer}=require('./index')
const {probeTable,health}=require('./hk-health')
const exe=path.join(work,'frpc.exe')
const local='127.0.0.1'
const p=name=>path.join(__dirname,'.hk-'+name)
const output=name=>path.resolve(work,name)
const random=n=>crypto.randomBytes(n).toString('hex')
const sleep=t=>new Promise(r=>setTimeout(r,t))
const day=86400000
function identity(filename=p('identity')){
  if(!fs.existsSync(filename)){
    fs.writeFileSync(filename,JSON.stringify({node:'hk',label:'fy'+random(10),key:random(18)}),{flag:'wx',mode:0o600})
  }
  const data=JSON.parse(fs.readFileSync(filename,'utf8'))
  if(!/^hk[13]?$/.test(data.node)||!/^fy[a-f0-9]{20}$/.test(data.label)||!/^[a-f0-9]{36}$/.test(data.key))throw Error('固定入口文件损坏，请勿重建或覆盖')
  return {...data,host:data.label+'.'+data.node+'.frps.uk'}
}
function challengeServer(proofs){
  return http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','text/plain')
    if(req.method==='GET'&&proofs.has(req.url))return res.end(proofs.get(req.url))
    res.writeHead(404);res.end()
  })
}
function loadSecret(name){
  return fs.existsSync(p(name))?JSON.parse(crypt(fs.readFileSync(p(name)),'Unprotect')):null
}
function saveSecret(name,val){
  const file=p(name)
  fs.writeFileSync(file+'.tmp',crypt(Buffer.from(JSON.stringify(val)),'Protect'))
  fs.renameSync(file+'.tmp',file)
}
async function issue(host,proofs){
  let account=loadSecret('acme')
  if(!account){
    account=(await acme.crypto.createPrivateEcdsaKey()).toString()
    saveSecret('acme',account)
  }
  const client=new acme.Client({directoryUrl:acme.directory.letsencrypt.production,accountKey:account})
  const [key,csr]=await acme.crypto.createCsr({commonName:host,altNames:[host]})
  const pathFor=c=>'/.well-known/acme-challenge/'+c.token
  const cert=await client.auto({csr,termsOfServiceAgreed:true,challengePriority:['http-01'],
    challengeCreateFn:async(_,c,auth)=>{if(c.type!=='http-01')throw Error('HTTP challenge unavailable');proofs.set(pathFor(c),auth)},
    challengeRemoveFn:async(_,c)=>{proofs.delete(pathFor(c))}
  })
  const bundle={key:key.toString(),cert}
  if(!new crypto.X509Certificate(cert).checkHost(host))throw Error('证书域名不符')
  saveSecret('tls',bundle)
  return bundle
}
function run({id,secret}){
  if(crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex')!=='2963409d1b4cdc60b00b36993fae695b2de2c5bebeafec6fdafc7b2c57094583')throw Error('frpc 文件校验失败')
  const identityData=identity()
  const {host,node,label,key}=identityData
  const url='https://'+host+'/'+key+'/'
  const proofs=new Map()
  const probe='/.well-known/acme-challenge/'+random(16)
  const value=random(22)
  proofs.set(probe,value)
  const challenge=challengeServer(proofs)
  const game=createServer({prefix:'/'+key,learningFile:require('./learning').defaultFile})
  let bundle=loadSecret('tls'),tunnel,closed=false,attempts=0,nextCert=0,verified=false
  if(bundle&&!new crypto.X509Certificate(bundle.cert).checkHost(host))bundle=null
  const monitor=health()
  let clients=0,epoch=0,checkTimer,checking=false,registered=false
  const front=tls.createServer({...(bundle||{}),minVersion:'TLSv1.2'},socket=>{
    clients++
    socket.once('close',()=>clients--)
    game.emit('connection',socket)
  })
  function scheduleCheck(ms){
    clearTimeout(checkTimer)
    if(!closed&&!checking)checkTimer=setTimeout(check,ms)
  }
  function note(line){
    console.log(line)
    fs.writeFileSync(p('status'),line)
  }
  const stop=()=>{
    closed=true
    if(tunnel)tunnel.kill()
    note('牌桌已关闭。再次启动会保留原有网址。')
    process.exit(0)
  }
  process.on('exit',()=>{if(tunnel)tunnel.kill()})
  process.once('SIGINT',stop);process.once('SIGTERM',stop)
  function connect(){
    if(closed)return
    const child=tunnel=spawn(exe,['-c',path.join(__dirname,'hk.toml')],{windowsHide:true,stdio:['ignore','pipe','pipe'],
      env:{...process.env,FY_HK_HOST:node,FY_HK_ID:id,FY_HK_SECRET:secret,FY_HK_LABEL:label}})
    let reason='香港节点未连接'
    const log=b=>{
      const line=b.toString()
      if(/invalid_client|invalid client|invalid secret|unauthorized|unauthorised|invalid credentials/i.test(line))reason='AFRP 账号验证失败，请检查 Client ID 和 Client Secret'
      else if(/already exists|already in use/i.test(line))reason='固定子域名正在使用，请检查是否重复启动'
      else if(/token|oidc/i.test(line)&&/error|failed|timeout/i.test(line))reason='AFRP 登录端点未响应或未通过验证'
      if(/lookup .*timeout/i.test(line))reason='香港节点域名解析超时'
      if(/start proxy success/i.test(line)&&line.includes(label+'-table')){
        registered=true;epoch++;monitor.reset()
        scheduleCheck(1500)
        attempts=0;verified=false
        note('香港转发已连接，正在验证固定入口…')
      }
    }
    child.stdout.on('data',log);child.stderr.on('data',log)
    child.on('error',()=>{reason='无法启动 frpc'})
    child.once('close',()=>{
      tunnel=null;verified=false;registered=false;epoch++;monitor.reset()
      if(closed)return
      const wait=reason.startsWith('AFRP 账号')?90:Math.min(25,3*2**Math.min(4,attempts++))
      note(reason+'，'+wait+' 秒后使用原地址重连。')
      setTimeout(connect,wait*1000)
    })
  }
  async function check(){
    if(checking||closed)return
    const cycle=epoch
    checking=true
    try{
      // 等待首次注册，避免 DNS 慢时把尚在登录的进程判为失效。
      if(!tunnel||!registered)return
      const expiry=bundle?Date.parse(new crypto.X509Certificate(bundle.cert).validTo):0
      if(expiry-Date.now()<21*day&&Date.now()>nextCert){
        const reply=await fetch('http://'+host+probe,{redirect:'error',signal:AbortSignal.timeout(35000)})
        if(!reply.ok||await reply.text()!==value||cycle!==epoch)throw Error('入口尚未指向本桌')
        nextCert=Date.now()+15*60000
        note('已验证香港入口，正在申请或续期 HTTPS 证书。')
        try{
          bundle=await issue(host,proofs)
          front.setSecureContext(bundle)
          note('证书就绪，正在验证手机访问。')
        }catch(err){
          note('证书签发失败，稍后重试。'+String(err.code||err.message).replaceAll(secret,'***').slice(0,180))
          if(expiry<Date.now())return
        }
      }
      if(!bundle)return
      await probeTable(host,key,bundle.cert)
      if(cycle!==epoch)return
      monitor.reset()
      if(!verified){
        const png=await qr.toBuffer(url,{width:640,margin:4,errorCorrectionLevel:'M'})
        fs.writeFileSync(output('阜阳麻将-香港固定入口.png'),png)
        fs.writeFileSync(p('url'),url)
        note('香港固定入口已验证，手机请扫「阜阳麻将-香港固定入口.png」。')
        verified=true
      }
    }catch(err){
      if(cycle!==epoch||closed)return
      const result=monitor.failure(err,clients)
      if(result==='restart'){
        note('香港节点连续三次未识别域名，正在重新注册同一入口。')
        tunnel?.kill()
      }else if(result==='missing'||result==='unverified'){
        verified=false
        note(result==='missing'?'香港节点暂未识别域名，正在重新检查。':'香港入口暂时无法确认，正在用相同网址重试。')
      }
    }finally{
      checking=false
      scheduleCheck(cycle!==epoch?1800:verified?45000:8000)
    }
  }
  game.listen(8795,local,()=>challenge.listen(8798,local,()=>front.listen(8799,local,()=>{
    note('本机牌桌已启动，正在连接香港节点。')
    connect();scheduleCheck(5000)
  })))
}
module.exports={run,identity,challengeServer}
