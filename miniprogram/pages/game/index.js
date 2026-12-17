const {createUI}=require('../../ui')
const {api}=require('../../config')
const key='fy-room-1'
Page({
  data:{mode:'',draft:'',items:[],turn:'',issue:'',posting:false,icons:['😄','😂','😅','👍','👏','🤝','🀄','🎉']},
  textInput(e){this.input=e.detail.value},
  emoji(e){this.input=(this.input||'')+e.currentTarget.dataset.symbol;this.setData({draft:this.input})},
  hideDialog(){this.dialog?.close()},
  rename(){this.dialog?.switchTo('rename')},
  async postText(e){
    const job=this.dialog
    if(!job||this.data.posting)return
    const value=e.detail.value??this.input
    this.setData({posting:true})
    const error=await job.submit(value)
    if(this.dialog!==job)return
    this.setData({issue:error||'',posting:false})
    if(error)return
    if(job.mode==='rename')job.close()
    else if(this.input===value){this.input='';this.setData({draft:''})}
  },
  onLoad(options) {this.code=/^\d{6}$/.test(options.code||'')?options.code:''},
  onReady() {
    this.createSelectorQuery().select('#board').fields({node:true,size:true}).exec(res=>{
      this.canvas=res[0].node
      const clips={}
      let speech
      const env=this.env={
        getName:()=>wx.getStorageSync('fy-name'),
        setName:v=>wx.setStorageSync('fy-name',v),
        panel:(mode,model,submit,close,switchTo)=>{
          this.dialog={mode,submit,close,switchTo}
          this.input=mode==='chat'?'':model.name
          this.marker=null
          this.setData({mode,draft:this.input,issue:'',posting:false})
          env.updatePanel(model)
        },
        updatePanel:model=>{
          if(this.dialog?.mode!=='chat')return
          const last=model.items[model.items.length-1]?.id||0
          if(this.marker!==last){
            this.marker=last
            this.setData({items:model.items,anchor:'msg'+last,turn:model.turn})
          }else if(model.turn!==this.data.turn)this.setData({turn:model.turn})
        },
        closePanel:()=>{
          if(!this.dialog)return
          this.dialog=null;this.setData({mode:'',draft:'',items:[],turn:''})
        },
        frame:this.canvas.requestAnimationFrame?fn=>this.canvas.requestAnimationFrame(fn):null,
        cancelFrame:this.canvas.cancelAnimationFrame?id=>this.canvas.cancelAnimationFrame(id):null,
        audioContext:wx.createWebAudioContext?()=>wx.createWebAudioContext():null,
        getMusicOff:()=>wx.getStorageSync('fy-music-off')===true,
        setMusicOff:m=>wx.setStorageSync('fy-music-off',m),
        getMuted:()=>wx.getStorageSync('fy-muted')===true,
        setMuted:m=>wx.setStorageSync('fy-muted',m),
        getQuiet:()=>wx.getStorageSync('fy-quiet')===true,
        setQuiet:q=>wx.setStorageSync('fy-quiet',q),
        playVoice:id=>{
          const clip=speech=wx.createInnerAudioContext()
          clip.onError(()=>{if(clip===speech){this.env.stopVoice();this.env.voiceError()}})
          clip.onEnded(()=>{if(clip===speech)this.env.stopVoice()})
          clip.src='/assets/voice/'+id+'.mp3'
          clip.play()
        },
        stopVoice:()=>{
          if(speech){speech.destroy();speech=null}
        },
        playClip:id=>{
          if(!clips[id]){
            const clip=clips[id]=wx.createInnerAudioContext()
            clip.src='/assets/'+id+'.wav'
            clip.volume=.8
          }
          const clip=clips[id]
          if(!clip.paused)clip.stop()
          clip.play()
        },
        stopClips:()=>Object.keys(clips).forEach(id=>clips[id].destroy()),
        ctx:this.canvas.getContext('2d'),code:this.code,
        load:()=>wx.getStorageSync(key)||null,
        save:value=>value?wx.setStorageSync(key,value):wx.removeStorageSync(key),
        copy:data=>wx.setClipboardData({data}),
        request:data=>new Promise((resolve,reject)=>wx.request({
          url:api,method:'POST',timeout:5500,data,header:{'content-type':'application/json'},
          success:r=>r.statusCode===200&&r.data&&typeof r.data==='object'?resolve(r.data):reject(Error('网络错误')),
          fail:reject
        }))
      }
      this.ui=createUI(env)
      this.resize(res[0])
      for(const file of ['tiles.png','lake.jpg','title.png']) {
        const img=this.canvas.createImage()
        img.onload=()=>{env[file.split('.')[0]]=img;this.ui.render()}
        let retries=0
        img.onerror=()=>{if(file==='tiles.png'&&retries++<2)setTimeout(()=>{img.src='/assets/'+file},300*retries)}
        img.src='/assets/'+file
      }
    })
  },
  resize({width,height}) {
    const info=wx.getWindowInfo?wx.getWindowInfo():wx.getSystemInfoSync()
    const dpr=Math.min(3,info.pixelRatio||2)
    const rotate=height>width
    const w=rotate?height:width,h=rotate?width:height
    const scale=Math.min(w/960,h/450)
    const x=(w-960*scale)/2,y=(h-450*scale)/2
    this.layout={x,y,scale,rotate,width}
    this.canvas.width=Math.round(width*dpr)
    this.canvas.height=Math.round(height*dpr)
    if(rotate) this.env.ctx.setTransform(0,scale*dpr,-scale*dpr,0,(width-y)*dpr,x*dpr)
    else this.env.ctx.setTransform(scale*dpr,0,0,scale*dpr,x*dpr,y*dpr)
    this.ui.render()
  },
  onResize() {
    if(this.ui) this.createSelectorQuery().select('#board').boundingClientRect(r=>{if(r)this.resize(r)}).exec()
  },
  onTap(e) {
    if(!this.layout||this.dialog) return
    const {x,y,scale,rotate,width}=this.layout,t=e.changedTouches[0]
    const tx=t.x==null?t.clientX:t.x,ty=t.y==null?t.clientY:t.y
    this.ui.tap(((rotate?ty:tx)-x)/scale,((rotate?width-tx:ty)-y)/scale)
  },
  onShareAppMessage() {
    const code=this.ui&&this.ui.share()
    return {title:code?'一起来打阜阳麻将 · 房号 '+code:'阜阳麻将',path:'/pages/game/index'+(code?'?code='+code:'')}
  },
  onHide(){if(this.ui)this.ui.hide()},
  onShow(){if(this.ui)this.ui.show()},
  onUnload(){if(this.ui)this.ui.close()}
})
