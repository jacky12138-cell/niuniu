// Executed only in the app's first-party Huya view. The user types into
// Huya's own fields. Do not inspect form values or handle the Send button.
(room,mode,dock={})=>{
  const accountPage=mode==='login' || mode==='probe'
  if(window!==window.top || location.origin!=='https://www.huya.com' ||
    location.pathname!==(accountPage?'/g':'/'+room) ||
    (accountPage && location.search && (mode!=='login' || location.search!=='?evt_fe=login'))) return null
  const find=s=>document.querySelector(s)
  const header='#J_duyaHeaderRight '
  const login=find(header+'a[class*="LoginHd--"]')
  const profile=find(header+'a[class*="UserHd--"]')
  const nick=(profile?.title || profile?.querySelector('img')?.alt || '').slice(0,48)
  if(accountPage) {
    // Huya opens its own dialog for evt_fe=login. Only observe its outer box.
    if(mode==='login' && !find('#nn-login') && document.head) {
      const style=document.createElement('style')
      style.id='nn-login'
      style.textContent=[
        'html,body{margin:0!important;min-width:0!important;overflow:hidden!important;background:#16171c!important}',
        '#root{visibility:hidden!important}',
        '#UDBSdkLgn-mask,.UDBSdkLgn-mask{background:#16171c!important;opacity:1!important}'
      ].join('')
      document.head.appendChild(style)
    }
    const box=find('#UDBSdkLgn-box') || find('.UDBSdkLgn-box') || find('#UDBSdkLgn_iframe')
    const rect=box?.getBoundingClientRect()
    const opened=!!(rect && rect.width>80 && rect.height>50 && getComputedStyle(box).visibility!=='hidden')
    return {status:profile?'signed':login?'guest':'pending',nick,opened,composer:false,challenge:false}
  }
  const message=find('#J_RoomChatSpeaker [class*="loginTips--"]')
  const limited=!!find('#J_RoomChatSpeaker [class*="loginTipsSpan--"]')
  const guest=!!message && !limited
  const input=find('#pub_msg_input')||find('#J_RoomChatSpeaker textarea')
  const submit=find('#msg_send_bt')
  const status=(profile || (input && !login && !guest))?'signed':login?'guest':'pending'
  const compact=mode==='dock'
  let style=find('#nn-official-dock')
  const w=Math.max(130,Math.min(900,dock.width||320))
  const h=Math.max(40,Math.min(160,dock.height||50))
  const layout=[w,h,!!dock.light].join('/')
  if(compact && document.head && style?.layout!==layout) {
    if(!style) {
      style=document.createElement('style')
      style.id='nn-official-dock'
      document.head.appendChild(style)
    }
    style.layout=layout
    const [panel,box,line,text,accent,ink]=dock.light?
      ['#fff','#f5f7fa','#d3dae2','#1a2432','#147347','#fff']:
      ['#16171c','#24262d','#414450','#f4f6fb','#a4f47c','#142113']
    // Keep the original textarea, composition events and send button in
    // their original DOM. Only their presentation changes in the dock.
    style.textContent=`
      html,body{overflow:hidden!important}
      #tipsOrchat{position:fixed!important;inset:auto 0 0 auto!important;width:${w}px!important;height:${h}px!important;z-index:2147483600!important;background:${panel}!important;display:block!important;border:0!important;box-shadow:none!important}
      #tipsOrchat .chat-room__ft__pannel{background:${panel}!important;border:0!important;box-shadow:none!important}
      #tipsOrchat .chat-room__ft,#tipsOrchat .chat-room__input,#J_RoomChatSpeaker{
        display:block!important;position:static!important;box-sizing:border-box!important;width:100%!important;height:100%!important;
        margin:0!important;padding:0!important;border:0!important;background:${panel}!important;overflow:visible!important}
      #tipsOrchat :is(.chat-emot,.chat-emotLnk,.room-chat-tools,#chatHostPic,#J_speechGuide){display:none!important}
      #J_RoomChatSpeaker textarea,#pub_msg_input,#J_RoomChatSpeaker [class*="loginTips--"],#msg_send_bt{
        position:fixed!important;inset:auto 67px 1px auto!important;z-index:2147483601!important;
        box-sizing:border-box!important;width:${w-68}px!important;height:${h-2}px!important;margin:0!important;
        color:${text}!important;background:${box}!important;border:1px solid ${line}!important;border-radius:9px!important;
        padding:7px 10px!important;font:14px/20px "Microsoft YaHei UI",sans-serif!important;resize:none!important;
        min-width:0!important;max-width:none!important;max-height:none!important}
      #pub_msg_input:focus,#J_RoomChatSpeaker textarea:focus{outline:0!important;border-color:${accent}!important}
      #msg_send_bt{display:flex!important;align-items:center!important;justify-content:center!important;right:0!important;
        width:60px!important;padding:0!important;background:${accent}!important;color:${ink}!important;
        border:0!important;font-weight:600!important;cursor:pointer!important}
      #msg_send_bt:hover{filter:brightness(.94)}
      #msg_send_bt:active{filter:brightness(.86)}
      #J_RoomChatSpeaker [class*="loginTips--"]{overflow:auto!important;padding:6px!important;font-size:12px!important}
    `
  }
  if(!compact && style) style.remove()
  // This is the interaction view, not one of the video tiles.
  const pause=find('#player-btn.player-pause-btn[title="暂停观看"]')
  if(mode!=='watch' && (input || message || limited) && pause && (!pause.hasAttribute('data-nn-paused') || compact)) {
    pause.setAttribute('data-nn-paused','1')
    pause.click()
  }
  if(mode==='watch') {
    const play=find('#player-btn.player-play-btn[data-nn-paused]')
    if(play) {
      play.removeAttribute('data-nn-paused')
      play.click()
    }
  }
  const challenge=compact && !!Array.from(document.querySelectorAll(
    'iframe[src*="captcha"],iframe[src*="verify"],.dlg .iframeDlg-cont iframe,.dlg.alertDlg,[role="dialog"][aria-modal="true"],.dui-dialog,#UDBSdkLgn-box,.UDBSdkLgn-box'
  )).find(el=>el.getBoundingClientRect().height>60 && getComputedStyle(el).visibility!=='hidden')
  const visible=el=>{
    if(!el || el.hidden) return false
    const rect=el.getBoundingClientRect()
    if(rect.width<20 || rect.height<16 || getComputedStyle(el).visibility==='hidden') return false
    if(!compact) return true
    if(rect.left<innerWidth-w-2 || rect.top<innerHeight-h-2 ||
        rect.right>innerWidth+2 || rect.bottom>innerHeight+2) return false
    const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)
    return hit===el || !!hit && el.contains(hit)
  }
  const composer=status==='signed' && !!input && !input.disabled && !input.readOnly &&
    visible(input) && visible(submit)
  return {status,nick,opened:false,composer,limited:limited && visible(message),challenge}
}
