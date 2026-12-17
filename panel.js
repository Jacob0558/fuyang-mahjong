// 直接旋转绘图坐标，避免 iOS 将旋转后的宽画布按原布局裁剪。
function installScreen(canvas,ctx,env){
  const el=id=>document.getElementById(id)
  const overlay=el('overlay'),draft=el('draft'),list=el('messages'),send=el('submitMsg')
  const viewport=window.visualViewport
  let portrait,frame,current,composer=false,previous='',chatDraft='',draftRoom=''
  function layout(){
    const inset=getComputedStyle(el('insets'))
    const [top,right,bottom,left]=['Top','Right','Bottom','Left'].map(k=>parseFloat(inset['padding'+k])||0)
    const w=Math.max(1,Math.min(innerWidth,viewport?.width||innerWidth)-left-right)
    const h=Math.max(1,Math.min(innerHeight,viewport?.height||innerHeight)-top-bottom)
    const x=(viewport?.pageLeft||0)+left,y=(viewport?.pageTop||0)+top
    const rotated=h>w
    const scale=Math.min((rotated?h:w)/960,(rotated?w:h)/450)
    const width=(rotated?450:960)*scale,height=(rotated?960:450)*scale
    Object.assign(canvas.style,{width:width+'px',height:height+'px',left:(x+(w-width)/2)+'px',top:(y+(h-height)/2)+'px'})
    if(rotated!==portrait){
      portrait=rotated
      canvas.width=rotated?900:1920
      canvas.height=rotated?1920:900
      if(rotated)ctx.setTransform(0,2,-2,0,900,0)
      else ctx.setTransform(2,0,0,2,0,0)
      env.redraw?.()
    }
    Object.assign(overlay.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',padding:h<220?'2px':'10px'})
    overlay.classList.toggle('short',h<240)
    overlay.classList.toggle('narrow',w<500)
  }
  function resize(){
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(layout)
  }
  function settle(){resize();setTimeout(resize,150);setTimeout(resize,480)}
  for(const name of ['pageshow','orientationchange','resize','focusin','focusout'])window.addEventListener(name,settle)
  if(viewport)for(const name of ['resize','scroll'])viewport.addEventListener(name,resize)
  document.addEventListener('visibilitychange',settle)
  layout()
  env.getName=()=>localStorage.getItem('fy-name')||''
  env.setName=value=>localStorage.setItem('fy-name',value)
  env.updatePanel=model=>{
    if(current?.mode!=='chat')return
    el('turn').textContent=model.turn
    const last=model.items[model.items.length-1]?.id||0
    if(previous===last)return
    const follow=!previous||list.scrollHeight-list.scrollTop-list.clientHeight<55||model.items[model.items.length-1]?.mine
    previous=last
    list.textContent=''
    for(const m of model.items){
      const row=document.createElement('div'),who=document.createElement('small'),p=document.createElement('p')
      row.className='line'+(m.mine?' mine':'')
      who.textContent=m.wind+'家 · '+m.name+(m.mine?'（我）':'')
      p.textContent=m.text
      row.append(who,p);list.appendChild(row)
    }
    if(follow)list.scrollTop=list.scrollHeight
  }
  env.panel=(mode,model,submit,close,switchTo)=>{
    const chat=mode==='chat'
    if(current?.mode==='chat')chatDraft=draft.value
    if(model.code!==draftRoom){chatDraft='';draftRoom=model.code}
    current={mode,submit,close,switchTo}
    overlay.hidden=false
    overlay.classList.toggle('rename',!chat)
    el('heading').textContent=chat?'牌桌聊天':'我的昵称'
    el('turn').textContent=chat?model.turn:''
    el('editName').hidden=list.hidden=el('emoji').hidden=!chat
    el('back').textContent=chat?'收起':'取消'
    el('issue').textContent=''
    draft.placeholder=chat?'说点什么…':'输入昵称，最多 8 个字'
    draft.maxLength=chat?600:80
    draft.value=chat?chatDraft:model.name
    send.textContent=chat?'发送':'保存'
    send.disabled=false
    previous=''
    layout()
    env.updatePanel(model)
    if(!chat){draft.focus();draft.select()}
  }
  env.closePanel=()=>{
    if(current?.mode==='chat')chatDraft=draft.value
    current=null;composer=false
    draft.blur();overlay.hidden=true
    list.textContent='';draft.value=''
    window.scrollTo(0,0);settle()
  }
  el('back').onclick=()=>current?.close()
  overlay.onclick=e=>{if(e.target===overlay)current?.close()}
  el('editName').onclick=()=>current?.switchTo('rename')
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!composer)current?.close()})
  draft.oncompositionstart=()=>{composer=true}
  draft.oncompositionend=()=>{composer=false}
  draft.onkeydown=e=>{if(e.key==='Enter'&&(e.isComposing||composer||e.keyCode===229))e.preventDefault()}
  for(const emoji of ['😄','😂','😅','👍','👏','🤝','🀄','🎉']){
    const b=document.createElement('button')
    b.textContent=emoji
    b.onmousedown=e=>e.preventDefault()
    b.onclick=()=>draft.setRangeText(emoji,draft.selectionStart,draft.selectionEnd,'end')
    el('emoji').appendChild(b)
  }
  el('composer').onsubmit=async e=>{
    e.preventDefault()
    const job=current,value=draft.value
    if(!job||composer||send.disabled)return
    send.disabled=true
    const error=await job.submit(value)
    if(current!==job)return
    send.disabled=false
    el('issue').textContent=error||''
    if(error)return
    if(job.mode==='rename')job.close()
    else if(draft.value===value)draft.value=''
  }
  return ()=>portrait
}
