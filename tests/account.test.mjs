import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source=readFileSync(new URL('../src/native/official.js',import.meta.url),'utf8')
function fixture() {
  let logins=0,pauses=0
  const ui=new Map()
  const field={get value(){throw Error('Form fields are private')}}
  const clickable=fn=>{
    const state=new Set()
    return {click:fn,hasAttribute:k=>state.has(k),setAttribute:k=>state.add(k)}
  }
  const login='#J_duyaHeaderRight a[class*="LoginHd--"]'
  const profile='#J_duyaHeaderRight a[class*="UserHd--"]'
  ui.set(login,clickable(()=>logins++))
  ui.set('#msg_send_bt',{click(){throw Error('Sending is only for the user')}})
  ui.set('#player-btn.player-pause-btn[title="暂停观看"]',clickable(()=>pauses++))
  const win={}
  win.top=win
  const document={
    querySelector:q=>ui.get(q),
    querySelectorAll:()=>[],
    createElement:()=>({remove(){ui.delete('#'+this.id)}}),
    head:{appendChild:el=>ui.set('#'+el.id,el)},
    get cookie(){throw Error('Cookie reads are not used')}
  }
  const location={origin:'https://www.huya.com',pathname:'/116864'}
  const inspect=runInNewContext(source,{document,window:win,location})
  return {
    check:(mode='full',open=false)=>inspect('116864',mode,open),
    enter(){ui.delete(login);ui.set(profile,{title:'示例昵称'});ui.set('#J_RoomChatSpeaker textarea',field)},
    location,ui,win,logins:()=>logins,pauses:()=>pauses
  }
}
test('only an explicit sign-in action opens the official dialog, once',()=>{
  const h=fixture()
  assert.equal(h.check().status,'guest')
  assert.equal(h.check('login').opened,false)
  assert.equal(h.check('dock',true).opened,false)
  assert.equal(h.logins(),0)
  assert.equal(h.check('login',true).opened,true)
  assert.equal(h.check('login',true).opened,false)
  assert.equal(h.logins(),1)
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
test('untrusted origins, nested pages and other rooms never get the sign-in action',()=>{
  const h=fixture()
  h.location.pathname='/other'
  assert.equal(h.check('login',true),null)
  h.location.pathname='/116864'
  h.location.origin='https://www.huya.com.invalid'
  assert.equal(h.check('login',true),null)
  h.location.origin='https://www.huya.com'
  h.win.top={}
  assert.equal(h.check('login',true),null)
  assert.equal(h.logins()+h.pauses(),0)
})
