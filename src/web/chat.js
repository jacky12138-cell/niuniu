// Minimal JCE codec for Huya's read-only guest feed. Fields outside the chat payload are ignored.
const decoder=new TextDecoder()
function num(tag,n) {
  if(!n) return [tag<<4|12]
  if(!Number.isSafeInteger(n)||n<0) throw Error('Invalid channel')
  if(n<=127) return [tag<<4,n]
  if(n<=32767) return [tag<<4|1,n>>8,n&255]
  const a=new Uint8Array(8)
  new DataView(a.buffer).setBigUint64(0,BigInt(n))
  return n<=0x7fffffff?[tag<<4|2,...a.slice(4)]:[tag<<4|3,...a]
}
const packet=(type,payload)=>new Uint8Array([...num(0,type),29,0,...num(0,payload.length),...payload])
export const register=({tid,sid,uid})=>packet(1,[
  ...num(0,0),...num(1,1),38,0,54,0,...num(4,tid),...num(5,sid),...num(6,uid),...num(7,3)
])
const heartbeat=packet(5,[12])
export function fields(bytes,last=255) {
  if(!(bytes instanceof Uint8Array) || bytes.length>1e6) throw Error('Invalid packet')
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let p=0,budget=4000
  function take(n) {
    if(n<0||n>bytes.length-p||!Number.isInteger(n)) throw Error('Invalid size')
    const pos=p
    p+=n
    return pos
  }
  const u8=()=>v.getUint8(take(1))
  function value(t,depth) {
    if(--budget<0||depth>12) throw Error('Oversized packet')
    switch(t) {
      case 0:return v.getInt8(take(1))
      case 1:return v.getInt16(take(2))
      case 2:return v.getInt32(take(4))
      case 3:return Number(v.getBigInt64(take(8)))
      case 4:return v.getFloat32(take(4))
      case 5:return v.getFloat64(take(8))
      case 6:case 7:{
        const n=t===6?u8():v.getUint32(take(4))
        return decoder.decode(bytes.subarray(take(n),p))
      }
      case 8: case 9:{
        const n=value(u8()&15,depth+1)*(t===8?2:1)
        if(!Number.isInteger(n)||n<0||n>budget) throw Error('Invalid list')
        const a=[]
        for(let i=0;i<n;i++) {
          const h=u8()
          if(h>>4===15) u8()
          a.push(value(h&15,depth+1))
        }
        return a
      }
      case 10:return read(depth+1,255)
      case 12:return 0
      case 13:{
        if(u8()!==0) throw Error('Invalid bytes')
        const n=value(u8()&15,depth+1)
        return bytes.subarray(take(n),p)
      }
      default: throw Error('Invalid field')
    }
  }
  function read(depth,end) {
    const result={}
    while(p<bytes.length) {
      const h=u8(),t=h&15,tag=h>>4===15?u8():h>>4
      if(t===11||tag>end) break
      result[tag]=value(t,depth)
      if(tag===end && depth===0) break
    }
    return result
  }
  return read(0,last)
}
function chatText(bytes) {
  const data=fields(bytes,3)
  if(typeof data[3]!=='string'||!data[3].trim()) return
  return {user:String(data[0]?.[2]||'观众').slice(0,48),text:data[3].slice(0,350)}
}
export function decode(bytes) {
  const cmd=fields(bytes,1)
  if(cmd[0]===2) return {registered:(fields(cmd[1],0)[0]||0)===0}
  if(cmd[0]===7) {
    const body=fields(cmd[1],2)
    if(body[1]===1400) return {messages:[chatText(body[2])].filter(Boolean)}
  }
  if(cmd[0]===22) {
    const items=fields(cmd[1],1)[1]
    if(Array.isArray(items)) return {messages:items.filter(x=>x?.[0]===1400).map(x=>chatText(x[1])).filter(Boolean)}
  }
  return {}
}
export class GuestChat {
  constructor(room,onText,onState) {
    this.key=[room.uid,room.tid,room.sid].join('.')
    this.room=room
    this.onText=onText
    this.onState=onState
    this.attempt=0
    this.open()
  }
  open() {
    this.onState('loading')
    const socket=this.socket=new WebSocket('wss://cdnws.api.huya.com')
    socket.binaryType='arraybuffer'
    const send=b=>{ if(socket.readyState===1) socket.send(b) }
    let last=Date.now()
    this.guard=setTimeout(()=>socket.close(),12000)
    socket.onopen=()=>{
      send(register(this.room))
      this.beat=setInterval(()=>{
        if(Date.now()-last>80000) return socket.close()
        send(heartbeat)
      },25000)
    }
    socket.onmessage=e=>{
      last=Date.now()
      try {
        const msg=decode(new Uint8Array(e.data))
        if(msg.registered===false) return socket.close()
        if(msg.registered || msg.messages) {
          clearTimeout(this.guard)
          this.attempt=0
          if(!this.ok) { this.ok=true; this.onState('ready') }
          msg.messages?.forEach(m=>this.onText(m))
        }
      } catch {}
    }
    socket.onclose=()=>{
      this.clear()
      this.ok=false
      this.onState('retry')
      this.timer=setTimeout(()=>this.open(),Math.min(30000,1400*2**this.attempt++)+Math.random()*400)
    }
  }
  clear() { clearInterval(this.beat); clearTimeout(this.guard); clearTimeout(this.timer) }
  close() {
    this.clear()
    this.socket.onclose=this.socket.onmessage=this.socket.onopen=null
    this.socket.close()
  }
}
