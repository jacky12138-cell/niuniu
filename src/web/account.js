import { $,esc,send,icon,menu,closeMenu,toast } from './ui.js'

// The native view owns login and composition. No chat draft, user ID or
// credentials travel through the shell. Only a flag to recheck on startup persists.
export class HuyaAccount {
  constructor(settings,save,refreshPlayers,defaultRoom) {
    this.s=settings
    this.save=save
    this.refreshPlayers=refreshPlayers
    this.defaultRoom=defaultRoom
    this.checking=!!settings.recheckLogin
    this.signed=false
    this.nickname=''
    this.current=null
    this.panel=''
    this.key=''
    this.placement=''
    $('#account').onclick=()=>this.actions()
    $('#startChat').onclick=()=>this.open(this.signed?'full':'login')
    $('#official').onclick=()=>this.open('full')
    $('#refreshPortal').onclick=$('#retryDock').onclick=()=>this.retry()
    $('#closePortal').onclick=()=>this.close()
    const reposition=()=>this.place()
    const observer=new ResizeObserver(reposition)
    for(const el of [$('#chatDock'),$('#huyaPane'),document.body]) observer.observe(el)
    new MutationObserver(reposition).observe($('#menu'),{attributes:true,attributeFilter:['hidden']})
    const width=matchMedia('(max-width:1799px)')
    const adapt=()=>$(width.matches?'#restoreRight':'.utilities').before($('#account'))
    width.onchange=adapt
    adapt()
    this.paint()
  }
  update(room,hidden,paused) {
    this.current=room
    this.hidden=hidden
    this.paused=paused
    this.paint()
  }
  paint() {
    const r=this.current
    const button=$('#account')
    const label=this.clearing?'正在退出':this.signed?this.nickname||'已登录':this.checking?'核对登录':'登录虎牙'
    button.querySelector('span').textContent=label
    button.title=this.signed?label+' · 虎牙账号管理':this.checking?'正在确认登录状态':'登录自己的虎牙账号'
    button.classList.toggle('signed',this.signed)
    button.disabled=!!this.clearing
    $('#toRoom strong').textContent=r?.name||'请选择主播'
    $('#toRoom strong').title=r?r.name+' · '+r.number:''
    const enabled=r?.state==='ON' && !r.locked && !this.paused
    const docked=enabled && (this.signed || this.checking) && !this.clearing
    const cta=$('#startChat')
    cta.hidden=!!docked
    cta.disabled=!r || !!this.clearing || (this.signed&&!enabled)
    cta.querySelector('span').textContent=this.clearing?'正在退出':!r?'请选择主播':
      !this.signed?'登录虎牙发弹幕':this.paused?'画面已暂停':r.locked?'房间受限':'主播暂未开播'
    $('#chatDock').hidden=!docked
    this.place()
  }
  place() {
    const mode=this.panel||'dock'
    const r=this.panel?this.target:this.current
    const box=$(this.panel?'#huyaPane':'#chatDock')
    if(this.clearing || !r || !box.offsetWidth || (!this.panel && this.hidden)) {
      if(this.key) this.disconnect()
      return
    }
    const b=box.getBoundingClientRect()
    const key=mode+'|'+r.id
    if(this.key!==key) {
      this.key=key
      clearTimeout(this.waiting)
      clearTimeout(this.expiry)
      $('#retryDock').hidden=true
      $('#chatDock span').textContent='正在连接虎牙…'
      $('#huyaPane span').textContent='正在打开虎牙官方页面…'
      this.waiting=setTimeout(()=>this.problem('虎牙响应较慢，请重试或展开互动'),18000)
    }
    const payload=JSON.stringify({mode,room:r.id,
      x:Math.round(b.left),y:Math.round(b.top),w:Math.round(b.width),h:Math.round(b.height),
      width:innerWidth,height:innerHeight,hide:!this.panel&&!$('#menu').hidden})
    if(this.placement===payload) return
    this.placement=payload
    send('portal|'+payload)
  }
  disconnect() {
    this.key=this.placement=''
    clearTimeout(this.waiting)
    clearTimeout(this.expiry)
    send('portal|close')
  }
  retry() {
    this.disconnect()
    this.place()
  }
  problem(text) {
    clearTimeout(this.waiting)
    $('#huyaPane span').textContent=text
    $('#retryDock').hidden=false
    $('#chatDock span').textContent=text
    if(this.panel) $('#portalHelp').textContent=text
  }
  open(mode='login',room=this.current||this.defaultRoom) {
    if(this.clearing || !room) return
    closeMenu()
    this.panel=mode
    this.target=room
    $('#loginOverlay').hidden=false
    $('#officialHeading').textContent=mode==='login'?'登录虎牙':room.name+(mode==='watch'?' · 官方播放器':' · 虎牙互动')
    $('#portalHelp').textContent=mode==='login'?'使用虎牙 App 扫码或按网页提示登录。未弹出登录框时，请点击网页右上角的「登录」。':
      mode==='watch'?'在虎牙播放器中选择当前账号可用的画质。此处的选择只用于原页，返回后恢复同屏播放。':
      '这是虎牙官方直播间，互动对象为 '+room.name+'。完成后点「返回同屏」。'
    $('main').inert=true
    document.body.classList.add('interacting')
    $('#closePortal').focus()
    this.place()
  }
  close() {
    this.panel=''
    this.target=null
    $('#loginOverlay').hidden=true
    $('main').inert=false
    document.body.classList.remove('interacting')
    this.paint()
  }
  actions() {
    if(!this.signed && !this.checking && !this.s.recheckLogin) return this.open()
    menu($('#account'),'<div class="menuHead">'+esc(this.nickname||'虎牙账号')+'</div>'+
      '<div class="tip">登录状态保留在本机。共用电脑时，请在离开前退出。</div>'+
      '<button class="choice" id="accountPage">'+icon('CircleUserRound')+'打开虎牙互动页</button>'+
      '<button class="choice" id="switchAccount">'+icon('ArrowLeftRight')+'切换账号</button>'+
      '<button class="choice" id="logout">'+icon('LogOut')+'退出本机登录</button>',()=>{
      $('#accountPage').onclick=()=>this.open(this.signed?'full':'login')
      $('#switchAccount').onclick=()=>this.signOut(true)
      $('#logout').onclick=()=>this.signOut(false)
    },238)
  }
  signOut(switching) {
    closeMenu()
    this.switching=switching
    this.clearing=true
    this.paint()
    this.refreshPlayers('stop')
    send('signout')
  }
  receive(v) {
    if(v.type==='signedOut' && this.clearing) {
      this.clearing=false
      if(v.ok) {
        this.signed=this.checking=this.s.recheckLogin=false
        this.nickname=''
      }
      this.save()
      this.refreshPlayers('restart')
      this.paint()
      if(!v.ok) toast('未能清除本机登录，请重试',4000)
      else if(this.switching) this.open()
      else toast('已退出本机的虎牙账号')
      return
    }
    if(v.type!=='portal'||this.clearing||!this.key||this.key!==(this.panel||'dock')+'|'+v.room) return
    if(v.status==='error') return this.problem('无法加载虎牙页面，请重试')
    if(v.mode!==(this.panel||'dock')) return
    if(v.status==='signed') {
      clearTimeout(this.expiry)
      const wasSigned=this.signed
      this.signed=this.s.recheckLogin=true
      this.checking=false
      this.nickname=v.nick||this.nickname
      if(!wasSigned) {
        this.save()
        this.refreshPlayers('restart')
      }
      if(this.panel==='login') {
        this.close()
        toast('已登录虎牙，正在更新画质选项')
        return
      }
      if(v.composer || this.panel) clearTimeout(this.waiting)
      this.paint()
      if(!this.panel && v.challenge) this.open('full')
    } else if(v.status==='guest') {
      if(this.panel) clearTimeout(this.waiting)
      clearTimeout(this.expiry)
      this.expiry=setTimeout(()=>{
        if(!this.signed && !this.checking) return
        const refresh=this.signed
        this.signed=this.checking=this.s.recheckLogin=false
        this.nickname=''
        this.save()
        this.paint()
        if(refresh) this.refreshPlayers('restart')
        toast('虎牙登录已失效，请重新登录')
      },3200)
    }
  }
}
