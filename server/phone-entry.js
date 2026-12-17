// 检查动态入口时，忽略已过期的异步响应。
function monitor(check,onChange){
  let revision=0,url='',timer,available=false,failures=0
  function reset(){
    revision++
    url=''
    available=false
    failures=0
    clearTimeout(timer)
    onChange('')
  }
  function verify(next){
    if(next===url)return
    reset()
    url=next
    const version=revision
    async function poll(){
      let ok=false
      try{await check(next);ok=true}catch{}
      if(version!==revision)return
      failures=ok?0:failures+1
      if(ok&&!available){onChange(next);available=true}
      else if(!ok&&available&&failures>=2){onChange('');available=false}
      if(failures===1||failures%6===1)console.log('正在等待公网接口响应，暂时请勿分享旧码。')
      timer=setTimeout(poll,available?30000:9000)
    }
    poll()
  }
  return {reset,verify}
}
module.exports={monitor}
