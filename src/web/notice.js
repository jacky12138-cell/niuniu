import { $,closeMenu,icon,send } from './ui.js'

export function setupNotice(settings,save) {
  const dialog=$('#notice'), login=$('#loginOverlay')
  const email=$('#noticeEmail'), copy=$('#copyEmail')
  const first=$('#closeNotice'), last=$('#noticeDone')
  let pending=settings.noticeSeen!==1, returnTo, copyAttempt=0, resetTimer, observer

  function resetCopy() {
    clearTimeout(resetTimer)
    copy.innerHTML=icon('Copy',15)+'复制邮箱'
  }
  copy.onclick=async()=>{
    const attempt=++copyAttempt
    clearTimeout(resetTimer)
    try {
      await navigator.clipboard.writeText(email.value)
      if(attempt!==copyAttempt) return
      copy.innerHTML=icon('Check',16)+'已复制'
      resetTimer=setTimeout(resetCopy,2200)
    } catch {
      if(attempt!==copyAttempt) return
      email.focus()
      email.select()
      copy.textContent='按 Ctrl+C'
    }
  }
  function syncLayers() {
    document.body.classList.toggle('announcing',dialog.open)
    $('#bar').inert=dialog.open
    $('main').inert=dialog.open || !login.hidden
    window.dispatchEvent(new Event('noticechange'))
  }
  function open() {
    if(dialog.open || !login.hidden) return
    pending=false
    returnTo=document.activeElement
    closeMenu()
    resetCopy()
    dialog.showModal()
    syncLayers()
    send('focusShell')
  }
  function dismiss(acknowledged=true) {
    if(!dialog.open) return
    if(acknowledged) {
      // Sign-out clears the WebView profile and restores app preferences.
      settings.noticeSeen=1
      save()
      observer?.disconnect()
      document.removeEventListener('visibilitychange',resume)
    }
    copyAttempt++
    clearTimeout(resetTimer)
    dialog.close()
    syncLayers()
    if(login.hidden && returnTo?.isConnected) returnTo.focus({preventScroll:true})
  }
  first.onclick=last.onclick=()=>dismiss()
  dialog.oncancel=e=>{e.preventDefault();dismiss()}
  dialog.onkeydown=e=>{
    if(e.key!=='Tab') return
    if(e.target===(e.shiftKey?first:last)) {
      e.preventDefault()
      const next=e.shiftKey?last:first
      next.focus()
    }
  }

  // Give a verification window priority without marking the notice as read.
  function resume() {
    if(!login.hidden && dialog.open) {
      pending=true
      dismiss(false)
    } else if(pending && login.hidden && !document.hidden) open()
  }
  if(pending) {
    observer=new MutationObserver(resume)
    observer.observe(login,{attributes:true,attributeFilter:['hidden']})
    document.addEventListener('visibilitychange',resume)
    requestAnimationFrame(resume)
  }
  return {dialog,dismiss}
}
