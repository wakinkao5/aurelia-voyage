// AV travel handbook. Photos are real PDF image objects; the CJK text painted
// with the device's fonts has a positioned, searchable Unicode text layer.
const W=595.28,H=841.89,SCALE=1.65,L=35,R=W-L,BOTTOM=H-48
const COLOR={ink:'#17352e',green:'#215949',jade:'#e9f3ee',pale:'#fbf5eb',sand:'#876331',line:'#d6e3dc',muted:'#47635c'}
const FONT='"PingFang TC","Noto Sans CJK TC","Microsoft JhengHei","Hiragino Sans","Noto Sans CJK JP",sans-serif'
const fields=[['address','地址'],['duration','建議停留'],['intro','簡介'],['highlights','景點亮點'],['transport','行程原註｜交通'],['meal','餐飲建議'],['cost','預估費用'],['hours','開放時間'],['price','門票'],['caution','注意事項'],['note','行程備註'],['history','歷史'],['culture','文化'],['story','故事'],['source','參考資料']]
const text=s=>typeof s==='string'?s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim():''
const unique=v=>[...new Set(v.map(text).filter(Boolean))]
const utf8=s=>new TextEncoder().encode(s)
const num=n=>(+n.toFixed(3)).toString()
const hex=n=>n.toString(16).toUpperCase().padStart(2,'0')
const unicode=s=>s.split('').map(c=>c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')).join('')
const sourceUrl=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<2000?u.href:''}catch{return ''}}
const citationUrl=s=>sourceUrl(s)
const pdfString=s=>'('+s.replace(/[()\\]/g,'\\$&')+')'
const place=s=>unique([s?.country,s?.region,s?.city]).join('・')
// Keep airport/rail routing labels and booking references out of both headings.
const cityLabel=value=>{
 const city=text(value).normalize('NFKC')
 return city.length<=22&&/^[\p{L}・ .'-]+$/u.test(city)&&
 !/機場|空港|airport|terminal|航班|抵達|出發|搭乘|車站|新幹線|\bstation\b/i.test(city)&&!city.includes(' -> ')?city:''
}
const dayCities=stops=>unique(stops.filter(s=>!isTransitStop(s)).map(s=>cityLabel(s?.city)))
function isTransitStop(stop){
 const kind=text(stop?.category??stop?.type??stop?.kind)
 return /航班|機場|空港|flight|airport|交通|transit|transport/i.test(kind)
}
function canonicalCities(list){
 const keys=new Set()
 return list.filter(city=>{
  const key=city.normalize('NFKC').toLowerCase().replace(/[\s・]/g,'').replace(/市$/,'')
  if(keys.has(key))return false
  keys.add(key);return true
 })
}
const timeout=(task,ms)=>new Promise(resolve=>{
 const timer=setTimeout(()=>resolve(null),ms)
 Promise.resolve().then(task).then(v=>{clearTimeout(timer);resolve(v)},()=>{clearTimeout(timer);resolve(null)})
})
export function commonItineraryNotes(days){
 const stops=days.flatMap(day=>Array.isArray(day?.stops)?day.stops:[])
 const shared=new Map()
 if(stops.length<2)return shared
 for(const [key,label] of fields){
  if(!['source','cost','caution','duration'].includes(key))continue
  const value=text(stops[0]?.[key])
  if(value&&stops.every(stop=>text(stop?.[key])===value))shared.set(key,{label,value})
 }
 return shared
}
function imageUrl(value){
 try{
  const u=new URL(value,import.meta.url),site=new URL(import.meta.url)
  const local=u.origin===site.origin&&u.pathname.startsWith(site.pathname.slice(0,site.pathname.lastIndexOf('/')+1))
  const media=u.protocol==='https:'&&['upload.wikimedia.org','thumb.wikimedia.org'].includes(u.hostname)&&u.pathname.startsWith('/wikipedia/commons/')
  return (local||media)&&!u.username&&!u.password?u.href:''
 }catch{return ''}
}
const jpeg=(canvas,quality)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?.type==='image/jpeg'?b.arrayBuffer().then(resolve,reject):reject(Error('圖片轉換失敗')),'image/jpeg',quality))
async function loadPhoto(meta,logo=false){
 const from=imageUrl(meta?.src),credit=text(meta?.credit),license=text(meta?.license)
 const creditUrl=citationUrl(meta?.creditUrl),licenseUrl=citationUrl(meta?.licenseUrl)
 if(!from||(!logo&&(!credit||!license||!creditUrl||!licenseUrl||meta?.illustration||meta?.isIllustration||/示意|插畫|illustration|AI 生成/i.test(text(meta?.alt)))))return null
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2600)
 let object
 try{
  const response=await fetch(from,{referrerPolicy:'no-referrer',credentials:'omit',redirect:'error',signal:controller.signal})
  if(!response.ok||Number(response.headers.get('content-length'))>8e6)return null
  const blob=await response.blob()
  if(!/^image\/(?:jpeg|png|webp|avif)$/i.test(blob.type)||blob.size>8e6)return null
  object=URL.createObjectURL(blob)
  const image=new Image()
  const ready=await timeout(()=>new Promise((resolve,reject)=>{
   image.onload=()=>resolve(true);image.onerror=reject;image.src=object
  }),2400)
  if(!ready||!image.naturalWidth||image.naturalWidth*image.naturalHeight>24e6)return null
  const factor=Math.min(1,(logo?220:1050)/Math.max(image.naturalWidth,image.naturalHeight))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(image.naturalWidth*factor));canvas.height=Math.max(1,Math.round(image.naturalHeight*factor))
  const c=canvas.getContext('2d',{alpha:false});if(!c)return null
  c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(image,0,0,canvas.width,canvas.height)
  return {jpg:await jpeg(canvas,.82),w:canvas.width,h:canvas.height,meta:{alt:text(meta.alt),credit,license,creditUrl,licenseUrl},key:from}
 }catch{return null}
 finally{clearTimeout(timer);if(object)URL.revokeObjectURL(object)}
}
export function itineraryLegText(leg){
 if(!leg||leg.confirmed!==true)return ''
 const data=[text(leg.mode),[text(leg.fromStation),text(leg.toStation)].filter(Boolean).join(' → ')]
 if(Number.isFinite(leg.minutes)&&leg.minutes>=0)data.push('預估 '+leg.minutes+' 分鐘')
 else if(text(leg.minutes))data.push('預估 '+text(leg.minutes))
 if((typeof leg.fare==='number'&&Number.isFinite(leg.fare)&&leg.fare>=0)||text(leg.fare))data.push('預估費用 '+leg.fare)
 if(text(leg.transfer))data.push('轉乘：'+text(leg.transfer))
 if(text(leg.note))data.push(text(leg.note))
 return data.filter(Boolean).join('　｜　')
}

