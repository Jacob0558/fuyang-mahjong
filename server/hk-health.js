const https=require('node:https')
const tls=require('node:tls')
const crypto=require('node:crypto')

// 一次 HTTPS 请求同时验证子域名、当前牌桌证书和房间接口。
function probeTable(host,key,cert,port=443){
  const fingerprint=new crypto.X509Certificate(cert).fingerprint256
  return new Promise((resolve,reject)=>{
    const req=https.request({
      host,port,servername:host,method:'POST',path:'/'+key+'/api',
      headers:{'Content-Type':'application/json'},agent:false,signal:AbortSignal.timeout(35000),
      checkServerIdentity(name,peer){
        return tls.checkServerIdentity(name,peer)||(fingerprint!==peer.fingerprint256?Error('入口证书不匹配'):undefined)
      }
    },res=>{
      let data=''
      res.setEncoding('utf8')
      res.on('error',reject)
      res.on('data',part=>{
        data+=part
        if(data.length>1024)res.destroy(Error('响应过大'))
      })
      res.on('end',()=>{
        try{
          if(res.statusCode===200&&JSON.parse(data).error==='房间不存在或已解散')return resolve()
        }catch{}
        reject(Error('牌桌未响应'))
      })
    })
    req.on('error',reject)
    req.end(JSON.stringify({op:'sync',code:'000000'}))
  })
}
function health(){
  let missing=0,failed=0
  return {
    reset(){missing=failed=0},
    failure(err,clients){
      failed++
      // 只对多次明确拒绝域名的情况重建转发。普通超时可能只是本机回测较慢。
      const refused=/UNRECOGNIZED_NAME/.test(err?.code||'')
      missing=refused?missing+1:0
      if(missing>=3&&clients===0){missing=0;return 'restart'}
      if(refused)return 'missing'
      return failed>=2?'unverified':'retry'
    }
  }
}
module.exports={probeTable,health}
