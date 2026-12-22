import { $,esc,send,icon,menu,closeMenu,toast } from './ui.js'

// The native view owns login and composition. No chat draft, user ID or
// credentials travel through the shell. Only a flag to recheck on startup persists.
export class HuyaAccount {
  constructor(settings,save,refreshPlayers,defaultRoom,waitForRoom=false) {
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
    $('#loginPage').onclick=()=>this.open('loginPage',this.target)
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
    // Let the first chat dock verify the shared profile itself. If metadata
    // is slow or no one is live, still verify with a separate page.
    if(waitForRoom && this.checking) this.deferProbe=setTimeout(()=>{
      this.deferProbe=null
      this.place()
    },750)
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
    const label=this.clearing?'正在退出':this.checking?'核对登录':this.signed?this.nickname||'已登录':'登录虎牙'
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
    // Check the shared Huya profile even when no room is live or chat is folded.
    const probe=!this.panel && this.checking &&
      (this.forceProbe||!this.current||this.hidden||!$('#chatDock').offsetWidth)
    if(this.deferProbe) {
      if(probe && !this.forceProbe && !this.hidden) return
      clearTimeout(this.deferProbe)
      this.deferProbe=null
    }
    const mode=this.panel||(probe?(this.checkRoom?'roomProbe':'probe'):'dock')
    const r=this.panel?this.target:probe?(this.checkRoom&&this.current||this.defaultRoom):this.current
    const box=$(this.panel?'#huyaPane':'#chatDock')
    if(this.clearing || !r || (!probe && (!box.offsetWidth || (!this.panel && this.hidden)))) {
      if(this.key) this.disconnect()
      return
    }
    const b=probe?{left:0,top:0,width:Math.min(1200,innerWidth),height:Math.min(600,innerHeight)}:box.getBoundingClientRect()
    const key=mode+'|'+r.id
    if(this.key!==key) {
      this.key=key
      this.dockReady=false
      this.retried=false
      clearTimeout(this.waiting)
      clearTimeout(this.expiry)
      $('#retryDock').hidden=true
      $('#chatDock span').textContent=probe?'正在核对账号…':'正在连接发言区…'
      this.loginVisible=false
      $('#huyaPane span').textContent=mode==='login'?'正在打开虎牙登录…':'正在打开虎牙官方页面…'
      this.waiting=setTimeout(()=>this.problem(mode==='dock'?'发言区暂未连接':'虎牙响应较慢，请重试'),mode==='login'||mode==='probe'?8000:mode==='dock'?10500:18000)
    }
    const payload=JSON.stringify({mode,room:r.id,
      x:Math.round(b.left),y:Math.round(b.top),w:Math.round(b.width),h:Math.round(b.height),
      width:innerWidth,height:innerHeight,light:document.documentElement?.dataset.theme==='light',
      hide:probe||document.body.classList.contains('announcing')||(!this.panel&&!$('#menu').hidden)})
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
    if(this.panel) this.open(this.panel,this.target)
    else this.place()
  }
  resync() {
    if(this.clearing || this.panel) return
    closeMenu()
    this.disconnect()
    this.checkRoom=false
    this.forceProbe=true
    this.checking=true
    this.paint()
    toast('正在同步虎牙账号…')
  }
  problem(text) {
    clearTimeout(this.waiting)
    if(this.key.startsWith('dock|') && !this.retried && !this.dockReady) {
      this.retry()
      this.retried=true
      $('#chatDock span').textContent='正在重新连接…'
      return
    }
    if(this.panel==='login' && !this.loginVisible) return this.open('loginPage',this.target)
    if(!this.panel && this.checking) {
      if(!this.checkRoom) {
        this.checkRoom=true
        this.forceProbe=true
        this.place()
        return
      }
      this.checking=false
      this.forceProbe=false
      this.paint()
      if(!this.signed) this.refreshPlayers('restart')
      toast('未能核对虎牙登录，可从账号菜单重新同步',4000)
      return
    }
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
    $('#loginOverlay').classList.toggle('quickLogin',mode==='login')
    $('#loginPage').hidden=mode!=='login'
    $('#officialHeading').textContent=mode==='login'||mode==='loginPage'?'登录虎牙':room.name+(mode==='watch'?' · 官方播放器':' · 虎牙互动')
    $('#portalHelp').textContent=mode==='login'?'用虎牙 App 扫码或按提示登录，成功后自动返回同屏。登录框未显示时，可选「原页登录」。':
      mode==='loginPage'?'在虎牙直播间内完成登录。未弹出登录框时，请点击网页右上角的「登录」。':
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
      '<button class="choice" id="accountPage">'+icon('CircleUserRound')+(this.signed?'打开虎牙互动页':'登录虎牙')+'</button>'+
      '<button class="choice" id="syncAccount">'+icon('RefreshCw')+'重新同步账号和画质</button>'+
      '<button class="choice" id="switchAccount">'+icon('ArrowLeftRight')+'切换账号</button>'+
      '<button class="choice" id="logout">'+icon('LogOut')+'退出本机登录</button>',()=>{
      $('#accountPage').onclick=()=>this.open(this.signed?'full':'login')
      $('#syncAccount').onclick=()=>this.resync()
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
    if(v.type!=='portal'||this.clearing||!this.key||this.key!==v.mode+'|'+v.room) return
    if(v.status==='error') return this.problem('无法加载虎牙页面，请重试')
    if(v.status==='signed') {
      clearTimeout(this.expiry)
      const wasSigned=this.signed
      const checking=this.checking
      this.signed=this.s.recheckLogin=true
      this.checking=false
      this.forceProbe=false
      this.nickname=v.nick||this.nickname
      if(!wasSigned) this.save()
      if(!wasSigned || checking) this.refreshPlayers(wasSigned?'resync':'restart')
      if(this.panel==='login' || this.panel==='loginPage') {
        this.close()
        toast('已登录虎牙，正在更新画质选项')
        return
      }
      if(v.composer || v.limited || this.panel || v.mode!=='dock') clearTimeout(this.waiting)
      if(v.mode==='dock') {
        if(v.composer || v.limited) {
          this.dockReady=true
          $('#retryDock').hidden=true
          $('#chatDock span').textContent=''
        } else if(this.dockReady) {
          this.dockReady=false
          $('#chatDock span').textContent='正在连接发言区…'
          this.waiting=setTimeout(()=>this.problem('发言区暂未连接'),10500)
        }
      }
      this.paint()
      if(wasSigned && checking) toast('已同步虎牙账号，正在更新画质选项')
      if(!this.panel && v.challenge) this.open('full')
      return
    }
    if(this.panel==='login') {
      if(v.opened) clearTimeout(this.waiting)
      else if(this.loginVisible) {
        $('#huyaPane span').textContent='正在核对登录状态…'
        this.waiting=setTimeout(()=>this.problem('登录框已关闭，请重试或选择「原页登录」'),6000)
      }
      this.loginVisible=!!v.opened
    } else if(this.panel || (this.checking && v.mode!=='dock' && v.status==='guest')) clearTimeout(this.waiting)
    if(v.status==='guest' && (this.signed || this.checking)) {
      clearTimeout(this.expiry)
      this.expiry=setTimeout(()=>{
        if(!this.signed && !this.checking) return
        this.signed=this.checking=this.s.recheckLogin=false
        this.nickname=''
        this.save()
        this.paint()
        this.refreshPlayers('restart')
        toast('虎牙登录已失效，请重新登录')
      },3200)
    }
  }
}
