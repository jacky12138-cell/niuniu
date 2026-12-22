import { roster } from './resources.js'
import { readRooms } from './huya.js'
import { layouts,live,fit,place,geometry,unique,openingSlots,startQueue } from './layout.js'
import { LivePlayer } from './player.js'
import { playerLayout } from './surfaces.js'
import { audioPlan,roomLevel } from './audio.js'
import { Messages } from './messages.js'
import { HuyaAccount } from './account.js'
import { setupNotice } from './notice.js'
import { $,all,esc,send,icon,button,eq,heat,avatar,shortName,setIcon,wireIcons,toast,menu,closeMenu,loadSettings,storeSettings } from './ui.js'

wireIcons()
const saved=loadSettings()
const s={layout:4,volume:42,muted:true,audioMode:'solo',roomVolumes:{},quality:'auto',ids:[],focus:'',merge:false,textSize:15,
  fold:false,times:false,keywords:'',hideLeft:false,hideRight:false,remember:true, ...saved}
function applyTheme(theme) {
  const light=theme==='light'
  s.theme=light?'light':'dark'
  document.documentElement.dataset.theme=s.theme
  setIcon($('#theme'),light?'Moon':'Sun',light?'切换到深色模式':'切换到浅色模式')
}
applyTheme(s.theme)
if(!s.roomVolumes || typeof s.roomVolumes!=='object' || Array.isArray(s.roomVolumes)) s.roomVolumes={}
if(!layouts.some(([n])=>n===s.layout)) s.layout=4
const byId=new Map(roster.map((p,index)=>[p.id,{...p,index,state:'WAIT',title:'',game:'',heat:0}]))
const rooms=()=>[...byId.values()]
const active=()=>byId.get(s.focus)
const grid=$('#grid')
const tiles=new Map()
const surfaceLayout=playerLayout(tiles,send)
const excluded=new Set()
let audioQueued=false
const save=()=>{ if(started) storeSettings(s) }
const info=readRooms(send)
let started=false, busy=false, zoom=false, clean=false, full=false, stats=false, allPaused=false, chosenSlot=-1
let dragRoom='', lastUpdate=0, movingTimer, lastDrag=0,initialSlots=null
const queueStart=startQueue()
const fields=Object.fromEntries(layouts.map(([n,,name])=>[n,name+(n===11?'直播':'观看')]))
const qualities=[
  ['auto','智能画质','随布局和播放情况调整'], ['low','流畅','多路同看，节省带宽'],
  ['high','超清','优先选择虎牙可用的超清档']
]
const messages=new Messages(s,save,id=>focus(id),id=>tiles.get(id)?.player.configure())
const onStage=()=>s.ids.map(id=>byId.get(id)).filter(Boolean)
const visibleCount=()=>s.layout===11?Math.max(1,s.ids.length):s.layout
const narrowRail=matchMedia('(max-width:1130px)')
const compactLeft=()=>s.hideLeft || (narrowRail.matches && !s.expandNarrow)
const hiddenRight=()=>s.hideRight||clean||full
const account=new HuyaAccount(s,save,action=>{
  let delay=0
  for(const {player} of tiles.values()) {
    if(player.paused) continue
    if(action==='stop') player.stop()
    else {
      if(!live(player.room) || (player.timer && player.state==='loading')) continue
      if(action==='restart' && player.nativeToken && account.signed && player.data.account!=='guest') continue
      player.update(player.room,delay,true)
      delay+=480
    }
  }
  syncAudio()
},rooms()[0],true)
const notice=setupNotice(s,save)
window.addEventListener('themechange',()=>account.place())
window.addEventListener('noticechange',()=>account.place())
const availableAudio=()=>[...tiles].filter(([,t])=>live(t.player.room)&&!t.player.paused).map(([id])=>id)
let outputOn
function syncAudio(onlyRoom) {
  surfaceLayout()
  const plan=audioPlan(s,availableAudio(),excluded)
  const on=plan.volumes.size>0
  if(outputOn!==on) {
    outputOn=on
    send('sound|'+(on?'on':'off'))
  }
  for(const [id,t] of tiles) {
    if(onlyRoom && id!==onlyRoom) continue
    const audible=plan.volumes.has(id)
    t.player.audio(audible,plan.volumes.get(id)??0)
    t.el.classList.toggle('selected',id===s.focus)
    t.el.classList.toggle('audible',audible)
    const level=roomLevel(s,id)
    const label=plan.mix?(audible?'仅静音此主播':s.muted?'恢复同屏收听':'取消此主播静音'):(audible?'静音 (M)':'收听此主播')
    setIcon(t.sound,audible?(plan.mix && level<50?'Volume1':'Volume2'):'VolumeX',label)
    t.sound.disabled=!live(t.player.room)||t.player.paused
    t.slider.disabled=t.sound.disabled
    if(plan.mix) {
      const pct=level+'%'
      if(t.slider.value!==String(level)) t.slider.value=level
      t.slider.style.setProperty('--value',pct)
      t.slider.setAttribute('aria-valuetext',pct)
      t.percent.textContent=pct
      t.percent.title=t.player.room.name+' 音量 '+pct+' · 滚轮微调'
    }
  }
  if(onlyRoom) return
  grid.classList.toggle('mixing',plan.mix)
  $('#solo').setAttribute('aria-pressed',String(!plan.mix))
  $('#mix').setAttribute('aria-pressed',String(plan.mix))
  $('#volume').value=s.volume
  $('#volume').title='总音量 '+s.volume+'%'
  $('#volume').style.setProperty('--value',s.volume+'%')
  $('#volume').classList.toggle('muted',s.muted)
  setIcon($('#mute'),s.muted||!s.volume?'VolumeX':s.volume>50?'Volume2':'Volume1',s.muted?'开启声音 (M)':'全部静音 (M)')
  $('#mute').classList.toggle('active',!s.muted)
}
function enableAudio() {
  s.muted=false
  if(!s.volume) s.volume=35
}
function selectAudio(mode) {
  s.audioMode=mode
  excluded.clear()
  enableAudio()
  syncAudio();renderList();save()
}
function adjustRoom(id,value) {
  const t=tiles.get(id)
  if(s.audioMode!=='all'||!t||t.slider.disabled) return
  const before=t.player.audible
  s.roomVolumes[id]=Math.max(0,Math.min(100,Math.round(value)))
  if(s.roomVolumes[id]>0) excluded.delete(id)
  syncAudio(id)
  if(before!==t.player.audible) renderList()
  save()
}
function speaker(id) {
  if(s.audioMode!=='all') {
    if(s.focus===id&&!s.muted) mute()
    else focus(id,true)
    return
  }
  if(s.muted || excluded.has(id) || !roomLevel(s,id)) {
    if(!roomLevel(s,id)) s.roomVolumes[id]=100
    excluded.delete(id)
    enableAudio()
  } else {
    excluded.add(id)
    if(availableAudio().every(other=>excluded.has(other)||!roomLevel(s,other))) {
      excluded.clear()
      s.muted=true
    }
  }
  syncAudio();renderList();save()
}
function focus(id,listen=false) {
  if(!tiles.has(id)) return
  const changed=s.focus!==id
  s.focus=id
  chosenSlot=-1
  if(listen) enableAudio()
  syncAudio()
  if(zoom && changed) position()
  updateChat()
  renderList()
  header()
  save()
}
function mute() {
  s.muted=!s.muted
  if(!s.volume) {s.muted=false;s.volume=35}
  syncAudio();renderList();save()
}
function loudness(value) {
  const wasMuted=s.muted
  s.volume=Math.max(0,Math.min(100,Math.round(value)))
  s.muted=s.volume===0
  syncAudio();if(wasMuted!==s.muted) renderList();save()
}
function updateChat() {
  if(started) messages.update(onStage(),active(),hiddenRight())
  account.update(started?active():null,hiddenRight(),tiles.get(s.focus)?.player.paused)
}
function header() {
  const playing=[...tiles.values()].filter(t=>t.player.state==='playing').length
  $('#stageTitle').textContent=zoom?active()?.name||'主画面':fields[s.layout]
  $('#playing').textContent=!started || (initialSlots===s.ids && busy && !playing)?'正在连接':allPaused?'已暂停':playing+' 路播放中'
  $('#playing').classList.toggle('on',playing>0)
  const title=qualities.find(([k])=>s.quality===k)?.[1]||'智能画质'
  $('#quality').innerHTML=icon('Gauge')+'<span>'+title+'</span>'+icon('ChevronDown',14)
  setIcon($('#pauseAll'),allPaused?'Play':'Pause',allPaused?'全部继续 (空格)':'全部暂停 (空格)')
  all('#layouts button').forEach(b=>b.classList.toggle('active',Number(b.value)===s.layout))
  $('#details').classList.toggle('active',stats)
  $('#clean').classList.toggle('active',clean)
  $('#back').hidden=!zoom
  $('#leaveFull').hidden=!full
}
function metrics() {
  let reading=''
  for(const {player:p,detail} of tiles.values()) {
    const q=p.data
    const fps=Math.round(p.fps)
    if(p.room.id===s.focus && p.state==='playing' && q.height && fps>0) reading=icon('Signal',15)+q.height+'P · '+fps+' FPS'
    if(!stats) continue
    detail.textContent=p.state==='playing'||p.state==='buffer'?
      [q.width+' × '+q.height,fps+' FPS',q.buffer>0?'缓冲 '+q.buffer.toFixed(1)+' s':'',
       '丢帧 '+(q.drops*100/Math.max(1,q.frames)).toFixed(1)+'%'].filter(Boolean).join('\n'):''
    if(p.nativeToken) p.configure()
  }
  $('#speed').innerHTML=reading
}
function statusTime() {
  const stale=rooms().filter(r=>r.stale).length
  $('#railFoot .status-dot').className='status-dot '+(busy||stale?'pending':'ok')
  $('#updateTime').textContent=busy?'正在更新状态':stale?stale+' 个房间待重试':
    '上次更新 '+new Date(lastUpdate).toTimeString().slice(0,8)
  $('#update').classList.toggle('rotating',busy)
}
function listItem(r) {
  const inGrid=s.ids.includes(r.id)&&started
  const selected=r.id===s.focus&&started
  const listening=inGrid && tiles.get(r.id)?.player.audible
  const op=inGrid?(listening?eq:icon('Check',15)):icon('Plus',15)
  const badge=r.state==='ON'?'<i class="livePin"></i>':''
  const secondary=r.stale?'状态待重试':r.state==='WAIT'?'获取状态中':r.state==='REPLAY'?'重播中':r.state==='OFF'?'未开播':esc(r.game)
  const sub=secondary+(live(r)&&r.heat?' <span>'+icon('Flame',12)+heat(r.heat)+'</span>':'')
  const title=inGrid?'切到此画面':live(r)?(s.ids.filter(Boolean).length<visibleCount()?'加入同屏':'替换主画面'):'查看房间'
  const label=[r.name,r.state==='ON'?'直播中':secondary,selected?'主画面':'',listening?'收听中':'',title].filter(Boolean).join('，')
  return '<button class="person '+(inGrid?'included ':'')+(selected?'selected ':'')+(live(r)?'':'away')+'" draggable="true" data-id="'+r.id+
    '" aria-label="'+esc(label)+'" aria-current="'+selected+
    '" title="'+esc(r.name+' · '+r.number+'\n'+(r.title?r.title+'\n':'')+title)+'"><div class="photo">'+avatar(r)+badge+
    '</div><span class="meta"><strong>'+esc(shortName(r))+(r.name.endsWith('【牛牛】')?'<span class="suffix">【牛牛】</span>':'')+'</strong><small>'+sub+'</small></span><i class="add">'+op+'</i></button>'
}
function renderList() {
  const q=$('#query').value.trim().toLowerCase()
  const matches=rooms().filter(r=>(r.id+' '+r.number+' '+r.name).toLowerCase().includes(q))
  const online=matches.filter(r=>r.state==='ON')
  const offline=matches.filter(r=>r.state!=='ON' && r.state!=='WAIT')
  const unknown=matches.filter(r=>r.state==='WAIT')
  const group=(label,people,kind)=>!people.length?'':'<div class="groupLabel '+kind+'">'+label+'<b>'+people.length+'</b></div>'+people.map(listItem).join('')
  $('#count').textContent=roster.length
  $('#roster').innerHTML=group('直播中',online,'live')+group('休息中',offline,'')+
    group(busy||!started?'正在连接':'状态未知',unknown,'')+
    (!matches.length?'<div class="noResults">名单里没有这位主播</div>':'')
  $('.search kbd').hidden=Boolean(q)
}
function selectRoom(id,slot=-1) {
  if(!started || !byId.has(id)) return
  if(slot<0 && chosenSlot<0 && s.ids.includes(id)) {focus(id);return}
  if(slot<0) slot=chosenSlot>=0?chosenSlot:s.ids.findIndex(x=>!x)
  if(slot<0) slot=s.ids.length<visibleCount()?s.ids.length:Math.max(0,s.ids.indexOf(s.focus))
  s.ids=place(s.ids,id,slot)
  s.focus=id
  chosenSlot=-1
  $('#query').value=''
  render()
}
function rosterClick(id,anchor) {
  const r=byId.get(id)
  if(!started||!r) return
  if(!live(r) && !s.ids.includes(id)) {
    menu(anchor,'<div class="menuHead">'+esc(r.name)+'</div><div class="menuSub">房间号 '+r.number+
      ' · '+(r.state==='REPLAY'?'重播中':r.state==='OFF'?'未开播':'暂不可用')+'</div>'+
      '<button class="choice" id="waitRoom">'+icon('Plus')+'加入同屏等开播</button>'+
      '<button class="choice" id="openRoom">'+icon('ExternalLink')+'在虎牙打开</button>',()=>{
        $('#waitRoom').onclick=()=>{closeMenu();selectRoom(id)}
        $('#openRoom').onclick=()=>{closeMenu();send('open|'+id)}
      },230)
    return
  }
  selectRoom(id)
}
function layout(n) {
  if(!started) return
  zoom=false;chosenSlot=-1
  s.layout=n
  if(busy && initialSlots===s.ids) initialSlots=s.ids=openingSlots(s.ids,s.focus,n,rooms())
  else s.ids=fit(s.ids,s.focus,n,rooms())
  if(!s.ids.includes(s.focus)) s.focus=s.ids[0]||''
  render()
}
function remove(id) {
  initialSlots=null
  s.ids=s.ids.map(x=>x===id?null:x)
  if(s.layout===11) s.ids=s.ids.filter(Boolean)
  if(s.focus===id) {s.focus=s.ids.find(Boolean)||'';zoom=false}
  render()
}
function toggleZoom(id=s.focus) {
  if(!tiles.has(id)) return
  focus(id)
  zoom=!zoom
  position(); header();showFloating()
  for(const t of tiles.values()) t.player.configure()
}
function showFloating() {
  document.body.classList.add('moving')
  clearTimeout(movingTimer)
  movingTimer=setTimeout(()=>document.body.classList.remove('moving'),2100)
}
function position() {
  surfaceLayout()
  const n=visibleCount()
  const {cols,rows,large}=geometry(n,grid.clientWidth>grid.clientHeight*1.68)
  grid.style.setProperty('--cols',cols)
  grid.style.setProperty('--rows',rows)
  grid.classList.toggle('dense',n>4)
  grid.classList.toggle('many',n>=9)
  grid.classList.toggle('zoom',zoom)
  grid.classList.toggle('duo',n===2)
  grid.classList.toggle('horizontal',n===2 && cols===2)
  grid.classList.toggle('solo',n===1)
  for(const [id,t] of tiles) {
    const i=s.ids.indexOf(id)
    t.el.style.order=i
    t.el.dataset.slot=i
    t.el.classList.toggle('large',!!large && i===0)
    t.el.querySelector('.index').textContent=String(i+1).padStart(2,'0')
    setIcon(t.expand,zoom?'Shrink':'Expand',zoom?'返回同屏 (Esc)':'放大画面 (双击)')
  }
}
function chooseQuality(anchor,player) {
  const tiers=player?.qualityOptions||[]
  const items=player?[['default','跟随全局',''],...qualities.filter(([k])=>k==='auto'||!tiers.length)]:qualities
  const selected=player?player.manual:s.quality
  let rows=items.map(([key,title,desc])=>'<button class="choice '+(selected===key?'active':'')+
    '" data-mode="'+key+'"><span>'+title+(desc?'<small>'+desc+'</small>':'')+'</span>'+(selected===key?icon('Check',16):'')+'</button>').join('')
  if(tiers.length) {
    rows+='<div class="tierTitle">虎牙可选画质</div>'+tiers.map(t=>{
      const key='huya:'+t.label, current=player.currentRate?.label===t.label
      return '<button class="choice '+(key===selected?'active':'')+'" data-mode="'+esc(key)+'" '+(t.locked?'disabled':'')+'><span>'+
        esc(t.label==='自动'?'虎牙自动':t.label)+'</span><small class="tierState">'+
        (t.locked?esc(t.reason):current?'播放中':'')+'</small></button>'
    }).join('')
    if(account.signed && tiers.some(t=>t.reason==='需登录'))
      rows+='<button class="choice accountQuality" id="syncQuality">'+icon('RefreshCw',16)+'重新同步此房间</button>'
    if(tiers.some(t=>t.locked) || account.signed)
      rows+='<button class="choice accountQuality" id="checkQuality">'+icon(account.signed?'Expand':'LogIn',16)+
        (account.signed?'在虎牙原页选画质':'登录虎牙查看权限')+'</button>'
  }
  menu(anchor,'<div class="menuHead">'+(player?'当前画质':'全局画质')+'</div>'+rows,el=>{
    const prompt=el.querySelector('#checkQuality')
    const sync=el.querySelector('#syncQuality')
    if(sync) sync.onclick=()=>{closeMenu();player.reload();toast('正在更新此房间的画质选项')}
    if(prompt) prompt.onclick=()=>account.open(account.signed?'watch':'login',player.room)
    el.querySelectorAll('button[data-mode]').forEach(b=>b.onclick=()=>{
      const mode=b.dataset.mode
      closeMenu()
      if(player) {
        player.manual=mode;player.slowUntil=0
        player.update(player.room);tileStatus(player)
      } else {
        s.quality=mode
        for(const t of tiles.values()) { t.player.manual='default'; t.player.slowUntil=0 }
        render()
      }
    })
  },tiers.length?232:215)
}
function tileStatus(p) {
  const t=tiles.get(p.room.id)
  if(!t||t.player!==p) return
  const state=p.state
  const canListen=live(p.room)&&!p.paused
  if(t.canListen!==canListen) {
    t.canListen=canListen
    if(!audioQueued) {
      audioQueued=true
      queueMicrotask(()=>{audioQueued=false;syncAudio();renderList();updateChat()})
    }
  }
  t.el.dataset.state=state
  if(p.nativeToken) {p.configure();surfaceLayout()}
  const r=p.room
  const label=esc(p.currentRate?.label||'画质')
  t.rate.innerHTML=label+icon('ChevronDown',12)
  t.rate.disabled=!live(r)
  t.el.querySelector('.liveBadge').hidden=!['playing','buffer'].includes(state)
  setIcon(t.pause,p.paused?'Play':'Pause',p.paused?'继续播放':'暂停此画面')
  const msg={loading:'正在连接',retry:'连接中断，正在重试',refreshing:'正在重新连接',
    paused:'已暂停',locked:'请在虎牙查看',replay:'正在重播',off:'主播暂未开播',unknown:'状态暂不可用'}
  const waiting=['loading','retry','refreshing'].includes(state)
  const isPlaying=['playing','buffer','intro'].includes(state)
  t.mask.hidden=isPlaying
  t.el.querySelector('.buffer').hidden=state!=='buffer'
  if(!isPlaying) {
    const action=state==='paused'?'pause':waiting||state==='unknown'?'retry':'open'
    const title=state==='paused'?'继续播放':action==='retry'?'重新连接':'在虎牙打开'
    const btn=waiting&&state!=='retry'?'':'<button class="withtext" data-action="'+action+'">'+icon(action==='open'?'ExternalLink':action==='pause'?'Play':'RefreshCw',15)+title+'</button>'
    t.mask.innerHTML=(waiting?'<i class="spinner"></i>':avatar(r))+'<span>'+esc(msg[state]||'准备中')+'</span>'+btn
  }
  header()
}
function createTile(r) {
  const el=document.createElement('article')
  el.className='tile'
  el.dataset.id=r.id
  el.innerHTML='<div class="screen"><img class="cover" referrerpolicy="no-referrer" draggable="false" alt="">'+
    '<div class="liveBadge"><i></i>LIVE</div><div class="overlayTools">'+button('Pause','暂停此画面','pause')+
    button('RefreshCw','重新连接','retry')+button('ExternalLink','在虎牙打开','open')+button('X','移出同屏','remove')+'</div>'+
    '<div class="mask"></div><div class="buffer" hidden><i class="spinner"></i></div><div class="detail"></div></div>'+
    '<div class="tileFoot"><div class="tileInfo" draggable="true"><div class="idx"><span class="index"></span>'+eq+'</div>'+
    '<strong></strong><span class="topic"></span></div>'+
    '<button class="rate" title="调整此画面的画质" data-action="rate"></button>'+
    '<div class="channel">'+button('VolumeX','收听此主播','sound')+
    '<label class="roomFader"><input class="roomVolume" type="range" min="0" max="100" step="1" value="100" aria-label="'+esc(r.name)+' 的直播间音量">'+
    '<span aria-hidden="true">100%</span></label></div>'+button('Expand','放大画面','zoom')+'</div>'
  grid.append(el)
  const get=q=>el.querySelector(q)
  const player=new LivePlayer(get('.screen'),r,{
    refresh:async id=>{
      const before=byId.get(id)
      const current=await refresh(id)
      if(!busy && (current.state!==before.state || current.liveId!==before.liveId)) {
        if(s.layout===11) {
          s.ids=fit(s.ids,s.focus,11,rooms(),true)
          if(!s.ids.includes(s.focus)) {s.focus=s.ids[0];zoom=false}
        }
        render()
      }
      return current
    },changed:tileStatus,qualityNotice:message=>toast(r.name+' · '+message,3400),
    send,layout:surfaceLayout,
    overlay:p=>({live:p.state==='playing'||p.state==='buffer',buffer:p.state==='buffer',
      detail:stats?get('.detail').textContent:'',full}),
    tiersChanged:p=>{
      const anchor=get('.rate')
      if(anchor.classList.contains('opened')) {closeMenu();chooseQuality(anchor,p)}
    },
    backup:id=>messages.needsBackup(id),fallback:(room,items)=>messages.fallback(room,items),
    config:()=>({quality:s.quality,count:visibleCount(),large:zoom?s.focus===r.id:s.layout===6&&s.ids[0]===r.id,
      direct:!!(window.nnTestDirect||account.signed||account.checking)})
  })
  const t={el,player,rate:get('.rate'),detail:get('.detail'),mask:get('.mask'),sound:get('[data-action="sound"]'),
    slider:get('.roomVolume'),percent:get('.roomFader span'),
    pause:get('[data-action="pause"]'),expand:get('[data-action="zoom"]')}
  tiles.set(r.id,t)
  if(allPaused) player.paused=true
  t.slider.oninput=()=>adjustRoom(r.id,t.slider.valueAsNumber)
  get('.channel').onwheel=e=>{
    if(s.audioMode!=='all' || t.slider.disabled || !e.deltaY) return
    e.preventDefault()
    adjustRoom(r.id,roomLevel(s,r.id)-Math.sign(e.deltaY)*5)
  }
  el.onclick=e=>{
    if(e.target.closest('.roomFader')) return
    const b=e.target.closest('[data-action]')
    const action=b?.dataset.action
    if(action) {
      switch(action) {
        case 'sound': speaker(r.id);break
        case 'zoom': toggleZoom(r.id);break
        case 'pause': player.pause(!player.paused);recountPaused();break
        case 'open':send('open|'+r.id);break
        case 'remove':remove(r.id);break
        case 'retry':player.reload();recountPaused();break
        case 'rate':chooseQuality(b,player);break
      }
    } else if(e.detail<2 && Date.now()-lastDrag>220) focus(r.id)
  }
  el.ondblclick=e=>{ if(!e.target.closest('button,.roomFader')) toggleZoom(r.id) }
  return t
}
function render() {
  for(const [id,t] of tiles) if(!s.ids.includes(id)) {
    t.player.destroy();t.el.remove();tiles.delete(id);excluded.delete(id)
  }
  all('.empty').forEach(el=>el.remove())
  const count=visibleCount()
  for(let i=0;i<count;i++) {
    const r=byId.get(s.ids[i])
    if(!r) {
      const el=document.createElement('button')
      el.className='empty'
      el.style.order=i;el.dataset.slot=i
      if(busy && initialSlots===s.ids) {
        el.disabled=true
        el.innerHTML='<i class="spinner"></i><span>正在连接</span>'
        grid.append(el)
        continue
      }
      el.innerHTML=icon('Plus',25)+'<span>选择主播</span>'
      el.onclick=()=>{
        if(full) send('full')
          chosenSlot=i;clean=false
        sides()
        all('.empty').forEach(x=>x.classList.toggle('target',el===x))
        toast('从左侧选择主播，也可以直接拖进来')
      }
      grid.append(el)
      continue
    }
    const fresh=!tiles.has(r.id)
    const t=tiles.get(r.id)||createTile(r)
    const title=t.el.querySelector('.tileFoot strong')
    if(title.textContent!==r.name) {
      title.textContent=r.name
      t.slider.setAttribute('aria-label',r.name+' 的直播间音量')
    }
    title.title=r.name+' · '+r.number
    const topic=t.el.querySelector('.topic')
    topic.textContent=r.title
    topic.title=r.title
    const cover=t.el.querySelector('.cover')
    if(r.cover && (!cover.src || t.player.room.liveId!==r.liveId)) {cover.hidden=false;cover.src=r.cover}
    if(!account.clearing) {
      const needsStart=live(r) && !t.player.paused && (fresh||!live(t.player.room))
      const delay=needsStart && r.id!==s.focus?queueStart(performance.now()):0
      t.player.update(r,delay)
    }
  }
  position();syncAudio();renderList();header();updateChat();save()
}
async function refresh(id) {
  let r=byId.get(id)
  try { r=await info.fetchRoom(r) }
  catch { r={...r,stale:true} }
  byId.set(id,r)
  return r
}
async function update(manual=false) {
  if(busy) return
  busy=true;statusTime()
  const opening=!started
  if(opening) {
    const last=s.remember && Array.isArray(s.ids)?s.ids:[]
    initialSlots=s.ids=openingSlots(last,s.focus,s.layout,rooms())
    if(!s.ids.includes(s.focus)) s.focus=s.ids[0]||''
    started=true;render()
  }
  // Keep filling the requested layout while rooms arrive. A manual slot edit
  // replaces the array, so follow-up replies cannot undo that edit.
  const order=unique([s.focus,...s.ids,...byId.keys()])
  let timer,firstLive=true
  function progress() {
    timer=null
    if(initialSlots===s.ids) {
      initialSlots=s.ids=openingSlots(s.ids,s.focus,s.layout,rooms())
      if(!s.ids.includes(s.focus)) {s.focus=s.ids[0]||'';zoom=false}
    }
    render()
  }
  await Promise.all(order.map(async id=>{
    const room=await refresh(id)
    if(!opening) return
    if(firstLive && live(room)) {
      firstLive=false
      clearTimeout(timer)
      progress()
    } else if(!timer) timer=setTimeout(progress,85)
  }))
  clearTimeout(timer)
  busy=false;lastUpdate=Date.now()
  statusTime()
  if((s.layout===11 && !opening || initialSlots===s.ids) && (opening||rooms().some(live))) {
    s.ids=fit(s.ids,s.focus,s.layout,rooms(),true)
    if(!s.ids.includes(s.focus)) {s.focus=s.ids[0];zoom=false}
    initialSlots=rooms().some(live)?null:s.ids
  }
  render()
  if(manual) toast('已更新 · '+rooms().filter(live).length+' 位主播正在直播')
}
function recountPaused() {
  allPaused=tiles.size>0&&[...tiles.values()].every(t=>t.player.paused)
  header()
}
function pauseAll() {
  if(!tiles.size) return
  allPaused=!allPaused
  let i=0
  for(const t of tiles.values()) t.player.pause(allPaused,650*i++)
  header()
}
function reloadAll() {
  if(!started) return
  allPaused=false
  let i=0
  for(const {player:p} of tiles.values()) p.reload(620*i++)
  header()
  toast('正在重新连接同屏画面')
}
function sides() {
  const compact=compactLeft()
  document.body.classList.toggle('noLeft',clean||full)
  $('#rail').classList.toggle('compact',compact)
  const toggle=$('#hideLeft')
  setIcon(toggle,compact?'PanelLeftOpen':'PanelLeftClose',compact?'展开主播栏 (L)':'收起为头像栏 (L)')
  toggle.setAttribute('aria-expanded',String(!compact))
  if(compact && $('#query').value) {
    $('#query').value=''
    renderList()
  }
  document.body.classList.toggle('noRight',hiddenRight())
  document.body.classList.toggle('full',full)
  $('#restoreLeft').hidden=!clean
  $('#restoreRight').hidden=!hiddenRight()
  $('#clean').title=clean?'恢复两侧栏 (T)':'隐藏两侧栏 (T)'
  header();updateChat();save()
}
function side(key,hidden) {
  clean=false
  s[key]=hidden
  if(key==='hideLeft' && narrowRail.matches) s.expandNarrow=!hidden
  sides()
}
function viewStats() {
  stats=!stats
  document.body.classList.toggle('stats',stats)
  metrics();header()
  if(!stats) for(const {player:p} of tiles.values()) if(p.nativeToken) p.configure()
}
function playerMessage({id,token,report}) {
  const t=tiles.get(id)
  if(!t || !token || t.player.nativeToken!==token) return
  let d
  try {d=JSON.parse(report)} catch {return}
  if(!d?.stage) return
  if(d.stage==='failed') return t.player.retry()
  if(d.stage!=='control') return t.player.sample(d)
  if(account.panel || account.clearing || notice.dialog.open) return
  switch(d.action) {
    case 'move': if(zoom||full) showFloating();break
    case 'closeMenu': closeMenu();$('#query').blur();send('focusShell');break
    case 'focus': focus(id);break
    case 'zoom': toggleZoom(id);break
    case 'pause': t.player.pause(!t.player.paused);recountPaused();break
    case 'retry': t.player.reload();recountPaused();break
    case 'remove': remove(id);break
    case 'open': account.open('full',t.player.room);break
  }
}
function help() {
  const shortcuts=[['切换主画面','1 – 9'],['放大或还原当前画面','双击 / Enter'],['暂停或继续','空格'],['静音','M'],
    ['调整音量','↑  ↓'],['重连同屏画面','R'],['两侧栏 / 主播 / 弹幕','T / L / B'],['播放信息','I'],['全屏 / 返回','F11 / Esc']]
  menu($('#keys'),'<div class="menuHead">观看设置</div><label class="setting">记住上次观看的主播<input id="remember" type="checkbox" '+(s.remember?'checked':'')+'></label>'+
    '<div class="tip">点左侧主播加入同屏，满屏时替换主画面。拖动主播或画面底栏可交换位置。全部模式跟随开播状态。</div>'+
    '<div class="menuHead">快捷键</div>'+shortcuts.map(([name,k])=>'<div class="shortcut">'+name+'<kbd>'+k+'</kbd></div>').join('')+
    '<div class="menuSub version">牛牛同屏 1.4.0 · 虎牙直播</div>',()=>{
    $('#remember').onchange=e=>{s.remember=e.target.checked;save()}
  },302)
}
function initEvents() {
  $('#layouts').innerHTML=layouts.map(([n,i,title])=>'<button title="'+(n===11?'观看所有开播的主播':title)+'" value="'+n+'">'+icon(i,17)+'<span>'+title+'</span></button>').join('')
  $('#layouts').onclick=e=>{const b=e.target.closest('button');if(b)layout(Number(b.value))}
  $('#quality').onclick=e=>chooseQuality(e.currentTarget)
  $('#solo').onclick=()=>selectAudio('solo')
  $('#mix').onclick=()=>selectAudio('all')
  $('#mute').onclick=mute
  $('#volume').oninput=e=>loudness(Number(e.target.value))
  $('#volume').onwheel=e=>{e.preventDefault();loudness(s.volume+Math.sign(-e.deltaY)*5)}
  $('#pauseAll').onclick=pauseAll
  $('#reload').onclick=reloadAll
  $('#update').onclick=()=>update(true)
  $('#hideLeft').onclick=()=>side('hideLeft',!compactLeft())
  narrowRail.addEventListener('change',sides)
  $('#hideRight').onclick=()=>side('hideRight',true)
  $('#restoreLeft').onclick=()=>side('hideLeft',false)
  $('#restoreRight').onclick=()=>side('hideRight',false)
  $('#clean').onclick=()=>{clean=!clean;sides()}
  $('#theme').onclick=()=>{
    applyTheme(s.theme==='light'?'dark':'light')
    storeSettings(started?s:{...saved,theme:s.theme})
    window.dispatchEvent(new Event('themechange'))
  }
  $('#keys').onclick=help
  $('#details').onclick=viewStats
  $('#back').onclick=()=>toggleZoom()
  $('#leaveFull').onclick=()=>send('full')
  $('#query').oninput=renderList
  $('#query').onkeydown=e=>{
    if(e.key==='Enter') $('#roster .person')?.click()
    if(e.key==='Escape') {e.target.value='';e.target.blur();renderList()}
  }
  $('#roster').onclick=e=>{
    const b=e.target.closest('[data-id]')
    if(b) rosterClick(b.dataset.id,b)
  }
  for(const id of ['min','max','close','pin','full']) $('#'+id).onclick=()=>send(id)
  for(let n=1;n<=8;n++) {
    const b=document.createElement('i');b.className='resize r'+n
    b.onpointerdown=e=>{if(e.button===0)send('size|'+n)}
    $('#handles').append(b)
  }
  document.addEventListener('dragstart',e=>{
    const item=e.target.closest('[data-id]')
    if(!item || !started) return e.preventDefault()
    dragRoom=item.dataset.id
    e.dataTransfer.setData('text/plain',dragRoom)
    e.dataTransfer.effectAllowed='move'
    grid.classList.add('dragging')
  })
  const endDrag=()=>{
    dragRoom='';lastDrag=Date.now();grid.classList.remove('dragging')
    all('.target').forEach(x=>x.classList.remove('target'))
  }
  document.addEventListener('dragend',endDrag)
  grid.ondragover=e=>{
    const target=e.target.closest('[data-slot]')
    if(!target||!dragRoom) return
    e.preventDefault()
    e.dataTransfer.dropEffect='move'
    if(!target.classList.contains('target')) {
      all('.target').forEach(x=>x.classList.remove('target'))
      target.classList.add('target')
    }
  }
  grid.ondrop=e=>{
    e.preventDefault()
    const el=e.target.closest('[data-slot]')
    if(el && dragRoom) selectRoom(dragRoom,Number(el.dataset.slot))
    endDrag()
  }
  window.addEventListener('mousemove',()=>{if(zoom||full) showFloating()})
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing) return
    const key=e.key.toLowerCase()
    if(notice.dialog.open) {
      if(key==='escape') {e.preventDefault();notice.dismiss()}
      return
    }
    if(account.panel || account.clearing) {
      if(key==='escape' && account.panel) account.close()
      return
    }
    if(key==='escape'&&!$('#menu').hidden) {closeMenu();return}
    if(['TEXTAREA','INPUT'].includes(e.target.tagName) && e.target.type!=='range') return
    if(e.target.classList?.contains('roomVolume') && key.startsWith('arrow')) return
    if(e.repeat && !key.startsWith('arrow')) return
    const cmd={
      ' ':pauseAll,m:mute,r:reloadAll,t:()=>$('#clean').click(),b:()=>side('hideRight',!hiddenRight()),
      l:()=>side('hideLeft',!(clean||compactLeft())),i:viewStats,f11:()=>send('full'),f:()=>send('full'),
      arrowup:()=>loudness(s.volume+5),arrowdown:()=>loudness(s.volume-5),
      enter:()=>toggleZoom(),escape:()=>{if(zoom)toggleZoom();else if(full)send('full');else if(clean){clean=false;sides()}},
      '/':()=>{if(full)send('full');side('hideLeft',false);$('#query').focus()}
    }[key]
    if(cmd) {e.preventDefault();cmd()}
    else if(/^[1-9]$/.test(key)) focus(s.ids[Number(key)-1])
  })
  new ResizeObserver(position).observe(grid)
  chrome.webview.addEventListener('message',e=>{
    const v=e.data
    if(v.type==='player') return playerMessage(v)
    if(v.type==='portal'||v.type==='signedOut') return account.receive(v)
    if(v.type==='data') return info.answer(v)
    if(v.type==='error') return toast(v.message)
    if(v.type==='window') {
      full=v.full
      for(const {player:p} of tiles.values()) if(p.nativeToken) p.configure()
      document.body.classList.toggle('maximized',v.max||full)
      setIcon($('#max'),v.max?'Copy':'Square',v.max?'还原':'最大化')
      $('#pin').classList.toggle('active',v.pin)
      $('#pin').title=v.pin?'取消置顶':'窗口置顶'
      sides();position();showFloating()
    }
  })
}
initEvents()
send('ready')
sides();syncAudio();renderList();header()
update()
setInterval(()=>update(),75000)
setInterval(metrics,1400)
window.addEventListener('online',()=>{update();for(const t of tiles.values()) if(t.player.state==='retry') t.player.reload()})
