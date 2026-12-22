;(async()=>{
  const host=chrome.webview
  const wait=ms=>new Promise(r=>setTimeout(r,ms))
  const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)]
  const errors=[], reports={}, checks=[]
  const interaction=[]
  host.addEventListener('message',e=>{
    if(e.data.type==='portal') {
      const {mode,status,room,composer}=e.data
      interaction.push({mode,status,room,composer})
    }
  })
  const assert=(label,value)=>{checks.push({label,ok:!!value});if(!value) errors.push(label)}
  addEventListener('error',e=>errors.push(e.message+' '+e.lineno))
  addEventListener('unhandledrejection',e=>errors.push(String(e.reason)))
  addEventListener('message',e=>{
    if(e.data?.kind==='nn-video' && e.data.stage!=='messages') reports[e.data.id]=e.data
  })
  const start=Date.now()
  const save=async n=>{
    const players=all('.tile').map(t=>{
      const id=t.dataset.id, v=reports[id]||{}
      return {id,state:t.dataset.state,level:t.querySelector('.roomVolume')?.valueAsNumber,muted:v.muted,volume:v.volume,gain:v.faders,width:v.width,height:v.height,sec:+(v.time||0).toFixed(2),frames:v.frames,drop:v.drops,buffer:+(v.buffer||0).toFixed(1),quality:v.quality,options:v.qualityOptions,selected:v.selected}
    })
    const stats={after:Date.now()-start,errors,checks,interaction,hidden:document.hidden,players,mode:$('#listening [aria-pressed=true]')?.id,audible:all('.tile.audible').length,
      live:all('.person:not(.away)').length,chat:all('.line').length,chatReady:$('#chatState').title,scroll:$('#hold').title,
      heading:$('#stageTitle').textContent,main:$('.selected.tile')?.dataset.id,layout:$('#layouts .active')?.value,win:[innerWidth,innerHeight],
      barOverflow:$('#bar').scrollWidth-innerWidth,rooms:all('.person').length,staged:all('.included').length,download:$('#speed').textContent}
    host.postMessage('save|'+n+'|'+JSON.stringify(stats,null,2))
    await wait(500)
  }
  const click=sel=>{const el=$(sel); if(el)el.click();else errors.push('Missing '+sel)}
  try{
    host.postMessage('resize|1920|1032')
    await wait(1500)
    assert('calf icon loaded',$('.brand img').naturalWidth===128 && $('.brand img').src.endsWith('mark.png'))
    assert('default single', $('#solo').getAttribute('aria-pressed')==='true')
    const overflow=[]
    for(const width of [880,961,1131,1280,1321,1381,1471,1600,1700,1800,1861,1920]) {
      host.postMessage('resize|'+width+'|'+(width>=1600?1032:760))
      await wait(200)
      if($('#bar').scrollWidth>innerWidth) overflow.push([innerWidth,$('#bar').scrollWidth])
    }
    assert('toolbar fits '+JSON.stringify(overflow),!overflow.length)
    await wait(12800)
    await save(40)
    assert('11 rooms',all('.person').length===11)
    assert('guest login entry',$('#account').offsetWidth>0 && $('#startChat').offsetWidth>0 && !$('#chatDock').offsetWidth)
    const room=$('.selected.tile').dataset.id
    click('#official')
    assert('in-app Huya window',$('#huyaPane').offsetHeight>300)
    await wait(11500)
    assert('official guest detected',interaction.some(x=>x.room===room && x.status==='guest' && x.mode==='full'))
    await save(56)
    host.postMessage('portal|'+JSON.stringify({room,mode:'dock',x:1540,y:880,w:329,h:100,width:innerWidth,height:innerHeight,hide:false}))
    await wait(2600)
    assert('first-party Huya composer in narrow dock',interaction.some(x=>x.room===room&&x.mode==='dock'&&x.composer))
    click('#closePortal')
    assert('back from room',$('#loginOverlay').hidden && !$('#bar').inert)
    assert('four slots',all('.tile,.empty').length===4)
    const query=$('#query')
    query.value='dank'
    query.dispatchEvent(new Event('input'))
    assert('filter by alias',all('.person').length===1 && $('.person')?.dataset.id==='dank1ng')
    query.value=''
    query.dispatchEvent(new Event('input'))
    click('#hideLeft')
    assert('collapse',!$('#rail').offsetWidth)
    click('#restoreLeft')
    assert('restore',$('#rail').offsetWidth>0)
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
    const ids=()=>all('.tile.audible').map(el=>el.dataset.id)
    const available=()=>all('.tile [data-action="sound"]:enabled').length
    click('#mix')
    await wait(2450)
    assert('mix enabled on all available tiles',ids().length===available()&&ids().length>1)
    await save(50)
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
    await wait(17500)
    await save(44)
    const qualityTile=all('.tile').find(t=>reports[t.dataset.id]?.qualityOptions?.length)
    assert('live quality options',!!qualityTile)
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
    click('#quality')
    assert('quality menu',all('#menu .choice').length===3)
    assert('narrow toolbar',$('#bar').scrollWidth<=innerWidth)
    await save(49)
  } catch(e){ errors.push(e.message) ; await save(99) }
  localStorage.clear()
  await wait(500)
  host.postMessage('close')
})()
