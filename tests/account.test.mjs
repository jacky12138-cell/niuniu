import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source=readFileSync(new URL('../src/native/official.js',import.meta.url),'utf8')
function fixture() {
  let logins=0,pauses=0
  const ui=new Map()
  const rect=(left,width)=>()=>({left,top:711,right:left+width,bottom:759,height:48,width})
  const field={get value(){throw Error('Form fields are private')},getBoundingClientRect:rect(901,252),contains:()=>false}
  const clickable=fn=>{
    const state=new Set()
    return {click:fn,hasAttribute:k=>state.has(k),setAttribute:k=>state.add(k)}
  }
  const login='#J_duyaHeaderRight a[class*="LoginHd--"]'
  const profile='#J_duyaHeaderRight a[class*="UserHd--"]'
  ui.set(login,clickable(()=>logins++))
  ui.set('#msg_send_bt',{getBoundingClientRect:rect(1160,60),click(){throw Error('Sending is only for the user')}})
  ui.set('#player-btn.player-pause-btn[title="暂停观看"]',clickable(()=>pauses++))
  const win={}
  win.top=win
  const document={
    querySelector:q=>ui.get(q),
    elementFromPoint:x=>x>1159?ui.get('#msg_send_bt'):ui.get('obstruction')||field,
    querySelectorAll:()=>[],
    createElement:()=>({remove(){ui.delete('#'+this.id)}}),
    head:{appendChild:el=>ui.set('#'+el.id,el)},
    get cookie(){throw Error('Cookie reads are not used')}
  }
  const location={origin:'https://www.huya.com',pathname:'/116864'}
  const inspect=runInNewContext(source,{document,window:win,location,innerWidth:1220,innerHeight:760,getComputedStyle:()=>({visibility:'visible'})})
  return {
    check:(mode='full',options)=>inspect('116864',mode,options),
    enter(){ui.delete(login);ui.set(profile,{title:'示例昵称'});ui.set('#pub_msg_input',field)},
    location,ui,win,logins:()=>logins,pauses:()=>pauses
  }
}
test('quick login waits for the visible official dialog without clicking login or touching the player',()=>{
  const h=fixture()
  assert.equal(h.check().status,'guest')
  assert.equal(h.check('login'),null)
  h.location.pathname='/g'
  h.location.search='?evt_fe=login'
  assert.equal(h.check('login').opened,false)
  assert.ok(h.ui.has('#nn-login'))
  h.ui.set('#UDBSdkLgn-box',{getBoundingClientRect:()=>({height:0,width:0})})
  assert.equal(h.check('login').opened,false)
  h.ui.set('#UDBSdkLgn-box',{getBoundingClientRect:()=>({height:400,width:660})})
  assert.equal(h.check('login').opened,true)
  h.enter()
  assert.equal(h.check('login').status,'signed')
  assert.equal(h.logins(),0)
  assert.equal(h.pauses(),0) // do not stop bootstrapping before the speaker mounts
})
test('manual login and a background check leave the official header intact',()=>{
  const h=fixture()
  h.location.pathname='/g'
  h.ui.set('#J_RoomChatSpeaker textarea',{})
  assert.equal(h.check('probe').status,'guest')
  assert.equal(h.check('loginPage'),null)
  assert.equal(h.check('dock'),null)
  h.enter()
  assert.equal(h.check('probe').nick,'示例昵称')
  h.location.pathname='/116864'
  assert.equal(h.check('loginPage').status,'signed')
  assert.equal(h.ui.has('#nn-login'),false)
  assert.equal(h.logins(),0)
})
test('signed-in mode uses the native speaker and leaves sending to the user',()=>{
  const h=fixture()
  h.enter()
  const r=h.check('dock')
  assert.equal(r.status,'signed')
  assert.equal(r.nick,'示例昵称')
  assert.equal(r.composer,true)
  assert.ok(h.ui.has('#nn-official-dock'))
  assert.equal(h.pauses(),1)
  h.check('full')
  assert.equal(h.ui.has('#nn-official-dock'),false)
  assert.equal(h.logins(),0)
})
test('guest login tips and a zero-sized, hidden or disabled field never count as a ready composer',()=>{
  const h=fixture()
  const guest='#J_RoomChatSpeaker [class*="loginTips--"]'
  h.ui.set(guest,{})
  assert.equal(h.check('dock').composer,false)
  h.ui.delete(guest)
  h.enter()
  const input=h.ui.get('#pub_msg_input')
  const measure=input.getBoundingClientRect
  input.getBoundingClientRect=()=>({width:0,height:0})
  assert.equal(h.check('dock').composer,false)
  input.getBoundingClientRect=measure
  input.disabled=true
  assert.equal(h.check('dock').composer,false)
  input.disabled=false
  h.ui.set('obstruction',{})
  assert.equal(h.check('dock').composer,false)
  h.ui.delete('obstruction')
  assert.equal(h.check('dock',{width:150,height:50}).composer,false)
  assert.equal(h.check('dock',{width:320,height:50,light:true}).composer,true)
  assert.ok(h.ui.get('#nn-official-dock').textContent.includes('#147347'))
  assert.equal(h.check('dock',{width:320,height:50,light:false}).composer,true)
  assert.ok(h.ui.get('#nn-official-dock').textContent.includes('#a4f47c'))
})
test('untrusted URLs, nested pages and other rooms are ignored',()=>{
  const h=fixture()
  h.location.pathname='/other'
  assert.equal(h.check('login'),null)
  h.location.pathname='/g'
  h.location.search='?other'
  assert.equal(h.check('login'),null)
  h.location.search='?evt_fe=login'
  assert.equal(h.check('probe'),null)
  assert.equal(h.check('loginPage'),null)
  h.location.origin='https://www.huya.com.invalid'
  assert.equal(h.check('login'),null)
  h.location.origin='https://www.huya.com'
  h.win.top={}
  assert.equal(h.check('login'),null)
  assert.equal(h.logins()+h.pauses(),0)
})

