// Guest frames and first-party player windows share the same media controls.
// Navigation, media delivery and selection permissions remain with the site player.
const direct=typeof overlayFactory==='function'
if(location.origin!=='https://www.huya.com'||(direct?window!==window.top:window===window.top||window.parent!==window.top)) return
const id=location.pathname.slice(1)
if(!allow.includes(id)) return
const shell='https://niuniu.local'
const post=payload=>direct?window.chrome.webview.postMessage(payload):parent.postMessage({kind:'nn-video',id,...payload},shell)
const overlay=direct?overlayFactory(action=>post({stage:'control',action})):null
const config={on:false,volume:.4,quality:'流畅',exact:false}
const $=sel=>document.querySelector(sel)
const $$=sel=>Array.from(document.querySelectorAll(sel))
// If the standalone guest connection drops, relay newly displayed text from
// this same room until the connection recovers. Never send markup across frames.
let chatObserver, observed, backlog=[]
function fallbackChat() {
  const list=config.backup && $('#chat-room__list')
  if(observed===list) return
  chatObserver?.disconnect()
  observed=list
  backlog=[]
  if(!list) return
  chatObserver=new MutationObserver(records=>{
    for(const record of records) for(const row of record.addedNodes) {
      if(row.nodeType!==1) continue
      const who=row.querySelector('.name.J_userMenu,[class^="name--"]')
      const content=row.querySelector('.J_msg,[class^="msg-text--"]')
      const user=who?.textContent?.trim(), text=content?.textContent?.trim()
      if(user && text && backlog.length<60) backlog.push({user:user.slice(0,48),text:text.slice(0,350)})
    }
  })
  chatObserver.observe(list,{childList:true})
}
// Some rooms use a WebCodecs picture track and send the audio separately
// through Web Audio. Put one local output fader on each such audio context.
const mixers=new WeakMap(), faders=new Set(), gainTargets=new WeakMap()
function volume() { return config.on?config.volume:0 }
if(window.AudioNode && window.AudioDestinationNode) {
  const connect=AudioNode.prototype.connect, disconnect=AudioNode.prototype.disconnect
  AudioNode.prototype.connect=function(target,...rest) {
    if(!(target instanceof AudioDestinationNode) || !(this.context instanceof AudioContext))
      return connect.call(this,target,...rest)
    let node=mixers.get(target)
    if(!node) {
      node=this.context.createGain()
      node.gain.value=volume()
      gainTargets.set(node,volume())
      connect.call(node,target)
      mixers.set(target,node)
      faders.add(new WeakRef(node))
    }
    connect.call(this,node,...rest)
    return target
  }
  AudioNode.prototype.disconnect=function(...args) {
    if(mixers.has(args[0])) args[0]=mixers.get(args[0])
    return disconnect.apply(this,args)
  }
}
function mix() {
  for(const ref of faders) {
    const node=ref.deref()
    if(!node || node.context.state==='closed') { faders.delete(ref); continue }
    const v=volume()
    // Two toggles can arrive in one audio block, before gain.value has changed.
    // Compare the pending target so the last command always wins.
    if(gainTargets.get(node)===v) continue
    const now=node.context.currentTime
    if(node.context.state==='running' && node.gain.cancelAndHoldAtTime) {
      node.gain.cancelAndHoldAtTime(now)
      node.gain.linearRampToValueAtTime(v,now+.015)
    } else {
      node.gain.cancelScheduledValues(now)
      node.gain.value=v
    }
    gainTargets.set(node,v)
  }
}
const css=document.createElement('style')
css.textContent=[
  'html,body{background:#050507!important; width:100vw!important;height:100vh!important; min-width:0!important;min-height:0!important;overflow:hidden!important;margin:0!important;padding:0!important}',
  'body{visibility:hidden!important}',
  'body > :not(#root):not(script):not(style):not(link),#root .ssr-wrapper > :not(#J_mainWrap),#J_mainWrap > :not(#J_roomBd):not(#main_col),#J_roomBd > :not(#main_col),#main_col > :not(#J_mainRoom),#J_mainRoom > :not(.room-core):not(.match-room),.match-room > :not(.room-wrap),.room-core > :not(.room-core-l),.room-core-l > :not(.room-player-wrap),#J_playerMain > :not(#liveRoomObj){display:none!important}',
  '#root,.ssr-wrapper,#J_mainWrap,#J_roomBd,#main_col,#J_mainRoom,.match-room,.room-wrap,.room-core,.room-core-l,.room-player-wrap,#J_playerMain,#liveRoomObj,#videoContainer,#player-wrap,#player-video{width:100vw!important;min-width:0!important;max-width:none!important;height:100vh!important;min-height:0!important;max-height:none!important;padding:0!important;margin:0!important;overflow:hidden!important;transform:none!important;left:0!important;top:0!important;border:0!important}',
  '#videoContainer{visibility:visible!important;position:fixed!important;inset:0!important;background:#050507!important;z-index:999999!important}',
  '#videoContainer > :not(#player-wrap):not(#pre-ab-video):not(#player-pay-room-wrap),#videoContainer #player-wrap > :not(#player-video):not(#pre-ab-video):not(#player-pay-room-wrap),#player-video > :not(video):not(canvas){opacity:0!important;pointer-events:none!important}',
  '#videoContainer #player-ctrl-wrap,#videoContainer #player-marquee-wrap,#videoContainer #player-nobel-open,#videoContainer #player-gift-wrap,#videoContainer #player-guess-wrap{display:none!important}',
  '#videoContainer #player-video {background:#060607!important}',
  '#player-video, #pre-ab-video, #pre-ab-video-container{position:absolute!important;inset:0!important;width:100%!important;height:100%!important}',
  '#player-video video,#player-video canvas,#pre-ab-video-container video{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;margin:0!important;object-fit:contain!important;transform:none!important;visibility:visible!important}',
  'body *:not(#videoContainer):not(#videoContainer *){animation:none!important;transition:none!important}'
].join('\n')
function style() {
  if(document.head && !css.isConnected) document.head.appendChild(css)
}
function audio(v) {
  if(!(v instanceof HTMLMediaElement)) return
  const muted=!config.on||!v.closest('#videoContainer')
  if(v.muted!==muted) v.muted=muted
  if(config.on && Math.abs(v.volume-config.volume)>.001) v.volume=config.volume
}
for(const type of ['play','playing','volumechange','loadedmetadata']) document.addEventListener(type,e=>audio(e.target),true)
// The official menu is rebuilt when Huya learns the viewer's permissions.
// Keep only the visible tier and a short access hint, never the player's data.
function tierName(text) {
  const name=text?.trim()
  if(!name || name.length>24 || /[<>\x00-\x1f]/.test(name)) return ''
  return /^自动[（(]/.test(name)?'自动':name
}
function qualityMenu() {
  const menu=new Map()
  for(const el of $$('.player-videotype-list li')) {
    const raw=el.querySelector('.bitrate-right-btn')
    // Huya can retain the old prompt in the DOM while refreshing a room.
    const badge=raw && !raw.hidden && raw.getAttribute?.('aria-hidden')!=='true' &&
      (!raw.isConnected || getComputedStyle(raw).display!=='none') ? raw : null
    const label=tierName(el.querySelector('span')?.textContent || (!badge && el.textContent) || '')
    if(!label || menu.size>=16) continue
    const hint=badge?.textContent||''
    let reason=''
    if(el.matches('[aria-disabled="true"],[disabled],.disabled')) reason='暂不可用'
    else if(/登录/.test(hint+label)) reason='需登录'
    else if(/扫码/.test(hint)) reason='需扫码'
    else if(badge || /开通|付费|专享|VIP/i.test(label)) {
      // Some unlocked membership tiers still carry a decorative badge.
      let enabled=false
      try {enabled=Number(window.jQuery?.(el)?.data('data')?.iEnable)===1} catch {}
      if(!enabled) reason='需虎牙权益'
    }
    if(!menu.has(label) || menu.get(label).locked && !reason)
      menu.set(label,{el,label,reason,locked:!!reason})
  }
  return menu
}
let lastChoice='',lastTry=0,tries=0,missingSince=0
function quality(label,v,menu) {
  if(v.paused || v.readyState<2 || v.currentTime<2 || !v.videoWidth) return
  if(tierName(label)===config.quality) return
  if(!config.exact && ((v.videoWidth<=820 && config.quality==='流畅')||(v.videoWidth>=1180 && config.quality==='超清'))) return
  const target=menu.get(config.quality)
  const now=Date.now()
  if(!target || target.locked) {
    if(!missingSince) missingSince=now
    if(config.exact && now-missingSince>4000) return config.quality
    return
  }
  missingSince=0
  if(now-lastTry<4500) return
  // A manual request gets one real menu click. Do not repeatedly reopen
  // a Huya permission dialog, or keep forcing a tier when access expires.
  if(config.exact && tries) return config.quality
  if(tries>=2) return
  lastChoice=config.quality
  lastTry=now
  tries++
  target.el.click()
}
function configure(e){
  if(e.data?.kind!=='nn-set'||e.data.id!==id) return
  if(overlay && e.data.ui) overlay(e.data.ui)
  const {on,volume,quality}=e.data
  config.backup=e.data.backup===true
  fallbackChat()
  config.on=on===true
  if(Number.isFinite(volume)) config.volume=Math.max(0,Math.min(1,volume))
  const exact=e.data.exact===true
  if(typeof quality==='string' && quality && tierName(quality)===quality &&
      (exact || ['流畅','超清'].includes(quality)) && (config.quality!==quality || config.exact!==exact)) {
    config.quality=quality
    config.exact=exact
    tries=0;lastTry=0;missingSince=0
  }
  mix()
  $$('video,audio').forEach(audio)
}
if(direct) window.chrome.webview.addEventListener('message',configure)
else addEventListener('message',e=>{
  if(e.origin===shell && e.source===parent) configure(e)
})
function sample() {
  style()
  fallbackChat()
  if(backlog.length) {post({stage:'messages',items:backlog});backlog=[]}
  const v=$('#player-video video')||$('#pre-ab-video-container video')||$('#videoContainer video')
  if(!v) return
  audio(v)
  const ready=Boolean(v.closest('#player-video'))
  const label=tierName($('.player-videotype-cur')?.textContent)
  const menu=ready?qualityMenu():new Map()
  const qualityOptions=Array.from(menu.values(),({label,locked,reason})=>({label,locked,reason}))
  const qualityError=ready?quality(label,v,menu):undefined
  const q=v.getVideoPlaybackQuality()
  const account=direct?($('#J_duyaHeaderRight a[class*="UserHd--"]')?'signed':
    $('#J_duyaHeaderRight a[class*="LoginHd--"]')?'guest':'pending'):'frame'
  post({stage:ready?'live':'intro',width:v.videoWidth,height:v.videoHeight,time:v.currentTime,
    account,
    faders:[...faders].map(ref=>ref.deref()).filter(n=>n?.context.state==='running').map(n=>n.gain.value),
    frames:q.totalVideoFrames,drops:q.droppedVideoFrames,buffer:v.buffered.length?Math.max(0,v.buffered.end(v.buffered.length-1)-v.currentTime):0,
    paused:v.paused,muted:v.muted,volume:v.volume,quality:label,qualityOptions,qualityError,selected:lastChoice})
}
document.addEventListener('DOMContentLoaded',style,{once:true})
document.addEventListener('playing',e=>{
  sample()
  // The playing event may precede the very first decoded frame.
  if(e.target?.tagName==='VIDEO') e.target.requestVideoFrameCallback?.(()=>sample())
},true)
post({stage:'ready'})
setInterval(sample,1100)
