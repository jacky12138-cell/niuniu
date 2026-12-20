import { $,esc,send,icon,avatar,shortName,menu,closeMenu,setIcon,toast } from './ui.js'
import { GuestChat } from './chat.js'

const tint=['#b8a4fa','#84c9ff','#f5ac91','#82dac4','#ed9fbd','#98b2fd','#dcc07c','#85d7e6','#d8a4ee','#e8c787','#a1dc99']
const h=s=>Array.from(s).reduce((v,c)=>(v*31+c.codePointAt(0))>>>0,0)
const nameColor=user=>tint[h(user)%tint.length]
const sourceColor=r=>tint[r.index%tint.length]
const labelText=t=>t.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g,k=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&nbsp;':' '})[k])
const feed=$('#messages')
export class Messages {
  constructor(settings,save,focus,notify) {
    this.settings=settings
    this.save=save
    this.focus=focus
    this.notify=notify
    this.pool=new Map()
    this.connections=new Map()
    this.backupAt=new Map()
    this.history=[]
    this.batch=[]
    this.paused=false
    this.dedup=new Map()
    this.channels=[]
    this.blocked()
    $('#current').onclick=()=>this.mode(false)
    $('#merged').onclick=()=>this.mode(true)
    $('#hold').onclick=()=>this.hold(!this.paused)
    $('#jump').onclick=()=>this.hold(false)
    $('#clear').onclick=()=>{
      this.history=[];this.batch=[];this.dedup.clear()
      this.hold(false);toast('已清空弹幕')
    }
    $('#official').onclick=()=>{ if(this.main) send('open|'+this.main.id) }
    $('#filter').onclick=()=>this.openFilter()
    feed.onwheel=e=>{if(e.deltaY<0 && feed.scrollHeight>feed.clientHeight) this.hold(true)}
    feed.onscroll=()=>{
      if(!this.paused && feed.scrollHeight-feed.scrollTop-feed.clientHeight>45 && !this.rendering)
        this.hold(true)
    }
    feed.onclick=e=>{
      const id=e.target.closest('[data-room]')?.dataset.room
      if(id) this.focus(id)
    }
    new ResizeObserver(()=>{if(!this.paused) feed.scrollTop=feed.scrollHeight}).observe(feed)
    setInterval(()=>this.flush(),230)
  }
  blocked() {
    this.blacklist=this.settings.keywords.toLowerCase().split(/[\s,，]+/).filter(Boolean)
    feed.style.fontSize=this.settings.textSize+'px'
    $('#filter').classList.toggle('active',Boolean(this.blacklist.length || this.settings.fold))
  }
  mode(merge) {
    this.settings.merge=merge
    this.save()
    this.showSource()
    this.status()
    this.hold(false)
  }
  hold(value) {
    this.paused=value
    $('#jump').classList.toggle('visible',value)
    setIcon($('#hold'),value?'Play':'Pause',value?'继续滚动':'暂停滚动')
    $('#hold').classList.toggle('active',value)
    if(!value) this.draw()
  }
  openFilter() {
    menu($('#filter'),'<div class="menuHead">弹幕设置</div>'+
      '<div class="setting">字号<div id="sizes" class="pills">'+[13,15,17].map((v,i)=>'<button value="'+v+'" class="'+(this.settings.textSize===v?'active':'')+'">'+'小中大'[i]+'</button>').join('')+'</div></div>'+
      '<label class="setting">过滤短时间重复内容<input id="fold" type="checkbox" '+(this.settings.fold?'checked':'')+'></label>'+
      '<label class="setting">显示时间<input id="times" type="checkbox" '+(this.settings.times?'checked':'')+'></label>'+
      '<label class="setting column">屏蔽词<textarea placeholder="多个词用空格分隔" rows="3" maxlength="320" id="blocked">'+esc(this.settings.keywords)+'</textarea></label>'+
      '<button class="submit" id="apply">保存</button>',el=>{
      let size=this.settings.textSize
      $('#sizes').onclick=e=>{
        if(!e.target.value) return
        size=Number(e.target.value)
        el.querySelectorAll('#sizes button').forEach(b=>b.classList.toggle('active',Number(b.value)===size))
      }
      $('#apply').onclick=()=>{
        Object.assign(this.settings,{textSize:size,fold:$('#fold').checked,times:$('#times').checked,keywords:$('#blocked').value.trim()})
        this.save()
        this.blocked()
        this.dedup.clear()
        this.hold(false)
        closeMenu()
      }
    },275)
  }
  update(rooms,main,hidden=false) {
    const channels=rooms.filter(r=>r?.state==='ON' && !r.locked && r.uid && r.tid && r.sid)
    const key=[...channels.map(r=>r.id),main?.id,hidden].join('|')
    this.main=main
    this.channels=channels
    this.hidden=hidden
    const wanted=new Set(hidden?[]:channels.map(r=>r.id))
    for(const [id,chat] of this.pool) {
      const r=channels.find(r=>r.id===id)
      if(!wanted.has(id)||chat.key!==[r.uid,r.tid,r.sid].join('.')) {
        chat.close();this.pool.delete(id);this.connections.delete(id);this.backupAt.delete(id)
        this.notify(id)
      }
    }
    if(!hidden) for(const r of channels) if(!this.pool.has(r.id)) {
      this.pool.set(r.id,new GuestChat(r,m=>this.accept(m,r),s=>{
        this.connections.set(r.id,s)
        this.status()
        this.notify(r.id)
      }))
    }
    if(key!==this.key) {
      const mainChanged=main?.id!==this.mainId
      this.mainId=main?.id
      this.key=key
      const keep=new Set(channels.map(r=>r.id))
      this.history=this.history.filter(m=>keep.has(m.r.id))
      this.showSource()
      if(!hidden && (!this.paused || (mainChanged && !this.settings.merge))) this.hold(false)
    }
    this.status()
  }
  needsBackup(id) {
    return !this.hidden && this.connections.has(id) && this.connections.get(id)!=='ready'
  }
  fallback(r,items) {
    if(!this.needsBackup(r.id)||!Array.isArray(items)) return
    let added=false
    for(const m of items.slice(0,60)) {
      if(typeof m?.text!=='string'||typeof m.user!=='string'||m.user.length>48||m.text.length>350) continue
      this.accept(m,r)
      added=true
    }
    if(added) {this.backupAt.set(r.id,Date.now());this.status()}
  }
  status() {
    const ids=this.settings.merge?[...this.connections.keys()]:[this.main?.id]
    const states=ids.map(id=>Date.now()-(this.backupAt.get(id)||0)<25000?'ready':this.connections.get(id)).filter(Boolean)
    const ready=states.filter(s=>s==='ready').length
    const state=$('#chatState')
    state.className='status-dot '+(ready?'ok':states.length?'pending':'')
    state.title=ready?'已连接 '+ready+' 个直播间':states.length?'弹幕连接中':'暂无弹幕连接'
    if(!this.paused && feed.querySelector('.chatEmpty')) this.blank()
  }
  showSource() {
    const merge=this.settings.merge
    $('#current').classList.toggle('active',!merge)
    $('#merged').classList.toggle('active',merge)
    const r=this.main, el=$('#chatSource')
    el.innerHTML=merge?'<div class="stack">'+this.channels.slice(0,5).map(avatar).join('')+'</div><span>'+this.channels.length+' 个直播间</span>':
      r?avatar(r)+'<strong>'+esc(r.name)+'</strong><span class="subtle">跟随主画面</span>':'请选择主播'
    $('#official').disabled=!r
    $('#official').title=r?'在浏览器打开 '+r.name+' 的虎牙直播间':'请选择主播'
  }
  visible(m) {
    return (this.settings.merge||m.r.id===this.main?.id)&&!this.blacklist.some(w=>m.lower.includes(w))
  }
  accept(msg,r) {
    const text=labelText(msg.text).trim()
    if(!text) return
    const lower=text.toLowerCase()
    const t=Date.now()
    const key=r.id+'|'+(this.settings.fold?'':msg.user+'|')+text
    if(t-(this.dedup.get(key)||0)<(this.settings.fold?7000:1200)) return
    if(this.dedup.size>900) this.dedup.clear()
    this.dedup.set(key,t)
    const row={r,t,text,lower,user:labelText(msg.user)}
    this.history.push(row)
    if(this.history.length>720) this.history.splice(0,120)
    if(!this.paused && this.visible(row)) this.batch.push(row)
  }
  line(m) {
    const src=this.settings.merge?'<button title="切换至 '+esc(m.r.name)+'" style="--tint:'+sourceColor(m.r)+'" data-room="'+m.r.id+'">'+esc(shortName(m.r))+'</button>':''
    const time=this.settings.times?'<time>'+new Date(m.t).toTimeString().slice(0,5)+'</time>':''
    return '<div class="line">'+time+src+'<span style="color:'+nameColor(m.user)+'">'+esc(m.user)+'</span><em>：</em>'+esc(m.text)+'</div>'
  }
  blank() {
    let text='等待新弹幕'
    const states=this.settings.merge?Array.from(this.connections.values()):[this.connections.get(this.main?.id)].filter(Boolean)
    if(!states.length) text='主播开播后，弹幕会显示在这里'
    else if(states.includes('retry') && !states.includes('ready')) text='弹幕断线，正在重连'
    else if(!states.includes('ready')) text='正在连接弹幕'
    feed.innerHTML='<div class="chatEmpty">'+icon('MessagesSquare',30)+'<div>'+text+'</div></div>'
  }
  draw() {
    this.batch=[]
    const rows=this.history.filter(m=>this.visible(m)).slice(-180)
    if(!rows.length) return this.blank()
    feed.innerHTML=rows.map(m=>this.line(m)).join('')
    this.bottom()
  }
  bottom() {
    this.rendering=true
    feed.scrollTop=feed.scrollHeight
    requestAnimationFrame(()=>{this.rendering=false})
  }
  flush() {
    if(!this.batch.length||this.paused||this.hidden) return
    feed.querySelector('.chatEmpty')?.remove()
    if(feed.childElementCount>225) while(feed.childElementCount>160) feed.firstElementChild.remove()
    feed.insertAdjacentHTML('beforeend',this.batch.slice(-60).map(m=>this.line(m)).join(''))
    this.batch=[]
    this.bottom()
  }
}
