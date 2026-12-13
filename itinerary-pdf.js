// Browser-only PDF: Canvas uses the device's CJK fonts; JPEG pages are embedded
// directly so PDF readers do not need the font or an online service.
const W=595,H=842,SCALE=2,LEFT=36,RIGHT=W-LEFT,BOTTOM=H-54
const C={ink:'#19322e',green:'#164939',dark:'#203635',muted:'#435d59',line:'#d4e2db',pale:'#ebf4ef'}
const FONT='"PingFang TC","Noto Sans CJK TC","Microsoft JhengHei","Hiragino Sans","Noto Sans CJK JP",sans-serif'
const fields=[
 ['duration','建議停留'],['intro','簡介'],['highlights','景點亮點'],['transport','交通方式'],
 ['meal','餐飲建議'],['cost','預估費用'],['hours','開放時間'],['price','門票'],
 ['caution','注意事項'],['history','歷史'],['culture','文化'],['story','故事'],['source','參考資料']
]
const clean=value=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim():''
const encoder=new TextEncoder()
const bytes=s=>encoder.encode(s)

function pdfFromJpegs(images){
 const fragments=[];let length=0
 const add=value=>{const part=typeof value==='string'?bytes(value):value;fragments.push(part);length+=part.byteLength}
 const offsets=[0]
 const begin=id=>{offsets[id]=length;add(id+' 0 obj\n')}
 const end=()=>add('endobj\n')
 add('%PDF-1.4\n');add(new Uint8Array([37,226,227,207,211,10]))
 begin(1);add('<< /Type /Catalog /Pages 2 0 R >>\n');end()
 begin(2);add('<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>\n');end()
 images.forEach((jpeg,i)=>{
  const id=3+i*3
  begin(id);add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /XObject << /Im '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>\n');end()
  begin(id+1);add('<< /Type /XObject /Subtype /Image /Width '+W*SCALE+' /Height '+H*SCALE+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.byteLength+' >>\nstream\n')
  add(jpeg);add('\nendstream\n');end()
  const drawing='q\n'+W+' 0 0 '+H+' 0 0 cm\n/Im Do\nQ\n'
  begin(id+2);add('<< /Length '+bytes(drawing).byteLength+' >>\nstream\n'+drawing+'endstream\n');end()
 })
 const start=length
 add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
 for(const offset of offsets.slice(1))add(String(offset).padStart(10,'0')+' 00000 n \n')
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
 return new Blob(fragments,{type:'application/pdf'})
}

// Preserve stop-specific content, and lift fields shared by every stop into one note.
export function commonItineraryNotes(days){
 const stops=days.flatMap(day=>Array.isArray(day?.stops)?day.stops:[])
 const shared=new Map()
 if(stops.length<2)return shared
 for(const [key,label] of fields){
  if(!['source','cost','caution','duration'].includes(key))continue
  const value=clean(stops[0]?.[key])
  if(value&&stops.every(stop=>clean(stop?.[key])===value))
   shared.set(key,{label,value})
 }
 return shared
}
const stopPlace=stop=>['country','region','city'].map(key=>clean(stop?.[key])).filter(Boolean).join('・')

