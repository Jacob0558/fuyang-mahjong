// 只接收已执行的公开动作。按前期、中盘、全包阶段分开统计，万筒条共用同点数。
const phase=left=>left>50?0:left>14?1:2
const bucket=(tile,tail)=>tile===tail?10:tile>=27?9:tile%9
const row=()=>Array(11).fill(0)
const empty=()=>Array.from({length:3},()=>({out:row(),offers:row(),calls:row(),kongs:row()}))
const sum=a=>a.reduce((n,x)=>n+x,0)

// profiles 的电脑座位为 null。电脑打出一张牌可以给真人提供机会，电脑选择永不作真人标签。
// offers 包含所有他家公开弃牌，不能根据引擎私下询问谁能碰来判断机会。
function recorder(profiles){
  let point=null,caller=-1
  return function observe(seat,action,left,tail){
    const {kind}=action
    if(kind==='出牌'){
      const p=phase(left),i=bucket(action.tile,tail)
      point={seat,p,i}
      caller=-1
      for(let j=0;j<4;j++)if(profiles[j])
        profiles[j][p][j===seat?'out':'offers'][i]++
    }else if(point&&(kind==='碰'||kind==='明杠')&&seat!==point.seat){
      const {p,i}=point
      const counts=profiles[seat]?.[p]
      if(counts){
        counts.calls[i]++
        if(kind==='明杠')counts.kongs[i]++
      }
      caller=kind==='碰'?seat:-1
      if(caller<0)point=null
    }else if(kind==='补杠'||kind==='暗杠'){
      // 仅计碰后紧接一次杠，不看暗杠的牌面。
      if(point&&caller===seat&&profiles[seat])profiles[seat][point.p].kongs[point.i]++
      point=null
    }
  }
}
module.exports={phase,bucket,empty,recorder,sum}
