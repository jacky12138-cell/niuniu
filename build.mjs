import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

process.chdir(path.dirname(fileURLToPath(import.meta.url)))
const check=process.argv.includes('--verify')
const out=check?'dev/check':'发布'
for(const p of [out,'dev/cache','dev/webview2','dev/build']) fs.mkdirSync(p,{recursive:true})
const zip='dev/cache/webview2.zip'
if(!fs.existsSync(zip)) execFileSync('curl.exe',['--fail','-LsS','--retry','2',
  'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg','-o',zip])
if(createHash('sha256').update(fs.readFileSync(zip)).digest('hex')!=='ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b')
  throw Error('WebView2 SDK 校验失败')
const sdk='dev/webview2/lib/net462/'
if(!fs.existsSync(sdk+'Microsoft.Web.WebView2.Core.dll')) execFileSync('tar.exe',['-xf',zip,'-C','dev/webview2'])
const utf=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const roster=JSON.parse(utf('src/roster.json'))
const urls=utf('src/rooms.txt').trim().split(/\s+/)
if(urls.length!==11||new Set(urls).size!==11||roster.length!==urls.length||
   urls.some((url,i)=>!/^https:\/\/www\.huya\.com\/[a-zA-Z0-9]+$/.test(url)||url!=='https://www.huya.com/'+roster[i].id))
  throw Error('名单不一致')
const lucide=createRequire(import.meta.url)('lucide')
const names=('PanelLeftClose PanelLeftOpen PanelRightClose PanelRightOpen Grid2X2 Square Grid3X3 Grid3X2 Columns2 LayoutGrid LayoutDashboard ChevronDown ChevronUp ChevronRight ChevronsDown Volume2 VolumeX Volume1 Play Pause RotateCw RefreshCw Maximize Minimize Expand Shrink Scan Pin PinOff Minus Copy X Search Plus Check CircleCheck Filter ListFilter MessageSquareText MessagesSquare Trash2 Settings2 SlidersHorizontal Signal Radio ExternalLink Flame MonitorPlay Zap Activity Gauge WifiOff RadioTower MoreHorizontal GripVertical Keyboard Settings Eye EyeOff MessageCircle MoreVertical PictureInPicture2 AlignJustify Info LoaderCircle CircleAlert ArrowDown CornerDownLeft Type CircleHelp TvMinimalPlay AudioLines ArrowLeft LogOut CornerUpRight Globe Monitor Speaker Rows2 CircleDot HardDriveDownload').split(' ')
names.push('CircleUserRound','SendHorizontal','ShieldCheck','LogIn','ArrowLeftRight','Sun','Moon','Mail')
const icons=Object.fromEntries(names.map(key=>[key,lucide[key].map(([tag,attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')]))
fs.writeFileSync('dev/build/resources.js','export const roster='+JSON.stringify(roster)+';\nexport const icons='+JSON.stringify(icons)+';')
const sizes=[16,24,32,48,64,128,256]
// Use the same transparent calf artwork for the window, shortcut and toolbar.
const original=fs.readFileSync('src/art/calf.png')
const pngs=new Map()
let source=original
for(const size of [1024,512,256,128,64,48,32,24,16]) {
  if(size===32) source=pngs.get(64)
  if(size===16) source=pngs.get(32)
  const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+size+'" height="'+size+'"><image width="100%" height="100%" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,'+source.toString('base64')+'"/></svg>'
  source=Buffer.from(new Resvg(svg).render().asPng())
  pngs.set(size,source)
}
const images=sizes.map(size=>pngs.get(size))
fs.writeFileSync('dev/build/mark.png',pngs.get(128))
const header=Buffer.alloc(6+16*sizes.length)
header.writeUInt16LE(1,2); header.writeUInt16LE(sizes.length,4)
let start=header.length
images.forEach((img,i)=>{
  const p=6+16*i
  header[p]=header[p+1]=sizes[i]%256
  header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6)
  header.writeUInt32LE(img.length,p+8);header.writeUInt32LE(start,p+12);start+=img.length
})
fs.writeFileSync('dev/build/niuniu.ico',Buffer.concat([header,...images]))
if(!check) fs.copyFileSync('dev/build/niuniu.ico',out+'/小牛.ico')
const notices=['dev/webview2/LICENSE.txt','dev/webview2/NOTICE.txt','node_modules/lucide/LICENSE']
fs.writeFileSync(out+'/第三方许可.txt',notices.map(p=>p+'\r\n\r\n'+utf(p)).join('\r\n\r\n'))
const exe=check?'dev/check/TestLive.exe':'发布/牛牛同屏.exe'
const args=['/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/out:'+exe,
  '/win32icon:dev/build/niuniu.ico','/win32manifest:src/native/app.manifest','/r:System.Net.Http.dll','/r:System.Web.Extensions.dll']
const embed=(file,name)=>args.push('/resource:'+file+','+name)
for(const n of ['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll']){
  args.push('/r:'+sdk+n);embed(sdk+n,n)
}
embed('dev/webview2/runtimes/win-x64/native/WebView2Loader.dll','WebView2Loader.dll')
embed('src/rooms.txt','rooms.txt')
embed('src/native/embed.js','embed.js')
embed('src/native/official.js','official.js')
embed('src/native/tile-overlay.js','tile-overlay.js')
embed('dev/build/resources.js','web/resources.js')
embed('dev/build/mark.png','web/mark.png')
embed(out+'/第三方许可.txt','web/licenses.txt')
for(const file of fs.readdirSync('src/web')) embed('src/web/'+file,'web/'+file)
if(check){args.push('/define:CHECK');embed('tests/e2e.js','e2e.js')}
for(const file of fs.readdirSync('src/native').filter(f=>f.endsWith('.cs'))) args.push('src/native/'+file)
const windowsArgs=args.map(a=>{
  const [command,name]=a.split(',')
  const value=command.startsWith('/')?'/'+command.slice(1).replaceAll('/','\\'):path.normalize(command)
  return name?value+','+name:value
})
execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),windowsArgs,{stdio:'inherit'})
console.log(path.resolve(exe))