const shell=readFileSync(new URL('../src/web/account.js',import.meta.url),'utf8')
  .replace(/^import .*$/m,'').replace('export class HuyaAccount','class HuyaAccount')
function shellFixture(recheckLogin=false,waitForRoom=false) {
  const widgets=new Map(),timers=new Map(),refresh=[],requests=[]
  const $=s=>{
    if(!widgets.has(s)) widgets.set(s,{
      hidden:false,before(){},focus(){},classList:{add(){},remove(){},toggle(){},contains(){return false}},
      get offsetWidth(){return this.hidden?0:750},
      querySelector:x=>$(s+' '+x),getBoundingClientRect:()=>({left:0,top:0,width:750,height:440})
    })
    return widgets.get(s)
  }
  class Observer { observe(){} }
  $('#menu').hidden=true
  const HuyaAccount=runInNewContext(shell+'\nHuyaAccount',{
    $,document:{body:$('body'),documentElement:{dataset:{theme:'dark'}}},matchMedia:()=>({matches:false}),
    innerWidth:1280,innerHeight:720,ResizeObserver:Observer,MutationObserver:Observer,
    toast(){},closeMenu(){},send:m=>requests.push(m),
    setTimeout:(f,t)=>{timers.set(f,t);return f},clearTimeout:f=>timers.delete(f)
  })
  const room={id:'116864',name:'示例',state:'ON'}
  const account=new HuyaAccount({recheckLogin},()=>{},action=>refresh.push(action),room,waitForRoom)
  const report=(mode,status,args={})=>account.receive({type:'portal',room:room.id,mode,status,...args})
  return {account,room,report,refresh,requests,timers,$}
}

test('the fallback ignores late login reports, then a successful login opens the current chat dock',()=>{
  const {account,room,report,refresh,timers,$}=shellFixture()
  account.update(room,false,false)
  account.open()
  report('login','guest',{opened:false})
  assert.ok(timers.has(account.waiting))
  report('login','guest',{opened:true})
  assert.ok(!timers.has(account.waiting))
  $('#loginPage').onclick()
  report('login','signed')
  assert.equal(account.panel,'loginPage')
  assert.equal(account.signed,false)
  report('loginPage','signed',{nick:'示例昵称'})
  assert.equal(account.nickname,'示例昵称')
  assert.equal(account.panel,'')
  assert.equal(account.key,'dock|116864')
  assert.deepEqual(refresh,['restart'])
  report('dock','signed',{composer:true})
  assert.equal(timers.size,0)
  assert.deepEqual(refresh,['restart'])
})

