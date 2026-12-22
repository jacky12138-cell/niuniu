// Executed only in the app's first-party Huya view. The user types into
// Huya's own fields. Do not inspect form values or handle the Send button.
(room,mode)=>{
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
  const guest=find('#J_RoomChatSpeaker [class*="loginTips--"]')
  const input=find('#J_RoomChatSpeaker textarea')
  const submit=find('#msg_send_bt')
  const status=(profile || (input && !login && !guest))?'signed':login?'guest':'pending'
  const compact=mode==='dock'
  let style=find('#nn-official-dock')
  if(compact && !style && document.head) {
    style=document.createElement('style')
    style.id='nn-official-dock'
    style.textContent=[
      'html,body{margin:0!important;min-width:0!important;overflow:hidden!important;background:#16171c!important}',
      '#root{visibility:hidden!important}',
      '#tipsOrchat{position:fixed!important;inset:auto 0 0!important;width:auto!important;height:100px!important;visibility:visible!important;z-index:12!important}',
      '#chatHostPic{display:none!important}.chat-room__input{margin-left:0!important}',
      '.chat-room__ft{background:#16171c!important;color:#eef0f5!important;border:0!important}',
      '.chat-room__input,#J_RoomChatSpeaker textarea{background:#24262d!important;color:#f4f6fb!important;font-size:14px!important}',
      '.chat-room__input{border:1px solid #414450!important;border-radius:7px!important}',
      '#J_RoomChatSpeaker textarea{padding:6px 9px!important;border-radius:6px 0 0 6px!important}',
      '#J_RoomChatSpeaker textarea:focus{outline:1px solid #a4f47c!important}',
      '#msg_send_bt.btn-sendMsg-enable{background:#a4f47c!important;color:#142113!important;border-radius:0 6px 6px 0!important}',
      '#J_RoomChatSpeaker [class*="loginTips--"]{color:#e2e5ed!important}'
    ].join('')
    document.head.appendChild(style)
  }
  if(!compact && style) style.remove()
  // This is the interaction view, not one of the video tiles.
  const pause=find('#player-btn.player-pause-btn[title="暂停观看"]')
  if(mode!=='watch' && pause && (!pause.hasAttribute('data-nn-paused') || compact)) {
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
  return {status,nick,opened:false,composer:!!((input || guest) && submit),challenge}
}
