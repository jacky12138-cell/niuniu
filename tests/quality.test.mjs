import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {LivePlayer} from '../src/web/player.js'

// Exercise the same embedded script as WebView2, without a login or a network.
const script=readFileSync(new URL('../src/native/embed.js',import.meta.url),'utf8')
function room() {
  const clicks=[],messages=[],events={}
  const shell='https://niuniu.local',id='dank1ng'
  const parent={postMessage:data=>messages.push(data)}
  let time=12000
  class Media {}
  const video=Object.assign(new Media(),{
    closest:()=>true,videoWidth:1280,videoHeight:720,currentTime:6,readyState:4,
    getVideoPlaybackQuality:()=>({totalVideoFrames:100}),buffered:{length:0}
  })
  const current={textContent:'流畅'}
  const option=(label,badge,enabled)=>({
    enabled,matches:()=>false,click:()=>clicks.push(label),
    querySelector:q=>q==='span'?{textContent:label}:badge
  })
  const tiers=[option('原画',{textContent:'请先登录'}),option('蓝光8M',{textContent:''},0),
    option('超清'),option('流畅'),option('自动(流畅)')]
  const document={
    createElement:()=>({}),addEventListener(){},
    querySelector:q=>q==='#player-video video'?video:q==='.player-videotype-cur'?current:null,
    querySelectorAll:q=>q==='.player-videotype-list li'?tiers:[]
  }
  const window={top:parent,parent,jQuery:el=>({data:()=>({iEnable:el.enabled})})}
  runInNewContext('((allow)=>{'+script+'})(["dank1ng"])',{
    window,document,parent,HTMLMediaElement:Media,location:{origin:'https://www.huya.com',pathname:'/'+id},
    Date:{now:()=>time},addEventListener:(k,fn)=>{events[k]=fn},setInterval:fn=>{events.sample=fn}
  })
  const sample=(delay=1100)=>{time+=delay;events.sample();return messages.at(-1)}
  const select=(quality,origin=shell)=>events.message({origin,source:parent,data:{kind:'nn-set',id,quality,exact:true}})
  return {tiers,current,clicks,select,sample}
}

test('tier labels come from the live menu, with access checks refreshed in-place',()=>{
  const r=room()
  const list=r.sample().qualityOptions
  assert.deepEqual(Array.from(list,item=>item.label),['原画','蓝光8M','超清','流畅','自动'])
  assert.equal(list[0].reason,'需登录')
  assert.equal(list[1].locked,true)
  r.select('原画')
  r.sample()
  assert.equal(r.sample(5000).qualityError,'原画')
  assert.deepEqual(r.clicks,[])
  r.tiers[1].enabled=1
  r.select('蓝光8M')
  r.tiers[0].querySelector('.bitrate-right-btn').hidden=true
  assert.equal(r.sample().qualityOptions[0].locked,false)
  assert.equal(r.sample().qualityOptions[1].locked,false)
  assert.deepEqual(r.clicks,['蓝光8M'])
})

test('manual changes use only the matching menu item, even at a similar resolution',()=>{
  const r=room()
  r.select('超清','https://example.org')
  r.sample()
  assert.deepEqual(r.clicks,[])
  r.select('超清')
  r.sample()
  r.sample(5000)
  assert.deepEqual(r.clicks,['超清'])
  r.current.textContent='自动(高清)'
  r.select('自动')
  assert.equal(r.sample().quality,'自动')
  assert.deepEqual(r.clicks,['超清'])
})

test('the shell separates exact room tiers from smart mode and falls back on refusal',t=>{
  globalThis.document={hidden:true}
  t.after(()=>{delete globalThis.document})
  const notices=[]
  const p=Object.create(LivePlayer.prototype)
  p.hooks={config:()=>({quality:'auto',count:4}),qualityNotice:msg=>notices.push(msg)}
  p.manual='huya:原画'
  p.data={}
  assert.equal(p.rate,'原画')
  p.sample({stage:'live',time:1,frames:0,quality:'高清',qualityError:'原画',
    qualityOptions:[null,{label:'<img>'},{label:'原画',locked:true,reason:'需登录'},{label:'高清',locked:false}]})
  assert.deepEqual(p.qualityOptions.map(o=>o.label),['原画','高清'])
  assert.equal(p.currentRate.label,'高清')
  assert.equal(notices.length,1)
  assert.equal(p.manual,'default')
  assert.equal(p.rate,'流畅')
})

test('a first-party room keeps its player on focus, and drops it when paused',t=>{
  globalThis.window={addEventListener(){},removeEventListener(){}}
  const sent=[]
  const room={id:'116864',state:'ON',liveId:'one'}
  const p=new LivePlayer({},room,{
    send:m=>sent.push(m),layout(){},changed(){},overlay:()=>({live:true}),
    backup:()=>false,config:()=>({quality:'auto',count:4,direct:true})
  })
  t.after(()=>{p.destroy();delete globalThis.window})
  p.connect()
  const first=p.nativeToken
  assert.ok(first>0)
  assert.equal(sent[0],'nativeOpen|116864|'+first)
  p.update(room)
  p.manual='huya:超清'
  p.audio(true,35)
  const cfg=JSON.parse(sent.at(-1).split('|')[2])
  assert.deepEqual([cfg.token,cfg.id,cfg.quality,cfg.exact,cfg.on,cfg.volume],[first,room.id,'超清',true,true,.35])
  assert.equal(sent.filter(m=>m.startsWith('nativeOpen')).length,1)
  p.pause(true)
  assert.equal(sent.at(-1),'nativeClose|116864|'+first)
  assert.equal(p.nativeToken,0)
  p.paused=false
  p.connect()
  assert.notEqual(p.nativeToken,first)
})