export async function makeItineraryPdf(book,days){
 if(!Array.isArray(days)||!days.length)throw new Error('沒有可下載的行程')
 await document.fonts?.ready
 const canvas=document.createElement('canvas');canvas.width=W*SCALE;canvas.height=H*SCALE;canvas.lang='zh-Hant'
 const ctx=canvas.getContext('2d',{alpha:false})
 if(!ctx)throw new Error('此裝置無法產生 PDF')
 ctx.scale(SCALE,SCALE);ctx.textBaseline='top'
 const title=clean(book?.title)||'旅遊行程'
 const shared=commonItineraryNotes(days)
 let y=0,bodyStart=0,page=0,chapter=''
 const images=[]
 const font=(size,bold=false)=>{ctx.font=(bold?'700 ':'400 ')+size+'px '+FONT}
 const print=(value,x,top,size,colour,bold=false)=>{
  font(size,bold);ctx.fillStyle=colour;ctx.fillText(value,x,top)
 }
 const wrap=(value,width,size,bold=false)=>{
  font(size,bold)
  const out=[]
  for(const paragraph of value.split(/\r?\n/)){
   let line=''
   for(const cp of paragraph){
    if(line&&ctx.measureText(line+cp).width>width){out.push(line);line=cp}
    else line+=cp
   }
   out.push(line)
  }
  return out
 }
 const line=(x1,x2,at)=>{ctx.fillStyle=C.line;ctx.fillRect(x1,at,x2-x1,1)}
 function startPage(){
  if(++page>100)throw new Error('行程資料過大，無法建立 PDF')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H)
  ctx.fillStyle=C.green;ctx.fillRect(0,0,W,8)
  print('AURELIA VOYAGE  /  旅遊行程',LEFT,25,10,C.muted,true)
  const titleLines=wrap(title,RIGHT-LEFT,23,true),parts=titleLines.slice(0,2)
  parts.forEach((part,i)=>print(i===1&&titleLines.length>2?Array.from(part).slice(0,-1).join('')+'…':part,LEFT,44+i*30,23,C.green,true))
  y=44+parts.length*30+8
  line(LEFT,RIGHT,y);y+=17;bodyStart=y
 }
 async function endPage(){
  line(LEFT,RIGHT,H-42)
  print('AURELIA VOYAGE',LEFT,H-32,9,C.muted)
  const pageLabel='第 '+page+' 頁'
  font(9);print(pageLabel,RIGHT-ctx.measureText(pageLabel).width,H-32,9,C.muted)
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('頁面轉換失敗')),'image/jpeg',0.88))
  if(blob.type!=='image/jpeg')throw new Error('此裝置無法將行程轉為 PDF')
  images.push(await blob.arrayBuffer())
 }
 function dayHeader(value){
  const parts=wrap(value,RIGHT-LEFT-20,13,true).slice(0,3)
  ctx.fillStyle=C.pale;ctx.fillRect(LEFT,y,RIGHT-LEFT,parts.length*18+14)
  ctx.fillStyle=C.green;ctx.fillRect(LEFT,y,3,parts.length*18+14)
  parts.forEach((part,i)=>print(part,LEFT+10,y+7+i*18,13,C.green,true))
  y+=parts.length*18+22
 }
 async function pageBreak(withChapter=false){
  await endPage();startPage()
  if(withChapter&&chapter)dayHeader(chapter+'（續）')
 }
 async function draw(lines,{indent=0,size=11,colour=C.dark,bold=false}={}){
  const step=size+6
  for(const txt of lines){
   if(y+step>BOTTOM)await pageBreak(true)
   print(txt,LEFT+indent,y,size,colour,bold);y+=step
  }
 }
 function makeStop(stop,j,theme,commonPlace){
  const heading=[String(j+1).padStart(2,'0')+'　'+clean(stop?.name),clean(stop?.time)].filter(Boolean).join('　')
  const titleLines=wrap(heading,RIGHT-LEFT-16,13,true)
  const place=commonPlace?'':stopPlace(stop)
  const placeLines=place?wrap(place,RIGHT-LEFT-24,10):[]
  const detailLines=fields.flatMap(([key,label])=>{
   const value=clean(stop?.[key])
   if(shared.has(key)||(key==='intro'&&theme&&['建議區域：'+theme,'建議區域: '+theme].includes(value)))return []
   return value?wrap(label+'：'+value,RIGHT-LEFT-24,11):[]
  })
  return {titleLines,placeLines,detailLines,height:titleLines.length*19+placeLines.length*16+detailLines.length*17+18}
 }
 startPage()
 for(const [i,day] of days.entries()){
  const rawStops=Array.isArray(day?.stops)?day.stops:[]
  const theme=clean(day?.theme),firstPlace=stopPlace(rawStops[0])
  const commonPlace=rawStops.length>1&&firstPlace&&rawStops.every(stop=>stopPlace(stop)===firstPlace)?firstPlace:''
  const label=['第 '+(i+1)+' 天',clean(day?.date),theme].filter(Boolean).join('　')
  const stops=rawStops.map((stop,j)=>makeStop(stop,j,theme,commonPlace))
  const headerHeight=Math.min(wrap(label,RIGHT-LEFT-20,13,true).length,3)*18+22
  const estimated=headerHeight+stops.reduce((sum,s)=>sum+s.height,0)+17
  // Keep whole days together when they fit on a fresh sheet.
  if(y>bodyStart&&(y+112>BOTTOM||(estimated<=BOTTOM-bodyStart&&y+estimated>BOTTOM)))await pageBreak()
  chapter=label;dayHeader(chapter)
  if(commonPlace){await draw(wrap(commonPlace,RIGHT-LEFT-24,10),{indent:8,size:10,colour:C.muted});y+=5}
  if(!stops.length){await draw(['尚未安排景點'],{indent:8,colour:C.muted});y+=10}
  for(const [j,stop] of stops.entries()){
   // Longer-than-page stops stream across pages, normal stops stay intact.
   if(y>bodyStart+headerHeight&&(y+Math.min(stop.titleLines.length,3)*19+31>BOTTOM||
      (stop.height<=BOTTOM-bodyStart-headerHeight-18&&y+stop.height>BOTTOM)))await pageBreak(true)
   await draw(stop.titleLines,{indent:8,size:13,colour:C.ink,bold:true});y+=3
   await draw(stop.placeLines,{indent:12,size:10,colour:C.muted})
   await draw(stop.detailLines,{indent:12})
   y+=6
   if(j<stops.length-1&&y+8<BOTTOM){line(LEFT+8,RIGHT-8,y);y+=9}
  }
  y+=17
 }
 if(shared.size){
  const labels=[...shared.values()].flatMap(({label,value})=>wrap(label+'：'+value,RIGHT-LEFT-24,11))
  if(y+60+labels.length*17>BOTTOM)await pageBreak()
  chapter='全程共用資訊'
  dayHeader(chapter)
  await draw(labels,{indent:8})
 }
 await endPage()
 return pdfFromJpegs(images)
}
