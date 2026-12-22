// WebView2 children are Windows controls. Clip them to the video area and
// leave openings for the shell's menus, floating toolbar and volume sliders.
export function playerLayout(tiles,send) {
  const grid=document.querySelector('#grid')
  let queued=false,last=''
  function sync() {
    queued=false
    const views=[...tiles.values()].filter(t=>t.player.nativeToken)
    if(!views.length) {last='';return}
    const hide=document.body.classList.contains('interacting')||document.body.classList.contains('announcing')||grid.classList.contains('dragging')
    function rect(el,edge=0) {
      const b=el.getBoundingClientRect()
      return [b.left+edge,b.top+edge,b.right-edge,b.bottom].map(Math.round)
    }
    const slots=views.map(({el,player:p})=>{
      const edge=parseInt(getComputedStyle(el,'::after').borderLeftWidth)||0
      const radius=Math.max(0,(parseInt(getComputedStyle(el).borderTopLeftRadius)||0)-edge)
      return {id:p.room.id,token:p.nativeToken,rect:rect(p.screen,edge),radius,
        hide:hide||!['intro','playing','buffer'].includes(p.state)}
    })
    const holes=[]
    for(const el of document.querySelectorAll('#menu:not([hidden]),#toast.visible,.moving #floating button,#floating:hover button,.channel:hover .roomVolume,.roomFader:focus-within .roomVolume')) {
      if(!el.offsetWidth) continue
      const box=rect(el)
      if(el.id==='toast') box[1]=box[3]-el.offsetHeight-8
      holes.push(box)
    }
    const next=JSON.stringify({w:innerWidth,h:innerHeight,slots,holes})
    if(next!==last) {send('nativeLayout|'+next);last=next}
  }
  function queue() {
    if(!queued) {queued=true;requestAnimationFrame(sync)}
  }
  const changes=new MutationObserver(queue)
  for(const el of [document.body,grid,...document.querySelectorAll('#menu,#toast,#back,#leaveFull')])
    changes.observe(el,{attributes:true,attributeFilter:['class','style','hidden']})
  for(const name of ['pointerover','pointerout','focusin','focusout','transitionend'])
    document.addEventListener(name,e=>{if(e.target.closest?.('.channel,#floating,#toast')) queue()})
  window.addEventListener('resize',queue)
  return queue
}
