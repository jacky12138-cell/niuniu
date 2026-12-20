import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audioPlan } from '../src/web/audio.js'

const base={focus:'a',audioMode:'solo',volume:42,muted:false}
const mix={...base,audioMode:'all'}
const ids=['a','b','c','d']

test('single listening follows the selected room, including older settings',()=>{
  const old={focus:'b',volume:42,muted:false}
  assert.deepEqual([...audioPlan(old,ids,new Set()).volumes],[['b',42]])
  assert.deepEqual([...audioPlan(base,ids,new Set(['a'])).volumes],[['a',42]])
})
test('all listening is independent of selection and supports all eleven channels',()=>{
  for(const count of [0,1,2,4,6,9,11]) {
    const rooms=Array.from({length:count},(_,i)=>String(i))
    const p=audioPlan(mix,rooms,new Set())
    assert.deepEqual([...p.volumes.keys()],rooms)
    assert.ok(Number.isFinite(p.volume))
    if(count) assert.ok(Math.abs(p.volume**2*count-mix.volume**2)<1e-8)
  }
})
test('individual mute and master mute never leak sound',()=>{
  const excluded=new Set(['a','d'])
  assert.deepEqual([...audioPlan(mix,ids,excluded).volumes],[['b',21],['c',21]])
  assert.equal(audioPlan({...mix,muted:true},ids,excluded).volumes.size,0)
  assert.equal(audioPlan({...mix,volume:0},ids,excluded).volumes.size,0)
  assert.deepEqual([...audioPlan(mix,ids,excluded).volumes],[['b',21],['c',21]])
})
test('independent room faders follow IDs across swaps, pause, mute and solo',()=>{
  const s={...mix,roomVolumes:{a:50,b:25,d:0}}
  const levels=(settings,rooms=ids,mutes=[])=>Object.fromEntries(audioPlan(settings,rooms,new Set(mutes)).volumes)
  assert.deepEqual(levels(s),{a:10.5,b:5.25,c:21})
  assert.deepEqual(levels(s,[...ids].reverse(),['b']),{a:10.5,c:21})
  assert.deepEqual(levels(s,['a']),{a:21})
  assert.deepEqual(levels({...s,volume:80}),{a:20,b:10,c:40})
  assert.deepEqual(levels({...s,muted:true}),{})
  assert.deepEqual(levels({...s,audioMode:'solo',focus:'d'}),{d:42})
  assert.deepEqual(levels(JSON.parse(JSON.stringify(s))),{a:10.5,b:5.25,c:21})
})
test('changing one channel, even to zero, leaves every other gain intact',()=>{
  const rooms=Array.from({length:11},(_,i)=>String(i))
  const full=audioPlan(mix,rooms,new Set()).volumes
  for(const v of [0,1,64,100]) {
    const levels=audioPlan({...mix,roomVolumes:{'8':v}},rooms,new Set()).volumes
    for(const id of rooms) assert.equal(levels.get(id)??0,id==='8'?full.get(id)*v/100:full.get(id))
  }
})
