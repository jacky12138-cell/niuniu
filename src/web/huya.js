// The desktop host retrieves the 11 public room pages. Only metadata is parsed here.
export function parseRoom(page, person) {
  const read=key=>JSON.parse(page.match(new RegExp('var\\s+'+key+'\\s*=\\s*(\\{[^\\r\\n]*?\\})\\s*;'))?.[1] || 'null')
  const data=read('TT_ROOM_DATA'), profile=read('TT_PROFILE_INFO')
  if (!data || !profile || !['ON','OFF','REPLAY'].includes(data.state) ||
      String(profile.profileRoom)!==person.number || String(data.profileRoom)!==person.number)
    throw Error('房间资料暂不可用')
  const pic=url=>typeof url==='string' && /^https:\/\/[\w.-]+\.(?:msstatic|huya)\.com\//i.test(url)?url:''
  return {
    ...person,name:profile.nick||person.name,avatar:pic(profile.avatar)||person.avatar,
    state:data.state,title:data.introduction||'',game:data.gameFullName||'',heat:Number(data.totalCount)||0,
    cover:pic(data.screenshot),uid:Number(profile.lp),tid:Number(data.channel),sid:Number(data.sid),
    liveId:String(data.liveId),locked:Boolean(+data.isPayRoom||+data.isSecret),stale:false
  }
}
export function readRooms(send) {
  let index=0
  const pending=new Map()
  function answer(msg) {
    const task=pending.get(msg.id)
    if(!task || task.request!==msg.request) return
    clearTimeout(task.timer)
    pending.delete(msg.id)
    try { task.resolve(parseRoom(msg.body,task.person)) }
    catch(e) { task.reject(e) }
  }
  function fetchRoom(person) {
    const id=person.id
    if(pending.has(id)) return pending.get(id).promise
    const request=++index
    const task={request,person}
    task.promise=new Promise((resolve,reject)=>Object.assign(task,{resolve,reject}))
    task.timer=setTimeout(()=>answer({id,request,body:''}),32000)
    pending.set(id,task)
    send('room|'+id+'|'+request)
    return task.promise
  }
  return {answer,fetchRoom}
}
