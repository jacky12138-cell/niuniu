export const layouts=[
  [1,'Square','单屏'],[2,'Columns2','双屏'],[4,'Grid2X2','四屏'],
  [6,'LayoutDashboard','六屏'],[9,'Grid3X3','九屏'],[11,'LayoutGrid','全部']
]
export const live=r=>r.state==='ON'&&!r.locked
export const unique=ids=>Array.from(new Set(ids.filter(Boolean)))
// Only reserve pending slots for previously selected rooms. A later response
// must never evict a player that is already starting or streaming.
export function openingSlots(current,active,size,rooms) {
  const eligible=new Set(rooms.filter(r=>live(r)||(r.state==='WAIT'&&!r.stale)).map(r=>r.id))
  let keep=unique(current).filter(id=>eligible.has(id))
  if(keep.indexOf(active)>=size) keep=[active,...keep.filter(id=>id!==active)]
  const ready=rooms.filter(live).map(r=>r.id)
  return unique([...keep,...ready]).slice(0,size)
}

// One clock across incremental batches. The first stream gets no delay.
export function startQueue() {
  let next=0, count=0
  return now=>{
    if(now>=next) count=0
    const at=Math.max(now,next)
    next=at+(++count<4?155:310)
    return at-now
  }
}
export function fit(current,active,size,rooms,restore=false) {
  const ranked=rooms.filter(live).map(r=>r.id)
  let ids=unique(current).filter(id=>rooms.some(r=>r.id===id))
  if(restore || size===11) ids=ids.filter(id=>ranked.includes(id))
  if(ids.length>size && ids.indexOf(active)>=size) ids=[active,...ids.filter(id=>id!==active)]
  const chosen=unique([...ids,...ranked]).slice(0,size)
  return chosen.length?chosen:Array.from({length:Math.min(size,4)},(_,i)=>rooms[i]?.id).filter(Boolean)
}
export function place(ids,room,slot) {
  const next=[...ids]
  const old=next.indexOf(room)
  if(slot<0) return next
  if(old!==-1) next[old]=next[slot]||null
  next[slot]=room
  return next
}
export function geometry(n,wide=true) {
  if(n===1) return {cols:1,rows:1}
  if(n===2) return wide?{cols:2,rows:1}:{cols:1,rows:2}
  if(n<=4) return {cols:2,rows:2}
  if(n===5||n===6) return {cols:3,rows:3,large:true}
  if(n<=9) return {cols:3,rows:3}
  return {cols:4,rows:3}
}
