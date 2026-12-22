// One official player per visible room. Keep it alive across layout changes.
const origin='https://www.huya.com'
const covered=()=>document.body.classList.contains('interacting')||document.body.classList.contains('announcing')
let nextToken=0
function validTier(value) {
  return typeof value==='string' && value.length>0 && value.length<=24 && !/[<>\x00-\x1f]/.test(value)
}
function roomTiers(list) {
  if(!Array.isArray(list)) return []
  const items=new Map()
  for(const row of list.slice(0,16)) {
    if(!validTier(row?.label) || items.has(row.label)) continue
    const locked=row.locked!==false
    const hint=['需登录','需扫码','需虎牙权益'].includes(row.reason)?row.reason:'暂不可用'
    items.set(row.label,{label:row.label,locked,reason:locked?hint:''})
  }
  return Array.from(items.values())
}
export class LivePlayer {
  constructor(screen,room,hooks) {
    this.screen=screen
    this.room=room
    this.hooks=hooks
    this.state='idle'
    this.generation=0
    this.slowUntil=0
    this.failures=0
    this.fps=0
    this.manual='default'
    this.qualityOptions=[]
    this.paused=false
    this.data={}
    this.onMessage=e=>{
      if(!this.frame||e.origin!==origin||e.source!==this.frame.contentWindow || e.data?.kind!=='nn-video'||e.data.id!==this.room.id)return
      this.sample(e.data)
    }
    window.addEventListener('message',this.onMessage)
  }
  get rate() {
    const {quality,count,large}=this.hooks.config()
    const mode=this.manual==='default'?quality:this.manual
    if(typeof mode==='string' && mode.startsWith('huya:')) return mode.slice(5)
    if(mode==='auto') return Date.now()<this.slowUntil?'流畅':large||count<=2?'超清':'流畅'
    return mode==='high'?'超清':'流畅'
  }
  status(state,force=false) {
    if(this.dead||(!force&&this.state===state)) return
    this.state=state
    this.hooks.changed(this)
  }
  audio(on,volume) {
    this.audible=on && volume>0
    this.volume=volume/100
    this.configure()
  }
  configure() {
    if(!this.nativeToken && !this.frame) return
    const config={kind:'nn-set',id:this.room.id,on:!!this.audible,volume:this.volume,
      quality:this.rate,exact:this.manual.startsWith('huya:'),backup:this.hooks.backup(this.room.id)}
    if(this.nativeToken) {
      config.token=this.nativeToken
      config.ui=this.hooks.overlay(this)
      this.hooks.send('nativeSet|'+this.room.id+'|'+JSON.stringify(config))
    } else this.frame.contentWindow?.postMessage(config,origin)
  }
  update(room,delay=0,force=false) {
    if(this.dead) return
    const changed=this.room.liveId!==room.liveId || this.room.state!==room.state
    this.room=room
    if(room.state!=='ON'||room.locked) {
      this.stop()
      this.status(room.locked?'locked':room.state==='REPLAY'?'replay':room.state==='OFF'?'off':
        room.state==='WAIT'&&!room.stale?'loading':'unknown')
      return
    }
    if(this.paused) {this.status('paused');return}
    if(!changed && !force && (this.nativeToken||this.frame||this.timer||this.state==='refreshing')) {
      this.configure();return
    }
    this.stop()
    this.status('loading',changed)
    this.timer=setTimeout(()=>this.connect(),delay)
  }
  connect() {
    if(this.dead||this.paused) return
    this.timer=null
    this.data={}
    this.fps=0
    this.started=this.last=Date.now()
    this.liveSince=0
    this.greeted=false
    this.black=0
    this.slow=0
    if(this.hooks.config().direct) {
      this.nativeToken=++nextToken
      this.hooks.send('nativeOpen|'+this.room.id+'|'+this.nativeToken)
      this.hooks.layout()
      this.configure()
    } else this.connectFrame()
    this.watcher=setInterval(()=>{
      if(document.hidden||this.screen.getClientRects().length===0||
        (this.nativeToken&&covered())) { this.last=Date.now();return }
      const lag=Date.now()-this.last
      if(this.liveSince && lag>4700) this.status('buffer')
      if(lag>(this.liveSince?14000:this.greeted?30000:17500)) this.retry()
    },2100)
  }
  connectFrame() {
    const f=this.frame=document.createElement('iframe')
    f.sandbox='allow-same-origin allow-scripts allow-presentation'
    f.allow='autoplay; fullscreen'
    f.referrerPolicy='no-referrer'
    f.tabIndex=-1
    f.name='nn-room-'+this.room.id
    f.title=this.room.name+' · 虎牙直播'
    f.onload=()=>{
      if(this.frame!==f) return
      this.configure()
      if(!this.greeted) this.noPage=setTimeout(()=>{
        if(this.frame===f&&!this.greeted) this.retry()
      },1700)
    }
    f.src=origin+'/'+this.room.id
    this.screen.prepend(f)
  }
  sample(d) {
    this.greeted=true
    if(d.stage==='ready') {this.configure();return}
    if(d.stage==='messages') {this.hooks.fallback(this.room,d.items);return}
    if(!['live','intro'].includes(d.stage)||!Number.isFinite(d.time)||!Number.isFinite(d.frames))return
    const now=Date.now(),prev=this.data
    this.data=d
    const old=this.currentRate?.label
    const tiers=d.stage==='live'?roomTiers(d.qualityOptions):[]
    const tiersChanged=JSON.stringify(tiers)!==JSON.stringify(this.qualityOptions)
    this.qualityOptions=tiers
    if(validTier(d.qualityError) && this.manual==='huya:'+d.qualityError) {
      this.manual='default'
      this.configure()
      this.hooks.qualityNotice?.('虎牙未切换到该档位，已恢复跟随全局画质')
    }
    this.currentRate={label:d.stage==='live' && validTier(d.quality)?d.quality:this.rate}
    if(tiersChanged || old!==this.currentRate.label) this.hooks.tiersChanged?.(this)
    const diff=d.frames-(prev.frames||0)
    const elapsed=d.time-(prev.time||0)
    if(elapsed>.5 && diff>0) {
      const fps=Math.min(240,Math.max(0,(diff-Math.max(0,d.drops-(prev.drops||0)))/elapsed))
      this.fps=this.fps ? this.fps*.6 + fps*.4 : fps
    } else if(elapsed<0) this.fps=0
    if(!d.paused && d.width>0 && (diff>0 || d.time!==prev.time)) {
      this.last=now
      if(d.stage==='live') {
        if(!this.liveSince) this.liveSince=now
        if(now-this.liveSince>10000) this.failures=0
        this.status('playing',old!==this.currentRate.label)
      } else this.status('intro')
    }
    if(d.stage==='live' && !document.hidden && diff>10 && this.screen.getClientRects().length &&
        !(this.nativeToken&&covered())) {
      this.black=(d.drops-(prev.drops||0))>=diff-1?this.black+1:0
      if(this.black>=7) return this.retry()
    }
    if(now-this.liveSince>5000 && d.stage==='live' && !document.hidden && diff>12 && d.quality==='超清') {
      this.slow=(d.drops-prev.drops)/diff>.14 ? this.slow+1:0
      if(this.slow>=5) {
        this.slowUntil=now+180000;this.slow=0;this.configure()
      }
    }
  }
  stop() {
    ++this.generation
    clearTimeout(this.timer);clearTimeout(this.noPage);clearInterval(this.watcher)
    this.timer=null
    if(this.nativeToken) {
      this.hooks.send('nativeClose|'+this.room.id+'|'+this.nativeToken)
      this.nativeToken=0
      this.hooks.layout()
    }
    this.frame?.remove()
    this.frame=null
    this.currentRate=null
    this.qualityOptions=[]
    this.data={}
    this.fps=0
  }
  pause(value,delay=0) {
    this.paused=value
    if(value) {this.stop();this.status('paused')}
    else this.update(this.room,delay,true)
  }
  async reload(delay=0) {
    this.stop()
    this.paused=false
    this.status('refreshing')
    const token=this.generation
    const r=await this.hooks.refresh(this.room.id)
    if(token===this.generation && !this.dead) this.update(r,delay,true)
  }
  retry() {
    this.stop()
    this.slowUntil=Date.now()+150000
    this.status('retry')
    this.timer=setTimeout(()=>this.reload(),Math.min(60000,2400*2**this.failures++)+Math.random()*500)
  }
  destroy() {this.dead=true;this.stop();window.removeEventListener('message',this.onMessage)}
}
