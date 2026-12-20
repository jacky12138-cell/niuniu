import { icons } from './resources.js'
export const $=s=>document.querySelector(s)
export const all=s=>Array.from(document.querySelectorAll(s))
export const send=s=>window.chrome.webview.postMessage(s)
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
export const icon=(n,size=18)=>'<svg class="ico" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(icons[n]||'')+'</svg>'
export const button=(name,title,action,extra='')=>'<button class="'+extra+'" data-action="'+action+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+icon(name)+'</button>'
export const eq='<span class="equalizer"><b></b><b></b><b></b><b></b></span>'
export const shortName=r=>r.name.replace('【牛牛】','')
export const avatar=r=>'<span class="avatar"><b>'+esc(Array.from(r.name)[0])+'</b><img draggable="false" loading="lazy" src="'+esc(r.avatar)+'" alt=""></span>'
export const heat=n=>n>=1e4?(n/1e4).toFixed(1).replace(/\.0$/,'')+'万':String(n)
export function setIcon(el,name,title) {
  if(el.dataset.set!==name) { el.innerHTML=icon(name); el.dataset.set=name }
  if(title) { el.title=title; el.setAttribute('aria-label',title) }
}
export function wireIcons() {
  all('[data-icon]').forEach(el=>{
    el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon))
    if(el.title) el.setAttribute('aria-label',el.title)
  })
  document.addEventListener('error',e=>{ if(e.target.tagName==='IMG') e.target.hidden=true },true)
}
let toastId
export function toast(s,ms=1900) {
  clearTimeout(toastId)
  const el=$('#toast')
  el.textContent=s
  el.classList.add('visible')
  toastId=setTimeout(()=>el.classList.remove('visible'),ms)
}
let owner
export function closeMenu() {
  const el=$('#menu')
  el.hidden=true
  el.innerHTML=''
  owner?.classList.remove('opened')
  owner=null
}
export function menu(anchor,html,init,width=215) {
  const same=anchor===owner
  closeMenu()
  if(same) return
  const el=$('#menu')
  owner=anchor
  owner.classList.add('opened')
  el.innerHTML=html
  el.style.width=width+'px'
  el.hidden=false
  init(el)
  const b=anchor.getBoundingClientRect()
  const x=b.x>innerWidth*.60?b.right-width:b.x
  const y=b.bottom+8+el.offsetHeight>innerHeight-8?b.y-8-el.offsetHeight:b.bottom+8
  el.style.left=Math.max(8,Math.min(innerWidth-width-8,x))+'px'
  el.style.top=Math.max(8,Math.min(innerHeight-el.offsetHeight-8,y))+'px'
}
addEventListener('pointerdown',e=>{
  if(owner && !owner.contains(e.target) && !$('#menu').contains(e.target)) closeMenu()
},true)
addEventListener('resize',closeMenu)
window.addEventListener('blur',closeMenu)
export function loadSettings() {
  try { return JSON.parse(localStorage.getItem('nn-live-v1'))||{} } catch { return {} }
}
export const storeSettings=state=>{try{localStorage.setItem('nn-live-v1',JSON.stringify(state))}catch{}}
