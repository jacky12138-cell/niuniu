export function roomLevel(settings,id) {
  const value=settings.roomVolumes?.[id]
  return Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):100
}

// The audio selection is independent of the green focus outline in mix mode.
export function audioPlan(settings,available,excluded) {
  const mix=settings.audioMode==='all'
  const enabled=!settings.muted && settings.volume>0
  // Balance for the active players first. Fading or muting one leaves its neighbours alone.
  const volume=settings.volume/(mix?Math.sqrt(Math.max(1,available.length)):1)
  const volumes=new Map()
  if(enabled) for(const id of available) {
    if(mix?excluded.has(id):id!==settings.focus) continue
    const gain=mix?volume*roomLevel(settings,id)/100:volume
    if(gain>0) volumes.set(id,gain)
  }
  return {mix,volume,volumes}
}