function pdf(pages){
 const chunks=[],offsets=[0];let byte=0,id=1
 const push=x=>{const b=typeof x==='string'?utf8(x):x;chunks.push(b);byte+=b.byteLength}
 const reserve=()=>id++
 const write=(id,body)=>{offsets[id]=byte;push(id+' 0 obj\n');body();push('\nendobj\n')}
 const object=(id,s)=>write(id,()=>push(s))
 const stream=(id,content,properties='')=>write(id,()=>{
  const data=typeof content==='string'?utf8(content):content
  push('<< '+properties+' /Length '+data.byteLength+' >>\nstream\n');push(data);push('\nendstream')
 })
 const catalog=reserve(),tree=reserve(),proc=reserve()
 push('%PDF-1.4\n');push(new Uint8Array([37,226,227,207,211,10]))
 // Type 3 placeholder glyphs have proper advances and ToUnicode maps; the
 // visible appearance remains in the raster background, avoiding missing
 // CJK glyphs in viewers without the producing device's fonts.
 stream(proc,'1000 0 0 -220 1000 1000 d1\n')
 const chars=new Map(),sets=[]
 for(const page of pages)for(const row of page.words)for(const ch of row.value){
  if(chars.has(ch))continue
  const i=chars.size, f=Math.floor(i/250),code=i%250+1
  if(!sets[f])sets[f]=[]
  sets[f].push(ch);chars.set(ch,{f,code})
 }
 const fonts=sets.map((set,f)=>{
  const cmap=reserve(),font=reserve(),list=set.map((_,i)=>'/g'+(i+1))
  const map=set.map((c,i)=>'<'+hex(i+1)+'> <'+unicode(c)+'>')
  const ranges=[]
  for(let i=0;i<map.length;i+=100){
   const slice=map.slice(i,i+100)
   ranges.push(slice.length+' beginbfchar\n'+slice.join('\n')+'\nendbfchar')
  }
  stream(cmap,'/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /AVText'+f+' def\n/CMapType 2 def\n1 begincodespacerange\n<01> <FA>\nendcodespacerange\n'+ranges.join('\n')+'\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n')
  object(font,'<< /Type /Font /Subtype /Type3 /Name /F'+f+' /FontBBox [0 -220 1000 1000] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << '+list.map(n=>n+' '+proc+' 0 R').join(' ')+' >> /Encoding << /Type /Encoding /Differences [1 '+list.join(' ')+'] >> /FirstChar 1 /LastChar '+set.length+' /Widths ['+set.map(()=>1000).join(' ')+'] /Resources << >> /ToUnicode '+cmap+' 0 R >>')
  return font
 })
 const images=new Map()
 function image(jpg,w,h,key){
  if(key&&images.has(key))return images.get(key)
  const o=reserve();stream(o,jpg,'/Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode')
  if(key)images.set(key,o)
  return o
 }
 const kids=pages.map(page=>{
  const pid=reserve(),content=reserve(),pbg=image(page.jpeg,page.w,page.h)
  let gfx='q '+num(W)+' 0 0 '+num(H)+' 0 0 cm /Bg Do Q\n'
  const pics=page.photos.map((draw,j)=>{
   const ref=image(draw.pic.jpg,draw.pic.w,draw.pic.h,draw.pic.key)
   gfx+='q '
  if(draw.clip)gfx+=[draw.clip.x,H-draw.clip.y-draw.clip.h,draw.clip.w,draw.clip.h].map(num).join(' ')+' re W n '
  gfx+=[draw.w,0,0,draw.h,draw.x,H-draw.y-draw.h].map(num).join(' ')+' cm /P'+j+' Do Q\n'
   return '/P'+j+' '+ref+' 0 R'
  })
  const fontRefs=new Set()
  for(const word of page.words){
   gfx+='BT 3 Tr 1 0 0 1 '+num(word.x)+' '+num(H-word.y)+' Tm\n'
   let last=-1
   Array.from(word.value).forEach((c,i)=>{
    const {f,code}=chars.get(c)
    if(last!==f){gfx+='/F'+f+' '+num(word.size)+' Tf\n';fontRefs.add(f);last=f}
    const adjust=Math.round(1000-1000*word.widths[i]/word.size)
    gfx+='[<'+hex(code)+'> '+adjust+'] TJ '
   })
   gfx+='\nET\n'
  }
  const annots=page.links.map(a=>{
   const link=reserve(),rect=[a.x,H-a.y-a.h,a.x+a.w,H-a.y].map(num).join(' ')
   object(link,'<< /Type /Annot /Subtype /Link /Rect ['+rect+'] /Border [0 0 0] /A << /S /URI /URI '+pdfString(a.href)+' >> >>')
   return link+' 0 R'
  })
  const resources='/XObject << /Bg '+pbg+' 0 R '+pics.join(' ')+' >> /Font << '+[...fontRefs].map(f=>'/F'+f+' '+fonts[f]+' 0 R').join(' ')+' >>'
  stream(content,gfx)
  object(pid,'<< /Type /Page /Parent '+tree+' 0 R /MediaBox [0 0 '+num(W)+' '+num(H)+'] /Resources << '+resources+' >> /Contents '+content+' 0 R /Annots ['+annots.join(' ')+'] >>')
  return pid+' 0 R'
 })
 object(tree,'<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>')
 object(catalog,'<< /Type /Catalog /Pages '+tree+' 0 R /Lang (zh-Hant) >>')
 const at=byte
 push('xref\n0 '+id+'\n0000000000 65535 f \n')
 for(let i=1;i<id;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n')
 push('trailer\n<< /Size '+id+' /Root '+catalog+' 0 R >>\nstartxref\n'+at+'\n%%EOF\n')
 return new Blob(chunks,{type:'application/pdf'})
}

const STYLES={
 title:{s:14,g:5,c:COLOR.ink,b:true},body:{s:10.5,g:5,c:COLOR.ink},
 meta:{s:9.5,g:4,c:COLOR.muted},caption:{s:8.5,g:3.5,c:COLOR.muted},
 transit:{s:10,g:4,c:COLOR.green,b:true},key:{s:11,g:4,c:COLOR.green,b:true}
}
export async function makeItineraryPdf(book,days,options={}){
 if(!Array.isArray(days)||!days.length)throw Error('沒有可下載的行程')
 if(days.length>100)throw Error('行程資料過大，無法建立 PDF')
 await timeout(()=>document.fonts?.ready,1500)
 const canvas=document.createElement('canvas');canvas.width=Math.ceil(W*SCALE);canvas.height=Math.ceil(H*SCALE);canvas.lang='zh-Hant'
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('此裝置無法產生 PDF')
 ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0)
 ctx.textBaseline='alphabetic'
 if('lang' in ctx)ctx.lang='zh-Hant'
 const title=text(book?.title)||'旅遊行程',request=book?.request??{},shared=commonItineraryNotes(days)
 const rawDay=day=>Array.isArray(day?.stops)?day.stops:[]
 const ymd=t=>/^\d{4}-\d{2}-\d{2}$/.test(text(t))?text(t):''
 const dates=days.map(d=>ymd(d.date)).filter(Boolean).sort()
 const begin=ymd(request.start)||dates[0]||'',finish=ymd(request.end)||dates.at(-1)||''
 const range=[begin,finish].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' 至 ')
 const all=days.flatMap(rawDay)
 const primary=canonicalCities(unique([cityLabel(request.city),...(Array.isArray(request.cities)?request.cities.map(cityLabel):[]),...dayCities(all)])).slice(0,6)
 const nations=unique([request.country,...all.map(p=>p.country)])
 const bookWhere=[nations.join('・'),primary.join('・')].filter(Boolean).join('　｜　')
 const pages=[],imageCache=new Map()
 let y=0,section='',sheet=0,words=[],photos=[],links=[],bodyStart=0
 const font=(s,b)=>{ctx.font=(b?'700 ':'400 ')+s+'px '+FONT}
 const fill=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 function write(value,x,top,s,c=COLOR.ink,b=false,link=''){
  if(!value)return
  font(s,b)
  const baseline=top+s*.88
  ctx.fillStyle=c;ctx.fillText(value,x,baseline)
  let n=0
  words.push({value,x,y:baseline,size:s,widths:Array.from(value,c=>{
   const w=ctx.measureText(c).width;n+=w;return w
  })})
  if(link)links.push({x,y:top,w:n,h:s+3,href:link})
 }
 function wrap(raw,maxWidth,s,b){
  font(s,b);const out=[]
  for(const paragraph of raw.split(/\r?\n/)){
   let segment='',width=0
   for(const char of paragraph){
    const size=ctx.measureText(char).width
    if(segment&&width+size>maxWidth){out.push(segment);segment='';width=0}
    segment+=char;width+=size
   }
   if(segment)out.push(segment)
  }
  return out
 }
 const line=(x1,x2,y)=>fill(x1,y,x2-x1,.8,COLOR.line)
 function start(isCover=false){
  if(++sheet>100)throw Error('行程資料過大，無法建立 PDF')
  words=[];photos=[];links=[]
  fill(0,0,W,H,'#fff')
  fill(0,0,W,7,COLOR.green)
  if(isCover){y=bodyStart=44;return}
  write('AURELIA VOYAGE',L,24,11,COLOR.green,true)
  const top=wrap(title,220,9,true)[0]??''
  write(top===title?top:top+'…',R-224,25,9,COLOR.muted,true)
  line(L,R,44)
  y=bodyStart=56
 }
 async function end(){
  line(L,R,H-38)
  write('AURELIA VOYAGE　｜　旅行手冊',L,H-29,8,COLOR.muted)
  const p=String(sheet).padStart(2,'0')
  font(9,true);write(p,R-ctx.measureText(p).width,H-29,9,COLOR.green,true)
  pages.push({jpeg:await jpeg(canvas,.78),w:canvas.width,h:canvas.height,words,photos,links})
 }
 function bar(value){
  const lines=wrap(value,R-L-20,12,true)
  const h=lines.length*16+12
  fill(L,y,R-L,h,COLOR.jade);fill(L,y,3,h,COLOR.green)
  lines.forEach((part,i)=>write(part,L+10,y+6+i*16,12,COLOR.green,true))
  y+=h+9
 }
 async function next(withHeading=false){
  await end();start()
  if(withHeading&&section)bar(section+'（續）')
 }
 const sized=(pic,maxWidth,maxHeight)=>{
  const k=Math.min(maxWidth/pic.w,maxHeight/pic.h)
  return {w:pic.w*k,h:pic.h*k}
 }
 function drawPicture(pic,maxw,maxh,x,top){
  const dim=sized(pic,maxw,maxh)
  photos.push({pic,w:dim.w,h:dim.h,x:x+(maxw-dim.w)/2,y:top})
  return dim.h
 }
 function drawHero(pic,x,top,w,h){
  const k=Math.max(w/pic.w,h/pic.h), dw=pic.w*k,dh=pic.h*k
  photos.push({pic,w:dw,h:dh,x:x+(w-dw)/2,y:top+(h-dh)/2,clip:{x,y:top,w,h}})
 }
 function creditRows(pic,width,caption){
  const {credit,license,creditUrl,licenseUrl}=pic.meta
  const lines=wrap((caption?caption+'　｜　':'')+credit,width,8.5)
  return [...lines.map(value=>({value,link:creditUrl})),...wrap(license+'　｜　PDF 中縮放、壓縮；封面可能裁切',width,8.5).map(value=>({value,link:licenseUrl}))]
 }
 function credit(pic,width,x,caption){
  for(const item of creditRows(pic,width,caption)){
   write(item.value,x,y,8.5,COLOR.muted,false,item.link);y+=12
  }
 }
 const maxPhotoDays=40
 const getPhoto=meta=>{
  const key=imageUrl(meta?.src)
  if(!key)return Promise.resolve(null)
  if(!imageCache.has(key))imageCache.set(key,loadPhoto(meta))
  return imageCache.get(key)
 }
 const getMeta=(s,i,j)=>typeof options.photoFor==='function'?timeout(()=>options.photoFor(s,i,j),1800):null
 const queue=async(day,i)=>{
  if(i>=maxPhotoDays||!options.photoFor)return []
  const stops=rawDay(day),entries=stops.map((s,j)=>({s,j})).filter(({s})=>!isTransitStop(s)).slice(0,44)
  const metas=await Promise.all(entries.map(({s,j})=>getMeta(s,i,j)))
  const priority=({s,meta})=>Number(meta.editorialPriority||0)+(/景觀|公園|古蹟|神社|寺|城|heritage|landmark|nature/.test(text(s.category??s.type))?2:0)-(/餐|用餐|車站|hotel|train/i.test(text(s.category??s.type))?3:0)
  return entries.flatMap(({s,j},k)=>metas[k]?.src?[{meta:metas[k],s,j}]:[]).sort((a,b)=>priority(b)-priority(a)||a.j-b.j).slice(0,9)
 }
 const choosePhotos=async candidates=>{
  const table=new Map();const seen=new Set()
  // Small concurrent batches keep latency bounded and take up to three
  // distinct landscapes/landmarks per day without dropping later stops.
  for(let i=0;i<candidates.length&&table.size<3;i+=3){
   const group=candidates.slice(i,i+3)
   const results=await Promise.all(group.map(b=>getPhoto(b.meta)))
   results.forEach((pic,j)=>{
    if(!pic||seen.has(pic.key)||table.size>=3)return
    seen.add(pic.key);table.set(group[j].j,pic)
   })
  }
  return table
 }
 const logoPromise=loadPhoto({src:'./logo.jpg'},true)
 const coverMetaPromise=typeof options.coverFor==='function'?timeout(()=>options.coverFor(book,days),1800):null
 const firstMeta=queue(days[0],0)
 const firstPhotos=firstMeta.then(choosePhotos)
 const coverPhoto=(await getPhoto(await coverMetaPromise))||[...(await firstPhotos).values()][0]||null
 const logo=await logoPromise
 start(true)
 fill(L,44,R-L,H-105,COLOR.pale);fill(L,44,R-L,6,COLOR.green)
 if(logo)drawPicture(logo,55,44,L+20,64)
 write('AURELIA VOYAGE',L+(logo?87:21),71,16,COLOR.green,true)
 write('TRAVEL HANDBOOK　｜　旅遊手冊',L+(logo?88:22),93,9.5,COLOR.sand,true)
 line(L+22,R-22,119)
 y=139
 const titleLines=wrap(title,R-L-46,33,true)
 for(const [i,part] of titleLines.slice(0,3).entries()){
  write(i===2&&titleLines.length>3?part.slice(0,-1)+'…':part,L+22,y,33,COLOR.green,true);y+=40
 }
 y+=10
 for(const part of wrap(bookWhere,R-L-46,13,true).slice(0,2)){
  write(part,L+22,y,13,COLOR.ink,true);y+=19
 }
 write([range,days.length+' 天'].filter(Boolean).join('　｜　'),L+22,y+4,12,COLOR.sand,true)
 y+=36
 if(coverPhoto){
  const h=H-106-y
  drawHero(coverPhoto,L+22,y,R-L-44,h)
  y+=h+7
  credit(coverPhoto,R-L-44,L+22,coverPhoto.meta.alt)
 }else{
  line(L+22,R-22,y+22)
  write('行程・景點・逐段交通',L+22,y+40,13,COLOR.sand)
  // Graphic-only typographic treatment when no licensed picture is available.
  fill(L+22,y+88,R-L-44,H-167-y,COLOR.jade)
  fill(L+35,y+88,4,H-167-y,COLOR.green)
  write('旅行日記',L+52,y+121,23,COLOR.green,true)
  write('MY JOURNEY',L+52,y+155,10,COLOR.sand,true)
 }
 await end();start()
 async function drawLines(lines,style,x=L+10){
  for(const value of lines){
   if(y+style.s+style.g>BOTTOM)await next(true)
   write(value,x,y,style.s,style.c,style.b);y+=style.s+style.g
  }
 }
 const rowText=(s,style,width=R-L-23)=>wrap(s,width,style.s,style.b)
 let incoming=null
 for(const [i,day] of days.entries()){
  if(i>0)await next()
  const stops=rawDay(day),theme=text(day.theme),cities=canonicalCities(dayCities(stops)).join('・')
  const isPrepared=i===0?firstPhotos:incoming
  incoming=i+1<days.length?queue(days[i+1],i+1).then(choosePhotos):null
  const art=await isPrepared??new Map()
  const legs=typeof options.legsFor==='function'?await timeout(()=>options.legsFor(day,i),1500):null
  const label=['第 '+(i+1)+' 天',text(day.date),cities,theme&&theme!==cities?theme:''].filter(Boolean).join('　｜　')
  const cards=stops.map((s,j)=>{
   const leg=legs?.[j-1],before=itineraryLegText(leg),pending=leg?.pending===true&&leg?.confirmed!==true
   const titleRows=rowText([String(j+1).padStart(2,'0'),text(s.time),text(s.name)].filter(Boolean).join('　'),STYLES.title)
   const info=[place(s)].filter(Boolean).flatMap(value=>rowText(value,STYLES.meta))
   const paragraphs=fields.flatMap(([key,label])=>{
    const value=text(s[key])
    if(!value||shared.has(key)||(key==='intro'&&theme&&['建議區域：'+theme,'建議區域: '+theme].includes(value)))return []
    return (label+'：'+value).split(/\r?\n/)
   })
   const picture=art.get(j),picW=184,picMaxH=120
   const pictureH=picture?sized(picture,picW,picMaxH).h+7+12*creditRows(picture,picW,'').length:0
   const step=STYLES.body.s+STYLES.body.g
   const narrow=picture?Math.floor(pictureH/step):0, rows=[]
   font(STYLES.body.s,false)
   for(const paragraph of paragraphs){
    let current='',width=0
    for(const cp of paragraph){
     const w=ctx.measureText(cp).width
     const limit=rows.length<narrow?R-L-picW-35:R-L-23
     if(current&&width+w>limit){rows.push(current);current='';width=0}
     current+=cp;width+=w
    }
    if(current)rows.push(current)
   }
   const details=rows.slice(narrow),alongside=rows.slice(0,narrow)
   const legRows=before?rowText('逐段交通｜已確認　'+before,STYLES.transit,R-L-35):pending?['逐段交通｜尚待查詢']:[]
   const anchor=titleRows.length*19+info.length*13.5+pictureH+Math.min(details.length,2)*step+legRows.length*14+19
   return {titleRows,info,details,alongside,picture,picW,picMaxH,legRows,pending,anchor}
  })
  const barHeight=wrap(label,R-L-20,12,true).length*16+21
  if(y+barHeight+Math.min(cards[0]?.anchor??40,395)>BOTTOM&&y>bodyStart)await next()
  section=label;bar(label)
  if(!cards.length){await drawLines(['尚未安排景點'],STYLES.meta);y+=10;continue}
  for(const {titleRows,info,details,alongside,picture,picW,picMaxH,legRows,pending,anchor} of cards){
   if(y+Math.min(anchor,395)>BOTTOM&&y>bodyStart+55)await next(true)
   if(legRows.length){
    const h=legRows.length*14+10
    if(y+h+32>BOTTOM)await next(true)
    fill(L+8,y,R-L-16,h,pending?COLOR.pale:COLOR.jade)
    legRows.forEach((value,k)=>write(value,L+14,y+5+k*14,10,pending?COLOR.sand:COLOR.green,true));y+=h+8
   }
   await drawLines(titleRows,STYLES.title)
   await drawLines(info,STYLES.meta)
   if(picture){
    const initial=y,x=R-10-picW
    y+=drawPicture(picture,picW,picMaxH,x,y)+4
    credit(picture,picW,x,'');const floor=y+3;y=initial
    await drawLines(alongside,STYLES.body)
    y=Math.max(y,floor)
   }
   await drawLines(details,STYLES.body)
   if(y+11<BOTTOM){line(L+9,R-9,y+2);y+=9}
  }
  y+=10
 }
 if(shared.size){
  const rows=[...shared.values()].flatMap(({label,value})=>rowText(label+'：'+value,STYLES.body))
  if(y+82>BOTTOM)await next()
  section='全程共用資訊';bar(section);await drawLines(rows,STYLES.body)
 }
 await end()
 return pdf(pages)
}
