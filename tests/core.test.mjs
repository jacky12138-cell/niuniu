import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {parseRoom,readRooms} from '../src/web/huya.js'
import {fit,geometry,place} from '../src/web/layout.js'
import {register,decode,fields} from '../src/web/chat.js'

const people=JSON.parse(fs.readFileSync('src/roster.json','utf8'))
const person=people[0]
const page=(extra={})=>'var TT_ROOM_DATA = '+JSON.stringify({profileRoom:10188,state:'ON',title:'test',channel:4123,...extra})+
  ';\nvar TT_PROFILE_INFO = {"profileRoom":10188,"nick":"DANK1NG","lp":"333393123","avatar":"https://example.org/notallowed"};'
test('11 entries exactly match the supplied file including the alias',()=>{
  const lines=fs.readFileSync('src/rooms.txt','utf8').trim().split(/\s+/)
  assert.equal(new Set(lines).size,11)
  assert.deepEqual(people.map(r=>'https://www.huya.com/'+r.id),lines)
  assert.equal(person.number,'10188')
})
test('room metadata, replay, restrictions, untrusted images and redirects',()=>{
  const r=parseRoom(page(),person)
  assert.equal(r.uid,333393123)
  assert.equal(r.avatar,person.avatar)
  assert.equal(parseRoom(page({state:'REPLAY'}),person).state,'REPLAY')
  assert.equal(parseRoom(page({isPayRoom:1}),person).locked,true)
  assert.equal(parseRoom(page({isSecret:1}),person).locked,true)
  assert.throws(()=>parseRoom(page({profileRoom:1234}),person))
  assert.throws(()=>parseRoom('var TT_ROOM_DATA = alert(1);',person))
})
test('overlapping status refreshes share a request, ignore stale replies and release the pending entry',async()=>{
  const sent=[]
  const rooms=readRooms(m=>sent.push(m))
  const a=rooms.fetchRoom(person)
  assert.equal(a,rooms.fetchRoom(person))
  assert.equal(sent.length,1)
  rooms.answer({id:person.id,request:0,body:''})
  rooms.answer({id:person.id,request:1,body:page()})
  assert.equal((await a).name,person.name)
  const b=rooms.fetchRoom(person)
  rooms.answer({id:person.id,request:2,body:''})
  await assert.rejects(b)
})
test('shrink layouts without losing the speaker, exclude reruns, allow all eleven',()=>{
  const live=people.map(r=>({...r,state:'ON'}))
  const ids=people.map(p=>p.id)
  assert.deepEqual(fit(ids,ids[6],1,live),[ids[6]])
  assert.deepEqual(fit([],null,11,live),ids)
  live[1].state='REPLAY';live[3].locked=true;live[6].state='OFF'
  const selected=fit(ids,ids[1],11,live)
  assert.equal(selected.length,8)
  assert.ok(!selected.includes(ids[1])&&!selected.includes(ids[3])&&!selected.includes(ids[6]))
  assert.deepEqual(place(['a','b','c'],'b',0),['b','a','c'])
  assert.deepEqual(place(['a','b',null],'d',2),['a','b','d'])
  for(let n=1;n<=11;n++) {
    const g=geometry(n)
    assert.ok(g.cols*g.rows>=(n+(g.large?3:0)))
  }
})
test('anonymous chat subscription preserves 64-bit room IDs and rejects malformed frames',()=>{
  const uid=1199670453544
  const r=fields(register({uid,tid:uid,sid:uid}))
  assert.equal(r[0],1)
  const user=fields(r[1])
  assert.equal(user[0],0)
  assert.equal(user[1],1)
  assert.equal(user[4],uid)
  assert.equal(user[6],uid)
  assert.throws(()=>decode(new Uint8Array([13,0,2,255,255,255,255])))
  const text=s=>Array.from(new TextEncoder().encode(s))
  const data=[10,38,3,...text('甲'),11,54,6,...text('加油')]
  const body=[12,17,5,120,45,0,0,data.length,...data]
  const packet=new Uint8Array([0,7,29,0,0,body.length,...body])
  assert.deepEqual(decode(packet).messages,[{user:'甲',text:'加油'}])
})
