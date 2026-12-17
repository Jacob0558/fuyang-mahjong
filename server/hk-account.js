const fs=require('node:fs')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const http=require('node:http')
const file=path.join(__dirname,'.hk-account')
const origin='http://127.0.0.1:8797'
function crypt(buf,action){
  const shell=path.join(process.env.WINDIR,'System32/WindowsPowerShell/v1.0/powershell.exe')
  const script=`$ErrorActionPreference="Stop";Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());$out=[Security.Cryptography.ProtectedData]::${action}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Out.Write([Convert]::ToBase64String($out))`
  const result=spawnSync(shell,['-NoProfile','-NonInteractive','-Command',script],{input:buf.toString('base64'),windowsHide:true,timeout:12000})
  if(result.status!==0||!result.stdout.length)throw Error('Windows 无法保护或读取凭据。请确认使用原 Windows 账户。')
  return Buffer.from(result.stdout.toString(),'base64')
}
function read(){
  if(!fs.existsSync(file))return null
  return JSON.parse(crypt(fs.readFileSync(file),'Unprotect'))
}
function setup(onSaved,listenPort=8797,target=file){
  const token=randomBytes(24).toString('hex')
  const srv=http.createServer((req,res)=>{
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
    const send=body=>res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>阜阳麻将 · 香港入口</title><style>body{background:#06332f;color:#f9f5df;margin:0;font:17px/1.7 'Microsoft Yahei',sans-serif}main{max-width:505px;padding:32px;margin:4vh auto}h1{color:#ffdb92;font-size:30px}small{color:#b2d5c8}a{color:#ffe199}input,button{font:inherit;padding:10px;width:100%;box-sizing:border-box;border-radius:8px;border:0;margin:6px 0 18px}button{background:#ffda91;color:#3a2b13;font-weight:700;cursor:pointer}</style><main><h1>阜阳麻将 · 香港入口</h1>${body}</main></html>`)
    if(req.headers.host!=='127.0.0.1:'+listenPort){res.writeHead(403);return res.end()}
    if(req.url!=='/'&&req.url!=='/?v=2'){res.writeHead(404);return res.end()}
    if(req.method==='GET')return send(`<p><a target="_blank" rel="noopener" href="https://www.afrp.net/register.php">注册 AFRP</a>　<a target="_blank" rel="noopener" href="https://www.afrp.net/login.php">登录已有账号</a></p><p>完成邮箱验证后，在这里填入 AFRP 提供的 OIDC 连接凭据。请勿填写邮箱密码或网站登录密码。</p><form method="post" action="/" autocomplete="off"><input type="hidden" name="token" value="${token}"><label>用户名（Client ID）<input name="id" required maxlength="32" pattern="[A-Za-z0-9_]{3,32}"></label><label>Client Secret<input name="secret" type="password" autocomplete="new-password" required maxlength="256"></label><button>加密保存并启动牌桌</button></form><small>仅本机可访问。凭据由 Windows 当前账户加密保存，供官方 frpc 登录使用。只转发本机麻将服务。</small>`)
    // Some WebViews omit Origin on a form POST. Require the random page nonce
    // in all cases, keep exact Host checks, and reject cross-site requests.
    const originHeader=req.headers.origin
    if(req.method!=='POST'||(originHeader&&originHeader!=='null'&&originHeader!=='http://127.0.0.1:'+listenPort)||req.headers['sec-fetch-site']==='cross-site'){
      return send('请从本机设置页打开表单。<a href="/">重新打开</a>')
    }
    let body=''
    req.on('data',b=>{body+=b;if(body.length>2048)req.destroy()})
    req.on('end',()=>{
      const values=new URLSearchParams(body),id=(values.get('id')||'').trim(),secret=(values.get('secret')||'').trim()
      if(values.get('token')!==token)return send('页面已过期，请<a href="/">重新进入设置</a>。')
      if(!/^[A-Za-z0-9_]{3,32}$/.test(id)||!/^[-A-Za-z0-9._~+/=:]{8,256}$/.test(secret))return send('格式不正确，请返回重新填写。')
      try{
        const bytes=crypt(Buffer.from(JSON.stringify({id,secret})),'Protect')
        fs.writeFileSync(target+'.tmp',bytes,{mode:0o600})
        fs.renameSync(target+'.tmp',target)
      }catch{return send('凭据未能加密保存，请关闭页面后重试。')}
      res.once('finish',()=>{srv.close();onSaved({id,secret})})
      send('已加密保存。正在连接香港节点，等待公网验证后再分享二维码。')
    })
  })
  srv.listen(listenPort,'127.0.0.1',()=>console.log('请在本机浏览器打开 '+origin+' 填写 AFRP 连接凭据。'))
  return srv
}
module.exports={read,setup,crypt}