test('a fast room uses the dock for startup login verification and hides behind the notice',()=>{
  const {account,room,requests,$,timers}=shellFixture(true,true)
  assert.equal(requests.length,0)
  const timer=account.deferProbe
  $('body').classList.contains=k=>k==='announcing'
  account.update(room,false,false)
  assert.ok(!timers.has(timer))
  assert.equal(account.key,'dock|116864')
  assert.equal(requests.length,1)
  assert.equal(JSON.parse(requests.at(-1).split('|')[1]).hide,true)
  $('body').classList.contains=()=>false
  account.place()
  assert.equal(JSON.parse(requests.at(-1).split('|')[1]).hide,false)
  account.waiting()
  account.waiting()
  assert.equal(account.key,'roomProbe|116864')
  assert.ok(timers.has(account.waiting))
})
test('a slow room cannot indefinitely delay a saved login check',()=>{
  const {account}=shellFixture(true,true)
  account.deferProbe()
  assert.equal(account.key,'probe|116864')
})
test('a transient guest header during startup keeps the composer recovery timer',()=>{
  const {account,room,report,timers}=shellFixture(true,true)
  account.update(room,false,false)
  report('dock','guest')
  const expiry=account.expiry
  report('dock','signed',{composer:false})
  assert.equal(timers.has(expiry),false)
  assert.ok(timers.has(account.waiting))
  report('dock','signed',{composer:true})
  assert.equal(timers.size,0)
})
test('an expired stored login restores guest playback even with the chat sidebar hidden',()=>{
  const {account,report,refresh,requests,timers}=shellFixture(true)
  account.update(null,true,true)
  assert.equal(account.key,'probe|116864')
  assert.equal(JSON.parse(requests.at(-1).split('|')[1]).hide,true)
  report('probe','guest')
  assert.ok(timers.has(account.expiry))
  account.expiry()
  assert.equal(account.checking,false)
  assert.equal(account.s.recheckLogin,false)
  assert.equal(account.key,'')
  assert.deepEqual(refresh,['restart'])
})

test('a slow account page falls back to the actual room, without an unsolicited login prompt',()=>{
  const {account,report,refresh,requests}=shellFixture(true)
  account.waiting()
  assert.equal(account.key,'roomProbe|116864')
  assert.equal(JSON.parse(requests.at(-1).split('|')[1]).hide,true)
  report('roomProbe','signed')
  assert.equal(account.signed,true)
  assert.deepEqual(refresh,['restart'])
  const guest=shellFixture().account
  guest.open()
  guest.waiting()
  assert.equal(guest.panel,'loginPage')
})

test('resync reloads player permissions once and a transient guest header does not expire the session',()=>{
  const {account,room,report,refresh,timers}=shellFixture(true)
  account.update(room,false,false)
  assert.equal(account.key,'dock|116864')
  report('dock','guest')
  const expiry=account.expiry
  report('dock','signed',{composer:true})
  assert.equal(timers.has(expiry),false)
  account.resync()
  assert.equal(account.key,'probe|116864')
  report('probe','signed')
  report('probe','signed')
  assert.equal(account.key,'dock|116864')
  assert.deepEqual(refresh,['restart','resync'])
  account.signOut(false)
  account.receive({type:'signedOut',ok:true})
  assert.equal(account.key,'')
  assert.equal(account.signed,false)
  assert.deepEqual(refresh,['restart','resync','stop','restart'])
})

test('cold start uses the actual room and a late result cannot enable another streamer',()=>{
  const {account,room,report,requests,timers,$}=shellFixture(true)
  account.update(room,false,false)
  report('dock','signed',{composer:false})
  assert.equal(account.signed,true)
  assert.equal(account.dockReady,false)
  assert.ok(timers.has(account.waiting))
  account.update({...room,id:'dank1ng'},false,false)
  assert.equal(account.key,'dock|dank1ng')
  report('dock','signed',{composer:true})
  assert.equal(account.dockReady,false)
  account.waiting()
  assert.equal(requests.at(-2),'portal|close')
  assert.equal(JSON.parse(requests.at(-1).split('|')[1]).room,'dank1ng')
  account.receive({type:'portal',mode:'dock',room:'dank1ng',status:'signed',composer:true})
  assert.equal(account.dockReady,true)
  assert.equal($('#retryDock').hidden,true)
  assert.equal(timers.size,0)
})
