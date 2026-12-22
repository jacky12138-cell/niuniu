(emit)=>{
  // The player adapter hides most of the site's body. Keep our controls in
  // their own shadow tree outside the body, including when the player reloads.
  const host=document.createElement('div')
  host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important;visibility:visible!important;pointer-events:auto!important;touch-action:manipulation!important'
  const root=host.attachShadow({mode:'closed'})
  const commands=[
    ['pause','暂停此画面','M8 5v14M16 5v14'],
    ['retry','重新连接','M20 11a8 8 0 0 0-14-4L3 10m0-6v6h6m-5 3a8 8 0 0 0 14 4l3-3m0 6v-6h-6'],
    ['open','在虎牙打开','M15 3h6v6m0-6L11 13m8 0v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6'],
    ['remove','移出同屏','M6 6l12 12M18 6 6 18']
  ]
  root.innerHTML=`
    <style>
      *{box-sizing:border-box;user-select:none}
      [hidden]{display:none!important}
      .screen{position:absolute;inset:0;cursor:pointer;overflow:hidden}
      .liveBadge,.overlayTools{position:absolute;display:flex;align-items:center;backdrop-filter:blur(6px)}
      .liveBadge{top:12px;left:12px;gap:6px;font:bold 10px/21px "Segoe UI",sans-serif;letter-spacing:.65px;color:#fff;background:#090b10be;padding:0 8px;border-radius:5px;pointer-events:none}
      .liveBadge i{background:#ff5365;width:6px;height:6px;border-radius:50%}
      .overlayTools{top:10px;right:10px;gap:2px;background:#101116d9;padding:3px;border-radius:8px;opacity:0;pointer-events:none;transition:opacity .14s}
      .screen:hover .overlayTools,.overlayTools:focus-within{opacity:1;pointer-events:auto}
      .screen.idle{cursor:none}
      .idle .liveBadge,.idle .overlayTools:not(:focus-within){opacity:0;pointer-events:none}
      button{display:grid;place-items:center;width:30px;height:28px;padding:0;border:0;border-radius:7px;background:transparent;color:#eff0f4;cursor:pointer}
      button:hover{background:#ffffff2b}
      button:last-child:hover{background:#bb3b4a}
      button:focus-visible{outline:1px solid #a4f47c}
      svg{pointer-events:none}
      .detail{position:absolute;top:43px;left:12px;white-space:pre-line;background:#0c1016da;padding:7px 10px;border-radius:5px;font:12px/1.6 "Cascadia Mono",Consolas,"Microsoft YaHei UI",monospace;color:#edf6ee;pointer-events:none}
      .detail:empty{display:none}
      .buffer{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
      .buffer i{width:24px;height:24px;border:2px solid #ffffff38;border-top-color:#a4f47c;border-radius:50%;animation:spin .8s linear infinite}
      @keyframes spin{to{transform:rotate(360deg)}}
      @media(max-width:460px){.liveBadge{top:9px;left:9px}}
      @media(max-width:303px){.overlayTools{top:6px;right:6px}}
      @media(max-width:216px){.liveBadge{display:none}.overlayTools{gap:0}button{width:25px}}
    </style>
    <div class="screen">
      <div class="liveBadge" hidden><i></i>LIVE</div>
      <div class="overlayTools">
        ${commands.map(([action,label,path])=>`<button title="${label}" aria-label="${label}" data-action="${action}">
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${action==='pause'?3:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
        </button>`).join('')}
      </div>
      <div class="detail"></div>
      <div class="buffer" hidden><i></i></div>
    </div>`
  const screen=root.querySelector('.screen'),badge=root.querySelector('.liveBadge')
  const buffer=root.querySelector('.buffer'),detail=root.querySelector('.detail')
  const mount=()=>{if(!host.isConnected) document.documentElement?.appendChild(host)}
  mount()
  document.addEventListener('DOMContentLoaded',mount,{once:true})
  let full=false,lastMove=-Infinity,timer
  function wake() {
    screen.classList.remove('idle')
    clearTimeout(timer)
    if(full) timer=setTimeout(()=>screen.classList.add('idle'),2100)
  }
  function input(e) {
    // Leave the adapter's own programmatic quality changes alone.
    if(!e.isTrusted) return
    e.stopImmediatePropagation()
    if(e.type==='pointermove') {
      const now=performance.now()
      if(now-lastMove>=160) {lastMove=now;wake();emit('move')}
      return
    }
    if(e.type==='keydown' && e.key==='Tab') {
      e.preventDefault()
      const controls=[...root.querySelectorAll('button')]
      const current=controls.indexOf(root.activeElement)
      const next=current<0?(e.shiftKey?controls.length-1:0):current+(e.shiftKey?-1:1)
      if(controls[next]) controls[next].focus()
      else {root.activeElement?.blur();emit('closeMenu')}
      return
    }
    if(e.cancelable && !e.type.startsWith('pointer')) e.preventDefault()
    if(e.type==='keydown' && !e.repeat && (e.key==='Enter'||e.key===' ')) {
      if(root.activeElement?.dataset.action) emit(root.activeElement.dataset.action)
      return
    }
    if(e.type!=='click' && e.type!=='dblclick') return
    if(e.target!==host || e.button!==0) return
    wake()
    const el=root.elementFromPoint(e.clientX,e.clientY)
    if(e.type==='click') {
      emit('closeMenu')
      const action=el?.closest('button')?.dataset.action
      if(action) emit(action)
      else if(e.detail<2 && el===screen) emit('focus')
    } else if(el===screen) emit('zoom')
  }
  for(const type of ['pointermove','pointerdown','pointerup','mousemove','mousedown','mouseup','click','dblclick','auxclick','contextmenu','wheel','keydown','keyup','keypress']) {
    window.addEventListener(type,input,{capture:true,passive:false})
  }
  return cfg=>{
    mount()
    badge.hidden=!cfg.live
    buffer.hidden=!cfg.buffer
    const next=typeof cfg.detail==='string'?cfg.detail:''
    if(detail.textContent!==next) detail.textContent=next
    if(full!==!!cfg.full) {full=!!cfg.full;wake()}
  }
}
