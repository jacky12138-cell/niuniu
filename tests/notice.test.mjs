import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {runInNewContext} from 'node:vm'

const code=fs.readFileSync('src/web/notice.js','utf8')
  .replace(/^import .*$/m,'').replace('export function setupNotice','function setupNotice')
function shell(settings={},denyClipboard=false) {
  const elements={},events=[],written=[]
  const $=key=>elements[key]??={hidden:true,open:false,showModal(){this.open=true},
    close(){this.open=false},focus(){},select(){this.selected=true}}
  $('#noticeEmail').value='local-test@example.org'
  let resume,stored
  class Observer {
    constructor(fn){resume=fn}
    observe(){}
    disconnect(){resume=null}
  }
  const init=runInNewContext(code+'\nsetupNotice',{
    $,Event,icon:()=>'',send(){},closeMenu(){},MutationObserver:Observer,
    clearTimeout(){},setTimeout(){},requestAnimationFrame:f=>f(),
    navigator:{clipboard:{async writeText(value){
      if(denyClipboard) throw Error('permission denied')
      written.push(value)
    }}},
    document:{body:{classList:{toggle(){}}},addEventListener(){},removeEventListener(){}},
    window:{dispatchEvent:e=>events.push(e.type)}
  })
  const notice=init(settings,()=>{stored={...settings}})
  return {$,events,written,...notice,resume:()=>resume?.(),stored:()=>stored}
}

test('notice opens before sign-in, waits for acknowledgement and remembers it on restart',()=>{
  const first=shell()
  assert.ok(first.dialog.open && first.$('main').inert)
  assert.equal(first.stored(),undefined)
  first.dialog.oncancel({preventDefault(){}})
  assert.equal(first.dialog.open,false)
  assert.equal(first.$('main').inert,false)
  assert.deepEqual(first.events,['noticechange','noticechange'])
  assert.equal(shell({...first.stored(),recheckLogin:true}).dialog.open,false)
})

test('account verification takes priority without silently acknowledging the notice',()=>{
  const h=shell()
  h.$('#loginOverlay').hidden=false
  h.resume()
  assert.ok(!h.dialog.open && h.$('main').inert)
  assert.equal(h.stored(),undefined)
  h.$('#loginOverlay').hidden=true
  h.resume()
  assert.ok(h.dialog.open)
  h.$('#closeNotice').onclick()
  assert.equal(h.stored().noticeSeen,1)
})

test('copy is explicit and selects the address for manual copy when clipboard access fails',async()=>{
  const h=shell()
  assert.equal(h.written.length,0)
  await h.$('#copyEmail').onclick()
  assert.deepEqual(h.written,[h.$('#noticeEmail').value])
  assert.match(h.$('#copyEmail').innerHTML,/已复制/)
  const fallback=shell({},true)
  await fallback.$('#copyEmail').onclick()
  assert.ok(fallback.$('#noticeEmail').selected)
  assert.match(fallback.$('#copyEmail').textContent,/Ctrl\+C/)
})
