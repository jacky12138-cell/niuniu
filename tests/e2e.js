;(async()=>{
  const host=chrome.webview
  const wait=ms=>new Promise(r=>setTimeout(r,ms))
  const until=async (predicate,ms)=>{
    const deadline=Date.now()+ms
    while(!predicate() && Date.now()<deadline) await wait(200)
    return predicate()
  }
  const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)]
  const errors=[], reports={}, checks=[]
  const interaction=[]
  let qualitySwitch={status:'pending'}
  function record(id,report,direct) {
    if(report.stage==='live'||report.stage==='intro') reports[id]={...report,direct}
    else if(report.stage==='ready') delete reports[id]
  }
  host.addEventListener('message',e=>{
    if(e.data.type==='player') record(e.data.id,JSON.parse(e.data.report),true)
    if(e.data.type==='portal') {
      const {mode,status,room,composer}=e.data
      interaction.push({mode,status,room,composer})
    }
  })
  const assert=(label,value)=>{checks.push({label,ok:!!value});if(!value) errors.push(label)}
  addEventListener('error',e=>errors.push(e.message+' '+e.lineno))
  addEventListener('unhandledrejection',e=>errors.push(String(e.reason)))
  addEventListener('message',e=>{
    if(e.origin==='https://www.huya.com' && e.data?.kind==='nn-video') record(e.data.id,e.data,false)
  })
  const start=Date.now()
  const save=async n=>{
    const players=all('.tile').map(t=>{
      const id=t.dataset.id, v=reports[id]||{}
      return {id,state:t.dataset.state,account:v.account,direct:v.direct,level:t.querySelector('.roomVolume')?.valueAsNumber,muted:v.muted,volume:v.volume,gain:v.faders,width:v.width,height:v.height,sec:+(v.time||0).toFixed(2),frames:v.frames,drop:v.drops,buffer:+(v.buffer||0).toFixed(1),quality:v.quality,options:v.qualityOptions,selected:v.selected}
    })
    const stats={after:Date.now()-start,errors,checks,interaction,direct:window.nnTestDirect===true,qualitySwitch,hidden:document.hidden,players,mode:$('#listening [aria-pressed=true]')?.id,audible:all('.tile.audible').length,
      live:all('.person:not(.away)').length,chat:all('.line').length,chatReady:$('#chatState').title,scroll:$('#hold').title,
      heading:$('#stageTitle').textContent,main:$('.selected.tile')?.dataset.id,layout:$('#layouts .active')?.value,win:[innerWidth,innerHeight],
      theme:document.documentElement.dataset.theme,barOverflow:$('#bar').scrollWidth-innerWidth,rooms:all('.person').length,staged:all('.included').length,download:$('#speed').textContent}
    host.postMessage('save|'+n+'|'+JSON.stringify(stats,null,2))
    await wait(500)
  }
  const click=sel=>{const el=$(sel); if(el)el.click();else errors.push('Missing '+sel)}
  async function testQualitySwitch() {
    for(const tile of all('.tile[data-state="playing"]')) {
      const id=tile.dataset.id, before=reports[id]
      if(!before?.quality || !before.qualityOptions?.length) continue
      const tier=before.qualityOptions.slice().reverse().find(t=>t.locked===false && t.label!==before.quality && !/自动|登录|扫码|付费|专享|VIP/i.test(t.label))
      if(!tier) continue
      const rate=tile.querySelector('.rate')
      rate.click()
      const button=all('#menu [data-mode^="huya:"]:enabled').find(b=>b.dataset.mode==='huya:'+tier.label)
      if(!button) {
        dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
        continue
      }
      button.click()
      // The menu changes before the new stream starts. Wait for playback
      // and two progressing samples, even when the CDN switches slowly.
      let atTier
      const confirmed=await until(()=>{
        const frame=reports[id]
        if(!frame || frame.stage!=='live' || frame.paused || frame.quality!==tier.label ||
           frame.selected!==tier.label || !frame.width || !frame.frames) return false
        if(tier.label==='超清' && before.width<=820 && frame.width<=before.width) return false
        if(atTier && frame.frames>atTier.frames && frame.time>atTier.time) return true
        atTier=frame
        return false
      },17000)
      const after=reports[id]
      const ok=confirmed && after?.stage==='live' && !after.paused && after.quality===tier.label && after.selected===tier.label
      qualitySwitch={id,from:before.quality,to:tier.label,actual:after?.quality,
        before:[before.width,before.height],after:[after?.width,after?.height],selected:after?.selected,
        paused:after?.paused,status:ok?'passed':'failed'}
      assert('manual quality change confirmed by Huya player',ok)
      rate.click()
      click('#menu [data-mode="default"]')
      return
    }
    qualitySwitch={status:'unavailable'}
  }
  try{
    host.postMessage('resize|1920|1032')
    await wait(1500)
    const notice=$('#notice')
    assert('notice appears before login',notice.open && $('main').inert && $('#bar').inert && $('#loginOverlay').hidden)
    assert('notice email shown once and fully visible',$('#noticeEmail').value.endsWith('@qq.com') &&
      $('#noticeEmail').scrollWidth<=$('#noticeEmail').clientWidth+1 && !$('#openNotice'))
    const acknowledged=()=>JSON.parse(localStorage.getItem('nn-live-v1')).noticeSeen===1
    assert('notice close not yet acknowledged',!acknowledged())
    await save(60)
    assert('players initialize behind notice',await until(()=>!!$('.tile iframe')||Object.keys(reports).length>0,10000))
    const originalTheme=document.documentElement.dataset.theme
    document.documentElement.dataset.theme='light'
    host.postMessage('resize|900|570')
    await wait(300)
    const box=notice.getBoundingClientRect()
    assert('notice fits compact mode',box.top>=0 && box.bottom<=innerHeight && notice.scrollHeight<=notice.clientHeight+1)
    await save(61)
    document.documentElement.dataset.theme=originalTheme
    click('#noticeDone')
    assert('notice closes and saves acknowledgement',!notice.open && !$('main').inert && !$('#bar').inert &&
      acknowledged())
    document.dispatchEvent(new Event('visibilitychange'))
    assert('notice does not reappear',!notice.open)
    assert('calf icon loaded',$('.brand img').naturalWidth===128 && $('.brand img').src.endsWith('mark.png'))
    assert('default single', $('#solo').getAttribute('aria-pressed')==='true')
    const overflow=[]
    for(const width of [880,961,1131,1201,1280,1321,1381,1471,1600,1700,1800,1861,1920]) {
      host.postMessage('resize|'+width+'|'+(width>=1600?1032:760))
      await wait(200)
      const themeButton=$('#theme').getBoundingClientRect()
      if($('#bar').scrollWidth>innerWidth || themeButton.width<28 || themeButton.right>innerWidth)
        overflow.push([innerWidth,$('#bar').scrollWidth,themeButton.width])
    }
    assert('toolbar fits '+JSON.stringify(overflow),!overflow.length)
    // A slow first metadata batch can replace all four provisional tiles.
    const playing=()=>all('.tile[data-state="playing"]').length>=2 && $('.selected.tile')?.dataset.state==='playing'
    await until(playing,31000)
    assert('live rooms ready before account checks',playing())
    await save(40)
    assert('11 rooms',all('.person').length===11)
    assert('guest login entry',$('#account').offsetWidth>0 && $('#startChat').offsetWidth>0 && !$('#chatDock').offsetWidth)
    const probeRoom=$('.selected.tile').dataset.id
    // Exercise the same-origin account page without requesting a login dialog.
    const probed=()=>interaction.some(x=>x.room===probeRoom && ['probe','roomProbe'].includes(x.mode)&&x.status==='guest')
    for(const mode of ['probe','roomProbe']) {
      host.postMessage('portal|'+JSON.stringify({room:probeRoom,mode,x:0,y:0,w:1000,h:580,width:innerWidth,height:innerHeight,hide:true}))
      if(await until(probed,mode==='probe'?8000:18000)) break
    }
    assert('Huya account check reports guest',probed())
    host.postMessage('portal|close')
    const room=$('.selected.tile').dataset.id
    const guest=mode=>interaction.some(x=>x.room===room && x.status==='guest' && x.mode===mode)
    // Cold dock must initialize without visiting the full room first.
    host.postMessage('portal|'+JSON.stringify({room,mode:'dock',x:1540,y:880,w:329,h:54,width:innerWidth,height:innerHeight,hide:false}))
    assert('cold dock reports without full interaction',await until(()=>guest('dock'),18000))
    assert('guest prompt is not a usable composer',interaction.some(x=>x.room===room&&x.mode==='dock'&&x.status==='guest'&&!x.composer))
    host.postMessage('portal|close')
    const fullRoom=$('.selected.tile').dataset.id
    click('#official')
    assert('in-app Huya window',$('#huyaPane').offsetHeight>300)
    assert('official guest detected',await until(()=>interaction.some(x=>x.room===fullRoom && x.status==='guest' && x.mode==='full'),18000))
    await save(56)
    click('#closePortal')
    assert('back from room',$('#loginOverlay').hidden && !$('#bar').inert)
    assert('four slots',all('.tile,.empty').length===4)
    const query=$('#query')
    query.value='dank'
    query.dispatchEvent(new Event('input'))
    assert('filter by alias',all('.person').length===1 && $('.person')?.dataset.id==='dank1ng')
    const avatarsReady=()=>$('#rail').offsetWidth>0 && $('#rail').offsetWidth<=74 &&
      !$('.person .meta').offsetWidth && $('#hideLeft').offsetWidth>0 &&
      all('.person .avatar').length===11 && all('.person .avatar').every(a=>a.offsetWidth>=26 && a.offsetHeight>=26)
    click('#hideLeft')
    assert('collapse keeps all avatars, even from search',avatarsReady() && !query.value)
    assert('avatar rail retains live marker',$('.person .livePin')?.offsetWidth>0)
    assert('avatar rail preference saved',JSON.parse(localStorage.getItem('nn-live-v1')).hideLeft===true)
    const selectedBefore=$('.person.selected').dataset.id
    const other=$('.person.included:not(.selected)')
    other?.querySelector('.avatar').click()
    assert('avatar changes main room',other && $('.tile.selected').dataset.id===other.dataset.id && $('.person.selected').dataset.id===other.dataset.id)
    if(other) {
      const order=()=>all('.tile').sort((a,b)=>a.dataset.slot-b.dataset.slot).map(el=>el.dataset.id)
      const before=order()
      const drag=(id,target)=>{
        const dataTransfer=new DataTransfer()
        const avatar=$('.person[data-id="'+id+'"] .avatar')
        const tile=$('.tile[data-id="'+target+'"]')
        const event=k=>new DragEvent(k,{bubbles:true,cancelable:true,dataTransfer})
        avatar.dispatchEvent(event('dragstart'))
        tile.dispatchEvent(event('dragover'))
        tile.dispatchEvent(event('drop'))
      }
      drag(other.dataset.id,selectedBefore)
      assert('avatar drop exchanges positions',order()[before.indexOf(selectedBefore)]===other.dataset.id)
      drag(selectedBefore,other.dataset.id)
      assert('avatar drop restores order',String(order())===String(before))
    }
    click('.person[data-id="'+selectedBefore+'"] .avatar')
    click('#clean')
    assert('clean mode hides both rails',!$('#rail').offsetWidth && !$('#chat').offsetWidth)
    click('#clean')
    assert('clean mode restores avatar rail',avatarsReady())
    click('#hideLeft')
    assert('restore full roster',$('#rail').offsetWidth>=190 && $('.person .meta').offsetWidth>0)
    click('#hold')
    assert('hold chat',$('#jump').classList.contains('visible'))
    click('#jump')
    click('#filter')
    click('#sizes button[value="13"]')
    click('#apply')
    assert('font size',$('#messages').style.fontSize==='13px')
    click('#filter')
    click('#sizes button[value="15"]')
    click('#apply')
    click('#details')
    assert('metrics',document.body.classList.contains('stats'))
    click('#details')
    await wait(11200)
    await save(41)
    click('.tile:nth-child(2) [data-action="sound"]')
    click('#merged')
    await wait(3500)
    assert('one selected',$('.selected.tile')?.dataset.slot==='1' && all('.audible.tile').length===1)
    assert('room faders only in mix',!$('.roomFader').offsetWidth)
    assert('mixed chat',$('#merged').classList.contains('active'))
    assert('one clear target in merged chat',$('#toRoom strong').textContent===$('.selected.tile .tileInfo strong').textContent)
    await save(42)
    const theme=()=>document.documentElement.dataset.theme
    const savedTheme=()=>JSON.parse(localStorage.getItem('nn-live-v1')).theme
    const themeChanges=[]
    window.addEventListener('themechange',()=>themeChanges.push(theme()))
    const darkPanel=getComputedStyle($('#chat')).backgroundColor
    const darkVideo=getComputedStyle($('.screen')).backgroundColor
    const screens=all('.screen')
    assert('default dark theme and sun button',theme()==='dark' && $('#theme').dataset.set==='Sun' && $('#theme svg').childElementCount>0)
    click('#theme')
    assert('light theme and moon button',theme()==='light' && savedTheme()==='light' && $('#theme').dataset.set==='Moon' && $('#theme svg').childElementCount>0)
    assert('light chat and roster, dark video',getComputedStyle($('#chat')).backgroundColor!==darkPanel &&
      getComputedStyle($('#chat')).backgroundColor===getComputedStyle($('#rail')).backgroundColor && getComputedStyle($('.screen')).backgroundColor===darkVideo)
    await wait(180)
    await save(59)
    click('#theme')
    assert('dark theme restored',theme()==='dark' && savedTheme()==='dark' && getComputedStyle($('#chat')).backgroundColor===darkPanel)
    assert('theme changes notify host and keep players',themeChanges.join(',')==='light,dark' && screens.every(el=>el.isConnected))
    const ids=()=>all('.tile.audible').map(el=>el.dataset.id)
    const available=()=>all('.tile [data-action="sound"]:enabled').length
    click('#mix')
    await wait(2450)
    assert('mix enabled on all available tiles',ids().length===available()&&ids().length>1)
    await save(50)
    dispatchEvent(new KeyboardEvent('keydown',{key:'l'}))
    assert('compact listening indicators',avatarsReady() && all('.person .add .equalizer').filter(e=>e.offsetWidth>0).length===ids().length)
    await save(58)
    dispatchEvent(new KeyboardEvent('keydown',{key:'l'}))
    click('.tile:nth-child(1) .screen')
    assert('picture focus preserves audio mix',ids().length===available())
    const faders=all('.roomVolume:enabled')
    const setLevel=(input,v)=>{
      input.value=v
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
    assert('separate level for each room',faders.length===available() && faders.every(f=>f.offsetWidth>=50 && f.value==='100'))
    const activeId=$('.selected.tile').dataset.id
    const second=faders[1]
    const secondId=second.closest('.tile').dataset.id
    second.focus()
    second.click()
    setLevel(second,30)
    second.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:-120}))
    assert('wheel controls one channel',second.value==='35' && $('#volume').value==='42')
    assert('adjusting another channel keeps picture focus',activeId===$('.selected.tile').dataset.id && !second.closest('[draggable="true"]'))
    assert('remembered by room',JSON.parse(localStorage.getItem('nn-live-v1')).roomVolumes[secondId]===35)
    setLevel(second,0)
    assert('zero stops one channel',ids().length===available()-1 && !ids().includes(secondId))
    setLevel(second,35)
    second.blur()
    await wait(2400)
    await save(54)
    const levelsMatch=()=>all('.tile[data-state="playing"]').every(el=>{
      const v=reports[el.dataset.id]
      const gain=Number($('#volume').value)/100/Math.sqrt(available())*el.querySelector('.roomVolume').valueAsNumber/100
      return v&&!v.muted && Math.abs(v.volume-gain)<.001 && (v.faders||[]).every(g=>Math.abs(g-gain)<.001)
    })
    assert('independent audio in playing rooms',levelsMatch())
    click('.tile:nth-child(2) [data-action="sound"]')
    assert('individual exclusion',ids().length===available()-1&&!$('.tile:nth-child(2)').classList.contains('audible'))
    await wait(1500)
    await save(51)
    click('#mute')
    assert('master mute',ids().length===0)
    await wait(1500)
    await save(52)
    click('#mute')
    assert('master restore preserves individual exclusion',ids().length===available()-1)
    click('#mix')
    assert('all restores excluded channels',ids().length===available())
    assert('restore retains fader',second.value==='35')
    click('#solo')
    assert('single restored',ids().length===1&&$('.tile.selected').classList.contains('audible'))
    await wait(2400)
    const quietOthers=()=>all('.tile:not(.selected)[data-state="playing"]').every(el=>{
      const v=reports[el.dataset.id]
      return v?.muted && (v.faders||[]).every(gain=>!gain||gain<.001)
    })
    assert('rapid switches silence non-selected audio outputs',quietOthers())
    await save(53)
    click('#mute');click('#mix')
    assert('select mix from muted',ids().length===available())
    assert('solo round trip retains fader',second.value==='35')
    faders.forEach((f,i)=>setLevel(f,[85,35,65,100][i]))
    click('#layouts [value="11"]')
    await wait(21500)
    await save(43)
    const nextCapture=Date.now()+17500
    await testQualitySwitch()
    await wait(Math.max(0,nextCapture-Date.now()))
    await save(44)
    const qualityTile=all('.tile').find(t=>reports[t.dataset.id]?.qualityOptions?.length)
    assert('live quality options',!!qualityTile)
    assert('correct player type',!!qualityTile && reports[qualityTile.dataset.id]?.direct===(window.nnTestDirect===true))
    if(qualityTile) {
      qualityTile.querySelector('.rate').click()
      assert('room menu lists official options',all('#menu [data-mode^="huya:"]').length>0)
      await save(57)
      dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
    }
    assert('mix preserved on layout change',ids().length===available())
    const liveOutputs=all('.tile[data-state="playing"]').map(el=>reports[el.dataset.id])
    assert('mixed player volumes',liveOutputs.length>1 && liveOutputs.every(v=>v && !v.muted && v.volume>0))
    assert('full mix gains after layout change',levelsMatch())
    setLevel($('#volume'),60)
    await wait(2400)
    assert('master scales channels proportionally',levelsMatch())
    await save(55)
    setLevel($('#volume'),42)
    const firstTile=$('.tile'), foot=firstTile.querySelector('.tileFoot'), slider=firstTile.querySelector('.roomVolume')
    const clipped=[]
    for(const width of [135,169,200,217,269,270,304,371,461,531,615]){
      firstTile.style.width=width+'px'
      if(foot.scrollWidth>foot.clientWidth+1 || slider.offsetWidth<50 || firstTile.querySelector('.tileInfo').clientWidth<26) clipped.push(width)
    }
    assert('room controls fit tile widths '+clipped,!clipped.length)
    firstTile.style.width='178px'
    slider.focus()
    assert('compact fader accessible',getComputedStyle(slider).opacity==='1' && slider.offsetWidth>=100)
    slider.blur()
    firstTile.style.removeProperty('width')
    click('#solo')
    click('#layouts [value="6"]')
    host.postMessage('resize|1280|760')
    await wait(6000)
    await save(45)
    const countBeforePause=all('.tile').length
    click('#pauseAll')
    await wait(500)
    assert('paused resources released',countBeforePause>0 && all('.tile iframe').length===0 && all('.tile[data-state="paused"]').length===countBeforePause)
    await save(46)
    click('#layouts [value="4"]')
    click('#pauseAll')
    click('#current')
    click('#mute')
    host.postMessage('resize|1920|1032')
    await wait(19500)
    await save(47)
    click('.selected.tile [data-action="zoom"]')
    await wait(1000)
    assert('focus mode',all('.tile').filter(t=>t.offsetWidth).length===1)
    await save(48)
    click('#back')
    host.postMessage('resize|900|570')
    await wait(600)
    assert('short window shows 11 avatars',avatarsReady() && $('#roster').scrollHeight<=$('#roster').clientHeight+1)
    click('#hideLeft')
    assert('expand in narrow window',$('#rail').offsetWidth>=190 && $('#query').offsetWidth>0)
    host.postMessage('resize|1280|720')
    await wait(250)
    host.postMessage('resize|900|570')
    await wait(250)
    assert('narrow expansion survives resize',$('#rail').offsetWidth>=190 && $('.person .meta').offsetWidth>0)
    click('#hideLeft')
    assert('collapse in narrow window',avatarsReady())
    click('#quality')
    assert('quality menu',all('#menu .choice').length===3)
    assert('narrow toolbar',$('#bar').scrollWidth<=innerWidth)
    await save(49)
  } catch(e){ errors.push(e.message) ; await save(99) }
  localStorage.clear()
  await wait(500)
  host.postMessage('close')
})()
